import { Box, HStack, Pressable, ScrollView, Spinner, Text } from '@gluestack-ui/themed';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Modal, Platform, Pressable as RNPressable, RefreshControl, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConfigBanner } from '@/components/ConfigBanner';
import { ListingCard } from '@/components/ListingCard';
import { ErrorText, Screen, ScreenSubtitle, ScreenTitle } from '@/components/ui';
import { ui } from '@/components/ui/theme';
import { fetchListings } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import type { Listing } from '@/lib/types';

/** Singapore towns / neighbourhoods for location filter (UI only until listings carry area). */
const SG_NEIGHBOURHOODS = [
  'Ang Mo Kio',
  'Bedok',
  'Bishan',
  'Bukit Batok',
  'Bukit Merah',
  'Bukit Panjang',
  'Clementi',
  'Geylang',
  'Hougang',
  'Jurong East',
  'Jurong West',
  'Marine Parade',
  'Pasir Ris',
  'Punggol',
  'Queenstown',
  'Sembawang',
  'Sengkang',
  'Simei',
  'Tampines',
  'Toa Payoh',
  'Woodlands',
  'Yishun',
] as const;

const MARKET_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'featured', label: 'Featured' },
  { key: 'trending', label: 'Trending' },
  { key: 'location', label: 'Location' },
] as const;

type MarketFilterKey = (typeof MARKET_FILTERS)[number]['key'];

export default function MarketplaceScreen() {
  const insets = useSafeAreaInsets();
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<MarketFilterKey>('all');
  const [locationModalVisible, setLocationModalVisible] = useState(false);
  const [selectedNeighbourhood, setSelectedNeighbourhood] = useState<string | null>(null);

  const heroColors = useMemo(() => [ui.marketHeroFrom, ui.marketHeroTo] as const, []);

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
      const rows = await fetchListings();
      setListings(rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load listings');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void load();
  }, [load]);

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
          <ScreenTitle tone="onLight" mb="$0">
            Home cooks near you
          </ScreenTitle>
          <ScreenSubtitle tone="onLight" mt="$1" lineHeight="$md">
            Discover plates from neighborhood kitchens. Tap a card to view details (coming next).
          </ScreenSubtitle>
        </LinearGradient>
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
              <Pressable
                key={key}
                onPress={() => onFilterPress(key)}
                px="$4"
                py="$2"
                rounded="$full"
                borderWidth={1}
                borderColor={on ? ui.accent : ui.border}
                bg={on ? ui.accent : ui.surface2}
                maxWidth={200}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`Filter: ${chipLabel}`}>
                <Text
                  color={on ? ui.accentText : ui.label}
                  fontWeight={on ? '$bold' : '$normal'}
                  fontSize="$sm"
                  numberOfLines={1}
                  ellipsizeMode="tail">
                  {chipLabel}
                </Text>
              </Pressable>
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
            data={listings}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ padding: 16, paddingBottom: 32 }}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={ui.accent} />}
            ListEmptyComponent={isSupabaseConfigured ? <MutedEmpty /> : null}
            renderItem={({ item }) => <ListingCard listing={item} />}
          />
        </Box>
      )}
    </Screen>
  );
}

function MutedEmpty() {
  return (
    <Box px="$4" mt="$8" alignItems="center">
      <ScreenSubtitle tone="onLight" textAlign="center">
        No listings yet. Be the first to sell a dish from the Sell tab.
      </ScreenSubtitle>
    </Box>
  );
}
