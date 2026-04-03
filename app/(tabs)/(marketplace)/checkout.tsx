import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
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
import { useCart, type CartItem } from '@/contexts/CartContext';
import {
  createOrder,
  fetchStoreByOwnerId,
  requireAuthedUserId,
  ensureUserProfile,
} from '@/lib/api';
import { isStripeConfigured } from '@/lib/env';
import { createCheckoutSession, getCheckoutSession } from '@/lib/stripe';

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

const SHIPPING_CENTS = 450;

const PENDING_CHECKOUT_PREFIX = '@mealprep/pending_checkout_';

function formatSgd(cents: number) {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

/**
 * Matches the fee formula in server.js and lib/api.ts so the seller
 * payout displayed on the dashboard stays consistent.
 */
function estimateSellerPayoutCents(totalCents: number): number {
  const stripeFeeCents = Math.round(totalCents * 0.034 + 50);
  const platformCommissionCents = Math.round(totalCents * 0.1);
  return Math.max(0, totalCents - stripeFeeCents - platformCommissionCents);
}

type SellerGroup = {
  sellerId: string;
  sellerName: string | null;
  storeName: string | null;
  items: CartItem[];
  subtotalCents: number;
};

function groupBySeller(items: CartItem[]): SellerGroup[] {
  const map = new Map<string, SellerGroup>();
  for (const item of items) {
    let group = map.get(item.sellerId);
    if (!group) {
      group = {
        sellerId: item.sellerId,
        sellerName: item.sellerName,
        storeName: item.storeName,
        items: [],
        subtotalCents: 0,
      };
      map.set(item.sellerId, group);
    }
    group.items.push(item);
    group.subtotalCents += item.priceCents * item.quantity;
  }
  return Array.from(map.values());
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
  const { user, loading: authLoading } = useAuth();
  const { items: cartItems, clearCart } = useCart();

  const [delivery, setDelivery] = useState<'standard' | 'pickup'>('standard');
  const [payment, setPayment] = useState<'card' | 'paynow' | 'apple'>('apple');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [placingOrder, setPlacingOrder] = useState(false);

  const sellerGroups = useMemo(() => groupBySeller(cartItems), [cartItems]);
  const numSellers = sellerGroups.length;
  const hasMultipleSellers = numSellers > 1;

  const totalShippingCents = delivery === 'standard' ? SHIPPING_CENTS * numSellers : 0;
  const subtotalCents = cartItems.reduce((s, i) => s + i.priceCents * i.quantity, 0);
  const taxCents = Math.round((subtotalCents + totalShippingCents) * 0.09);
  const grandTotalCents = subtotalCents + totalShippingCents + taxCents;

  const onBackFallback = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/(marketplace)' as const);
  }, [router]);

  // ── Place order ──
  const placeOrder = useCallback(async () => {
    if (placingOrder) return;
    if (cartItems.length === 0) {
      Alert.alert('Empty cart', 'Add items to your cart before checking out.');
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

    setPlacingOrder(true);
    try {
      const { id: buyerId, email } = await requireAuthedUserId();
      await ensureUserProfile(buyerId, email?.split('@')[0] ?? user.email?.split('@')[0] ?? 'You');

      const groups = groupBySeller(cartItems);
      const deliveryAddr = delivery === 'standard' ? addr : null;

      // Build per-seller order data and Stripe line items in one pass.
      const allLineItems: { name: string; unitAmount: number; quantity: number }[] = [];
      const sellerAllocations: { connectedAccountId: string; amount: number }[] = [];
      const pendingOrders: {
        buyerId: string;
        sellerId: string;
        deliveryMethod: 'standard' | 'pickup';
        deliveryAddress: string | null;
        subtotalCents: number;
        shippingCents: number;
        taxCents: number;
        totalCents: number;
        items: { listing_id: string; title: string; quantity: number; unit_price_cents: number; image_url: string | null }[];
      }[] = [];

      let anySellerHasStripe = false;

      for (const group of groups) {
        const groupSubtotal = group.subtotalCents;
        const groupShipping = delivery === 'standard' ? SHIPPING_CENTS : 0;
        const groupTax = Math.round((groupSubtotal + groupShipping) * 0.09);
        const groupTotal = groupSubtotal + groupShipping + groupTax;

        const orderItems = group.items.map((i) => ({
          listing_id: i.listingId,
          title: i.title,
          quantity: i.quantity,
          unit_price_cents: i.priceCents,
          image_url: i.imageUrl,
        }));

        pendingOrders.push({
          buyerId,
          sellerId: group.sellerId,
          deliveryMethod: delivery,
          deliveryAddress: deliveryAddr,
          subtotalCents: groupSubtotal,
          shippingCents: groupShipping,
          taxCents: groupTax,
          totalCents: groupTotal,
          items: orderItems,
        });

        // Stripe line items for every seller's products.
        for (const item of group.items) {
          allLineItems.push({
            name: item.title,
            unitAmount: item.priceCents,
            quantity: item.quantity,
          });
        }
        if (groupShipping > 0) {
          allLineItems.push({
            name: hasMultipleSellers
              ? `Delivery (${group.storeName ?? group.sellerName ?? 'Seller'})`
              : 'Delivery',
            unitAmount: groupShipping,
            quantity: 1,
          });
        }
        if (groupTax > 0) {
          allLineItems.push({
            name: hasMultipleSellers
              ? `GST – ${group.storeName ?? group.sellerName ?? 'Seller'}`
              : 'GST (9%)',
            unitAmount: groupTax,
            quantity: 1,
          });
        }

        // Seller payout allocation for Stripe transfers.
        let stripeAccountId: string | null = null;
        if (isStripeConfigured) {
          const sellerStore = await fetchStoreByOwnerId(group.sellerId);
          stripeAccountId = sellerStore?.stripe_account_id ?? null;
        }

        if (stripeAccountId) {
          anySellerHasStripe = true;
          sellerAllocations.push({
            connectedAccountId: stripeAccountId,
            amount: estimateSellerPayoutCents(groupTotal),
          });
        }
      }

      if (isStripeConfigured && anySellerHasStripe) {
        // ── Single platform-charge checkout session for ALL items ──
        const { url, sessionId } = await createCheckoutSession({
          lineItems: allLineItems,
          currency: 'sgd',
          metadata: { buyer_id: buyerId },
        });

        // Persist everything the completion screen needs.
        await AsyncStorage.setItem(
          `${PENDING_CHECKOUT_PREFIX}${sessionId}`,
          JSON.stringify({ buyerId, sellerAllocations, pendingOrders }),
        );

        await WebBrowser.openBrowserAsync(url);

        // If the OS returns without a deep-link, verify manually.
        try {
          const session = await getCheckoutSession(sessionId);
          if (session.paymentStatus === 'paid') {
            router.replace(
              `/checkout-complete?session_id=${encodeURIComponent(sessionId)}` as const,
            );
          }
        } catch {
          /* deep link or retry from order progress */
        }
      } else {
        // No Stripe sellers — create orders directly.
        for (const po of pendingOrders) {
          await createOrder({
            buyer_id: po.buyerId,
            seller_id: po.sellerId,
            delivery_method: po.deliveryMethod,
            delivery_address: po.deliveryAddress,
            subtotal_cents: po.subtotalCents,
            shipping_cents: po.shippingCents,
            tax_cents: po.taxCents,
            total_cents: po.totalCents,
            notes: null,
            items: po.items,
          });
        }
        clearCart();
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
    cartItems,
    authLoading,
    user,
    deliveryAddress,
    delivery,
    router,
    clearCart,
    hasMultipleSellers,
  ]);

  // ── Empty cart ──
  if (cartItems.length === 0) {
    return (
      <Screen variant="market" safeAreaEdges={['bottom']}>
        <LinearGradient
          colors={MARKET_HERO_GRADIENT_COLORS}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={[styles.gradientFill, { paddingTop: insets.top }]}>
          <View style={styles.emptyCenter}>
            <Ionicons name="cart-outline" size={48} color={ACCENT} />
            <Text style={styles.emptyTitle}>Nothing to check out</Text>
            <Text style={styles.emptySub}>Add items to your cart first.</Text>
            <Pressable
              style={styles.emptyBtn}
              onPress={() => router.replace('/(tabs)/(marketplace)' as const)}
              accessibilityRole="button">
              <Text style={styles.emptyBtnText}>Browse marketplace</Text>
            </Pressable>
          </View>
        </LinearGradient>
      </Screen>
    );
  }

  // ── Main checkout UI ──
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
              { zIndex: 1, fontSize: 20, letterSpacing: 0.5, fontWeight: '800' },
            ]}
            numberOfLines={1}>
            Checkout
          </Text>
          <View style={[styles.topNavSide, { zIndex: 1 }]} />
        </View>

        <View style={styles.pageWrap}>
          <LinearGradient
            colors={['rgba(254, 241, 237, 0)', 'rgba(254, 241, 237, 0.5)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.rightDecoration}
            pointerEvents="none"
          />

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

            {/* ── Step 1: Delivery ── */}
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
                <Text style={styles.deliveryCardSub}>
                  Singapore-wide (2–3 days)
                  {hasMultipleSellers ? ` · ${formatSgd(SHIPPING_CENTS)} per seller` : ''}
                </Text>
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

            {/* ── Step 2: Payment ── */}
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
                <View
                  style={[styles.radioOuterFill, payment === 'apple' && styles.radioOuterFillOn]}>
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

            {/* ── Order Summary ── */}
            <View style={styles.summaryCard}>
              <Text style={styles.summaryH3}>Order Summary</Text>

              {sellerGroups.map((group, gi) => (
                <View key={group.sellerId}>
                  {hasMultipleSellers && (
                    <View style={styles.sellerSummaryHeader}>
                      <Ionicons name="storefront-outline" size={14} color={ACCENT} />
                      <Text style={styles.sellerSummaryName}>
                        {group.storeName ?? group.sellerName ?? 'Seller'}
                      </Text>
                    </View>
                  )}

                  {group.items.map((item) => (
                    <View key={item.listingId} style={styles.summaryItemRow}>
                      {item.imageUrl ? (
                        <Image
                          source={{ uri: item.imageUrl }}
                          style={styles.summaryThumb}
                          contentFit="cover"
                        />
                      ) : (
                        <View style={[styles.summaryThumb, styles.summaryThumbPlaceholder]} />
                      )}
                      <View style={styles.summaryItemText}>
                        <Text style={styles.summaryItemTitle} numberOfLines={2}>
                          {item.title}
                        </Text>
                        <Text style={styles.summaryItemSub}>
                          Qty {item.quantity} × {formatSgd(item.priceCents)}
                        </Text>
                      </View>
                      <Text style={styles.summaryItemPrice}>
                        {formatSgd(item.priceCents * item.quantity)}
                      </Text>
                    </View>
                  ))}

                  {gi < sellerGroups.length - 1 && <View style={styles.sellerDivider} />}
                </View>
              ))}

              <View style={styles.priceBlock}>
                <View style={styles.priceRow}>
                  <Text style={styles.priceLabel}>Subtotal</Text>
                  <Text style={styles.priceValue}>{formatSgd(subtotalCents)}</Text>
                </View>
                <View style={styles.priceRow}>
                  <Text style={styles.priceLabel}>
                    Shipping{hasMultipleSellers ? ` (×${numSellers} sellers)` : ''}
                  </Text>
                  <Text style={styles.priceValue}>{formatSgd(totalShippingCents)}</Text>
                </View>
                <View style={styles.priceRow}>
                  <Text style={styles.priceLabel}>GST (9%)</Text>
                  <Text style={styles.priceValue}>{formatSgd(taxCents)}</Text>
                </View>
              </View>

              <View style={styles.totalBlock}>
                <Text style={styles.totalLabel}>TOTAL DUE</Text>
                <Text style={styles.totalValue}>{formatSgd(grandTotalCents)}</Text>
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
                <Text style={styles.link}>Terms</Text> and{' '}
                <Text style={styles.link}>Privacy</Text>.
              </Text>
            </View>
          </ScrollView>
        </View>
      </LinearGradient>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gradientFill: { flex: 1 },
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
  pageWrap: { flex: 1, backgroundColor: PAGE_BG, overflow: 'hidden' },
  rightDecoration: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: 130,
    zIndex: 0,
  },
  scroll: { flex: 1, zIndex: 1 },
  scrollContent: { paddingHorizontal: 24, paddingTop: 24, gap: 48 },
  introBlock: { gap: 8 },
  subtitle: { fontSize: 16, lineHeight: 24, fontWeight: '400', color: BODY },
  sectionGap: { gap: 24 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadgeText: { fontSize: 14, fontWeight: '700', color: '#FFFFFF' },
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
  deliveryCardStandard: { backgroundColor: '#FFFFFF' },
  deliveryCardPickupBg: { backgroundColor: CARD_SOFT },
  deliveryCardSelected: { borderColor: ACCENT },
  deliveryCardIdle: { borderColor: 'rgba(224, 192, 181, 0.35)' },
  deliveryCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  deliveryCardTitle: { fontSize: 16, lineHeight: 24, fontWeight: '700', color: INK },
  deliveryCardSub: { fontSize: 14, lineHeight: 20, color: BODY, marginTop: 4 },
  addressBlock: { alignItems: 'flex-end', gap: 4, paddingTop: 8 },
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
  radioOuterOn: { borderColor: ACCENT },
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
  radioOuterFillOn: { backgroundColor: ACCENT, borderColor: ACCENT },
  payIconBox: {
    width: 40,
    height: 40,
    borderRadius: 4,
    backgroundColor: '#F8EBE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  paynowLogo: { fontSize: 11, fontWeight: '800' },
  payTextCol: { flex: 1, gap: 2 },
  payTitle: { fontSize: 16, lineHeight: 24, fontWeight: '700', color: INK },
  paySub: { fontSize: 12, lineHeight: 16, color: BODY },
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
  sellerSummaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  sellerSummaryName: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    color: ACCENT,
  },
  sellerDivider: {
    height: 1,
    backgroundColor: BORDER_SOFT,
    marginVertical: 12,
  },
  summaryItemRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  summaryThumb: {
    width: 56,
    height: 56,
    borderRadius: 8,
    backgroundColor: '#F8EBE7',
  },
  summaryThumbPlaceholder: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: BORDER_SOFT,
  },
  summaryItemText: { flex: 1, minWidth: 0, gap: 2 },
  summaryItemTitle: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: INK },
  summaryItemSub: { fontSize: 13, lineHeight: 18, color: BODY },
  summaryItemPrice: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    color: ACCENT,
    marginTop: 2,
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
  priceLabel: { fontSize: 16, lineHeight: 24, color: BODY },
  priceValue: { fontSize: 16, lineHeight: 24, color: BODY },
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
  noteText: { flex: 1, fontSize: 12, lineHeight: 20, color: BODY },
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
  ctaText: { fontSize: 18, lineHeight: 28, fontWeight: '700', color: '#FFFFFF' },
  legalText: { fontSize: 11, lineHeight: 16, color: BODY, textAlign: 'center' },
  link: { textDecorationLine: 'underline' },
  emptyCenter: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  emptyTitle: { fontSize: 20, fontWeight: '800', color: INK, textAlign: 'center' },
  emptySub: { fontSize: 15, lineHeight: 22, color: BODY, textAlign: 'center' },
  emptyBtn: {
    marginTop: 12,
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 12,
    backgroundColor: ACCENT,
  },
  emptyBtnText: { fontSize: 16, fontWeight: '700', color: '#FFFFFF' },
});
