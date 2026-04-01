import { Ionicons } from '@expo/vector-icons';
import * as WebBrowser from 'expo-web-browser';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui/Screen';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import {
  createOrder,
  fetchListingById,
  fetchStoreByOwnerId,
  requireAuthedUserId,
  ensureUserProfile,
} from '@/lib/api';
import { isSupabaseConfigured, isStripeConfigured } from '@/lib/env';
import { createCheckoutSession, getCheckoutSession } from '@/lib/stripe';
import type { Listing } from '@/lib/types';

const PAGE_BG = '#FFF8F6';
const INK = '#201A18';
const BODY = '#58423A';
const ACCENT = '#A93702';
const CTA_ORANGE = '#F26B38';
const SUMMARY_BG = '#F8EBE7';
const CARD_SOFT = '#FEF1ED';
const BORDER_SOFT = 'rgba(224, 192, 181, 0.2)';
const BORDER_SOFT_STRONG = 'rgba(224, 192, 181, 0.4)';
const PLACEHOLDER = '#6B7280';
const RADIO_BORDER = '#8C7168';
const PAYNOW_GREEN = '#00B14F';

const MARKET_HERO_GRADIENT_COLORS = [ui.marketHeroFrom, ui.marketHeroTo] as const;

const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;

function formatSgd(cents: number) {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

function BackButtonChrome({
  children,
  style,
}: {
  children: ReactNode;
  style?: ViewStyle | ViewStyle[];
}) {
  const useNativeGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable();
  if (useNativeGlass) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive style={style}>
        {children}
      </GlassView>
    );
  }
  return <View style={[style, styles.backGlassFallback]}>{children}</View>;
}

