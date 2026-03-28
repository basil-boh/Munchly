import { Ionicons } from '@expo/vector-icons';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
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

import { Screen } from '@/components/ui/Screen';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import { fetchMyActiveListings } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import type { Listing } from '@/lib/types';

const BG = '#FAF9F8';
const INK = '#303333';
const MUTED = '#5D605F';
const ACCENT = '#F26B38';
const BORDER = '#EEEEED';
const GREEN = '#49664B';
const BLUE = '#006789';
/** Tinted surfaces / chart bars aligned with accent. */
const PEACH_TINT = 'rgba(242, 107, 56, 0.2)';
const GREEN_TINT = 'rgba(216, 250, 215, 0.4)';
const BLUE_TINT = 'rgba(92, 199, 249, 0.2)';

/** Same vertical gradient as marketplace listing detail (`listing/[id]`). */
const MARKET_HERO_GRADIENT_COLORS = [ui.marketHeroFrom, ui.marketHeroTo] as const;

const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;

const CHART_BAR_HEIGHTS = [0.4, 0.45, 0.2, 0.55, 0.1, 0.25, 0.35];
const CHART_H = 200;

/** Static sublines when no sales API; real title/price/image from listings. */
const ROW_DECOR: { trend: string; sold: string }[] = [
  { trend: '+12%', sold: 'Sold: 42 units' },
  { trend: '+8%', sold: 'Sold: 28 units' },
  { trend: '+5%', sold: 'Sold: 18 units' },
];

const LOCATIONS = [
  { name: 'Tampines', pct: '45%', fill: 0.45, color: ACCENT },
  { name: 'Yishun', pct: '32%', fill: 0.32, color: '#FFAD91' },
  { name: 'Hougang', pct: '23%', fill: 0.23, color: '#863E24' },
] as const;

function formatSgd(cents: number) {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

function BackButtonChrome({
  children,
  style,
}: {
  children: ReactNode;
  style?: ViewStyle | ViewStyle[];
}) {
  const useNativeGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable();
  if (useNativeGlass) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive style={style}>
        {children}
      </GlassView>
    );
  }
  return <View style={[style, styles.backGlassFallback]}>{children}</View>;
}

