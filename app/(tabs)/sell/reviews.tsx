import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RatingStarsDisplay } from '@/components/RatingStars';
import { Screen } from '@/components/ui';
import { ui } from '@/components/ui/theme';
import { tabScrollContentPaddingBottom } from '@/constants/Navigation';
import { useAuth } from '@/contexts/AuthContext';
import {
  fetchMyStore,
  fetchSellerListingReviews,
  fetchStoreReviews,
} from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import type { Review, StoreReview } from '@/lib/types';

type Tab = 'store' | 'listings';
type ListingReviewRow = Review & { listing: { id: string; title: string; image_url: string } | null };

const LIST_MAX_WIDTH = 672;
const MARKET_HERO = [ui.marketHeroFrom, ui.marketHeroTo] as const;

function formatDate(iso: string) {
  return new Date(iso).toLocaleDateString('en-SG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export default function SellerReviewsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();

  const [tab, setTab] = useState<Tab>('store');
  const [storeReviews, setStoreReviews] = useState<StoreReview[]>([]);
  const [listingReviews, setListingReviews] = useState<ListingReviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(
    async (opts?: { silent?: boolean }) => {
      if (!user?.id || !isSupabaseConfigured) {
        setStoreReviews([]);
        setListingReviews([]);
        if (!opts?.silent) setLoading(false);
        return;
      }
      if (!opts?.silent) setLoading(true);
      try {
        const myStore = await fetchMyStore(user.id);
        const [storeRows, listingRows] = await Promise.all([
          myStore ? fetchStoreReviews(myStore.id) : Promise.resolve([] as StoreReview[]),
          fetchSellerListingReviews(user.id),
        ]);
        setStoreReviews(storeRows);
        setListingReviews(listingRows);
      } catch {
        setStoreReviews([]);
        setListingReviews([]);
      } finally {
        if (!opts?.silent) setLoading(false);
      }
    },
    [user?.id]
  );

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load({ silent: true });
    setRefreshing(false);
  }, [load]);

  const onBack = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/sell/seller-dashboard' as const);
  }, [router]);

  const heroSubtitle = useMemo(() => {
    if (loading) return 'Loading…';
    const total = storeReviews.length + listingReviews.length;
    if (total === 0) return 'No reviews yet — they’ll appear here as buyers leave them.';
    return `${total} review${total === 1 ? '' : 's'} across your store and listings.`;
  }, [loading, storeReviews.length, listingReviews.length]);

  const bottomPad = tabScrollContentPaddingBottom(insets);

  const renderEmpty = () => (
    <View style={styles.empty}>
      <View style={styles.emptyIconWrap}>
        <Ionicons name="chatbubbles-outline" size={36} color={ui.listingAccent} />
      </View>
      <Text style={styles.emptyTitle}>
        {tab === 'store' ? 'No store reviews yet' : 'No listing reviews yet'}
      </Text>
      <Text style={styles.emptyBody}>
        {tab === 'store'
          ? 'Buyers can leave a review on your store page after they place an order.'
          : 'Reviews from buyers will show up here, organised by listing.'}
      </Text>
    </View>
  );

  const refreshCtl = (
    <RefreshControl
      refreshing={refreshing}
      onRefresh={() => void onRefresh()}
      tintColor={ui.accent}
      colors={[ui.accent]}
    />
  );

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
                Reviews
              </Text>
            </View>
            <View style={styles.topNavSide} />
          </View>
          <Text style={styles.heroSubtitle} numberOfLines={2}>
            {heroSubtitle}
          </Text>
        </LinearGradient>

        <View style={styles.mainColumn}>
          <View style={styles.tabsRow}>
            <Pressable
              onPress={() => setTab('store')}
              accessibilityRole="button"
              accessibilityLabel={`Store reviews, ${storeReviews.length} total`}
              style={({ pressed }) => [
                styles.tab,
                tab === 'store' && styles.tabActive,
                pressed && { opacity: 0.88 },
              ]}>
              <Text style={[styles.tabText, tab === 'store' && styles.tabTextActive]}>
                Store
              </Text>
              <View style={[styles.tabCount, tab === 'store' && styles.tabCountActive]}>
                <Text style={[styles.tabCountText, tab === 'store' && styles.tabCountTextActive]}>
                  {storeReviews.length}
                </Text>
              </View>
            </Pressable>
            <Pressable
              onPress={() => setTab('listings')}
              accessibilityRole="button"
              accessibilityLabel={`Listing reviews, ${listingReviews.length} total`}
              style={({ pressed }) => [
                styles.tab,
                tab === 'listings' && styles.tabActive,
                pressed && { opacity: 0.88 },
              ]}>
              <Text style={[styles.tabText, tab === 'listings' && styles.tabTextActive]}>
                Listings
              </Text>
              <View style={[styles.tabCount, tab === 'listings' && styles.tabCountActive]}>
                <Text style={[styles.tabCountText, tab === 'listings' && styles.tabCountTextActive]}>
                  {listingReviews.length}
                </Text>
              </View>
            </Pressable>
          </View>

          {loading ? (
            <View style={styles.loadingBody} accessibilityLabel="Loading reviews">
              <ActivityIndicator size="large" color={ui.accent} />
              <Text style={styles.loadingHint}>Loading reviews…</Text>
            </View>
          ) : tab === 'store' ? (
            <FlatList<StoreReview>
              data={storeReviews}
              keyExtractor={(item) => item.id}
              contentContainerStyle={[
                styles.listContent,
                { paddingBottom: bottomPad },
                storeReviews.length === 0 && styles.listContentEmpty,
              ]}
              showsVerticalScrollIndicator={false}
              refreshControl={refreshCtl}
              ListEmptyComponent={renderEmpty}
              renderItem={({ item }) => <ReviewCard review={item} listing={null} />}
            />
          ) : (
            <FlatList<ListingReviewRow>
              data={listingReviews}
              keyExtractor={(item) => item.id}
              contentContainerStyle={[
                styles.listContent,
                { paddingBottom: bottomPad },
                listingReviews.length === 0 && styles.listContentEmpty,
              ]}
              showsVerticalScrollIndicator={false}
              refreshControl={refreshCtl}
              ListEmptyComponent={renderEmpty}
              renderItem={({ item }) => (
                <ReviewCard
                  review={item}
                  listing={item.listing}
                  onListingPress={(id) =>
                    router.push(`/(tabs)/(marketplace)/listing/${id}` as const)
                  }
                />
              )}
            />
          )}
        </View>
      </View>
    </Screen>
  );
}