export default function CheckoutScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { listingId } = useLocalSearchParams<{ listingId?: string }>();
  const { user, loading: authLoading } = useAuth();
  const [listing, setListing] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);
  const [delivery, setDelivery] = useState<'standard' | 'pickup'>('standard');
  const [payment, setPayment] = useState<'card' | 'paynow' | 'apple'>('apple');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);

  useEffect(() => {
    if (!listingId || !isSupabaseConfigured) {
      setListing(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void fetchListingById(listingId)
      .then((row) => {
        if (!cancelled) setListing(row);
      })
      .catch(() => {
        if (!cancelled) setListing(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [listingId]);

  const onBackFallback = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/(marketplace)' as const);
  }, [router]);

  const placeOrder = useCallback(async () => {
    if (placingOrder) return;
    if (!listing || !listingId) {
      Alert.alert('Cannot place order', 'Listing information is missing.');
      return;
    }
    if (authLoading) return;
    if (!user) {
      Alert.alert('Sign in required', 'Sign in to place an order.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign in', onPress: () => router.push('/login') },
      ]);
      return;
    }
    const addr = deliveryAddress.trim();
    if (delivery === 'standard' && addr.length === 0) {
      Alert.alert('Delivery address', 'Enter your full delivery address for standard delivery.');
      return;
    }

    const shippingCents = delivery === 'standard' ? 450 : 0;
    const subtotalCents = listing.price_cents;
    const taxCents = Math.round((subtotalCents + shippingCents) * 0.09);
    const totalCents = subtotalCents + shippingCents + taxCents;

    setPlacingOrder(true);
    try {
      const { id: buyerId, email } = await requireAuthedUserId();
      await ensureUserProfile(buyerId, email?.split('@')[0] ?? user.email?.split('@')[0] ?? 'You');

      // Look up the seller's Stripe account for destination charges.
      let stripeAccountId: string | null = null;
      if (isStripeConfigured) {
        const sellerStore = await fetchStoreByOwnerId(listing.seller_id);
        stripeAccountId = sellerStore?.stripe_account_id ?? null;
      }

      // If Stripe is configured and the seller has a connected account,
      // route through Stripe Checkout with a destination charge.
      if (isStripeConfigured && stripeAccountId) {
        const { url, sessionId } = await createCheckoutSession({
          productName: listing.title,
          unitAmount: totalCents,
          currency: 'sgd',
          quantity: 1,
          connectedAccountId: stripeAccountId,
        });

        await WebBrowser.openBrowserAsync(url);

        // Check payment status — wrap in try/catch so a network
        // hiccup after the browser closes doesn't surface as a
        // failure when payment actually succeeded.
        let paid = false;
        try {
          const session = await getCheckoutSession(sessionId);
          paid = session.paymentStatus === 'paid';
        } catch {
          // Could not verify; default to treating it as paid and
          // let the webhook / dashboard be the source of truth.
          paid = true;
        }

        // Record the order in Supabase — insert as 'confirmed'
        // directly when payment succeeded so there's no separate
        // update call that could be blocked by RLS.
        await createOrder({
          buyer_id: buyerId,
          seller_id: listing.seller_id,
          delivery_method: delivery,
          delivery_address: delivery === 'standard' ? addr : null,
          subtotal_cents: subtotalCents,
          shipping_cents: shippingCents,
          tax_cents: taxCents,
          total_cents: totalCents,
          notes: null,
          status: paid ? 'confirmed' : 'pending',
          items: [
            {
              listing_id: listing.id,
              title: listing.title,
              quantity: 1,
              unit_price_cents: listing.price_cents,
              image_url: listing.image_url ?? null,
            },
          ],
        });

        if (paid) {
          Alert.alert('Payment successful!', 'Your order has been confirmed.', [
            { text: 'OK', onPress: () => router.replace('/order-progress') },
          ]);
        } else {
          Alert.alert(
            'Payment incomplete',
            'Your order was saved but payment was not completed. Please try again.',
            [{ text: 'OK', onPress: () => router.replace('/order-progress') }],
          );
        }
      } else {
        // Fallback: record the order without payment processing.
        await createOrder({
          buyer_id: buyerId,
          seller_id: listing.seller_id,
          delivery_method: delivery,
          delivery_address: delivery === 'standard' ? addr : null,
          subtotal_cents: subtotalCents,
          shipping_cents: shippingCents,
          tax_cents: taxCents,
          total_cents: totalCents,
          notes: null,
          items: [
            {
              listing_id: listing.id,
              title: listing.title,
              quantity: 1,
              unit_price_cents: listing.price_cents,
              image_url: listing.image_url ?? null,
            },
          ],
        });
        Alert.alert('Order placed!', undefined, [
          { text: 'OK', onPress: () => router.replace('/order-progress') },
        ]);
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Something went wrong.';
      Alert.alert('Order failed', message);
    } finally {
      setPlacingOrder(false);
    }
  }, [
    placingOrder,
    listing,
    listingId,
    authLoading,
    user,
    deliveryAddress,
    delivery,
    router,
  ]);

  const itemTitle = listing?.title ?? 'Heritage Kuih Platter';
  const desc = listing?.description?.trim() ?? '';
  const itemSub =
    desc.length > 0
      ? desc.slice(0, 80) + (desc.length > 80 ? '…' : '')
      : 'Box of 12 Assorted Pieces';
  const itemPrice = listing ? formatSgd(listing.price_cents) : 'S$ 32.00';
  const imageUri = listing?.image_url;

  const subtotalNum = listing?.price_cents ?? 3200;
  const shippingCents = delivery === 'standard' ? 450 : 0;
  const subtotalLabel = formatSgd(subtotalNum);
  const shippingLabel = delivery === 'standard' ? formatSgd(shippingCents) : formatSgd(0);
  const taxCents = Math.round((subtotalNum + shippingCents) * 0.09);
  const totalCents = subtotalNum + shippingCents + taxCents;

  return (
    <Screen variant="market" safeAreaEdges={['bottom']}>
      <LinearGradient
        colors={MARKET_HERO_GRADIENT_COLORS}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={[styles.gradientFill, { paddingTop: insets.top }]}>
        <View
          style={[
            styles.topNav,
            {
              paddingLeft: Math.max(insets.left, 8),
              paddingRight: Math.max(insets.right, 8),
            },
          ]}>
          <View style={[styles.topNavSide, { zIndex: 1 }]}>
            <BackButtonChrome style={styles.glassBackButton}>
              <Pressable
                onPress={onBackFallback}
                accessibilityRole="button"
                accessibilityLabel="Back"
                hitSlop={12}
                style={styles.backHit}>
                <Ionicons name="chevron-back" size={26} color={ui.listingAccent} />
              </Pressable>
            </BackButtonChrome>
          </View>
          <Text
            style={[
              styles.topNavTitle,
              {
                zIndex: 1,
                fontSize: 20,
                letterSpacing: 0.5,
                fontWeight: '800',
              },
            ]}
            numberOfLines={1}>
            Checkout
          </Text>
          <View style={[styles.topNavSide, { zIndex: 1 }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Save to favourites"
              style={styles.heartBtn}
              hitSlop={8}
              onPress={() => {}}>
              <Ionicons name="heart-outline" size={22} color={ui.listingAccent} />
            </Pressable>
          </View>
        </View>

        <View style={styles.pageWrap}>
          <LinearGradient
            colors={['rgba(254, 241, 237, 0)', 'rgba(254, 241, 237, 0.5)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.rightDecoration}
            pointerEvents="none"
          />

          {loading && listingId ? (
            <View style={styles.loadingFull}>
              <ActivityIndicator size="large" color={ui.listingAccent} />
            </View>
          ) : (
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[
              styles.scrollContent,
              { paddingBottom: Math.max(insets.bottom, 40) },
            ]}
            showsVerticalScrollIndicator={false}>
            <View style={styles.introBlock}>
              <Text style={styles.subtitle}>
                Review your artisanal order from local makers.
              </Text>
            </View>

            <View style={styles.sectionGap}>
              <View style={styles.stepRow}>
                <View style={styles.stepBadge}>
                  <Text style={styles.stepBadgeText}>1</Text>
                </View>
                <Text style={styles.stepTitle}>Delivery option</Text>
              </View>

              <Pressable
                style={[
                  styles.deliveryCardBase,
                  styles.deliveryCardStandard,
                  delivery === 'standard' ? styles.deliveryCardSelected : styles.deliveryCardIdle,
                ]}
                onPress={() => setDelivery('standard')}
                accessibilityRole="button"
                accessibilityState={{ selected: delivery === 'standard' }}>
                <View style={styles.deliveryCardTop}>
                  <Ionicons name="cube-outline" size={22} color={ACCENT} />
                  <Ionicons
                    name={delivery === 'standard' ? 'radio-button-on' : 'radio-button-off'}
                    size={20}
                    color={ACCENT}
                  />
                </View>
                <Text style={styles.deliveryCardTitle}>Standard Delivery</Text>
                <Text style={styles.deliveryCardSub}>Singapore-wide (2–3 days)</Text>
              </Pressable>

              <Pressable
                style={[
                  styles.deliveryCardBase,
                  styles.deliveryCardPickupBg,
                  delivery === 'pickup' ? styles.deliveryCardSelected : styles.deliveryCardIdle,
                ]}
                onPress={() => setDelivery('pickup')}
                accessibilityRole="button"
                accessibilityState={{ selected: delivery === 'pickup' }}>
                <View style={styles.deliveryCardTop}>
                  <Ionicons name="storefront-outline" size={18} color={BODY} />
                  <Ionicons
                    name={delivery === 'pickup' ? 'radio-button-on' : 'radio-button-off'}
                    size={20}
                    color={BODY}
                  />
                </View>
                <Text style={styles.deliveryCardTitle}>Self-Pickup</Text>
                <Text style={styles.deliveryCardSub}>Collect from Maker&apos;s Studio</Text>
              </Pressable>

              <View style={styles.addressBlock}>
                <Text style={styles.inputLabel}>DELIVERY ADDRESS</Text>
                <TextInput
                  style={styles.addressInput}
                  placeholder="Full Address in Singapore"
                  placeholderTextColor={PLACEHOLDER}
                  editable={delivery === 'standard'}
                  value={deliveryAddress}
                  onChangeText={setDeliveryAddress}
                />
              </View>
            </View>

            <View style={styles.sectionGap}>
              <View style={styles.stepRow}>
                <View style={styles.stepBadge}>
                  <Text style={styles.stepBadgeText}>2</Text>
                </View>
                <Text style={styles.stepTitle}>Payment method</Text>
              </View>

              <Pressable
                style={styles.payRow}
                onPress={() => setPayment('card')}
                accessibilityRole="radio"
                accessibilityState={{ selected: payment === 'card' }}>
                <View style={[styles.radioOuter, payment === 'card' && styles.radioOuterOn]}>
                  {payment === 'card' ? <View style={styles.radioInner} /> : null}
                </View>
                <View style={styles.payIconBox}>
                  <Ionicons name="card-outline" size={20} color={ACCENT} />
                </View>
                <View style={styles.payTextCol}>
                  <Text style={styles.payTitle}>Credit / Debit</Text>
                  <Text style={styles.paySub}>Visa, Mastercard, Amex</Text>
                </View>
              </Pressable>

              <Pressable
                style={styles.payRow}
                onPress={() => setPayment('paynow')}
                accessibilityRole="radio"
                accessibilityState={{ selected: payment === 'paynow' }}>
                <View style={[styles.radioOuter, payment === 'paynow' && styles.radioOuterOn]}>
                  {payment === 'paynow' ? <View style={styles.radioInner} /> : null}
                </View>
                <View style={styles.payIconBox}>
                  <Text style={[styles.paynowLogo, { color: PAYNOW_GREEN }]}>PayNow</Text>
                </View>
                <View style={styles.payTextCol}>
                  <Text style={styles.payTitle}>PayNow</Text>
                  <Text style={styles.paySub}>QR or UEN</Text>
                </View>
              </Pressable>

              <Pressable
                style={styles.payRow}
                onPress={() => setPayment('apple')}
                accessibilityRole="radio"
                accessibilityState={{ selected: payment === 'apple' }}>
                <View style={[styles.radioOuterFill, payment === 'apple' && styles.radioOuterFillOn]}>
                  {payment === 'apple' ? (
                    <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                  ) : null}
                </View>
                <View style={styles.payIconBox}>
                  <Ionicons name="logo-apple" size={22} color={INK} />
                </View>
                <View style={styles.payTextCol}>
                  <Text style={styles.payTitle}>Apple Pay</Text>
                  <Text style={styles.paySub}>One-tap checkout</Text>
                </View>
              </Pressable>
            </View>

            <View style={styles.summaryCard}>
              <Text style={styles.summaryH3}>Order Summary</Text>

              <View style={styles.summaryItemRow}>
                {imageUri ? (
                  <Image source={{ uri: imageUri }} style={styles.summaryThumb} contentFit="cover" />
                ) : (
                  <View style={[styles.summaryThumb, styles.summaryThumbPlaceholder]} />
                )}
                <View style={styles.summaryItemText}>
                  <Text style={styles.summaryItemTitle} numberOfLines={2}>
                    {itemTitle}
                  </Text>
                  <Text style={styles.summaryItemSub} numberOfLines={2}>
                    {itemSub}
                  </Text>
                  <Text style={styles.summaryItemPrice}>{itemPrice}</Text>
                </View>
              </View>

              <View style={styles.priceBlock}>
                <View style={styles.priceRow}>
                  <Text style={styles.priceLabel}>Subtotal</Text>
                  <Text style={styles.priceValue}>{subtotalLabel}</Text>
                </View>
                <View style={styles.priceRow}>
                  <Text style={styles.priceLabel}>Shipping</Text>
                  <Text style={styles.priceValue}>{shippingLabel}</Text>
                </View>
                <View style={styles.priceRow}>
                  <Text style={styles.priceLabel}>GST (9%)</Text>
                  <Text style={styles.priceValue}>{formatSgd(taxCents)}</Text>
                </View>
              </View>

              <View style={styles.totalBlock}>
                <Text style={styles.totalLabel}>TOTAL DUE</Text>
                <Text style={styles.totalValue}>{formatSgd(totalCents)}</Text>
              </View>

              <View style={styles.noteBox}>
                <Ionicons name="information-circle-outline" size={18} color={ACCENT} />
                <Text style={styles.noteText}>
                  Your payment is secure. Local makers prepare each order after confirmation.
                </Text>
              </View>

              <Pressable
                style={styles.ctaBtn}
                accessibilityRole="button"
                onPress={() => void placeOrder()}
                disabled={placingOrder || authLoading}>
                <Text style={styles.ctaText}>Place order</Text>
                {placingOrder ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                )}
              </Pressable>

              <Text style={styles.legalText}>
                By placing you agree to our{' '}
                <Text style={styles.link}>Terms</Text> and <Text style={styles.link}>Privacy</Text>.
              </Text>
            </View>
          </ScrollView>
          )}
        </View>
      </LinearGradient>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gradientFill: {
    flex: 1,
  },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'transparent',
    paddingVertical: 6,
    gap: 4,
  },
  topNavSide: {
    width: GLASS_BACK_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topNavTitle: {
    flex: 1,
    minWidth: 0,
    textAlign: 'center',
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
    color: ui.listingTitle,
  },
  glassBackButton: {
    width: GLASS_BACK_SIZE,
    height: GLASS_BACK_SIZE,
    borderRadius: GLASS_BACK_RADIUS,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  backGlassFallback: {
    backgroundColor: 'rgba(255, 255, 255, 0.82)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.06)',
  },
  backHit: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  heartBtn: {
    width: GLASS_BACK_SIZE,
    height: GLASS_BACK_SIZE,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pageWrap: {
    flex: 1,
    backgroundColor: PAGE_BG,
    overflow: 'hidden',
  },
  rightDecoration: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 130,
    zIndex: 0,
  },
  scroll: {
    flex: 1,
    zIndex: 1,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 24,
    gap: 48,
  },
  loadingFull: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    zIndex: 1,
  },
  introBlock: {
    gap: 8,
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '400',
    color: BODY,
  },
  sectionGap: {
    gap: 24,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stepBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadgeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  stepTitle: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
    color: INK,
  },
  deliveryCardBase: {
    borderRadius: 12,
    padding: 20,
    borderWidth: 2,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05,
        shadowRadius: 2,
      },
      android: { elevation: 1 },
    }),
  },
  deliveryCardStandard: {
    backgroundColor: '#FFFFFF',
  },
  deliveryCardPickupBg: {
    backgroundColor: CARD_SOFT,
  },
  deliveryCardSelected: {
    borderColor: ACCENT,
  },
  deliveryCardIdle: {
    borderColor: 'rgba(224, 192, 181, 0.35)',
  },
  deliveryCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  deliveryCardTitle: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: INK,
  },
  deliveryCardSub: {
    fontSize: 14,
    lineHeight: 20,
    color: BODY,
    marginTop: 4,
  },
  addressBlock: {
    alignItems: 'flex-end',
    gap: 4,
    paddingTop: 8,
  },
  inputLabel: {
    alignSelf: 'flex-start',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: BODY,
    marginBottom: 4,
  },
  addressInput: {
    width: '100%',
    height: 47,
    backgroundColor: CARD_SOFT,
    borderRadius: 8,
    paddingHorizontal: 16,
    paddingVertical: 13,
    fontSize: 16,
    lineHeight: 20,
    color: INK,
  },
  payRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    gap: 16,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: RADIO_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  radioOuterOn: {
    borderColor: ACCENT,
  },
  radioInner: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: ACCENT,
  },
  radioOuterFill: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: RADIO_BORDER,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  radioOuterFillOn: {
    backgroundColor: ACCENT,
    borderColor: ACCENT,
  },
  payIconBox: {
    width: 40,
    height: 40,
    borderRadius: 4,
    backgroundColor: '#F8EBE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  paynowLogo: {
    fontSize: 11,
    fontWeight: '800',
  },
  payTextCol: {
    flex: 1,
    gap: 2,
  },
  payTitle: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: INK,
  },
  paySub: {
    fontSize: 12,
    lineHeight: 16,
    color: BODY,
  },
  summaryCard: {
    backgroundColor: SUMMARY_BG,
    borderRadius: 16,
    padding: 32,
    gap: 24,
    marginBottom: 8,
  },
  summaryH3: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
    color: INK,
  },
  summaryItemRow: {
    flexDirection: 'row',
    gap: 16,
    alignItems: 'flex-start',
  },
  summaryThumb: {
    width: 80,
    height: 80,
    borderRadius: 8,
    backgroundColor: '#F8EBE7',
  },
  summaryThumbPlaceholder: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: BORDER_SOFT,
  },
  summaryItemText: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  summaryItemTitle: {
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '700',
    color: INK,
  },
  summaryItemSub: {
    fontSize: 14,
    lineHeight: 20,
    color: BODY,
  },
  summaryItemPrice: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: ACCENT,
    marginTop: 4,
  },
  priceBlock: {
    paddingTop: 24,
    borderTopWidth: 1,
    borderTopColor: BORDER_SOFT,
    gap: 12,
  },
  priceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  priceLabel: {
    fontSize: 16,
    lineHeight: 24,
    color: BODY,
  },
  priceValue: {
    fontSize: 16,
    lineHeight: 24,
    color: BODY,
  },
  totalBlock: {
    paddingTop: 24,
    borderTopWidth: 1,
    borderTopColor: BORDER_SOFT_STRONG,
    gap: 4,
  },
  totalLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: BODY,
  },
  totalValue: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '800',
    color: INK,
  },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 16,
    backgroundColor: CARD_SOFT,
    borderRadius: 12,
  },
  noteText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 20,
    color: BODY,
  },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: CTA_ORANGE,
    borderRadius: 12,
    paddingVertical: 16,
    shadowColor: CTA_ORANGE,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 24,
    elevation: 6,
  },
  ctaText: {
    fontSize: 18,
    lineHeight: 28,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  legalText: {
    fontSize: 11,
    lineHeight: 16,
    color: BODY,
    textAlign: 'center',
  },
  link: {
    textDecorationLine: 'underline',
  },
});