export default function SellerAnalyticsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [listings, setListings] = useState<Listing[]>([]);
  const [loadingListings, setLoadingListings] = useState(true);

  const load = useCallback(async () => {
    if (!user?.id || !isSupabaseConfigured) {
      setListings([]);
      setLoadingListings(false);
      return;
    }
    setLoadingListings(true);
    try {
      const rows = await fetchMyActiveListings(user.id);
      setListings(rows);
    } catch {
      setListings([]);
    } finally {
      setLoadingListings(false);
    }
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const onBackFallback = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/sell/seller-dashboard');
  }, [router]);

  const topListings = listings.slice(0, 3);

  return (
    <Screen variant="market" safeAreaEdges={['bottom']}>
      <LinearGradient
        colors={MARKET_HERO_GRADIENT_COLORS}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={[styles.gradientFill, { paddingTop: insets.top }]}>
        <View
          style={[
            styles.topNav,
            {
              paddingLeft: Math.max(insets.left, 8),
              paddingRight: Math.max(insets.right, 8),
            },
          ]}>
          <View style={[styles.topNavSide, { zIndex: 1 }]}>
            <BackButtonChrome style={styles.glassBackButton}>
              <Pressable
                onPress={onBackFallback}
                accessibilityRole="button"
                accessibilityLabel="Back"
                hitSlop={12}
                style={styles.backHit}>
                <Ionicons name="chevron-back" size={26} color={ACCENT} />
              </Pressable>
            </BackButtonChrome>
          </View>
          <Text
            style={[
              styles.topNavTitle,
              {
                zIndex: 1,
                fontSize: 20,
                letterSpacing: 0.5,
                fontWeight: '800',
              },
            ]}
            numberOfLines={1}>
            Analytics
          </Text>
          <View style={[styles.topNavSide, { zIndex: 1 }]} />
        </View>

        <ScrollView
          style={styles.scrollOnGradient}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 32) },
          ]}
          showsVerticalScrollIndicator={false}>
          <View style={styles.bento}>
            <View style={styles.statCard}>
              <View style={styles.statTop}>
                <View style={[styles.statIconWrap, { backgroundColor: PEACH_TINT }]}>
                  <Ionicons name="trending-up" size={22} color={ACCENT} />
                </View>
                <View style={styles.trendRow}>
                  <Ionicons name="caret-up" size={12} color={GREEN} />
                  <Text style={styles.trendUp}>12.4%</Text>
                </View>
              </View>
              <View style={styles.statBody}>
                <Text style={styles.statLabel}>TOTAL SALES</Text>
                <Text style={styles.statValue}>$4,285.50</Text>
              </View>
            </View>

            <View style={styles.statCard}>
              <View style={styles.statTop}>
                <View style={[styles.statIconWrap, { backgroundColor: GREEN_TINT }]}>
                  <Ionicons name="bag-handle-outline" size={22} color={GREEN} />
                </View>
                <Text style={styles.thisWeek}>This week</Text>
              </View>
              <View style={styles.statBody}>
                <Text style={styles.statLabel}>TOTAL ORDERS</Text>
                <Text style={styles.statValue}>142</Text>
              </View>
            </View>

            <View style={styles.statCard}>
              <View style={styles.statTop}>
                <View style={[styles.statIconWrap, { backgroundColor: BLUE_TINT }]}>
                  <Ionicons name="people-outline" size={22} color={BLUE} />
                </View>
                <View style={styles.trendRow}>
                  <Ionicons name="caret-down" size={12} color={ACCENT} />
                  <Text style={styles.trendDown}>2.4%</Text>
                </View>
              </View>
              <View style={styles.statBody}>
                <Text style={styles.statLabel}>NEW CUSTOMERS</Text>
                <Text style={styles.statValue}>48</Text>
              </View>
            </View>
          </View>

          <View style={styles.chartCard}>
            <View style={styles.chartHeader}>
              <View>
                <Text style={styles.chartTitle}>Sales Over Time</Text>
                <Text style={styles.chartSub}>Revenue trends for the last 30 days</Text>
              </View>
              <View style={styles.pillRow}>
                <Pressable style={styles.pillMuted}>
                  <Text style={styles.pillMutedText}>7d</Text>
                </Pressable>
                <Pressable style={styles.pillActive}>
                  <Text style={styles.pillActiveText}>30d</Text>
                </Pressable>
                <Pressable style={styles.pillMuted}>
                  <Text style={styles.pillMutedText}>90d</Text>
                </Pressable>
              </View>
            </View>

            <View style={styles.chartBars}>
              {CHART_BAR_HEIGHTS.map((h, i) => (
                <View key={i} style={styles.barCol}>
                  <View style={[styles.bar, { height: CHART_H * h }]} />
                </View>
              ))}
            </View>
            <View style={styles.axisRow}>
              {['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'].map((d) => (
                <Text key={d} style={styles.axisLabel}>
                  {d}
                </Text>
              ))}
            </View>
          </View>

          <View style={styles.sectionProduct}>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>Product Performance</Text>
              <Pressable style={styles.viewAll} accessibilityRole="button">
                <Text style={styles.viewAllText}>View All</Text>
                <Ionicons name="chevron-forward" size={14} color={ACCENT} />
              </Pressable>
            </View>
            {loadingListings ? (
              <View style={styles.loadingProducts}>
                <ActivityIndicator color={ACCENT} />
              </View>
            ) : topListings.length === 0 ? (
              <Text style={styles.emptyProducts}>
                No active listings yet. Publish a product from the Sell tab.
              </Text>
            ) : (
              <View style={styles.productCard}>
                {topListings.map((item, idx) => {
                  const decor = ROW_DECOR[idx] ?? ROW_DECOR[0];
                  return (
                    <View
                      key={item.id}
                      style={[styles.productRow, idx > 0 && styles.productRowBorder]}>
                      <Image
                        source={{ uri: item.image_url }}
                        style={styles.productImg}
                        contentFit="cover"
                      />
                      <View style={styles.productMid}>
                        <Text style={styles.productTitle} numberOfLines={2}>
                          {item.title}
                        </Text>
                        <Text style={styles.productSold}>{decor.sold}</Text>
                      </View>
                      <View style={styles.productRight}>
                        <Text style={styles.productPrice}>{formatSgd(item.price_cents)}</Text>
                        <View style={styles.productPctRow}>
                          <Ionicons name="caret-up" size={10} color={ACCENT} />
                          <Text style={styles.productPct}>{decor.trend}</Text>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            )}
          </View>

          <View style={styles.sectionTraffic}>
            <View style={styles.trafficCard}>
              <Text style={styles.chartTitle}>Top Locations</Text>
              <View style={styles.locList}>
                {LOCATIONS.map((loc) => (
                  <View key={loc.name} style={styles.locRow}>
                    <View style={styles.locHead}>
                      <Text style={styles.locName}>{loc.name}</Text>
                      <Text style={styles.locPct}>{loc.pct}</Text>
                    </View>
                    <View style={styles.track}>
                      <View
                        style={[
                          styles.trackFill,
                          { width: `${loc.fill * 100}%`, backgroundColor: loc.color },
                        ]}
                      />
                    </View>
                  </View>
                ))}
              </View>
            </View>

            <View style={styles.demoCard}>
              <View style={styles.demoTextCol}>
                <Text style={styles.demoTitle}>Customer snapshot</Text>
                <Text style={styles.demoBody}>
                  Your top buyers are 25–34, mostly ordering on weekends. Repeat purchase rate is
                  climbing week over week.
                </Text>
              </View>
              <View style={styles.demoIconWrap}>
                <Ionicons name="happy-outline" size={20} color={GREEN} />
              </View>
            </View>
          </View>
        </ScrollView>
      </LinearGradient>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gradientFill: {
    flex: 1,
  },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'transparent',
    paddingVertical: 6,
    gap: 4,
  },
  topNavSide: {
    width: GLASS_BACK_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topNavTitle: {
    flex: 1,
    minWidth: 0,
    textAlign: 'center',
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
    color: ui.listingTitle,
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
  scrollOnGradient: {
    flex: 1,
    backgroundColor: BG,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 32,
    gap: 40,
  },
  bento: {
    gap: 24,
  },
  statCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 24,
    gap: 16,
  },
  statTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  statIconWrap: {
    padding: 12,
    borderRadius: 12,
  },
  trendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  trendUp: {
    fontFamily: Platform.select({ ios: 'Manrope-SemiBold', default: 'System' }),
    fontWeight: '600',
    fontSize: 14,
    lineHeight: 20,
    color: GREEN,
  },
  trendDown: {
    fontFamily: Platform.select({ ios: 'Manrope-SemiBold', default: 'System' }),
    fontWeight: '600',
    fontSize: 14,
    lineHeight: 20,
    color: ACCENT,
  },
  thisWeek: {
    fontSize: 14,
    lineHeight: 20,
    color: MUTED,
  },
  statBody: {
    gap: 4,
  },
  statLabel: {
    fontSize: 14,
    lineHeight: 20,
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: MUTED,
    fontWeight: '400',
  },
  statValue: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-Bold', default: 'System' }),
    fontWeight: '700',
    fontSize: 30,
    lineHeight: 36,
    color: INK,
  },
  chartCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 32,
    gap: 16,
  },
  chartHeader: {
    gap: 16,
  },
  chartTitle: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-Bold', default: 'System' }),
    fontWeight: '700',
    fontSize: 20,
    lineHeight: 28,
    color: INK,
  },
  chartSub: {
    fontSize: 14,
    lineHeight: 20,
    color: MUTED,
    marginTop: 4,
  },
  pillRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  pillMuted: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 9999,
    backgroundColor: BORDER,
  },
  pillMutedText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: MUTED,
  },
  pillActive: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 9999,
    backgroundColor: ACCENT,
  },
  pillActiveText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: '#FFF7F5',
  },
  chartBars: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: CHART_H,
    marginTop: 8,
    gap: 4,
  },
  barCol: {
    flex: 1,
    alignItems: 'stretch',
    justifyContent: 'flex-end',
  },
  bar: {
    width: '100%',
    backgroundColor: ACCENT,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    minHeight: 4,
  },
  axisRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
    paddingHorizontal: 0,
  },
  axisLabel: {
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: -0.6,
    textTransform: 'uppercase',
    fontWeight: '500',
    color: MUTED,
    flex: 1,
    textAlign: 'center',
  },
  sectionProduct: {
    gap: 24,
  },
  sectionHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-Bold', default: 'System' }),
    fontWeight: '700',
    fontSize: 20,
    lineHeight: 28,
    color: INK,
  },
  viewAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  viewAllText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    color: ACCENT,
  },
  loadingProducts: {
    paddingVertical: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyProducts: {
    fontSize: 14,
    lineHeight: 20,
    color: MUTED,
    textAlign: 'center',
    paddingVertical: 24,
    paddingHorizontal: 8,
  },
  productCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    overflow: 'hidden',
  },
  productRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 16,
    minHeight: 100,
  },
  productRowBorder: {
    borderTopWidth: 1,
    borderTopColor: BORDER,
  },
  productImg: {
    width: 64,
    height: 64,
    borderRadius: 8,
    backgroundColor: BORDER,
  },
  productMid: {
    flex: 1,
    gap: 4,
    minWidth: 0,
  },
  productTitle: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '600',
    color: INK,
  },
  productSold: {
    fontSize: 14,
    lineHeight: 20,
    color: MUTED,
  },
  productRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  productPrice: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: INK,
  },
  productPctRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  productPct: {
    fontSize: 12,
    lineHeight: 16,
    color: ACCENT,
  },
  sectionTraffic: {
    gap: 24,
  },
  trafficCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 24,
    gap: 24,
  },
  locList: {
    gap: 16,
  },
  locRow: {
    gap: 8,
  },
  locHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  locName: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: INK,
  },
  locPct: {
    fontSize: 14,
    lineHeight: 20,
    color: MUTED,
  },
  track: {
    height: 8,
    borderRadius: 9999,
    backgroundColor: BORDER,
    overflow: 'hidden',
  },
  trackFill: {
    height: '100%',
    borderRadius: 9999,
  },
  demoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 24,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 16,
  },
  demoTextCol: {
    flex: 1,
    gap: 4,
  },
  demoTitle: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-Bold', default: 'System' }),
    fontWeight: '700',
    fontSize: 18,
    lineHeight: 28,
    color: INK,
  },
  demoBody: {
    fontSize: 14,
    lineHeight: 20,
    color: MUTED,
  },
  demoIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 9999,
    backgroundColor: 'rgba(216, 250, 215, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
