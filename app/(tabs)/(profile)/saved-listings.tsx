import { Ionicons } from '@expo/vector-icons';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';

import { useFocusEffect, useRouter } from 'expo-router';
import { type ReactNode, useCallback, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    View,
    type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui/Screen';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import { fetchSavedListings, unsaveListing } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import type { Listing, SavedListing } from '@/lib/types';

const PAGE_BG = '#FFF8F6';
const INK = '#201A18';
const BODY = '#58423A';
const ORANGE = '#F26B38';
const RUST = '#A93702';
const CARD = '#FFFFFF';
const FILTER_BG = '#FEF1ED';
const PILL_SELECTED = '#DDE1D5';
const PILL_SELECTED_TEXT = '#5F645A';
const PILL_SOFT = '#F8EBE7';
const AVATAR_BORDER = '#F8EBE7';

const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;
/** Match `ListingCard` fav control */
const FAV_SIZE = 40;
const FAV_SIZE_COMPACT = 36;

const HERO_PLACEHOLDER =
  'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?w=800&q=80';

type FilterKey = 'all' | 'food' | 'craft';

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'food', label: 'Food' },
  { key: 'craft', label: 'Craft' },
];

function listingTitle(row: SavedListing): string {
  return row.listing?.title?.trim() || 'Listing unavailable';
}

function sellerLine(listing: Listing | null | undefined): string {
  if (!listing?.seller) return 'Local maker';
  if (listing.seller.display_name?.trim()) return listing.seller.display_name;
  if (listing.seller.username?.trim()) return `@${listing.seller.username}`;
  return 'Local maker';
}

function heroUriFor(row: SavedListing): string {
  const raw = row.listing?.image_url?.trim();
  return raw || HERO_PLACEHOLDER;
}

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  const n = name.trim();
  return n.length >= 2 ? n.slice(0, 2).toUpperCase() : (n + '•').slice(0, 2).toUpperCase();
}

function formatSgd(cents: number): string {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

function SavedListingHeartGlassBadge({
  variant,
  accessibilityLabel,
  onPress,
  disabled,
}: {
  variant: 'hero' | 'row';
  accessibilityLabel: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const useGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable();
  const size = variant === 'hero' ? FAV_SIZE : FAV_SIZE_COMPACT;
  const iconSize = variant === 'hero' ? 20 : 18;
  const inner = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [styles.favPress, { opacity: pressed ? 0.85 : disabled ? 0.5 : 1 }]}>
      <Ionicons name="heart" size={iconSize} color={ui.marketCardPrice} />
    </Pressable>
  );

  if (useGlass) {
    return (
      <GlassView
        glassEffectStyle="regular"
        isInteractive
        colorScheme="light"
        tintColor="#ffffff"
        style={[
          variant === 'hero' ? styles.favGlassHero : styles.favGlassRow,
          { width: size, height: size, borderRadius: size / 2 },
        ]}>
        {inner}
      </GlassView>
    );
  }

  return (
    <View
      style={[
        variant === 'hero' ? styles.favFallbackHero : styles.favFallbackRow,
        { width: size, height: size, borderRadius: size / 2 },
      ]}>
      {inner}
    </View>
  );
}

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
  const [filter, setFilter] = useState<FilterKey>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [items, setItems] = useState<SavedListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [unsavingId, setUnsavingId] = useState<string | null>(null);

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
      setUnsavingId(listingId);
      setItems((prev) => prev.filter((e) => e.listing_id !== listingId));
      void (async () => {
        try {
          await unsaveListing(user.id, listingId);
        } catch (e) {
          Alert.alert('Could not update', e instanceof Error ? e.message : 'Try again.');
          void load();
        } finally {
          setUnsavingId(null);
        }
      })();
    },
    [user?.id, load]
  );

  const visible = useMemo(() => {
    if (filter === 'all') return items;
    return items.filter((row) => {
      const cat = row.listing?.category?.toLowerCase() ?? '';
      if (filter === 'food') return cat.includes('meal') || cat.includes('food');
      if (filter === 'craft') return cat.includes('craft');
      return true;
    });
  }, [items, filter]);

  return (
    <Screen variant="market" bg={PAGE_BG} safeAreaEdges={['bottom']}>
      <View
        style={[
          styles.header,
          {
            paddingTop: insets.top,
            paddingLeft: Math.max(insets.left, 16),
            paddingRight: Math.max(insets.right, 16),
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
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 36) }]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.pageHeader}>
          <Text style={styles.heroTitle}>Saved dishes</Text>
          <Text style={styles.heroSubtitle}>
            Listings you bookmark from the marketplace — open one anytime to order again.
          </Text>
        </View>

        <View style={styles.filterPanel}>
          <View style={styles.filterPills}>
            {FILTERS.map(({ key, label }) => {
              const selected = filter === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => setFilter(key)}
                  style={[styles.filterPill, selected && styles.filterPillSelected]}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  accessibilityLabel={`Filter ${label}`}>
                  <Text style={[styles.filterPillText, selected && styles.filterPillTextSelected]}>{label}</Text>
                </Pressable>
              );
            })}
          </View>
          <View style={styles.viewToggleRow}>
            <Pressable
              onPress={() => setViewMode('grid')}
              style={[styles.viewToggleBtn, viewMode === 'grid' && styles.viewToggleBtnOn]}
              accessibilityLabel="Grid view"
              accessibilityRole="button">
              <Ionicons name="grid-outline" size={18} color={viewMode === 'grid' ? RUST : BODY} />
            </Pressable>
            <Pressable
              onPress={() => setViewMode('list')}
              style={[styles.viewToggleBtn, viewMode === 'list' && styles.viewToggleBtnOn]}
              accessibilityLabel="List view"
              accessibilityRole="button">
              <Ionicons
                name="list-outline"
                size={20}
                color={viewMode === 'list' ? RUST : BODY}
                style={viewMode === 'list' ? undefined : { opacity: 0.55 }}
              />
            </Pressable>
          </View>
        </View>

        {loading ? (
          <View style={styles.loadingWrap} accessibilityLabel="Loading saved listings">
            <ActivityIndicator size="large" color={ORANGE} />
          </View>
        ) : visible.length === 0 ? (
          <View style={styles.emptyWrap}>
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
            {visible.map((entry) => (
              <SavedListingCard
                key={entry.listing_id}
                entry={entry}
                compact={viewMode === 'list'}
                onUnsave={() => handleUnsave(entry.listing_id)}
                unsaving={unsavingId === entry.listing_id}
                onOpenListing={() =>
                  router.push(`/(tabs)/(marketplace)/listing/${entry.listing_id}` as const)
                }
              />
            ))}
          </View>
        )}

      </ScrollView>
    </Screen>
  );
}

