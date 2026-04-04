import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    FlatList,
    Platform,
    Pressable,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton, Screen } from '@/components/ui';
import { screenEdgesForIosHeaderlessTabRoot } from '@/constants/Navigation';
import { useAuth } from '@/contexts/AuthContext';
import { deactivateListing, fetchMyActiveListings } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import type { Listing } from '@/lib/types';

const sell = {
  border: '#E8E7E1',
  headline: '#303333',
  muted: '#5D605F',
  primary: '#F26B38',
  inputBg: '#EFEEE9',
} as const;

function formatPrice(cents: number) {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

export default function ActiveListingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!user?.id || !isSupabaseConfigured) {
      setListings([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const rows = await fetchMyActiveListings(user.id);
      setListings(rows);
    } catch {
      setListings([]);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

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
              void load();
            } catch (e) {
              Alert.alert('Could not remove', e instanceof Error ? e.message : 'Try again.');
            }
          },
        },
      ]
    );
  };

  const showIosHeader = Platform.OS === 'ios';

  return (
    <Screen variant="market" safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()}>
      {showIosHeader ? (
        <View
          style={[
            styles.topNav,
            {
              paddingLeft: Math.max(insets.left, 16),
              paddingRight: Math.max(insets.right, 16),
            },
          ]}>
          <Pressable
            onPress={() => router.back()}
            accessibilityRole="button"
            accessibilityLabel="Back"
            hitSlop={12}
            style={styles.backHit}>
            <Ionicons name="chevron-back" size={26} color={sell.primary} />
          </Pressable>
          <Text style={styles.navTitle} numberOfLines={1}>
            Active listings
          </Text>
          <View style={styles.topNavSide} />
        </View>
      ) : null}

      {loading ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={sell.primary} />
        </View>
      ) : (
        <FlatList
          data={listings}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: Math.max(insets.bottom, 24) },
          ]}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>No active listings</Text>
              <Text style={styles.emptyBody}>Publish a dish from the Sell tab to see it here.</Text>
              <PrimaryButton onPress={() => router.back()}>Back to Sell</PrimaryButton>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <Image source={{ uri: item.image_url }} style={styles.thumb} contentFit="cover" />
              <View style={styles.cardBody}>
                <Text style={styles.cardTitle} numberOfLines={2}>
                  {item.title}
                </Text>
                <Text style={styles.cardPrice}>{formatPrice(item.price_cents)}</Text>
                <View style={styles.actions}>
                  <Pressable
                    onPress={() => router.push(`/sell/edit-listing/${item.id}`)}
                    style={({ pressed }) => [styles.btnSecondary, pressed && { opacity: 0.85 }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${item.title}`}>
                    <Text style={styles.btnSecondaryText}>Edit</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => confirmRemove(item)}
                    style={({ pressed }) => [styles.btnDanger, pressed && { opacity: 0.85 }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${item.title}`}>
                    <Text style={styles.btnDangerText}>Remove</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          )}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    gap: 8,
  },
  backHit: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  topNavSide: {
    width: 44,
  },
  navTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '700',
    color: sell.headline,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listContent: {
    paddingHorizontal: 24,
    paddingTop: 8,
    flexGrow: 1,
  },
  card: {
    marginBottom: 16,
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: sell.border,
    overflow: 'hidden',
    gap: 16,
    padding: 12,
  },
  thumb: {
    width: 88,
    height: 88,
    borderRadius: 12,
    backgroundColor: sell.inputBg,
  },
  cardBody: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    gap: 4,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: sell.headline,
  },
  cardPrice: {
    fontSize: 15,
    fontWeight: '800',
    color: sell.primary,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  btnSecondary: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: sell.border,
    backgroundColor: '#FFFFFF',
  },
  btnSecondaryText: {
    fontSize: 13,
    fontWeight: '700',
    color: sell.headline,
  },
  btnDanger: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 9999,
    backgroundColor: 'rgba(220, 38, 38, 0.1)',
  },
  btnDangerText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#DC2626',
  },
  empty: {
    paddingTop: 48,
    paddingHorizontal: 16,
    alignItems: 'center',
    gap: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: sell.headline,
  },
  emptyBody: {
    fontSize: 14,
    lineHeight: 20,
    color: sell.muted,
    textAlign: 'center',
  },
});
