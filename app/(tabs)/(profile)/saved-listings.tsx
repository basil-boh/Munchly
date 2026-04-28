import { Ionicons } from '@expo/vector-icons';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { type ReactNode, useCallback, useState } from 'react';
import {
    ActivityIndicator,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
    type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ListingCard } from '@/components/ListingCard';
import { Screen } from '@/components/ui/Screen';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import { fetchSavedListings, unsaveListing } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import { toast } from '@/lib/toast';
import type { SavedListing } from '@/lib/types';

const INK = '#201A18';
const BODY = '#58423A';
const ORANGE = '#F26B38';
const RUST = '#A93702';
const CARD = '#FFFFFF';
const CARD_BORDER = 'rgba(32, 26, 24, 0.08)';
const MARKET_HERO_GRADIENT = [ui.marketHeroFrom, ui.marketHeroTo] as const;

const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;

function BackButtonChrome({ children, style }: { children: ReactNode; style?: ViewStyle | ViewStyle[] }) {
  const native = Platform.OS === 'ios' && isGlassEffectAPIAvailable();
  if (native) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive style={style}>
        {children}
      </GlassView>
    );
  }
  return <View style={[style, styles.backGlassFallback]}>{children}</View>;
}

export default function SavedListingsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState<SavedListing[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setItems([]);
      setLoading(false);
      return;
    }
    if (authLoading) {
      setLoading(true);
      return;
    }
    if (!user?.id) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const rows = await fetchSavedListings(user.id);
      setItems(rows);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [user?.id, authLoading]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/(profile)' as const);
  };

  const goMarketplace = () => {
    router.push('/(tabs)/(marketplace)' as const);
  };

  const handleUnsave = useCallback(
    (listingId: string) => {
      if (!user?.id) return;
      setItems((prev) => prev.filter((e) => e.listing_id !== listingId));
      void (async () => {
        try {
          await unsaveListing(user.id, listingId);
        } catch (e) {
          toast.error({ title: 'Could not update', message: e instanceof Error ? e.message : 'Try again.' });
          void load();
        }
      })();
    },
    [user?.id, load]
  );

  return (
    <Screen variant="market" bg={ui.marketLightBg} safeAreaEdges={['bottom']}>
      <View style={styles.pageRoot}>
        <LinearGradient
          colors={MARKET_HERO_GRADIENT}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={[
            styles.marketHeroBand,
            {
              paddingTop: insets.top + 6,
              paddingLeft: Math.max(insets.left, 20),
              paddingRight: Math.max(insets.right, 20),
            },
          ]}>
          <View style={styles.headerRow}>
            <View style={styles.headerSide}>
              <BackButtonChrome style={styles.glassBackButton}>
                <Pressable
                  onPress={onBack}
                  accessibilityRole="button"
                  accessibilityLabel="Back"
                  hitSlop={12}
                  style={styles.backHit}>
                  <Ionicons name="chevron-back" size={26} color={ORANGE} />
                </Pressable>
              </BackButtonChrome>
            </View>
            <Text style={styles.headerTitle} numberOfLines={1}>
              Saved listings
            </Text>
            <View style={styles.headerSide} />
          </View>
        </LinearGradient>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 36) }]}
          showsVerticalScrollIndicator={false}>
        <View style={styles.pageHeader}>
          <Text style={styles.pageIntro}>
            Dishes you bookmark from the marketplace — tap to open or remove from your list.
          </Text>
        </View>

        {loading ? (
          <View style={styles.loadingWrap} accessibilityLabel="Loading saved listings">
            <ActivityIndicator size="large" color={ui.accent} />
          </View>
        ) : items.length === 0 ? (
          <View style={styles.emptyWrap}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="heart-outline" size={32} color={ORANGE} />
            </View>
            <Text style={styles.emptyTitle}>
              {!user?.id ? 'Sign in to save listings' : 'No saved listings yet'}
            </Text>
            <Text style={styles.emptyBody}>
              {!user?.id
                ? 'Save dishes you like from the marketplace and find them here anytime.'
                : 'Browse the marketplace and tap the heart on a listing to save it here.'}
            </Text>
            <Pressable
              style={({ pressed }) => [styles.btnPrimary, pressed && { opacity: 0.92 }]}
              onPress={goMarketplace}
              accessibilityRole="button"
              accessibilityLabel="Browse marketplace">
              <Ionicons name="storefront-outline" size={16} color="#FFFFFF" />
              <Text style={styles.btnPrimaryText}>Browse marketplace</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.cardStack}>
            <Text style={styles.sectionLabel}>
              Your saves · {items.length}
            </Text>
            {items.map((entry) =>
              entry.listing ? (
                <ListingCard
                  key={entry.listing_id}
                  listing={entry.listing}
                  listingSaved
                  onToggleListingSave={(listing) => handleUnsave(listing.id)}
                  onPress={() =>
                    router.push(`/(tabs)/(marketplace)/listing/${entry.listing_id}` as const)
                  }
                />
              ) : (
                <UnavailableSavedRow
                  key={entry.listing_id}
                  onRemove={() => handleUnsave(entry.listing_id)}
                />
              )
            )}
          </View>
        )}

        </ScrollView>
      </View>
    </Screen>
  );
}

