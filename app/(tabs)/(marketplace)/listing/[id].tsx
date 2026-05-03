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
    StyleSheet,
    Text,
    useWindowDimensions,
    View,
    type ViewStyle,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CartIconButton } from '@/components/CartIconButton';
import {
    formatListingPrice,
    LISTING_DETAIL_HERO_HEIGHT_RATIO,
    ListingDetailContent,
    useCartAddedToast,
} from '@/components/ListingDetailContent';
import { Screen } from '@/components/ui/Screen';
import { ListingDetailSkeleton } from '@/components/ui/Skeleton';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import {
    fetchListingById,
    fetchListingRatingStats,
    fetchListingReviews,
    fetchListingsBySeller,
    hasUserPurchasedListing,
} from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import type { Listing, Review } from '@/lib/types';

const MARKET_HERO_GRADIENT_COLORS = [ui.marketHeroFrom, ui.marketHeroTo] as const;

const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;

function moreFromHeading(listing: Listing): string {
  const store = listing.seller?.store?.name?.trim();
  if (store) return `More from ${store}`;
  const name = listing.seller?.display_name?.trim();
  if (name) return `More from ${name}`;
  const u = listing.seller?.username?.trim();
  if (u) return `More from @${u}`;
  return 'More from this seller';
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

export default function ListingDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const heroHeight = winW * LISTING_DETAIL_HERO_HEIGHT_RATIO;

  const { showCartToast, toastElement } = useCartAddedToast({ variant: 'screen' });

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.value = e.contentOffset.y;
  });

  // Crossfade range: navbar transitions from "Munchly" to the listing title
  // between heroHeight*0.45 and heroHeight*0.75 (hero is mostly gone by then).
  const munchlyTitleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollY.value,
      [heroHeight * 0.45, heroHeight * 0.75],
      [1, 0],
      { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP },
    ),
  }));
  const listingTitleStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      scrollY.value,
      [heroHeight * 0.45, heroHeight * 0.75],
      [0, 1],
      { extrapolateLeft: Extrapolation.CLAMP, extrapolateRight: Extrapolation.CLAMP },
    ),
  }));

  const [listing, setListing] = useState<Listing | null>(null);
  const [relatedListings, setRelatedListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [ratingStats, setRatingStats] = useState<{ avg_rating: number | null; review_count: number } | null>(null);
  const [purchased, setPurchased] = useState(false);

  const loadReviews = useCallback(async () => {
    if (!id || !isSupabaseConfigured) return;
    try {
      const [revs, stats] = await Promise.all([
        fetchListingReviews(id),
        fetchListingRatingStats(id),
      ]);
      setReviews(revs);
      setRatingStats(stats);
    } catch {
      setReviews([]);
      setRatingStats(null);
    }
  }, [id]);

  useEffect(() => {
    if (!id || !user?.id || !isSupabaseConfigured) {
      setPurchased(false);
      return;
    }
    let cancelled = false;
    void hasUserPurchasedListing(user.id, id).then((v) => {
      if (!cancelled) setPurchased(v);
    }).catch(() => {
      if (!cancelled) setPurchased(false);
    });
    return () => { cancelled = true; };
  }, [id, user?.id]);

  useEffect(() => {
    void loadReviews();
  }, [loadReviews]);

  const load = useCallback(async () => {
    if (!id || !isSupabaseConfigured) {
      setListing(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const row = await fetchListingById(id);
      setListing(row);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
      setListing(null);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!listing?.seller_id || !isSupabaseConfigured) {
      setRelatedListings([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const rows = await fetchListingsBySeller(listing.seller_id, {
          excludeListingId: listing.id,
          limit: 4,
        });
        if (!cancelled) setRelatedListings(rows);
      } catch {
        if (!cancelled) setRelatedListings([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [listing?.id, listing?.seller_id]);

  const onBackFallback = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/(marketplace)' as const);
  }, [router]);

  if (loading) {
    return (
      <Screen variant="market" bg={ui.marketLightBg} safeAreaEdges={['bottom']}>
        <View style={styles.pageRoot}>
          <LinearGradient
            colors={MARKET_HERO_GRADIENT_COLORS}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={[
              styles.heroBand,
              {
                paddingTop: insets.top + 6,
                paddingLeft: Math.max(insets.left, 8),
                paddingRight: Math.max(insets.right, 8),
              },
            ]}>
            <View style={styles.topNav}>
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
              <View style={[styles.topNavBrandWrap, { zIndex: 1 }]}>
                <Image
                  source={require('@/assets/images/munchly-mark.png')}
                  style={styles.topNavBrandMark}
                  contentFit="contain"
                  accessibilityLabel="Munchly"
                />
              </View>
              <View style={[styles.topNavActions, { zIndex: 1 }]}>
              <BackButtonChrome style={styles.glassActionButton}>
                <CartIconButton
                  onPress={() => router.push('/cart')}
                  color="#000000"
                />
              </BackButtonChrome>
              <BackButtonChrome style={styles.glassActionButton}>
                <Pressable
                  onPress={() => router.push('/order-progress')}
                  accessibilityRole="button"
                  accessibilityLabel="Order progress"
                  hitSlop={12}
                  style={styles.backHit}>
                  <Ionicons name="receipt-outline" size={22} color="#000000" />
                </Pressable>
              </BackButtonChrome>
            </View>
            </View>
          </LinearGradient>
          <View style={styles.pageWrap}>
            <ListingDetailSkeleton />
          </View>
        </View>
      </Screen>
    );
  }

  if (!listing) {
    return (
      <Screen variant="market" bg={ui.marketLightBg} safeAreaEdges={['bottom']}>
        <View style={styles.pageRoot}>
          <LinearGradient
            colors={MARKET_HERO_GRADIENT_COLORS}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={[
              styles.heroBand,
              {
                paddingTop: insets.top + 6,
                paddingLeft: Math.max(insets.left, 8),
                paddingRight: Math.max(insets.right, 8),
              },
            ]}>
            <View style={styles.topNav}>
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
              <View style={[styles.topNavBrandWrap, { zIndex: 1 }]}>
                <Image
                  source={require('@/assets/images/munchly-mark.png')}
                  style={styles.topNavBrandMark}
                  contentFit="contain"
                  accessibilityLabel="Munchly"
                />
              </View>
              <View style={[styles.topNavActions, { zIndex: 1 }]}>
              <BackButtonChrome style={styles.glassActionButton}>
                <CartIconButton
                  onPress={() => router.push('/cart')}
                  color="#000000"
                />
              </BackButtonChrome>
              <BackButtonChrome style={styles.glassActionButton}>
                <Pressable
                  onPress={() => router.push('/order-progress')}
                  accessibilityRole="button"
                  accessibilityLabel="Order progress"
                  hitSlop={12}
                  style={styles.backHit}>
                  <Ionicons name="receipt-outline" size={22} color="#000000" />
                </Pressable>
              </BackButtonChrome>
            </View>
            </View>
          </LinearGradient>
          <View style={styles.pageWrap}>
            <View style={[styles.centered, { paddingHorizontal: 24 }]}>
              <Text style={styles.errorText}>{error ?? 'Listing not found.'}</Text>
              <Pressable onPress={onBackFallback} accessibilityRole="button">
                <Text style={styles.errorLink}>Go back</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Screen>
    );
  }

  const relatedCellW = (winW - 24 * 2 - 24) / 2;

  return (
    <Screen variant="market" bg={ui.marketLightBg} safeAreaEdges={['bottom']}>
      <View style={styles.pageRoot}>
        <LinearGradient
          colors={MARKET_HERO_GRADIENT_COLORS}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={[
            styles.heroBand,
            {
              paddingTop: insets.top + 6,
              paddingLeft: Math.max(insets.left, 8),
              paddingRight: Math.max(insets.right, 8),
            },
          ]}>
          <View style={styles.topNav}>
            <View style={[styles.topNavSide, { zIndex: 1 }]}>
              <BackButtonChrome style={styles.glassBackButton}>
                <Pressable
                  onPress={onBackFallback}
                  accessibilityRole="button"
                  accessibilityLabel="Back to Marketplace"
                  hitSlop={12}
                  style={styles.backHit}>
                  <Ionicons name="chevron-back" size={26} color={ui.listingAccent} />
                </Pressable>
              </BackButtonChrome>
            </View>
            <View style={[styles.topNavTitleWrap, { zIndex: 1 }]}>
              <Animated.View
                style={[styles.topNavTitleStacked, styles.topNavMunchlyMarkWrap, munchlyTitleStyle]}
                pointerEvents="none">
                <Image
                  source={require('@/assets/images/munchly-mark.png')}
                  style={styles.topNavBrandMark}
                  contentFit="contain"
                  accessibilityLabel="Munchly"
                />
              </Animated.View>
              <Animated.Text
                style={[styles.topNavTitleStacked, styles.topNavListingTitle, listingTitleStyle]}
                numberOfLines={1}>
                {listing.title}
              </Animated.Text>
            </View>
            <View style={[styles.topNavActions, { zIndex: 1 }]}>
              <BackButtonChrome style={styles.glassActionButton}>
                <CartIconButton
                  onPress={() => router.push('/cart')}
                  color="#000000"
                />
              </BackButtonChrome>
              <BackButtonChrome style={styles.glassActionButton}>
                <Pressable
                  onPress={() => router.push('/order-progress')}
                  accessibilityRole="button"
                  accessibilityLabel="Order progress"
                  hitSlop={12}
                  style={styles.backHit}>
                  <Ionicons name="receipt-outline" size={22} color="#000000" />
                </Pressable>
              </BackButtonChrome>
            </View>
          </View>
        </LinearGradient>

        <View style={styles.pageWrap}>
          <Animated.ScrollView
            style={styles.scroll}
            contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 32) }}
            showsVerticalScrollIndicator={false}
            bounces
            scrollEventThrottle={16}
            onScroll={onScroll}>
            <ListingDetailContent
              listing={listing}
              variant="screen"
              heroHeight={heroHeight}
              onAddedToCart={showCartToast}
              reviews={reviews}
              ratingStats={ratingStats}
              hasPurchased={purchased}
              onReviewChanged={loadReviews}
              scrollY={scrollY}
            />

            {relatedListings.length > 0 ? (
              <View style={styles.relatedSection}>
                <View style={styles.relatedHeadingWrap}>
                  <Text style={styles.relatedHeading}>{moreFromHeading(listing)}</Text>
                </View>
                <View style={styles.relatedGrid}>
                  {relatedListings.map((item) => (
                    <Pressable
                      key={item.id}
                      accessibilityRole="button"
                      accessibilityLabel={`Open ${item.title}`}
                      onPress={() => router.push({ pathname: '/listing/[id]', params: { id: item.id } })}
                      style={{ width: relatedCellW }}>
                      <View style={styles.relatedImageWrap}>
                        <Image
                          source={{ uri: item.image_url }}
                          style={StyleSheet.absoluteFillObject}
                          contentFit="cover"
                        />
                      </View>
                      <Text style={styles.relatedItemTitle} numberOfLines={2}>
                        {item.title}
                      </Text>
                      <Text style={styles.relatedItemPrice}>{formatListingPrice(item.price_cents)}</Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            {user?.id && listing.seller_id !== user.id ? (
              <View style={styles.reportSection}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Report this listing"
                  onPress={() =>
                    router.push({
                      pathname: '/report',
                      params: { target_type: 'listing', target_id: listing.id },
                    })
                  }
                  style={({ pressed }) => [styles.reportLink, pressed && { opacity: 0.7 }]}>
                  <Ionicons name="flag-outline" size={14} color={ui.textMuted} />
                  <Text style={styles.reportLinkText}>Report this listing</Text>
                </Pressable>
              </View>
            ) : null}
          </Animated.ScrollView>
          {toastElement}
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pageRoot: {
    flex: 1,
    backgroundColor: ui.marketLightBg,
  },
  heroBand: {
    paddingBottom: 8,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    zIndex: 1,
  },
  pageWrap: {
    flex: 1,
    backgroundColor: ui.marketLightBg,
  },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'transparent',
    paddingVertical: 4,
    gap: 4,
    minHeight: 44,
  },
  topNavSide: {
    width: GLASS_BACK_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topNavActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
  },
  glassActionButton: {
    width: GLASS_BACK_SIZE,
    height: GLASS_BACK_SIZE,
    borderRadius: GLASS_BACK_RADIUS,
    // No overflow:hidden — the cart's count badge extends past the circular
    // glass edge and we don't want it clipped. The GlassView still renders
    // its blur with its own internal circular clip.
    justifyContent: 'center',
    alignItems: 'center',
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
  topNavTitleWrap: {
    flex: 1,
    minWidth: 0,
    height: 48,
    justifyContent: 'center',
  },
  topNavTitleStacked: {
    position: 'absolute',
    left: 0,
    right: 0,
    textAlign: 'center',
  },
  topNavMunchlyTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: ui.listingTitle,
  },
  topNavBrandWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingLeft: 24,
  },
  topNavBrandMark: {
    width: 44,
    height: 44,
  },
  topNavMunchlyMarkWrap: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingLeft: 24,
  },
  topNavListingTitle: {
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.1,
    color: ui.listingTitle,
  },
  scroll: {
    flex: 1,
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
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  errorText: {
    marginTop: 24,
    fontSize: 16,
    color: ui.textMuted,
    textAlign: 'center',
  },
  errorLink: {
    marginTop: 16,
    fontSize: 16,
    fontWeight: '600',
    color: ui.listingAccent,
  },
  relatedSection: {
    paddingTop: 16,
    paddingHorizontal: 24,
    paddingBottom: 8,
    gap: 32,
  },
  relatedHeadingWrap: {
    paddingHorizontal: 8,
  },
  relatedHeading: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
    letterSpacing: -0.6,
    color: ui.listingTitle,
  },
  relatedGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 24,
  },
  relatedImageWrap: {
    width: '100%',
    height: 159,
    borderRadius: 12,
    backgroundColor: ui.listingHeroBg,
    overflow: 'hidden',
  },
  relatedItemTitle: {
    marginTop: 12,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    color: ui.listingTitle,
  },
  relatedItemPrice: {
    marginTop: 4,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    color: ui.listingPrice,
  },
  reportSection: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 24,
  },
  reportLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  reportLinkText: {
    fontSize: 13,
    fontWeight: '600',
    color: ui.textMuted,
  },
});
