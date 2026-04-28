import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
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
import { toast } from '@/lib/toast';
import type { Listing } from '@/lib/types';

const LIST_MAX_WIDTH = 672;

const INK = '#1C1917';
const BODY = '#57534E';
const MUTED = '#8B8682';
const SURFACE = '#FFFFFF';
const PAGE_BG = '#FAF8F5';
const HAIRLINE = 'rgba(28, 25, 23, 0.08)';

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
              toast.success({ title: 'Removed', message: 'Your listing is off the marketplace.' });
              void fetchListings({ showFullScreenLoader: false });
            } catch (e) {
              toast.error({ title: 'Could not remove', message: e instanceof Error ? e.message : 'Try again.' });
            }
          },
        },
      ]
    );
  };

  const countLabel = useMemo(() => {
    if (loading) return '';
    const n = listings.length;
    if (n === 0) return '';
    return `${n} ${n === 1 ? 'dish' : 'dishes'} live`;
  }, [loading, listings.length]);

  const bottomPad = tabScrollContentPaddingBottom(insets);

  return (
    <Screen variant="market" safeAreaEdges={['bottom']}>
      <View style={styles.pageRoot}>
        <View style={[styles.header, { paddingTop: insets.top + 6 }]}>
          <View style={styles.headerRow}>
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={12}
              style={({ pressed }) => [styles.backBtn, pressed && styles.backBtnPressed]}>
              <Ionicons name="chevron-back" size={22} color={INK} />
            </Pressable>
            <Text style={styles.headerTitle} numberOfLines={1}>
              Active listings
            </Text>
            <View style={styles.headerSide} />
          </View>
          {countLabel ? <Text style={styles.headerCount}>{countLabel}</Text> : null}
        </View>

        <View style={styles.mainColumn}>
          {loading ? (
            <View style={styles.loadingBody} accessibilityLabel="Loading listings">
              <ActivityIndicator size="small" color={ui.accent} />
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
              ListEmptyComponent={
                <View style={styles.empty}>
                  <View style={styles.emptyIconWrap}>
                    <Ionicons name="restaurant-outline" size={28} color={ui.accent} />
                  </View>
                  <Text style={styles.emptyTitle}>No active listings</Text>
                  <Text style={styles.emptyBody}>
                    Publish a dish from the Sell tab — it will appear here while it’s live.
                  </Text>
                  <View style={styles.emptyCtaWrap}>
                    <PrimaryButton onPress={() => router.replace('/(tabs)/sell' as const)}>
                      Go to Sell
                    </PrimaryButton>
                  </View>
                </View>
              }
              renderItem={({ item }) => {
                const hasRating =
                  item.avg_rating != null && item.review_count != null && item.review_count > 0;
                return (
                  <View style={styles.card}>
                    <Pressable
                      style={({ pressed }) => [styles.cardTopRow, pressed && styles.pressed]}
                      onPress={() =>
                        router.push(`/(tabs)/(marketplace)/listing/${item.id}` as const)
                      }
                      accessibilityRole="button"
                      accessibilityLabel={`${item.title}, ${formatPrice(item.price_cents)}. Preview listing`}>
                      <Image source={{ uri: item.image_url }} style={styles.thumb} contentFit="cover" />
                      <View style={styles.cardBody}>
                        <Text style={styles.cardTitle} numberOfLines={2}>
                          {item.title}
                        </Text>
                        {item.category ? (
                          <Text style={styles.cardMeta} numberOfLines={1}>
                            {item.category}
                            {hasRating
                              ? `  ·  ★ ${item.avg_rating!.toFixed(1)} (${item.review_count})`
                              : ''}
                          </Text>
                        ) : hasRating ? (
                          <Text style={styles.cardMeta} numberOfLines={1}>
                            {`★ ${item.avg_rating!.toFixed(1)} (${item.review_count})`}
                          </Text>
                        ) : null}
                        <Text style={styles.cardPrice}>{formatPrice(item.price_cents)}</Text>
                      </View>
                    </Pressable>

                    <View style={styles.cardActions}>
                      <Pressable
                        onPress={() => router.push(`/sell/edit-listing/${item.id}`)}
                        style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
                        accessibilityRole="button"
                        accessibilityLabel={`Edit ${item.title}`}>
                        <Ionicons name="create-outline" size={16} color={ui.accent} />
                        <Text style={styles.actionText}>Edit</Text>
                      </Pressable>
                      <View style={styles.actionDivider} />
                      <Pressable
                        onPress={() => confirmRemove(item)}
                        style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${item.title}`}>
                        <Ionicons name="trash-outline" size={16} color={ui.danger} />
                        <Text style={[styles.actionText, styles.actionTextDanger]}>Remove</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              }}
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
    backgroundColor: PAGE_BG,
  },
  header: {
    paddingHorizontal: 16,
    paddingBottom: 14,
    backgroundColor: PAGE_BG,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: HAIRLINE,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 40,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'flex-start',
    marginLeft: -8,
    paddingLeft: 8,
  },
  backBtnPressed: {
    opacity: 0.5,
  },
  headerTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.2,
    color: INK,
    textAlign: 'center',
  },
  headerSide: {
    width: 40,
  },
  headerCount: {
    marginTop: 2,
    fontSize: 13,
    fontWeight: '500',
    color: MUTED,
    textAlign: 'center',
  },
  mainColumn: {
    flex: 1,
  },
  loadingBody: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    maxWidth: LIST_MAX_WIDTH,
    width: '100%',
    alignSelf: 'center',
    flexGrow: 1,
  },
  listContentEmpty: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  card: {
    backgroundColor: SURFACE,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: HAIRLINE,
    marginBottom: 10,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.04,
        shadowRadius: 4,
      },
      android: { elevation: 1 },
      default: {},
    }),
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
  },
  pressed: {
    opacity: 0.55,
  },
  thumb: {
    width: 84,
    height: 84,
    borderRadius: 12,
    backgroundColor: ui.surface2,
  },
  cardBody: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    gap: 4,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.1,
    color: INK,
  },
  cardMeta: {
    fontSize: 13,
    fontWeight: '500',
    color: BODY,
  },
  cardPrice: {
    marginTop: 2,
    fontSize: 15,
    fontWeight: '700',
    color: INK,
    letterSpacing: -0.1,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'stretch',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: HAIRLINE,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 12,
  },
  actionDivider: {
    width: StyleSheet.hairlineWidth,
    backgroundColor: HAIRLINE,
  },
  actionText: {
    fontSize: 14,
    fontWeight: '600',
    color: ui.accent,
    letterSpacing: -0.1,
  },
  actionTextDanger: {
    color: ui.danger,
  },
  empty: {
    alignItems: 'center',
    paddingHorizontal: 24,
    gap: 10,
    maxWidth: 360,
    alignSelf: 'center',
  },
  emptyIconWrap: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: ui.accentMuted,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '600',
    letterSpacing: -0.2,
    color: INK,
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: BODY,
    textAlign: 'center',
    marginBottom: 14,
  },
  emptyCtaWrap: {
    minWidth: 200,
  },
});
