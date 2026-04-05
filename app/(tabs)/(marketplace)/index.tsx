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

import { ConfigBanner } from '@/components/ConfigBanner';
import { OrderProgressIcon } from '@/components/icons/OrderProgressIcon';
import { ListingCard } from '@/components/ListingCard';
import { ErrorText, Screen, ScreenSubtitle, ScreenTitle } from '@/components/ui';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import {
    ensureUserProfile,
    fetchAllListingRatingStats,
    fetchListings,
    fetchMyProfile,
    fetchSavedListingIds,
    fetchTrendingListingIds,
    formatSupabaseError,
    saveListing,
    unsaveListing,
} from '@/lib/api';
import { haversineKm } from '@/lib/distance';
import { isSupabaseConfigured } from '@/lib/env';
import type { Listing } from '@/lib/types';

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

  const onFilterPress = useCallback((key: MarketFilterKey) => {
    if (key === 'location') {
      setActiveFilter('location');
      setLocationModalVisible(true);
      return;
    }
    if (key === 'all') setSelectedNeighbourhood(null);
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
  }, [load, loadSavedListingIds, loadTrendingRanking]);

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
        Alert.alert('Your listing', 'You can’t save your own listing.');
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
        Alert.alert('Could not save', e instanceof Error ? e.message : 'Try again.');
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
          <HStack alignItems="flex-start" justifyContent="space-between" space="md" width="100%">
            <Box flex={1} minWidth={0} pr="$1">
              <ScreenTitle tone="onLight" color={ui.accent} mb="$0" numberOfLines={2}>
                Ember
              </ScreenTitle>
            </Box>
            <HStack alignItems="center" space="md" flexShrink={0} pt="$0.5">
              <Pressable
                onPress={onCartPress}
                accessibilityRole="button"
                accessibilityLabel="Shopping cart"
                p="$1"
                hitSlop={8}>
                <Ionicons name="cart-outline" size={22} color={ui.marketCardPrice} />
              </Pressable>
              <Pressable
                onPress={onOrderProgressPress}
                accessibilityRole="button"
                accessibilityLabel="Order progress"
                p="$1"
                hitSlop={8}>
                <OrderProgressIcon height={20} />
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
                    bg={ui.surface2}
                    borderWidth={1}
                    borderColor={ui.border}
                    alignItems="center"
                    justifyContent="center">
                    <Text color={ui.marketCardMuted} fontWeight="$bold" fontSize="$sm">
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
            placeholder="Search for hidden gems!"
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
        <Spinner size="large" color={ui.accent} mt="$6" alignSelf="center" />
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
            renderItem={({ item }) => {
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
                  distanceKm={distanceKm}
                />
              );
            }}
          />
        </Box>
      )}
    </Screen>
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
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '500',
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
});
