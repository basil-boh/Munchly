import { Ionicons } from '@expo/vector-icons';
import { Box, HStack, Pressable, ScrollView, Spinner, Text } from '@gluestack-ui/themed';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import * as Location from 'expo-location';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Alert,
    FlatList,
    Modal,
    Platform,
    Pressable as RNPressable,
    RefreshControl,
    StyleSheet,
    TextInput,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { CartIconButton } from '@/components/CartIconButton';
import { ConfigBanner } from '@/components/ConfigBanner';
import { ListingCard } from '@/components/ListingCard';
import { ErrorText, ListingFeedSkeleton, Screen, ScreenSubtitle } from '@/components/ui';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import {
    ensureUserProfile,
    fetchAllListingRatingStats,
    fetchAllStores,
    fetchListings,
    fetchMyProfile,
    fetchSavedListingIds,
    fetchSellerCombinedRatingStats,
    fetchTrendingListingIds,
    formatSupabaseError,
    saveListing,
    unsaveListing,
} from '@/lib/api';
import { formatDistanceKm, haversineKm } from '@/lib/distance';
import { isSupabaseConfigured } from '@/lib/env';
import { toast } from '@/lib/toast';
import type { Listing, Store } from '@/lib/types';

/**
 * Major Singapore towns / districts (planning areas + common address names).
 * Listings match when the seller store `location` contains this substring (case-insensitive).
 */
const SG_NEIGHBOURHOODS = [
  'Admiralty',
  'Alexandra',
  'Ang Mo Kio',
  'Balestier',
  'Bedok',
  'Bishan',
  'Boon Lay',
  'Bras Basah',
  'Buona Vista',
  'Bugis',
  'Bukit Batok',
  'Bukit Merah',
  'Bukit Panjang',
  'Bukit Timah',
  'Changi',
  'Chinatown',
  'Choa Chu Kang',
  'Clarke Quay',
  'Clementi',
  'Dhoby Ghaut',
  'East Coast',
  'Eunos',
  'Farrer Park',
  'Geylang',
  'HarbourFront',
  'Hillview',
  'Holland Village',
  'Hougang',
  'Jalan Besar',
  'Joo Chiat',
  'Jurong East',
  'Jurong West',
  'Kallang',
  'Katong',
  'Kembangan',
  'Kent Ridge',
  'Kovan',
  'Lavender',
  'Little India',
  'Loyang',
  'MacPherson',
  'Mandai',
  'Marina Bay',
  'Marine Parade',
  'Marsiling',
  'Mountbatten',
  'Newton',
  'Novena',
  'Orchard',
  'Outram',
  'Pasir Panjang',
  'Pasir Ris',
  'Paya Lebar',
  'Pioneer',
  'Potong Pasir',
  'Punggol',
  'Queenstown',
  'Redhill',
  'River Valley',
  'Rochor',
  'Seletar',
  'Sembawang',
  'Sengkang',
  'Serangoon',
  'Sentosa',
  'Siglap',
  'Simei',
  'Tai Seng',
  'Tampines',
  'Tanjong Pagar',
  'Telok Blangah',
  'Thomson',
  'Tiong Bahru',
  'Toa Payoh',
  'Tuas',
  'Upper Bukit Timah',
  'Whampoa',
  'Woodlands',
  'Yio Chu Kang',
  'Yishun',
] as const;

const MARKET_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'featured', label: 'Featured' },
  { key: 'trending', label: 'Trending' },
  { key: 'listings', label: 'Listings' },
  { key: 'location', label: 'Location' },
] as const;

type MarketFilterKey = (typeof MARKET_FILTERS)[number]['key'];

const HEADER_AVATAR_SIZE = 36;

/** True if the store’s address string includes the chosen area (e.g. “Ang Mo Kio” in “Blk 123 Ang Mo Kio Ave 6”). */
function listingStoreMatchesArea(listing: Listing, areaName: string): boolean {
  const raw = listing.seller?.store?.location?.trim();
  if (!raw) return false;
  const needle = areaName.trim().toLowerCase();
  if (!needle) return true;
  return raw.toLowerCase().includes(needle);
}

