import { Ionicons } from '@expo/vector-icons';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { type ReactNode, useState } from 'react';
import {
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

type FilterKey = 'all' | 'food' | 'craft';

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'food', label: 'Food' },
  { key: 'craft', label: 'Craft' },
];

type Artisan = {
  id: string;
  heroUri: string;
  listingTitle: string;
  artisanName: string;
  area: string;
  category: string;
  rating: string;
  reviews: string;
};

const ARTISANS: Artisan[] = [
  {
    id: '1',
    heroUri: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=800&q=80',
    listingTitle: 'Sourdough Bread',
    artisanName: "Sarah's Oven",
    area: 'Tiong Bahru',
    category: 'Bakery',
    rating: '5.0',
    reviews: '128',
  },
  {
    id: '2',
    heroUri: 'https://images.unsplash.com/photo-1610701596003-11508766a9d7?w=800&q=80',
    listingTitle: 'Ceramic Pottery',
    artisanName: 'Clay & Co.',
    area: 'Joo Chiat',
    category: 'Craft',
    rating: '5.0',
    reviews: '86',
  },
  {
    id: '3',
    heroUri: 'https://images.unsplash.com/photo-1603006905004-6f2a41d6a8c0?w=800&q=80',
    listingTitle: 'Hand-poured Candles',
    artisanName: 'Glow Studio',
    area: 'Katong',
    category: 'Home',
    rating: '4.9',
    reviews: '64',
  },
  {
    id: '4',
    heroUri: 'https://images.unsplash.com/photo-1553062407-98eeb64c6a62?w=800&q=80',
    listingTitle: 'Leather Goods',
    artisanName: 'Atelier Tan',
    area: 'Bugis',
    category: 'Leather',
    rating: '5.0',
    reviews: '42',
  },
];

function ArtisanHeartGlassBadge({
  variant,
  accessibilityLabel,
}: {
  variant: 'hero' | 'row';
  accessibilityLabel: string;
}) {
  const useGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable();
  const size = variant === 'hero' ? FAV_SIZE : FAV_SIZE_COMPACT;
  const iconSize = variant === 'hero' ? 20 : 18;
  const inner = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={() => {}}
      style={({ pressed }) => [styles.favPress, { opacity: pressed ? 0.85 : 1 }]}>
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

export default function SavedArtisansScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [filter, setFilter] = useState<FilterKey>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/(profile)' as const);
  };

  const visible = ARTISANS.filter((a) => {
    if (filter === 'all') return true;
    if (filter === 'food') return ['1', '3'].includes(a.id);
    return ['2', '4'].includes(a.id);
  });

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
            Saved artisans
          </Text>
          <View style={styles.headerSide} />
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 36) }]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.pageHeader}>
          <Text style={styles.heroTitle}>Saved Artisans</Text>
          <Text style={styles.heroSubtitle}>
            Your curated collection of local makers and home-based creators.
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

        <View style={styles.cardStack}>
          {visible.map((a) => (
            <ArtisanCard key={a.id} artisan={a} compact={viewMode === 'list'} />
          ))}
        </View>

        <View style={styles.discoverBlock}>
          <Text style={styles.discoverLead}>Looking for more inspiration?</Text>
          <Pressable
            onPress={() => router.push('/(tabs)/(marketplace)' as const)}
            accessibilityRole="button"
            accessibilityLabel="Discover more artisans"
            style={({ pressed }) => [styles.discoverBtnOuter, pressed && { opacity: 0.94, transform: [{ scale: 0.99 }] }]}>
            <LinearGradient
              colors={[RUST, ORANGE]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.discoverGradient}>
              <Text style={styles.discoverBtnText}>Discover more artisans</Text>
              <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
            </LinearGradient>
          </Pressable>
        </View>
      </ScrollView>
    </Screen>
  );
}

function ArtisanCard({ artisan, compact }: { artisan: Artisan; compact: boolean }) {
  if (compact) {
    return (
      <View style={styles.card}>
        <View style={styles.listRow}>
          <Image source={{ uri: artisan.heroUri }} style={styles.listThumb} contentFit="cover" />
          <View style={styles.listBody}>
            <Text style={styles.cardListingTitle} numberOfLines={1}>
              {artisan.listingTitle}
            </Text>
            <Text style={styles.artisanName} numberOfLines={1}>
              {artisan.artisanName}
            </Text>
            <Text style={styles.areaText} numberOfLines={1}>
              {artisan.area}
            </Text>
            <View style={styles.metaRow}>
              <Ionicons name="star" size={12} color={ORANGE} />
              <Text style={styles.ratingText}>{artisan.rating}</Text>
              <Text style={styles.reviewsText}>{artisan.reviews} reviews</Text>
            </View>
          </View>
          <ArtisanHeartGlassBadge variant="row" accessibilityLabel="Saved artisan" />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <View style={styles.heroWrap}>
        <Image source={{ uri: artisan.heroUri }} style={styles.heroImage} contentFit="cover" />
        <ArtisanHeartGlassBadge variant="hero" accessibilityLabel="Remove from saved" />
      </View>
      <View style={styles.cardBody}>
        <Text style={styles.cardListingTitle}>{artisan.listingTitle}</Text>
        <View style={styles.titleRow}>
          <View style={styles.portrait}>
            <Text style={styles.portraitInitials}>{artisan.artisanName.slice(0, 2).toUpperCase()}</Text>
          </View>
          <View style={styles.titleCol}>
            <Text style={styles.artisanName}>{artisan.artisanName}</Text>
            <Text style={styles.areaText}>{artisan.area}</Text>
          </View>
        </View>
        <View style={styles.metaRow}>
          <View style={styles.ratingCluster}>
            <Ionicons name="star" size={12} color={ORANGE} />
            <Text style={styles.ratingText}>{artisan.rating}</Text>
            <Text style={styles.reviewsText}>{artisan.reviews} reviews</Text>
          </View>
          <View style={styles.categoryPill}>
            <Text style={styles.categoryPillText}>{artisan.category}</Text>
          </View>
        </View>
      </View>
    </View>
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
  discoverBlock: {
    alignItems: 'center',
    paddingTop: 8,
    gap: 24,
    width: '100%',
  },
  discoverLead: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '500',
    color: BODY,
    textAlign: 'center',
  },
  discoverBtnOuter: {
    borderRadius: 12,
    overflow: 'hidden',
    maxWidth: 320,
    width: '100%',
    ...Platform.select({
      ios: {
        shadowColor: RUST,
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.2,
        shadowRadius: 15,
      },
      android: { elevation: 6 },
    }),
  },
  discoverGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    paddingHorizontal: 32,
    minHeight: 56,
  },
  discoverBtnText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