function SavedListingCard({
  entry,
  compact,
  onUnsave,
  unsaving,
  onOpenListing,
}: {
  entry: SavedListing;
  compact: boolean;
  onUnsave: () => void;
  unsaving: boolean;
  onOpenListing: () => void;
}) {
  const { listing } = entry;
  const title = listingTitle(entry);
  const subtitle = sellerLine(listing);
  const heroUri = heroUriFor(entry);
  const avatarUrl = listing?.seller?.avatar_url?.trim();

  if (compact) {
    return (
      <Pressable
        style={styles.card}
        onPress={onOpenListing}
        accessibilityRole="button"
        accessibilityLabel={`Open ${title}`}>
        <View style={styles.listRow}>
          <Image source={{ uri: heroUri }} style={styles.listThumb} contentFit="cover" />
          <View style={styles.listBody}>
            <Text style={styles.cardListingTitle} numberOfLines={2}>
              {title}
            </Text>
            <Text style={styles.artisanName} numberOfLines={1}>
              {subtitle}
            </Text>
            {listing ? (
              <View style={styles.metaRow}>
                <View style={styles.ratingCluster}>
                  <Ionicons name="pricetag-outline" size={12} color={ORANGE} />
                  <Text style={styles.ratingText}>{formatSgd(listing.price_cents)}</Text>
                </View>
                <View style={styles.categoryPill}>
                  <Text style={styles.categoryPillText}>{listing.category}</Text>
                </View>
              </View>
            ) : null}
          </View>
          <SavedListingHeartGlassBadge
            variant="row"
            accessibilityLabel="Remove from saved listings"
            onPress={onUnsave}
            disabled={unsaving}
          />
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable
      style={styles.card}
      onPress={onOpenListing}
      accessibilityRole="button"
      accessibilityLabel={`Open ${title}`}>
      <View style={styles.heroWrap}>
        <Image source={{ uri: heroUri }} style={styles.heroImage} contentFit="cover" />
        <SavedListingHeartGlassBadge
          variant="hero"
          accessibilityLabel="Remove from saved listings"
          onPress={onUnsave}
          disabled={unsaving}
        />
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardListingTitle}>{title}</Text>
        <View style={styles.titleRow}>
          {avatarUrl ? (
            <Image source={{ uri: avatarUrl }} style={styles.portraitImage} contentFit="cover" />
          ) : (
            <View style={styles.portrait}>
              <Text style={styles.portraitInitials}>{initialsFromName(subtitle)}</Text>
            </View>
          )}
          <View style={styles.titleCol}>
            <Text style={styles.artisanName} numberOfLines={1}>
              {subtitle}
            </Text>
            <Text style={styles.areaText} numberOfLines={2}>
              {listing?.description?.trim() || 'Tap to view details'}
            </Text>
          </View>
        </View>
        {listing ? (
          <View style={styles.metaRow}>
            <View style={styles.ratingCluster}>
              <Ionicons name="pricetag-outline" size={12} color={ORANGE} />
              <Text style={styles.ratingText}>{formatSgd(listing.price_cents)}</Text>
            </View>
            <View style={styles.categoryPill}>
              <Text style={styles.categoryPillText}>{listing.category}</Text>
            </View>
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: PAGE_BG,
    paddingBottom: 8,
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
    backgroundColor: PAGE_BG,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 16,
    maxWidth: 520,
    alignSelf: 'center',
    width: '100%',
    gap: 32,
  },
  pageHeader: {
    gap: 8,
  },
  heroTitle: {
    fontSize: 36,
    lineHeight: 40,
    fontWeight: '800',
    letterSpacing: -0.9,
    color: INK,
  },
  heroSubtitle: {
    fontSize: 18,
    lineHeight: 28,
    fontWeight: '400',
    color: BODY,
  },
  filterPanel: {
    backgroundColor: FILTER_BG,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
    gap: 16,
  },
  filterPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  filterPill: {
    paddingVertical: 8,
    paddingHorizontal: 20,
    borderRadius: 9999,
    minHeight: 40,
    justifyContent: 'center',
  },
  filterPillSelected: {
    backgroundColor: PILL_SELECTED,
    paddingHorizontal: 21,
  },
  filterPillText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: BODY,
  },
  filterPillTextSelected: {
    color: PILL_SELECTED_TEXT,
  },
  viewToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  viewToggleBtn: {
    width: 36,
    height: 34,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    opacity: 0.65,
  },
  viewToggleBtnOn: {
    backgroundColor: CARD,
    opacity: 1,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05,
        shadowRadius: 2,
      },
      android: { elevation: 2 },
    }),
  },
  loadingWrap: {
    width: '100%',
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyWrap: {
    width: '100%',
    gap: 16,
    alignItems: 'flex-start',
  },
  emptyTitle: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '700',
    color: INK,
  },
  emptyBody: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: BODY,
    maxWidth: 400,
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
  cardStack: {
    gap: 24,
    width: '100%',
  },
  card: {
    backgroundColor: CARD,
    borderRadius: 12,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#201A18',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.04,
        shadowRadius: 32,
      },
      android: {
        elevation: 4,
      },
    }),
  },
  heroWrap: {
    height: 192,
    width: '100%',
    backgroundColor: '#F8EBE7',
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  favGlassHero: {
    position: 'absolute',
    top: 16,
    right: 16,
    overflow: 'hidden',
    zIndex: 3,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05,
        shadowRadius: 2,
      },
      android: { elevation: 2 },
    }),
  },
  favFallbackHero: {
    position: 'absolute',
    top: 16,
    right: 16,
    overflow: 'hidden',
    backgroundColor: ui.marketCardFavBg,
    zIndex: 3,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05,
        shadowRadius: 2,
      },
      android: { elevation: 2 },
    }),
  },
  favGlassRow: {
    overflow: 'hidden',
    flexShrink: 0,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05,
        shadowRadius: 2,
      },
      android: { elevation: 2 },
    }),
  },
  favFallbackRow: {
    overflow: 'hidden',
    backgroundColor: ui.marketCardFavBg,
    flexShrink: 0,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.05,
        shadowRadius: 2,
      },
      android: { elevation: 2 },
    }),
  },
  favPress: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardBody: {
    padding: 24,
    gap: 16,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  portrait: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: AVATAR_BORDER,
    backgroundColor: PILL_SOFT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  portraitImage: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: AVATAR_BORDER,
    backgroundColor: PILL_SOFT,
  },
  portraitInitials: {
    fontSize: 14,
    fontWeight: '800',
    color: RUST,
  },
  titleCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  artisanName: {
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '700',
    color: INK,
  },
  areaText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: BODY,
  },
  cardListingTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    color: INK,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  ratingCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  ratingText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    color: ORANGE,
    marginLeft: 2,
  },
  reviewsText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: BODY,
    marginLeft: 4,
  },
  categoryPill: {
    backgroundColor: PILL_SOFT,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  categoryPillText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: BODY,
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 12,
  },
  listThumb: {
    width: 96,
    height: 96,
    borderRadius: 8,
    backgroundColor: '#F8EBE7',
  },
  listBody: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
});