function MarketFilterChip({
  active,
  label,
  onPress,
  accessibilityLabel,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const useGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable();
  const inner = (
    <RNPressable
      onPress={onPress}
      style={styles.filterChipPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={accessibilityLabel}>
      <Text
        color={active ? ui.accentText : ui.label}
        fontWeight={active ? '$bold' : '$normal'}
        fontSize="$sm"
        numberOfLines={1}
        ellipsizeMode="tail">
        {label}
      </Text>
    </RNPressable>
  );

  if (useGlass) {
    return (
      <GlassView
        glassEffectStyle="regular"
        isInteractive
        colorScheme="light"
        tintColor={active ? ui.accent : '#ffffff'}
        style={styles.filterChipGlass}>
        {inner}
      </GlassView>
    );
  }

  return (
    <View style={[styles.filterChipFallback, active && styles.filterChipFallbackActive]}>{inner}</View>
  );
}

function headerProfileInitial(email: string | undefined): string {
  const e = email?.trim();
  if (e && e.length > 0) return e[0].toUpperCase();
  return '?';
}

export default function MarketplaceScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user, configured: authConfigured } = useAuth();
  const [headerAvatarUrl, setHeaderAvatarUrl] = useState<string | null>(null);
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<MarketFilterKey>('all');
  const [locationModalVisible, setLocationModalVisible] = useState(false);
  const [selectedNeighbourhood, setSelectedNeighbourhood] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [savedListingIds, setSavedListingIds] = useState<Set<string>>(() => new Set());
  const [trendingRanking, setTrendingRanking] = useState<
    { listing_id: string; total_purchased: number }[]
  >([]);
  const [buyerCoords, setBuyerCoords] = useState<{ latitude: number; longitude: number } | null>(null);
  const [allStores, setAllStores] = useState<Store[]>([]);
  const [storeRatings, setStoreRatings] = useState<Map<string, { avg_rating: number | null; review_count: number }>>(new Map());
  const [storesLoading, setStoresLoading] = useState(false);

  const heroColors = useMemo(() => [ui.marketHeroFrom, ui.marketHeroTo] as const, []);

  const filteredListings = useMemo(() => {
    let rows = listings;
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      rows = rows.filter((l) => l.title.toLowerCase().includes(q));
    }
    if (activeFilter === 'location' && selectedNeighbourhood) {
      rows = rows.filter((l) => listingStoreMatchesArea(l, selectedNeighbourhood));
    }
    if (activeFilter === 'trending' && trendingRanking.length > 0) {
      const rankMap = new Map(trendingRanking.map((t, i) => [t.listing_id, i]));
      rows = [...rows].sort((a, b) => {
        const aRank = rankMap.get(a.id) ?? Infinity;
        const bRank = rankMap.get(b.id) ?? Infinity;
        return aRank - bRank;
      });
    }
    return rows;
  }, [listings, searchQuery, activeFilter, selectedNeighbourhood, trendingRanking]);

  /**
   * Stores list shown by the All / Featured / Trending / Location filters.
   * - Search filters by store name.
   * - Location filters stores whose address contains the chosen neighbourhood.
   * - Trending sorts by aggregated trending-listing score (sum of inverse
   *   ranks of each store's listings) and keeps only stores that have at
   *   least one trending listing.
   */
  const filteredStores = useMemo(() => {
    let rows = allStores;
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      rows = rows.filter((s) => s.name.toLowerCase().includes(q));
    }
    if (activeFilter === 'location' && selectedNeighbourhood) {
      const needle = selectedNeighbourhood.toLowerCase();
      rows = rows.filter((s) => (s.location ?? '').toLowerCase().includes(needle));
    }
    if (activeFilter === 'trending' && trendingRanking.length > 0) {
      const listingToStore = new Map<string, string>();
      for (const l of listings) {
        const sid = l.seller?.store?.id;
        if (sid) listingToStore.set(l.id, sid);
      }
      const storeScore = new Map<string, number>();
      trendingRanking.forEach((t, i) => {
        const sid = listingToStore.get(t.listing_id);
        if (!sid) return;
        storeScore.set(sid, (storeScore.get(sid) ?? 0) + 1 / (i + 1));
      });
      rows = rows.filter((s) => storeScore.has(s.id));
      rows = [...rows].sort(
        (a, b) => (storeScore.get(b.id) ?? 0) - (storeScore.get(a.id) ?? 0),
      );
    }
    return rows;
  }, [allStores, listings, searchQuery, activeFilter, selectedNeighbourhood, trendingRanking]);

  useEffect(() => {
    if (!authConfigured || !isSupabaseConfigured || !user?.id) {
      setHeaderAvatarUrl(null);
      return;
    }
    let cancelled = false;
    fetchMyProfile(user.id)
      .then((p) => {
        if (!cancelled) setHeaderAvatarUrl(p.avatar_url);
      })
      .catch(() => {
        if (!cancelled) setHeaderAvatarUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [authConfigured, user?.id]);

  const onOrderProgressPress = useCallback(() => {
    router.push('/order-progress');
  }, [router]);

  const onCartPress = useCallback(() => {
    router.push('/cart');
  }, [router]);

  const onHeaderProfilePress = useCallback(() => {
    // TODO: profile / account action
  }, []);

  const loadStores = useCallback(
    async (opts?: { showSpinner?: boolean; shuffle?: boolean }) => {
      if (!isSupabaseConfigured) return;
      const showSpinner = opts?.showSpinner !== false;
      const shuffle = opts?.shuffle === true;
      if (showSpinner) setStoresLoading(true);
      try {
        const stores = await fetchAllStores();
        // Only show stores whose seller has finished Stripe onboarding —
        // buyers can't actually check out from anyone without a connected
        // Stripe account, so they shouldn't see those stores in the first place.
        const ready = stores.filter(
          (s) => typeof s.stripe_account_id === 'string' && s.stripe_account_id.length > 0,
        );
        let next = ready;
        if (shuffle) {
          // Fisher-Yates shuffle so pull-to-refresh surfaces different stores
          // for discovery. Other load paths preserve the natural order.
          next = [...ready];
          for (let i = next.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [next[i], next[j]] = [next[j], next[i]];
          }
        }
        setAllStores(next);
        const ratings = new Map<string, { avg_rating: number | null; review_count: number }>();
        await Promise.all(
          ready.map(async (s) => {
            const stats = await fetchSellerCombinedRatingStats(s.owner_id, s.id);
            ratings.set(s.id, stats);
          }),
        );
        setStoreRatings(ratings);
      } catch (e) {
        console.warn('[Marketplace] loadStores error:', e);
      } finally {
        if (showSpinner) setStoresLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (activeFilter === 'listings') return;
    void loadStores();
  }, [activeFilter, loadStores]);

  const onFilterPress = useCallback((key: MarketFilterKey) => {
    if (key === 'location') {
      setActiveFilter('location');
      setLocationModalVisible(true);
      return;
    }
    if (key === 'all') {
      setActiveFilter('all');
      return;
    }
    if (key === 'listings') setSelectedNeighbourhood(null);
    setActiveFilter(key);
    setLocationModalVisible(false);
  }, []);

  const onPickNeighbourhood = useCallback((name: string) => {
    setSelectedNeighbourhood(name);
    setActiveFilter('location');
    setLocationModalVisible(false);
  }, []);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setListings([]);
      setLoading(false);
      return;
    }
    setError(null);
    try {
      const [rows, ratingMap] = await Promise.all([
        fetchListings(),
        fetchAllListingRatingStats(),
      ]);
      const merged = rows.map((l) => {
        const stats = ratingMap.get(l.id);
        if (stats) return { ...l, avg_rating: stats.avg_rating, review_count: stats.review_count };
        return l;
      });
      setListings(merged);
    } catch (e) {
      if (__DEV__) console.error('[Marketplace] fetchListings failed', e);
      setError(formatSupabaseError(e, 'Failed to load listings'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  const loadTrendingRanking = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setTrendingRanking([]);
      return;
    }
    try {
      const ranking = await fetchTrendingListingIds(14);
      setTrendingRanking(ranking);
    } catch {
      setTrendingRanking([]);
    }
  }, []);

  useEffect(() => {
    void load();
    void loadTrendingRanking();
  }, [load, loadTrendingRanking]);

  const loadSavedListingIds = useCallback(async () => {
    if (!user?.id || !isSupabaseConfigured) {
      setSavedListingIds(new Set());
      return;
    }
    try {
      const ids = await fetchSavedListingIds(user.id);
      setSavedListingIds(ids);
    } catch {
      setSavedListingIds(new Set());
    }
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      void loadSavedListingIds();
    }, [loadSavedListingIds])
  );

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void (async () => {
        try {
          const { status } = await Location.requestForegroundPermissionsAsync();
          if (cancelled) return;
          if (status !== Location.PermissionStatus.GRANTED) {
            setBuyerCoords(null);
            return;
          }
          const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          if (!cancelled) {
            setBuyerCoords({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
          }
        } catch {
          if (!cancelled) setBuyerCoords(null);
        }
      })();
      return () => {
        cancelled = true;
      };
    }, [])
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void load();
    void loadSavedListingIds();
    void loadTrendingRanking();
    void loadStores({ showSpinner: false, shuffle: true });
  }, [load, loadSavedListingIds, loadTrendingRanking, loadStores]);

  const handleToggleListingSave = useCallback(
    async (listing: Listing) => {
      if (!isSupabaseConfigured) return;
      if (!user) {
        Alert.alert('Sign in required', 'Sign in to save listings to your list.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Sign in', onPress: () => router.push('/login') },
        ]);
        return;
      }
      if (listing.seller_id === user.id) {
        toast.info({ title: 'Your listing', message: 'You can’t save your own listing.' });
        return;
      }
      const isSaved = savedListingIds.has(listing.id);
      try {
        const fallbackName = user.email?.split('@')[0]?.trim() || 'You';
        await ensureUserProfile(user.id, fallbackName);
        if (isSaved) {
          await unsaveListing(user.id, listing.id);
          setSavedListingIds((prev) => {
            const next = new Set(prev);
            next.delete(listing.id);
            return next;
          });
        } else {
          await saveListing(user.id, listing.id);
          setSavedListingIds((prev) => new Set(prev).add(listing.id));
        }
      } catch (e) {
        toast.error({ title: 'Could not save', message: e instanceof Error ? e.message : 'Try again.' });
      }
    },
    [user, savedListingIds, router]
  );

  return (
    <Screen variant="market" safeAreaEdges={['bottom']}>
      <Box flexGrow={0} flexShrink={0} alignSelf="stretch" w="100%">
        <LinearGradient
          colors={heroColors}
          style={{
            paddingHorizontal: 20,
            paddingTop: insets.top + 6,
            paddingBottom: 8,
            borderBottomLeftRadius: 20,
            borderBottomRightRadius: 20,
          }}>
          <HStack alignItems="center" justifyContent="space-between" space="md" width="100%">
            <Box flex={1} minWidth={0} pr="$1">
              <Image
                source={require('@/assets/images/munchly-wordmark.png')}
                style={{ width: 132, height: 40 }}
                contentFit="contain"
                accessibilityLabel="Munchly"
              />
            </Box>
            <HStack alignItems="center" space="md" flexShrink={0}>
              <CartIconButton onPress={onCartPress} color={ui.brandInk} size={22} />

              <Pressable
                onPress={onOrderProgressPress}
                accessibilityRole="button"
                accessibilityLabel="Order progress"
                p="$1"
                hitSlop={8}>
                <Ionicons name="receipt-outline" size={22} color={ui.brandInk} />
              </Pressable>
              <Pressable
                onPress={onHeaderProfilePress}
                accessibilityRole="button"
                accessibilityLabel="Your profile"
                hitSlop={8}>
                {headerAvatarUrl ? (
                  <Image
                    source={{ uri: headerAvatarUrl }}
                    style={{
                      width: HEADER_AVATAR_SIZE,
                      height: HEADER_AVATAR_SIZE,
                      borderRadius: HEADER_AVATAR_SIZE / 2,
                      backgroundColor: ui.surface2,
                    }}
                    contentFit="cover"
                  />
                ) : (
                  <Box
                    width={HEADER_AVATAR_SIZE}
                    height={HEADER_AVATAR_SIZE}
                    borderRadius={HEADER_AVATAR_SIZE / 2}
                    bg={ui.brandPeachMist}
                    alignItems="center"
                    justifyContent="center">
                    <Text color={ui.brandEmberRed} fontWeight="$bold" fontSize="$sm">
                      {headerProfileInitial(user?.email)}
                    </Text>
                  </Box>
                )}
              </Pressable>
            </HStack>
          </HStack>
        </LinearGradient>
      </Box>

      <Box alignSelf="stretch" px="$5" pt="$2" pb="$3" bg={ui.marketLightBg}>
        <Box position="relative" height={56} alignSelf="stretch" borderRadius={12} bg={ui.marketSearchBg}>
          <Box
            position="absolute"
            left={16}
            top={0}
            bottom={0}
            width={18}
            justifyContent="center"
            alignItems="center"
            zIndex={1}
            pointerEvents="none">
            <Ionicons name="search" size={18} color={ui.marketSearchIcon} />
          </Box>
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Find homemade meals nearby"
            placeholderTextColor={ui.marketSearchPlaceholder}
            accessibilityLabel="Search listings by title"
            style={[styles.searchInput, searchQuery.length > 0 ? styles.searchInputWithClear : null]}
          />
          {searchQuery.length > 0 ? (
            <Pressable
              position="absolute"
              right={10}
              top={0}
              bottom={0}
              width={40}
              justifyContent="center"
              alignItems="center"
              zIndex={2}
              onPress={() => setSearchQuery('')}
              accessibilityRole="button"
              accessibilityLabel="Clear search">
              <Ionicons name="close" size={22} color={ui.marketSearchIcon} />
            </Pressable>
          ) : null}
        </Box>
      </Box>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        flexGrow={0}
        flexShrink={0}
        py="$1"
        px="$4"
        borderBottomWidth={1}
        borderBottomColor={ui.border}
        bg={ui.marketLightBg}>
        <HStack space="sm" alignItems="center">
          {MARKET_FILTERS.map(({ key, label }) => {
            const on = activeFilter === key;
            const chipLabel =
              key === 'location' && selectedNeighbourhood ? selectedNeighbourhood : label;
            return (
              <MarketFilterChip
                key={key}
                active={on}
                label={chipLabel}
                onPress={() => onFilterPress(key)}
                accessibilityLabel={`Filter: ${chipLabel}`}
              />
            );
          })}
        </HStack>
      </ScrollView>

      <Modal
        visible={locationModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setLocationModalVisible(false)}>
        <View
          style={{
            flex: 1,
            justifyContent: 'center',
            paddingHorizontal: 20,
            backgroundColor: 'rgba(0,0,0,0.45)',
          }}>
          <RNPressable
            style={StyleSheet.absoluteFillObject}
            onPress={() => setLocationModalVisible(false)}
            accessibilityLabel="Close location picker"
            accessibilityRole="button"
          />
          <Box
            bg={ui.screenBg}
            borderRadius="$xl"
            overflow="hidden"
            borderWidth={1}
            borderColor={ui.border}
            maxHeight="72%"
            alignSelf="stretch">
            <Box px="$4" pt="$4" pb="$2" borderBottomWidth={1} borderBottomColor={ui.border}>
              <HStack justifyContent="space-between" alignItems="center">
                <Text fontSize="$lg" fontWeight="$bold" color={ui.text}>
                  Choose area
                </Text>
                <Pressable
                  onPress={() => setLocationModalVisible(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Cancel">
                  <Text color={ui.accent} fontWeight="$semibold" fontSize="$sm">
                    Cancel
                  </Text>
                </Pressable>
              </HStack>
            </Box>
            <ScrollView flexGrow={0} showsVerticalScrollIndicator>
              <Box pb="$4">
                {SG_NEIGHBOURHOODS.map((name) => {
                  const sel = selectedNeighbourhood === name;
                  return (
                    <Pressable
                      key={name}
                      onPress={() => onPickNeighbourhood(name)}
                      px="$4"
                      py="$3"
                      borderBottomWidth={1}
                      borderBottomColor={ui.border}
                      bg={sel ? ui.accentMuted : 'transparent'}
                      accessibilityRole="button"
                      accessibilityState={{ selected: sel }}>
                      <Text
                        color={ui.text}
                        fontSize="$md"
                        fontWeight={sel ? '$bold' : '$normal'}>
                        {name}
                      </Text>
                    </Pressable>
                  );
                })}
              </Box>
            </ScrollView>
          </Box>
        </View>
      </Modal>

      {!isSupabaseConfigured ? <ConfigBanner /> : null}
      {error ? <ErrorText accessibilityLiveRegion="polite">{error}</ErrorText> : null}

      {loading ? (
        <ListingFeedSkeleton count={3} />
      ) : activeFilter !== 'listings' ? (
        <Box flex={1}>
          {storesLoading && allStores.length === 0 ? (
            <ListingFeedSkeleton count={3} />
          ) : (
            <FlatList<Store>
              style={{ flex: 1 }}
              contentInsetAdjustmentBehavior={Platform.OS === 'ios' ? 'automatic' : undefined}
              data={filteredStores}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
              refreshControl={
                <RefreshControl
                  refreshing={refreshing}
                  onRefresh={onRefresh}
                  tintColor={ui.accent}
                  colors={[ui.accent]}
                />
              }
              ListEmptyComponent={
                <StoreEmpty
                  hasAnyStores={allStores.length > 0}
                  searchQuery={searchQuery}
                  activeFilter={activeFilter}
                  selectedNeighbourhood={selectedNeighbourhood}
                />
              }
              renderItem={({ item }) => {
                const slat = item.location_lat;
                const slng = item.location_lng;
                const dist =
                  buyerCoords != null && slat != null && slng != null
                    ? haversineKm(buyerCoords.latitude, buyerCoords.longitude, slat, slng)
                    : null;
                return (
                  <StoreCard
                    store={item}
                    rating={storeRatings.get(item.id)}
                    distanceKm={dist}
                    onPress={() => router.push({ pathname: '/store/[id]', params: { id: item.id } })}
                  />
                );
              }}
            />
          )}
        </Box>
      ) : (
        <Box flex={1}>
          <FlatList<Listing>
            style={{ flex: 1 }}
            contentInsetAdjustmentBehavior={Platform.OS === 'ios' ? 'automatic' : undefined}
            data={filteredListings}
            keyExtractor={(item) => item.id}
            extraData={buyerCoords}
            contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={ui.accent} />}
            ListEmptyComponent={
              isSupabaseConfigured ? (
                <MarketEmpty
                  hasAnyListings={listings.length > 0}
                  searchQuery={searchQuery}
                  activeFilter={activeFilter}
                  selectedNeighbourhood={selectedNeighbourhood}
                />
              ) : null
            }
            renderItem={({ item, index }) => {
              const slat = item.seller?.store?.location_lat;
              const slng = item.seller?.store?.location_lng;
              const distanceKm =
                buyerCoords != null && slat != null && slng != null
                  ? haversineKm(buyerCoords.latitude, buyerCoords.longitude, slat, slng)
                  : null;
              return (
                <ListingCard
                  listing={item}
                  listingSaved={savedListingIds.has(item.id)}
                  onToggleListingSave={isSupabaseConfigured ? handleToggleListingSave : undefined}
                  onPress={() => router.push({ pathname: '/listing/[id]', params: { id: item.id } })}
                  onSellerPress={
                    item.seller?.store?.id
                      ? () => router.push({ pathname: '/store/[id]', params: { id: item.seller!.store!.id } })
                      : undefined
                  }
                  distanceKm={distanceKm}
                  index={index}
                />
              );
            }}
          />
        </Box>
      )}
    </Screen>
  );
}

