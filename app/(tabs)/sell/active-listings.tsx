import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    FlatList,
    Platform,
    Pressable,
    RefreshControl,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton, Screen } from '@/components/ui';
import { ui } from '@/components/ui/theme';
import { tabScrollContentPaddingBottom } from '@/constants/Navigation';
import { useAuth } from '@/contexts/AuthContext';
import { deactivateListing, fetchAllListingRatingStats, fetchMyActiveListings } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import type { Listing } from '@/lib/types';

const MARKET_HERO = [ui.marketHeroFrom, ui.marketHeroTo] as const;
const LIST_MAX_WIDTH = 672;

function formatPrice(cents: number) {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

export default function ActiveListingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const fetchListings = useCallback(
    async (opts?: { showFullScreenLoader?: boolean }) => {
      if (!user?.id || !isSupabaseConfigured) {
        setListings([]);
        if (opts?.showFullScreenLoader !== false) setLoading(false);
        return;
      }
      if (opts?.showFullScreenLoader !== false) setLoading(true);
      try {
        const [rows, ratingMap] = await Promise.all([
          fetchMyActiveListings(user.id),
          fetchAllListingRatingStats(),
        ]);
        const merged = rows.map((l) => {
          const stats = ratingMap.get(l.id);
          if (stats) return { ...l, avg_rating: stats.avg_rating, review_count: stats.review_count };
          return l;
        });
        setListings(merged);
      } catch {
        setListings([]);
      } finally {
        if (opts?.showFullScreenLoader !== false) setLoading(false);
      }
    },
    [user?.id]
  );

  const load = useCallback(() => fetchListings({ showFullScreenLoader: true }), [fetchListings]);

  const onRefresh = useCallback(async () => {
    if (!user?.id || !isSupabaseConfigured) return;
    setRefreshing(true);
    try {
      const [rows, ratingMap] = await Promise.all([
        fetchMyActiveListings(user.id),
        fetchAllListingRatingStats(),
      ]);
      const merged = rows.map((l) => {
        const stats = ratingMap.get(l.id);
        if (stats) return { ...l, avg_rating: stats.avg_rating, review_count: stats.review_count };
        return l;
      });
      setListings(merged);
    } catch {
      setListings([]);
    } finally {
      setRefreshing(false);
    }
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const onBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/sell' as const);
  }, [router]);

  const confirmRemove = (listing: Listing) => {
    Alert.alert(
      'Remove listing?',
      'This will take it off the marketplace. You can publish a new one anytime.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await deactivateListing(listing.id);
              void fetchListings({ showFullScreenLoader: false });
            } catch (e) {
              Alert.alert('Could not remove', e instanceof Error ? e.message : 'Try again.');
            }
          },
        },
      ]
    );
  };

  const heroSubtitle = useMemo(() => {
    if (loading) return 'Loading…';
    const n = listings.length;
    if (n === 0) return 'Nothing live yet — create a listing from Sell.';
    return `${n} ${n === 1 ? 'dish' : 'dishes'} on the marketplace`;
  }, [loading, listings.length]);

  const bottomPad = tabScrollContentPaddingBottom(insets);

  return (
    <Screen variant="market" safeAreaEdges={['bottom']}>
      <View style={styles.pageRoot}>
        <LinearGradient
          colors={MARKET_HERO}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={[styles.heroBand, { paddingTop: insets.top + 8 }]}>
          <View style={styles.topNav}>
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={12}
              style={({ pressed }) => [styles.backFab, pressed && styles.backFabPressed]}>
              <Ionicons name="chevron-back" size={24} color={ui.listingAccent} />
            </Pressable>
            <View style={styles.topNavCenter}>
              <Text style={styles.heroTitle} numberOfLines={1}>
                Active listings
              </Text>
            </View>
            <View style={styles.topNavSide} />
          </View>
          <Text style={styles.heroSubtitle} numberOfLines={2}>
            {heroSubtitle}
          </Text>
        </LinearGradient>

        <View style={styles.mainColumn}>
          {loading ? (
            <View style={styles.loadingBody} accessibilityLabel="Loading listings">
              <ActivityIndicator size="large" color={ui.accent} />
              <Text style={styles.loadingHint}>Loading your listings…</Text>
            </View>
          ) : (
            <FlatList
              data={listings}
              keyExtractor={(item) => item.id}
              contentContainerStyle={[
                styles.listContent,
                { paddingBottom: bottomPad },
                listings.length === 0 && styles.listContentEmpty,
              ]}
              showsVerticalScrollIndicator={false}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={() => void onRefresh()}
                  tintColor={ui.accent}
                  colors={[ui.accent]}
                />
              }
              ListHeaderComponent={
                listings.length > 0 ? (
                  <View style={styles.listHeader}>
                    <Text style={styles.sectionKicker}>Your dishes</Text>
                    <Text style={styles.sectionHint}>Tap a row to preview how buyers see it.</Text>
                  </View>
                ) : null
              }
              ListEmptyComponent={
                <View style={styles.empty}>
                  <View style={styles.emptyIconWrap}>
                    <Ionicons name="images-outline" size={40} color={ui.listingAccent} />
                  </View>
                  <Text style={styles.emptyTitle}>No active listings</Text>
                  <Text style={styles.emptyBody}>
                    Publish a dish from the Sell tab — it will show up here while it is live.
                  </Text>
                  <PrimaryButton onPress={() => router.replace('/(tabs)/sell' as const)}>
                    Go to Sell
                  </PrimaryButton>
                </View>
              }
              renderItem={({ item }) => (
                <View style={styles.card}>
                  <Pressable
                    style={({ pressed }) => [styles.cardTopRow, pressed && styles.cardPreviewPressed]}
                    onPress={() =>
                      router.push(`/(tabs)/(marketplace)/listing/${item.id}` as const)
                    }
                    accessibilityRole="button"
                    accessibilityLabel={`${item.title}, ${formatPrice(item.price_cents)}. Preview listing`}>
                    <Image source={{ uri: item.image_url }} style={styles.thumb} contentFit="cover" />
                    <View style={styles.cardBody}>
                      {item.category ? (
                        <View style={styles.categoryPill}>
                          <Text style={styles.categoryPillText} numberOfLines={1}>
                            {item.category}
                          </Text>
                        </View>
                      ) : null}
                      <Text style={styles.cardTitle} numberOfLines={2}>
                        {item.title}
                      </Text>
                      <View style={styles.cardPriceRow}>
                        <Text style={styles.cardPrice}>{formatPrice(item.price_cents)}</Text>
                        {item.avg_rating != null && item.review_count != null && item.review_count > 0 ? (
                          <View style={styles.ratingInline}>
                            <Ionicons name="star" size={13} color={ui.marketCardStar} />
                            <Text style={styles.ratingInlineText}>
                              {item.avg_rating.toFixed(1)} ({item.review_count})
                            </Text>
                          </View>
                        ) : null}
                      </View>
                    </View>
                    <Ionicons
                      name="chevron-forward"
                      size={18}
                      color="rgba(32, 26, 24, 0.22)"
                      style={styles.cardChevron}
                    />
                  </Pressable>
                  <View style={styles.cardActions}>
                    <Pressable
                      onPress={() => router.push(`/sell/edit-listing/${item.id}`)}
                      style={({ pressed }) => [styles.actionChip, pressed && styles.actionChipPressed]}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${item.title}`}>
                      <Ionicons name="create-outline" size={18} color={ui.listingAccent} />
                      <Text style={styles.actionChipText}>Edit</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => confirmRemove(item)}
                      style={({ pressed }) => [styles.actionChipDanger, pressed && styles.actionChipPressed]}
                      accessibilityRole="button"
                      accessibilityLabel={`Remove ${item.title}`}>
                      <Ionicons name="trash-outline" size={18} color={ui.danger} />
                      <Text style={styles.actionChipDangerText}>Remove</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            />
          )}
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
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backFab: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    justifyContent: 'center',
    alignItems: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.06,
        shadowRadius: 2,
      },
      android: { elevation: 1 },
      default: {},
    }),
  },
  backFabPressed: {
    opacity: 0.88,
  },
  topNavCenter: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
  },
  topNavSide: {
    width: 44,
  },
  heroTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
    color: ui.listingTitle,
  },
  heroSubtitle: {
    marginTop: 10,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '500',
    color: ui.listingBody,
    opacity: 0.92,
    maxWidth: LIST_MAX_WIDTH,
    alignSelf: 'center',
  },
  mainColumn: {
    flex: 1,
    backgroundColor: ui.marketLightBg,
  },
  loadingBody: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 220,
    gap: 14,
  },
  loadingHint: {
    fontSize: 14,
    fontWeight: '600',
    color: ui.marketCardMuted,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingTop: 18,
    maxWidth: LIST_MAX_WIDTH,
    width: '100%',
    alignSelf: 'center',
    flexGrow: 1,
  },
  listContentEmpty: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  listHeader: {
    marginBottom: 14,
    gap: 4,
  },
  sectionKicker: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: ui.marketCardMuted,
    textTransform: 'uppercase',
  },
  sectionHint: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: ui.marketCardMuted,
    opacity: 0.9,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(32, 26, 24, 0.07)',
    marginBottom: 14,
    padding: 14,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
      },
      android: { elevation: 2 },
      default: {},
    }),
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  cardPreviewPressed: {
    opacity: 0.92,
  },
  thumb: {
    width: 100,
    height: 100,
    borderRadius: 14,
    backgroundColor: ui.surface2,
  },
  cardBody: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    gap: 4,
    paddingRight: 4,
  },
  categoryPill: {
    alignSelf: 'flex-start',
    maxWidth: '100%',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: ui.listingCategoryPillBg,
  },
  categoryPillText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
    color: ui.listingCategoryPillText,
    textTransform: 'uppercase',
  },
  cardTitle: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
    color: ui.marketCardTitle,
  },
  cardPriceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 2,
  },
  cardPrice: {
    fontSize: 16,
    fontWeight: '800',
    color: ui.marketCardPrice,
  },
  ratingInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  ratingInlineText: {
    fontSize: 13,
    fontWeight: '700',
    color: ui.marketCardTitle,
  },
  cardActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    paddingStart: 114,
  },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: ui.surface,
    borderWidth: 1,
    borderColor: ui.border,
  },
  actionChipDanger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(220, 38, 38, 0.08)',
  },
  actionChipPressed: {
    opacity: 0.88,
  },
  actionChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: ui.listingAccent,
  },
  actionChipDangerText: {
    fontSize: 13,
    fontWeight: '700',
    color: ui.danger,
  },
  cardChevron: {
    alignSelf: 'center',
  },
  empty: {
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 32,
    gap: 12,
    maxWidth: 360,
    alignSelf: 'center',
  },
  emptyIconWrap: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: ui.accentMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
    color: ui.marketCardTitle,
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '500',
    color: ui.marketCardMuted,
    textAlign: 'center',
    marginBottom: 8,
  },
});