function UnavailableSavedRow({ onRemove }: { onRemove: () => void }) {
  return (
    <View style={styles.unavailableWrap}>
      <Text style={styles.unavailableTitle}>Listing unavailable</Text>
      <Text style={styles.unavailableBody}>This dish may have been removed from the marketplace.</Text>
      <Pressable
        onPress={onRemove}
        accessibilityRole="button"
        accessibilityLabel="Remove from saved listings"
        style={({ pressed }) => [styles.unavailableBtn, pressed && { opacity: 0.88 }]}>
        <Text style={styles.unavailableBtnText}>Remove from saved</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  pageRoot: {
    flex: 1,
    backgroundColor: ui.marketLightBg,
  },
  marketHeroBand: {
    paddingBottom: 8,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    zIndex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
  },
  headerSide: {
    width: GLASS_BACK_SIZE,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  headerTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 18,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.36,
    color: INK,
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
  scroll: {
    flex: 1,
    backgroundColor: ui.marketLightBg,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    maxWidth: 520,
    alignSelf: 'center',
    width: '100%',
    gap: 20,
  },
  pageHeader: {
    marginBottom: 2,
  },
  pageIntro: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400',
    color: BODY,
    maxWidth: 440,
  },
  loadingWrap: {
    width: '100%',
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 24,
    backgroundColor: 'rgba(242, 107, 56, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyWrap: {
    width: '100%',
    gap: 12,
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 20,
    backgroundColor: CARD,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: CARD_BORDER,
    ...Platform.select({
      ios: {
        shadowColor: '#201A18',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 12,
      },
      android: { elevation: 2 },
      default: {},
    }),
  },
  emptyTitle: {
    fontSize: 18,
    lineHeight: 26,
    fontWeight: '700',
    color: INK,
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: 14,
    lineHeight: 21,
    fontWeight: '400',
    color: BODY,
    maxWidth: 360,
    textAlign: 'center',
  },
  btnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: ORANGE,
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 8,
    marginTop: 8,
    ...Platform.select({
      ios: {
        shadowColor: RUST,
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.1,
        shadowRadius: 15,
      },
      android: { elevation: 3 },
    }),
  },
  btnPrimaryText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  sectionLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: BODY,
    opacity: 0.85,
  },
  cardStack: {
    width: '100%',
    gap: 0,
  },
  unavailableWrap: {
    marginBottom: 24,
    backgroundColor: ui.screenBg,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: ui.border,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 8,
      },
      android: { elevation: 2 },
    }),
  },
  unavailableTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: ui.marketCardTitle,
    marginBottom: 6,
  },
  unavailableBody: {
    fontSize: 14,
    lineHeight: 20,
    color: ui.marketCardMuted,
    marginBottom: 12,
  },
  unavailableBtn: {
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    backgroundColor: ui.accentMuted,
  },
  unavailableBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: ui.accent,
  },
});