function StoreCard({
  store,
  rating,
  distanceKm,
  onPress,
}: {
  store: Store;
  rating: { avg_rating: number | null; review_count: number } | undefined;
  distanceKm?: number | null;
  onPress: () => void;
}) {
  return (
    <RNPressable onPress={onPress} style={({ pressed }) => [styles.storeCard, pressed && { opacity: 0.92 }]}>
      <View style={styles.storeCardBanner}>
        {store.banner_url ? (
          <Image source={{ uri: store.banner_url }} style={StyleSheet.absoluteFillObject} contentFit="cover" />
        ) : store.image_url ? (
          <Image source={{ uri: store.image_url }} style={StyleSheet.absoluteFillObject} contentFit="cover" />
        ) : (
          <LinearGradient colors={[ui.marketHeroFrom, ui.surface2]} style={StyleSheet.absoluteFillObject} />
        )}
        {store.private_dining_enabled ? (
          <View style={styles.storeCardBadge}>
            <Ionicons name="wine-outline" size={11} color="#FFFFFF" />
            <Text style={styles.storeCardBadgeText}>Private dining</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.storeCardBody}>
        <View style={styles.storeCardNameRow}>
          <Text style={styles.storeCardName} numberOfLines={1}>{store.name}</Text>
          {store.image_url ? (
            <View style={styles.storeCardAvatar}>
              <Image source={{ uri: store.image_url }} style={StyleSheet.absoluteFillObject} contentFit="cover" />
            </View>
          ) : (
            <View style={styles.storeCardAvatarFallback}>
              <Text style={styles.storeCardAvatarFallbackText}>
                {store.name?.trim().slice(0, 1).toUpperCase() || '?'}
              </Text>
            </View>
          )}
        </View>
        {store.location ? (
          <View style={styles.storeCardLocationRow}>
            <Ionicons name="location-outline" size={13} color={ui.marketCardMuted} style={styles.storeCardLocationIcon} />
            <Text style={styles.storeCardLocation} numberOfLines={2}>{store.location}</Text>
          </View>
        ) : null}
        <View style={styles.storeCardBottomRow}>
          <View style={styles.storeCardRatingCol}>
            {rating?.avg_rating != null ? (
              <View style={styles.storeCardRatingInner}>
                <Ionicons name="star" size={13} color={ui.marketCardStar} />
                <Text style={styles.storeCardRating}>
                  {rating.avg_rating.toFixed(1)} ({rating.review_count})
                </Text>
              </View>
            ) : (
              <Text style={styles.storeCardNew}>New store</Text>
            )}
          </View>
          {distanceKm != null && Number.isFinite(distanceKm) ? (
            <Text style={styles.storeCardDistance}>{formatDistanceKm(distanceKm)}</Text>
          ) : null}
        </View>
      </View>
    </RNPressable>
  );
}

function StoreEmpty({
  hasAnyStores,
  searchQuery,
  activeFilter,
  selectedNeighbourhood,
}: {
  hasAnyStores: boolean;
  searchQuery: string;
  activeFilter: MarketFilterKey;
  selectedNeighbourhood: string | null;
}) {
  const q = searchQuery.trim();
  const area = activeFilter === 'location' ? selectedNeighbourhood : null;

  if (!hasAnyStores) {
    return (
      <Box px="$4" mt="$8" alignItems="center">
        <ScreenSubtitle tone="onLight" textAlign="center">
          No stores available yet.
        </ScreenSubtitle>
      </Box>
    );
  }

  if (activeFilter === 'trending') {
    return (
      <Box px="$4" mt="$8" alignItems="center">
        <ScreenSubtitle tone="onLight" textAlign="center">
          No trending stores right now — check back once buyers start ordering.
        </ScreenSubtitle>
      </Box>
    );
  }

  if (q && area) {
    return (
      <Box px="$4" mt="$8" alignItems="center">
        <ScreenSubtitle tone="onLight" textAlign="center">
          No stores match “{q}” in {area}. Try another search or area.
        </ScreenSubtitle>
      </Box>
    );
  }

  if (area) {
    return (
      <Box px="$4" mt="$8" alignItems="center">
        <ScreenSubtitle tone="onLight" textAlign="center">
          No stores in {area} yet. Try a different neighbourhood.
        </ScreenSubtitle>
      </Box>
    );
  }

  if (q) {
    return (
      <Box px="$4" mt="$8" alignItems="center">
        <ScreenSubtitle tone="onLight" textAlign="center">
          No stores match your search.
        </ScreenSubtitle>
      </Box>
    );
  }

  return (
    <Box px="$4" mt="$8" alignItems="center">
      <ScreenSubtitle tone="onLight" textAlign="center">
        Nothing to show here right now.
      </ScreenSubtitle>
    </Box>
  );
}

function MarketEmpty({
  hasAnyListings,
  searchQuery,
  activeFilter,
  selectedNeighbourhood,
}: {
  hasAnyListings: boolean;
  searchQuery: string;
  activeFilter: MarketFilterKey;
  selectedNeighbourhood: string | null;
}) {
  const q = searchQuery.trim();
  const area = activeFilter === 'location' ? selectedNeighbourhood : null;

  if (!hasAnyListings) {
    return (
      <Box px="$4" mt="$8" alignItems="center">
        <ScreenSubtitle tone="onLight" textAlign="center">
          No listings yet. Be the first to sell a dish from the Sell tab.
        </ScreenSubtitle>
      </Box>
    );
  }

  if (q && area) {
    return (
      <Box px="$4" mt="$8" alignItems="center">
        <ScreenSubtitle tone="onLight" textAlign="center">
          No dishes match “{q}” with a store in {area}. Try another search or area.
        </ScreenSubtitle>
      </Box>
    );
  }

  if (area) {
    return (
      <Box px="$4" mt="$8" alignItems="center">
        <ScreenSubtitle tone="onLight" textAlign="center">
          No listings from stores in {area}. Sellers’ addresses must include this area name, or try a
          different neighbourhood.
        </ScreenSubtitle>
      </Box>
    );
  }

  if (q) {
    return (
      <Box px="$4" mt="$8" alignItems="center">
        <ScreenSubtitle tone="onLight" textAlign="center">
          No dishes match your search. Try a different title.
        </ScreenSubtitle>
      </Box>
    );
  }

  return (
    <Box px="$4" mt="$8" alignItems="center">
      <ScreenSubtitle tone="onLight" textAlign="center">
        Nothing to show here right now.
      </ScreenSubtitle>
    </Box>
  );
}

const styles = StyleSheet.create({
  searchInput: {
    width: '100%',
    height: 56,
    paddingLeft: 48,
    paddingRight: 16,
    paddingTop: 17,
    paddingBottom: 17,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400',
    color: ui.marketCardTitle,
    ...Platform.select({ android: { textAlignVertical: 'center' as const } }),
  },
  searchInputWithClear: {
    paddingRight: 48,
  },
  filterChipGlass: {
    maxWidth: 200,
    alignSelf: 'flex-start',
    borderRadius: 9999,
    overflow: 'hidden',
  },
  filterChipPress: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterChipFallback: {
    maxWidth: 200,
    alignSelf: 'flex-start',
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: ui.border,
    backgroundColor: ui.surface2,
    overflow: 'hidden',
  },
  filterChipFallbackActive: {
    borderColor: ui.accent,
    backgroundColor: ui.accent,
  },
  storeCard: {
    marginBottom: 16,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: ui.screenBg,
    borderWidth: 1,
    borderColor: ui.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  storeCardBanner: {
    width: '100%',
    aspectRatio: 16 / 6,
    backgroundColor: ui.surface2,
  },
  storeCardBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(20, 12, 8, 0.78)',
  },
  storeCardBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  storeCardBody: {
    padding: 12,
    gap: 6,
  },
  storeCardNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  storeCardName: {
    fontSize: 16,
    fontWeight: '700',
    color: ui.marketCardTitle,
    flex: 1,
  },
  storeCardAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: ui.surface2,
    flexShrink: 0,
  },
  storeCardAvatarFallback: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: ui.brandPeachMist,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  storeCardAvatarFallbackText: {
    fontSize: 13,
    fontWeight: '800',
    color: ui.brandEmberRed,
  },
  storeCardLocationRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 4,
    marginTop: 2,
  },
  storeCardLocationIcon: {
    marginTop: 1,
  },
  storeCardLocation: {
    fontSize: 13,
    lineHeight: 18,
    color: ui.marketCardMuted,
    flex: 1,
  },
  storeCardBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 2,
    minHeight: 20,
  },
  storeCardRatingCol: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
  },
  storeCardRatingInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  storeCardDistance: {
    fontSize: 13,
    fontWeight: '600',
    color: ui.marketCardMuted,
    textAlign: 'right',
    flexShrink: 0,
  },
  storeCardRating: {
    fontSize: 13,
    fontWeight: '600',
    color: ui.marketCardTitle,
  },
  storeCardNew: {
    fontSize: 13,
    color: ui.marketCardMuted,
    fontWeight: '500',
  },
});
