import { Box, Spinner } from '@gluestack-ui/themed';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, RefreshControl } from 'react-native';

import { ConfigBanner } from '@/components/ConfigBanner';
import { ListingCard } from '@/components/ListingCard';
import { ErrorText, Screen, ScreenSubtitle, ScreenTitle } from '@/components/ui';
import { ui } from '@/components/ui/theme';
import { screenEdgesForIosHeaderlessTabRoot } from '@/constants/Navigation';
import { fetchListings } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import type { Listing } from '@/lib/types';

export default function MarketplaceScreen() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const heroColors = useMemo(() => [ui.marketHeroFrom, ui.marketHeroTo] as const, []);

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
    <Screen variant="market" safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()}>
      <LinearGradient
        colors={heroColors}
        style={{
          paddingHorizontal: 20,
          paddingTop: 4,
          paddingBottom: 20,
          borderBottomLeftRadius: 20,
          borderBottomRightRadius: 20,
        }}>
        <ScreenTitle tone="onLight">Home cooks near you</ScreenTitle>
        <ScreenSubtitle tone="onLight">
          Discover plates from neighborhood kitchens. Tap a card to view details (coming next).
        </ScreenSubtitle>
      </LinearGradient>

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
