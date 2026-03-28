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
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui/Screen';
import { ui } from '@/components/ui/theme';
import { fetchListingById, fetchListingsBySeller } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import type { Listing } from '@/lib/types';

/** Design: hero height / screen width */
const HERO_HEIGHT_RATIO = 487.5 / 390;

/** Same vertical gradient as the marketplace homepage hero (`LinearGradient` band). */
const MARKET_HERO_GRADIENT_COLORS = [ui.marketHeroFrom, ui.marketHeroTo] as const;

const ADD_TO_CART = '#F26B38';

function formatPrice(cents: number) {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

function sellerDisplayName(listing: Listing): string {
  if (listing.seller?.display_name?.trim()) return listing.seller.display_name;
  if (listing.seller?.username?.trim()) return `@${listing.seller.username}`;
  return 'Home cook';
}

function sellerSubtitle(listing: Listing): string {
  if (listing.seller?.username?.trim()) return `@${listing.seller.username}`;
  return 'Local seller';
}

function sellerInitial(listing: Listing): string {
  const u = listing.seller?.username?.trim();
  if (u) return u.slice(0, 1).toUpperCase();
  const n = listing.seller?.display_name?.trim();
  if (n) return n.slice(0, 1).toUpperCase();
  return '?';
}

/** Section title: "More from {seller}" per Figma. */
function moreFromHeading(listing: Listing): string {
  const name = listing.seller?.display_name?.trim();
  if (name) return `More from ${name}`;
  const u = listing.seller?.username?.trim();
  if (u) return `More from @${u}`;
  return 'More from this seller';
}

const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;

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
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const heroHeight = winW * HERO_HEIGHT_RATIO;

  const [listing, setListing] = useState<Listing | null>(null);
  const [relatedListings, setRelatedListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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
      <Screen variant="market" safeAreaEdges={['bottom']}>
        <LinearGradient
          colors={MARKET_HERO_GRADIENT_COLORS}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={[styles.gradientFill, { paddingTop: insets.top }]}>
          <View style={styles.centered}>
            <ActivityIndicator size="large" color={ui.listingAccent} />
          </View>
        </LinearGradient>
      </Screen>
    );
  }

  if (!listing) {
    return (
      <Screen variant="market" safeAreaEdges={['bottom']}>
        <LinearGradient
          colors={MARKET_HERO_GRADIENT_COLORS}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={[styles.gradientFill, { paddingTop: insets.top }]}>
          <View style={[styles.centered, { paddingHorizontal: 24 }]}>
            <Text style={styles.errorText}>{error ?? 'Listing not found.'}</Text>
            <Pressable onPress={onBackFallback} accessibilityRole="button">
              <Text style={styles.errorLink}>Go back</Text>
            </Pressable>
          </View>
        </LinearGradient>
      </Screen>
    );
  }

  const relatedCellW = (winW - 24 * 2 - 24) / 2;

  return (
    <Screen variant="market" safeAreaEdges={['bottom']}>
      <LinearGradient
        colors={MARKET_HERO_GRADIENT_COLORS}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={[styles.gradientFill, { paddingTop: insets.top }]}>
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          bounces>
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
                  accessibilityLabel="Back to Marketplace"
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
              ]}>
              Hearth
            </Text>
            <View style={[styles.topNavSide, { zIndex: 1 }]} />
          </View>

          <View style={[styles.heroWrap, { height: heroHeight, backgroundColor: ui.listingHeroBg }]}>
            <Image source={{ uri: listing.image_url }} style={StyleSheet.absoluteFillObject} contentFit="cover" />
          </View>

          <View style={styles.panel}>
            <View style={styles.panelTopRow}>
              <View style={styles.categoryPill}>
                <Text style={styles.categoryPillText}>LOCAL PICKUP</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Save listing"
                style={styles.heartBtn}
                hitSlop={8}>
                <Ionicons name="heart-outline" size={20} color={ui.listingAccent} />
              </Pressable>
            </View>

            <Text style={styles.bodyTitle}>{listing.title}</Text>

            <View style={styles.ratingRow}>
              <View style={styles.ratingBadge}>
                <Text style={styles.ratingBadgeText}>5.0</Text>
              </View>
              <View style={styles.starsRow}>
                {[0, 1, 2, 3, 4].map((i) => (
                  <Ionicons key={i} name="star" size={14} color={ui.listingStar} style={{ opacity: 0.4 }} />
                ))}
              </View>
              <Text style={styles.reviewHint}>Reviews coming soon</Text>
            </View>

            <Text style={styles.price}>{formatPrice(listing.price_cents)}</Text>

            <Pressable
              style={styles.addToCartBtn}
              accessibilityRole="button"
              accessibilityLabel="Add to cart"
              onPress={() =>
                router.push({ pathname: '/cart', params: { listingId: listing.id } })
              }>
              <Ionicons name="cart-outline" size={20} color="#FFFFFF" />
              <Text style={styles.addToCartText}>Add to cart</Text>
            </Pressable>

            <View style={styles.sellerCard}>
              {listing.seller?.avatar_url ? (
                <Image
                  source={{ uri: listing.seller.avatar_url }}
                  style={styles.sellerAvatar}
                  contentFit="cover"
                />
              ) : (
                <View style={[styles.sellerAvatar, styles.sellerAvatarPlaceholder]}>
                  <Text style={styles.sellerAvatarInitial}>{sellerInitial(listing)}</Text>
                </View>
              )}
              <View style={styles.sellerTextCol}>
                <Text style={styles.sellerName}>{sellerDisplayName(listing)}</Text>
                <Text style={styles.sellerSub}>{sellerSubtitle(listing)}</Text>
              </View>
            </View>

            {listing.description ? (
              <Text style={styles.description}>{listing.description}</Text>
            ) : (
              <Text style={styles.descriptionMuted}>No description provided.</Text>
            )}

            <View style={styles.divider} />

            <View style={styles.metaRow}>
              <View style={styles.metaItem}>
                <Ionicons name="location-outline" size={14} color={ui.listingAccent} />
                <Text style={styles.metaText}>Pickup in your area</Text>
              </View>
              <View style={styles.metaItem}>
                <Ionicons name="time-outline" size={14} color={ui.listingAccent} />
                <Text style={styles.metaText}>Made fresh to order</Text>
              </View>
            </View>
          </View>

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
                    <Text style={styles.relatedItemPrice}>{formatPrice(item.price_cents)}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>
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
  scroll: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  scrollContent: {
    paddingBottom: 32,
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
  heroWrap: {
    width: '100%',
    position: 'relative',
  },
  panel: {
    paddingHorizontal: 24,
    paddingTop: 32,
    paddingBottom: 8,
    backgroundColor: 'transparent',
  },
  panelTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  categoryPill: {
    backgroundColor: ui.listingCategoryPillBg,
    paddingVertical: 4,
    paddingHorizontal: 12,
    borderRadius: 9999,
    alignSelf: 'flex-start',
  },
  categoryPillText: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.55,
    textTransform: 'uppercase',
    color: ui.listingCategoryPillText,
  },
  bodyTitle: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '800',
    color: ui.listingTitle,
    marginBottom: 12,
  },
  heartBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 24,
  },
  ratingBadge: {
    backgroundColor: ui.listingAccent,
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 4,
  },
  ratingBadgeText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    color: ui.listingAccentSoft,
  },
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  reviewHint: {
    fontSize: 14,
    lineHeight: 20,
    color: ui.listingBody,
  },
  price: {
    fontSize: 36,
    lineHeight: 40,
    fontWeight: '800',
    letterSpacing: -1.8,
    color: ui.listingAccent,
    marginBottom: 16,
  },
  addToCartBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: ADD_TO_CART,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 20,
    marginBottom: 32,
  },
  addToCartText: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  sellerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 16,
    backgroundColor: ui.listingSellerCardBg,
    borderRadius: 12,
    marginBottom: 32,
  },
  sellerAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: ui.surface2,
  },
  sellerAvatarPlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: ui.border,
  },
  sellerAvatarInitial: {
    fontSize: 18,
    fontWeight: '700',
    color: ui.listingBody,
  },
  sellerTextCol: {
    flex: 1,
    minWidth: 0,
  },
  sellerName: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    color: ui.listingTitle,
  },
  sellerSub: {
    fontSize: 12,
    lineHeight: 16,
    color: ui.listingBody,
    marginTop: 2,
  },
  description: {
    fontSize: 14,
    lineHeight: 23,
    color: ui.listingBody,
    marginBottom: 16,
  },
  descriptionMuted: {
    fontSize: 14,
    lineHeight: 23,
    color: ui.textMuted,
    fontStyle: 'italic',
    marginBottom: 16,
  },
  divider: {
    borderTopWidth: 1,
    borderTopColor: ui.listingDivider,
    paddingTop: 17,
    marginBottom: 0,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 16,
    flexWrap: 'wrap',
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: '42%',
  },
  metaText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: ui.listingBody,
    flex: 1,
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
    color: ui.listingAccent,
  },
});
