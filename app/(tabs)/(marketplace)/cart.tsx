import { Ionicons } from '@expo/vector-icons';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui/Screen';
import { ui } from '@/components/ui/theme';
import { fetchListingById } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import type { Listing } from '@/lib/types';

const PAGE_BG = '#FFF8F6';
const INK = '#201A18';
const BODY = '#58423A';
const ACCENT = '#A93702';
/** Primary action orange — matches `ui.listingStar`, listing Add to cart, checkout Place order */
const APP_ORANGE = ui.listingStar;
const SUMMARY_BG = '#F8EBE7';
const CARD_SOFT = '#FEF1ED';
const BORDER_SOFT = 'rgba(224, 192, 181, 0.2)';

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

function CheckoutCta({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Checkout"
      style={({ pressed }) => [styles.ctaOuter, pressed && styles.ctaOuterPressed]}>
      <View style={styles.ctaInner}>
        <View style={styles.ctaTextBlock}>
          <Text style={styles.ctaTitle}>Checkout</Text>
          <Text style={styles.ctaCaption}>Delivery & payment on the next step</Text>
        </View>
        <View style={styles.ctaIconBadge}>
          <Ionicons name="bag-check-outline" size={22} color="#FFFFFF" />
        </View>
      </View>
    </Pressable>
  );
}

export default function CartScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { listingId } = useLocalSearchParams<{ listingId?: string }>();
  const [listing, setListing] = useState<Listing | null>(null);
  const [loading, setLoading] = useState(true);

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

  const itemTitle = listing?.title ?? 'Heritage Kuih Platter';
  const desc = listing?.description?.trim() ?? '';
  const itemSub =
    desc.length > 0
      ? desc.slice(0, 80) + (desc.length > 80 ? '…' : '')
      : 'Box of 12 Assorted Pieces';
  const itemPrice = listing ? formatSgd(listing.price_cents) : 'S$ 32.00';
  const imageUri = listing?.image_url;
  const subtotalCents = listing?.price_cents ?? 3200;

  const goToCheckout = useCallback(() => {
    if (listingId) {
      router.push({ pathname: '/checkout', params: { listingId } });
    } else {
      router.push('/checkout');
    }
  }, [router, listingId]);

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
            Cart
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
                  {!listingId
                    ? 'Add something from the marketplace to get started.'
                    : !listing && isSupabaseConfigured
                      ? "We couldn't load details for this line item."
                      : 'Review your items, then continue to delivery and payment.'}
                </Text>
              </View>

              {!listingId ? (
                <View style={styles.emptyCard}>
                  <View style={styles.emptyHero}>
                    <Ionicons name="cart-outline" size={40} color={ACCENT} />
                    <Text style={styles.emptyTitle}>Your cart is empty</Text>
                    <Text style={styles.emptySub}>
                      Browse local makers and tap Add to cart on a listing you love.
                    </Text>
                  </View>
                  <Pressable
                    style={styles.secondaryBtn}
                    onPress={() => router.replace('/(tabs)/(marketplace)' as const)}
                    accessibilityRole="button"
                    accessibilityLabel="Browse marketplace">
                    <Text style={styles.secondaryBtnText}>Browse marketplace</Text>
                  </Pressable>
                  <CheckoutCta onPress={goToCheckout} />
                </View>
              ) : !listing && isSupabaseConfigured ? (
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyTitle}>Couldn&apos;t load this item</Text>
                  <Text style={styles.emptySub}>Go back and try adding to cart again.</Text>
                  <Pressable
                    style={styles.secondaryBtn}
                    onPress={onBackFallback}
                    accessibilityRole="button">
                    <Text style={styles.secondaryBtnText}>Go back</Text>
                  </Pressable>
                </View>
              ) : (
                <View style={styles.summaryCard}>
                  <Text style={styles.summaryH3}>Cart summary</Text>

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
                      <Text style={styles.qtyLine}>Qty 1</Text>
                      <Text style={styles.summaryItemSub} numberOfLines={2}>
                        {itemSub}
                      </Text>
                      <Text style={styles.summaryItemPrice}>{itemPrice}</Text>
                    </View>
                  </View>

                  <View style={styles.subtotalRow}>
                    <Text style={styles.subtotalLabel}>Subtotal</Text>
                    <Text style={styles.subtotalValue}>{formatSgd(subtotalCents)}</Text>
                  </View>

                  <Text style={styles.hint}>Shipping, taxes, and payment are on the next step.</Text>

                  <View style={styles.noteBox}>
                    <Ionicons name="information-circle-outline" size={18} color={ACCENT} />
                    <Text style={styles.noteText}>
                      You can confirm delivery and pay securely after tapping below.
                    </Text>
                  </View>

                  <CheckoutCta onPress={goToCheckout} />
                </View>
              )}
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
    gap: 24,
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
  summaryCard: {
    backgroundColor: SUMMARY_BG,
    borderRadius: 16,
    padding: 32,
    gap: 24,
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
  qtyLine: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    color: BODY,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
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
  subtotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: BORDER_SOFT,
  },
  subtotalLabel: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '600',
    color: INK,
  },
  subtotalValue: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: INK,
  },
  hint: {
    fontSize: 14,
    lineHeight: 20,
    color: BODY,
    marginTop: -8,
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
  ctaOuter: {
    alignSelf: 'stretch',
    borderRadius: 16,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: APP_ORANGE,
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.35,
        shadowRadius: 20,
      },
      android: {
        elevation: 8,
      },
    }),
  },
  ctaOuterPressed: {
    opacity: 0.94,
    transform: [{ scale: 0.985 }],
  },
  ctaInner: {
    backgroundColor: APP_ORANGE,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 16,
    paddingLeft: 20,
    paddingRight: 14,
    minHeight: 72,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  ctaTextBlock: {
    flex: 1,
    minWidth: 0,
    paddingRight: 12,
    gap: 2,
  },
  ctaTitle: {
    fontSize: 19,
    lineHeight: 26,
    fontWeight: '800',
    letterSpacing: -0.3,
    color: '#FFFFFF',
  },
  ctaCaption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.88)',
  },
  ctaIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCard: {
    backgroundColor: SUMMARY_BG,
    borderRadius: 16,
    padding: 32,
    gap: 16,
    alignItems: 'stretch',
    width: '100%',
  },
  emptyHero: {
    alignItems: 'center',
    gap: 12,
    width: '100%',
  },
  emptyTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '800',
    color: INK,
    textAlign: 'center',
  },
  emptySub: {
    fontSize: 14,
    lineHeight: 20,
    color: BODY,
    textAlign: 'center',
    paddingHorizontal: 8,
  },
  secondaryBtn: {
    marginTop: 4,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 12,
    backgroundColor: '#FFFFFF',
    borderWidth: 2,
    borderColor: ACCENT,
  },
  secondaryBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: ACCENT,
  },
});