function ReviewCard({
  review,
  listing,
  onListingPress,
}: {
  review: Review | StoreReview;
  listing: { id: string; title: string; image_url: string } | null;
  onListingPress?: (id: string) => void;
}) {
  const reviewer = (review as Review).reviewer;
  return (
    <View style={styles.card}>
      {listing ? (
        <Pressable
          onPress={() => onListingPress?.(listing.id)}
          accessibilityRole={onListingPress ? 'button' : undefined}
          accessibilityLabel={`Review for ${listing.title}`}
          style={({ pressed }) => [styles.listingChip, pressed && { opacity: 0.86 }]}>
          <Image source={{ uri: listing.image_url }} style={styles.listingChipThumb} contentFit="cover" />
          <Text style={styles.listingChipText} numberOfLines={1}>
            {listing.title}
          </Text>
          {onListingPress ? (
            <Ionicons name="chevron-forward" size={14} color="rgba(32, 26, 24, 0.4)" />
          ) : null}
        </Pressable>
      ) : null}

      <View style={styles.cardHeader}>
        {reviewer?.avatar_url ? (
          <Image source={{ uri: reviewer.avatar_url }} style={styles.avatar} contentFit="cover" />
        ) : (
          <View style={[styles.avatar, styles.avatarPlaceholder]}>
            <Text style={styles.avatarInitial}>
              {(reviewer?.display_name?.[0] ?? '?').toUpperCase()}
            </Text>
          </View>
        )}
        <View style={styles.cardHeaderText}>
          <Text style={styles.reviewerName} numberOfLines={1}>
            {reviewer?.display_name?.trim() || 'Anonymous'}
          </Text>
          <View style={styles.cardStars}>
            <RatingStarsDisplay rating={review.rating} size={13} color={ui.marketCardStar} gap={3} />
            <Text style={styles.dateText}>{formatDate(review.created_at)}</Text>
          </View>
        </View>
      </View>

      {review.comment ? <Text style={styles.commentText}>{review.comment}</Text> : null}
    </View>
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
  tabsRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    paddingTop: 18,
    maxWidth: LIST_MAX_WIDTH,
    width: '100%',
    alignSelf: 'center',
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(32, 26, 24, 0.1)',
    backgroundColor: '#FFFFFF',
  },
  tabActive: {
    backgroundColor: ui.listingTitle,
    borderColor: ui.listingTitle,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '700',
    color: ui.marketCardMuted,
    letterSpacing: 0.2,
  },
  tabTextActive: {
    color: '#FFFFFF',
  },
  tabCount: {
    minWidth: 22,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 8,
    backgroundColor: 'rgba(32, 26, 24, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabCountActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  tabCountText: {
    fontSize: 11,
    fontWeight: '800',
    color: ui.marketCardMuted,
  },
  tabCountTextActive: {
    color: '#FFFFFF',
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
    paddingTop: 16,
    maxWidth: LIST_MAX_WIDTH,
    width: '100%',
    alignSelf: 'center',
    flexGrow: 1,
  },
  listContentEmpty: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  empty: {
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
  },
  emptyIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(32, 26, 24, 0.05)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: ui.marketCardTitle,
  },
  emptyBody: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: ui.marketCardMuted,
    textAlign: 'center',
    maxWidth: 320,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(32, 26, 24, 0.07)',
    padding: 14,
    marginBottom: 12,
    gap: 10,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
      android: { elevation: 1 },
      default: {},
    }),
  },
  listingChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
    paddingRight: 8,
    paddingLeft: 6,
    borderRadius: 10,
    backgroundColor: 'rgba(32, 26, 24, 0.04)',
    alignSelf: 'flex-start',
    maxWidth: '100%',
  },
  listingChipThumb: {
    width: 28,
    height: 28,
    borderRadius: 7,
    backgroundColor: ui.surface2,
  },
  listingChipText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: ui.marketCardTitle,
    letterSpacing: 0.1,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: ui.surface2,
  },
  avatarPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(32, 26, 24, 0.08)',
  },
  avatarInitial: {
    fontSize: 14,
    fontWeight: '800',
    color: ui.marketCardTitle,
  },
  cardHeaderText: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  reviewerName: {
    fontSize: 14,
    fontWeight: '800',
    color: ui.marketCardTitle,
  },
  cardStars: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dateText: {
    fontSize: 11,
    fontWeight: '600',
    color: ui.marketCardMuted,
  },
  commentText: {
    fontSize: 14,
    lineHeight: 20,
    color: ui.listingBody,
  },
});
