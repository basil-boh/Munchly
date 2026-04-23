import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import { LineChart } from 'react-native-gifted-charts';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui/Screen';
import { ui } from '@/components/ui/theme';
import { tabScrollContentPaddingBottom } from '@/constants/Navigation';
import { useAuth } from '@/contexts/AuthContext';
import {
  fetchMyActiveListings,
  fetchMyProfile,
  fetchMyStore,
  fetchSellerActiveOrderCount,
  fetchSellerAverageRating,
  fetchSellerDailyRevenue,
  fetchSellerDashboardPayoutStats,
  fetchSellerListingPurchaseCounts,
  fetchSellerOrders,
} from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import { formatTransactionId } from '@/lib/orderFormat';
import { bucketDailySales, type ChartBar } from '@/lib/sellerDailyChartBuckets';
import type { Listing, Order, Store } from '@/lib/types';

const INK = '#201A18';
const BODY = '#58423A';
/** Deeper red (vs listing rust) for seller dashboard accents */
const ACCENT = '#C62828';
const MUTED = '#5D605F';
const CARD = '#FFFFFF';
const GREEN = '#15803D';
const RED = '#DC2626';

const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;
const AVATAR_SIZE = 36;

/** Same vertical gradient as marketplace listing detail (`listing/[id]`). */
const MARKET_HERO_GRADIENT_COLORS = [ui.marketHeroFrom, ui.marketHeroTo] as const;

function formatSgd(cents: number) {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

function formatTimeAgo(iso: string): string {
  const then = new Date(iso).getTime();
  const now = Date.now();
  const sec = Math.floor((now - then) / 1000);
  if (sec < 45) return 'Just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} min ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hr ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day} day${day === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleDateString('en-SG', { month: 'short', day: 'numeric', year: 'numeric' });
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

function profileInitial(email: string | undefined, name: string | null): string {
  const n = name?.trim();
  if (n) return n.slice(0, 1).toUpperCase();
  const e = email?.trim();
  if (e) return e.slice(0, 1).toUpperCase();
  return '?';
}

const BUYER_AVATAR_SIZE = 40;

const CHART_H = 200;
const LIST_MAX_W = 672;

/** Illustrative only — same sample as analytics until location analytics ship. */
const LOCATIONS = [
  { name: 'Tampines', pct: '45%', fill: 0.45, color: ACCENT },
  { name: 'Yishun', pct: '32%', fill: 0.32, color: '#E85D4C' },
  { name: 'Hougang', pct: '23%', fill: 0.23, color: '#9A3412' },
] as const;

function buyerAvatarInitial(order: Order): string {
  const b = order.buyer;
  const from = b?.display_name?.trim() || b?.username?.trim() || '';
  return from ? from.slice(0, 1).toUpperCase() : '?';
}

export default function SellerDashboardScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const isFocused = useIsFocused();
  const { user } = useAuth();
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [myStore, setMyStore] = useState<Store | null>(null);
  const [stats, setStats] = useState<{
    totalOrders: number;
    completedOrders: number;
    totalRevenueCents: number;
    totalPayoutCents: number;
    upcomingOrders: number;
    upcomingPayoutCents: number;
    activeListings: number;
  } | null>(null);
  const [recentOrders, setRecentOrders] = useState<Order[]>([]);
  const [listingSoldCounts, setListingSoldCounts] = useState<Map<string, number>>(new Map());
  const [chartPeriod, setChartPeriod] = useState<7 | 30 | 90>(30);
  const [chartBars, setChartBars] = useState<ChartBar[]>([]);
  const [selectedBarIndex, setSelectedBarIndex] = useState<number | null>(null);
  const [storeRating, setStoreRating] = useState<{ avg_rating: number | null; review_count: number } | null>(null);
  const [activeOrderCount, setActiveOrderCount] = useState(0);

  const load = useCallback(async () => {
    if (!user?.id || !isSupabaseConfigured) {
      setListings([]);
      setDisplayName(null);
      setAvatarUrl(null);
      setMyStore(null);
      setStats(null);
      setRecentOrders([]);
      setListingSoldCounts(new Map());
      setStoreRating(null);
      setActiveOrderCount(0);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [rows, profile, store, sellerStats, orders, soldCounts, rating, activeOrders] = await Promise.all([
        fetchMyActiveListings(user.id),
        fetchMyProfile(user.id),
        fetchMyStore(user.id),
        fetchSellerDashboardPayoutStats(user.id),
        fetchSellerOrders(user.id, { limit: 3 }),
        fetchSellerListingPurchaseCounts(user.id),
        fetchSellerAverageRating(user.id),
        fetchSellerActiveOrderCount(user.id),
      ]);
      setListings(rows);
      setDisplayName(profile.display_name?.trim() || null);
      setAvatarUrl(profile.avatar_url);
      setMyStore(store);
      setStats(sellerStats);
      setRecentOrders(orders);
      setListingSoldCounts(soldCounts);
      setStoreRating(rating);
      setActiveOrderCount(activeOrders);
    } catch {
      setListings([]);
      setMyStore(null);
      setStats(null);
      setRecentOrders([]);
      setListingSoldCounts(new Map());
      setStoreRating(null);
      setActiveOrderCount(0);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  /** Avoid one frame of stale metrics / “empty” rows when returning to this screen. */
  useLayoutEffect(() => {
    if (isFocused) setLoading(true);
  }, [isFocused]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  useEffect(() => {
    if (!user?.id || !isSupabaseConfigured) {
      setChartBars([]);
      return;
    }
    let cancelled = false;
    fetchSellerDailyRevenue(user.id, chartPeriod)
      .then((daily) => {
        if (!cancelled) setChartBars(bucketDailySales(daily));
      })
      .catch(() => {
        if (!cancelled) setChartBars([]);
      });
    return () => {
      cancelled = true;
    };
  }, [user?.id, chartPeriod]);

  useEffect(() => {
    setSelectedBarIndex(null);
  }, [chartPeriod]);

  const onBackFallback = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/sell' as const);
  }, [router]);

  const heroStoreLabel = myStore?.name?.trim() || 'Your shop';

  /** Top 3 active listings by lifetime units sold (ties broken by title). */
  const topListings = useMemo(() => {
    return [...listings]
      .sort((a, b) => {
        const da = listingSoldCounts.get(a.id) ?? 0;
        const db = listingSoldCounts.get(b.id) ?? 0;
        if (db !== da) return db - da;
        return a.title.localeCompare(b.title);
      })
      .slice(0, 3);
  }, [listings, listingSoldCounts]);

  const chartTotalPeriod = useMemo(
    () => chartBars.reduce((s, b) => s + b.revenueCents, 0),
    [chartBars],
  );

  const lineData = useMemo(
    () =>
      chartBars.map((b) => ({
        value: Math.round((b.revenueCents / 100) * 100) / 100,
        label: b.label,
      })),
    [chartBars],
  );

  const chartMaxDollars = useMemo(() => {
    const m = Math.max(...chartBars.map((b) => b.revenueCents / 100), 0);
    if (m <= 0) return 1;
    const padded = m * 1.15;
    return Math.ceil(padded * 20) / 20;
  }, [chartBars]);

  const chartStepValue = useMemo(() => chartMaxDollars / 4, [chartMaxDollars]);

  const chartWidth = Math.max(260, Math.min(windowWidth - 80, LIST_MAX_W - 80));

  const selectedBar = selectedBarIndex != null ? chartBars[selectedBarIndex] : null;

  const bottomPad = tabScrollContentPaddingBottom(insets);

  return (
    <Screen variant="market" safeAreaEdges={['bottom']}>
      <View style={styles.pageRoot}>
        <LinearGradient
          colors={MARKET_HERO_GRADIENT_COLORS}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={[styles.marketHeroBand, { paddingTop: insets.top + 6 }]}>
          <View style={styles.topNav}>
            <View style={[styles.topNavSide, { zIndex: 1 }]}>
              <BackButtonChrome style={styles.glassBackButton}>
                <Pressable
                  onPress={onBackFallback}
                  accessibilityRole="button"
                  accessibilityLabel="Back"
                  hitSlop={12}
                  style={styles.backHit}>
                  <Ionicons name="chevron-back" size={26} color={ui.listingAccent} />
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
                  color: ui.accent,
                },
              ]}
              numberOfLines={1}>
              Munchly
            </Text>
            <View style={[styles.topNavSide, { zIndex: 1 }]}>
              {avatarUrl ? (
                <Image source={{ uri: avatarUrl }} style={styles.avatar} contentFit="cover" />
              ) : (
                <View style={[styles.avatar, styles.avatarPlaceholder]}>
                  <Text style={styles.avatarInitial}>{profileInitial(user?.email, displayName)}</Text>
                </View>
              )}
            </View>
          </View>

          <View style={styles.heroStrip}>
            <Text style={styles.hello}>{heroStoreLabel} Dashboard</Text>
          </View>
        </LinearGradient>

        <View style={styles.mainColumn}>
          {loading ? (
            <View
              style={[styles.loadingBody, { paddingBottom: bottomPad }]}
              accessibilityLabel="Loading seller dashboard">
              <ActivityIndicator size="large" color={ACCENT} />
              <Text style={styles.loadingHint}>Loading your dashboard…</Text>
            </View>
          ) : (
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
              showsVerticalScrollIndicator={false}
              bounces>
              <View style={styles.dashboardBody}>
                <Text style={styles.sectionKicker}>Quick actions</Text>
                <View style={styles.actionRow}>
                  <Pressable
                    style={({ pressed }) => [styles.actionPillPrimary, pressed && styles.actionPressed]}
                    onPress={() => router.replace('/(tabs)/sell' as const)}
                    accessibilityRole="button">
                    <Ionicons name="add" size={20} color="#FFFFFF" />
                    <Text style={styles.actionPillPrimaryText}>New listing</Text>
                  </Pressable>
                  <Pressable
                    style={({ pressed }) => [
                      styles.actionPill,
                      styles.actionPillOrders,
                      pressed && styles.actionPressed,
                    ]}
                    onPress={() => router.push('/sell/manage-orders')}
                    accessibilityRole="button"
                    accessibilityLabel={`Orders${activeOrderCount > 0 ? `, ${activeOrderCount} active` : ''}`}>
                    <Ionicons name="receipt-outline" size={18} color={ACCENT} />
                    <Text style={styles.actionPillText}>Orders</Text>
                    {activeOrderCount > 0 ? (
                      <View style={styles.orderBadge}>
                        <Text style={styles.orderBadgeText}>
                          {activeOrderCount > 99 ? '99+' : String(activeOrderCount)}
                        </Text>
                      </View>
                    ) : null}
                  </Pressable>
                </View>

                <Text style={[styles.sectionKicker, styles.sectionKickerSpaced]}>Overview</Text>
                <View style={styles.metricsGrid}>
                  <View style={styles.metricTile}>
                    <View style={styles.metricTileHead}>
                      <View style={styles.metricIconBg}>
                        <Ionicons name="cash-outline" size={16} color={ACCENT} />
                      </View>
                      <Text style={styles.metricTileLabel}>Total sales</Text>
                    </View>
                    <Text style={styles.metricTileValue} numberOfLines={1} adjustsFontSizeToFit>
                      {stats != null ? formatSgd(stats.totalRevenueCents) : '—'}
                    </Text>
                    <Text style={styles.metricTileStable}>
                      {stats != null ? `${stats.completedOrders} completed` : ' '}
                    </Text>
                  </View>
                  <View style={styles.metricTile}>
                    <View style={styles.metricTileHead}>
                      <View style={styles.metricIconBg}>
                        <Ionicons name="wallet-outline" size={16} color={ACCENT} />
                      </View>
                      <Text style={styles.metricTileLabel}>Future payouts</Text>
                    </View>
                    <Text style={styles.metricTileValue} numberOfLines={1} adjustsFontSizeToFit>
                      {stats != null ? formatSgd(stats.totalPayoutCents) : '—'}
                    </Text>
                    <Text style={styles.metricTileStable}>{stats != null ? 'Net after fees' : ' '}</Text>
                  </View>
                  <View style={styles.metricTile}>
                    <View style={styles.metricTileHead}>
                      <View style={styles.metricIconBg}>
                        <Ionicons name="bag-handle-outline" size={16} color={ACCENT} />
                      </View>
                      <Text style={styles.metricTileLabel}>Total orders</Text>
                    </View>
                    <Text style={styles.metricTileValueSm}>{stats != null ? String(stats.totalOrders) : '—'}</Text>
                    <Text style={styles.metricTileStable}>{stats != null ? 'All time' : ' '}</Text>
                  </View>
                  <View style={styles.metricTile}>
                    <View style={styles.metricTileHead}>
                      <View style={styles.metricIconBg}>
                        <Ionicons name="storefront-outline" size={16} color={ACCENT} />
                      </View>
                      <Text style={styles.metricTileLabel}>Active listings</Text>
                    </View>
                    <Text style={styles.metricTileValueSm}>{stats != null ? String(stats.activeListings) : '—'}</Text>
                    <Text style={styles.metricTileStable}>{stats != null ? 'Live on marketplace' : ' '}</Text>
                  </View>
                  <View style={styles.metricTile}>
                    <View style={styles.metricTileHead}>
                      <View style={styles.metricIconBg}>
                        <Ionicons name="star-outline" size={16} color={ACCENT} />
                      </View>
                      <Text style={styles.metricTileLabel}>Store rating</Text>
                    </View>
                    <Text style={styles.metricTileValueSm}>
                      {storeRating?.avg_rating != null ? storeRating.avg_rating.toFixed(1) : '—'}
                    </Text>
                    <Text style={styles.metricTileStable}>
                      {storeRating != null && storeRating.review_count > 0
                        ? `${storeRating.review_count} ${storeRating.review_count === 1 ? 'review' : 'reviews'}`
                        : storeRating != null ? 'No reviews yet' : ' '}
                    </Text>
                  </View>
                </View>

                <View style={styles.chartCard}>
                  <View style={styles.chartHeader}>
                    <View style={styles.chartHeaderText}>
                      <Text style={styles.chartTitle}>Sales over time</Text>
                      <Text style={styles.chartSub}>
                        Revenue in the last {chartPeriod} days
                        {chartTotalPeriod > 0 ? ` · ${formatSgd(chartTotalPeriod)}` : ''}
                      </Text>
                    </View>
                    <View style={styles.pillRow}>
                      {([7, 30, 90] as const).map((p) => (
                        <Pressable
                          key={p}
                          style={({ pressed }) => [
                            chartPeriod === p ? styles.pillActive : styles.pillMuted,
                            pressed && { opacity: 0.88 },
                          ]}
                          onPress={() => setChartPeriod(p)}>
                          <Text style={chartPeriod === p ? styles.pillActiveText : styles.pillMutedText}>
                            {p}d
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  </View>

                  {chartTotalPeriod === 0 ? (
                    <View style={styles.chartEmpty}>
                      <Ionicons name="analytics-outline" size={36} color={ui.borderStrong} />
                      <Text style={styles.chartEmptyTitle}>No revenue in this window</Text>
                      <Text style={styles.chartEmptyBody}>
                        When orders come in, daily totals will appear here.
                      </Text>
                    </View>
                  ) : lineData.length === 0 ? null : (
                    <>
                      <View style={styles.lineChartClip}>
                        <LineChart
                          key={chartPeriod}
                          data={lineData}
                          height={CHART_H}
                          parentWidth={chartWidth}
                          maxValue={chartMaxDollars}
                          noOfSections={4}
                          stepValue={chartStepValue}
                          mostNegativeValue={0}
                          yAxisOffset={0}
                          onlyPositive
                          extrapolateMissingValues={false}
                          adjustToWidth
                          curved={false}
                          isAnimated
                          animationDuration={1500}
                          color={ACCENT}
                          thickness={2.5}
                          dataPointsColor={ACCENT}
                          dataPointsRadius={5}
                          focusedDataPointColor="#EF4444"
                          focusedDataPointRadius={7}
                          focusEnabled
                          unFocusOnPressOut={false}
                          onFocus={(_item: unknown, index: number) => setSelectedBarIndex(index)}
                          textColor1={MUTED}
                          textFontSize1={10}
                          textShiftY={-4}
                          xAxisColor={ui.border}
                          yAxisColor={ui.border}
                          yAxisThickness={0}
                          xAxisThickness={1}
                          rulesColor={ui.border}
                          rulesType="solid"
                          hideRules={false}
                          yAxisTextStyle={styles.chartAxisText}
                          xAxisLabelTextStyle={styles.chartXLabel}
                          yAxisLabelWidth={44}
                          initialSpacing={8}
                          endSpacing={20}
                          overflowTop={18}
                          overflowBottom={12}
                          labelsExtraHeight={16}
                          disableScroll
                          nestedScrollEnabled
                          yAxisLabelPrefix="$"
                          formatYLabel={(y) => {
                            const n = Number(y);
                            if (Number.isNaN(n)) return y;
                            if (n < 0) return '0';
                            if (n >= 1000) return `${Math.round(n)}`;
                            return n % 1 === 0 ? String(n) : n.toFixed(1);
                          }}
                          pointerConfig={{
                            pointerStripColor: 'rgba(198, 40, 40, 0.25)',
                            pointerStripWidth: 2,
                            pointerStripUptoDataPoint: true,
                            pointerColor: 'transparent',
                            radius: 0,
                          }}
                          areaChart
                          startFillColor="rgba(198, 40, 40, 0.2)"
                          endFillColor="rgba(198, 40, 40, 0.02)"
                          startOpacity={0.35}
                          endOpacity={0.02}
                        />
                      </View>
                      <View style={styles.chartDetail}>
                        {selectedBar == null ? (
                          <Text style={styles.chartDetailHint}>
                            Tap the chart or a point to see units sold in that period.
                          </Text>
                        ) : (
                          <Text style={styles.chartDetailText}>
                            <Text style={styles.chartDetailStrong}>
                              {selectedBar.unitsSold} {selectedBar.unitsSold === 1 ? 'unit' : 'units'} sold
                            </Text>
                            <Text style={styles.chartDetailMuted}>
                              {' '}
                              · {formatSgd(selectedBar.revenueCents)} · {selectedBar.label}
                            </Text>
                          </Text>
                        )}
                      </View>
                    </>
                  )}
                </View>

                <View style={styles.sectionHead}>
                  <View>
                    <Text style={styles.sectionKickerSmall}>Products</Text>
                    <Text style={styles.sectionTitle}>Performance</Text>
                    <Text style={styles.sectionSubline}>Top 3 by units sold</Text>
                  </View>
                  <Pressable
                    onPress={() => router.push('/sell/active-listings')}
                    accessibilityRole="button"
                    hitSlop={8}
                    style={({ pressed }) => pressed && { opacity: 0.85 }}>
                    <Text style={styles.viewAll}>View all</Text>
                  </Pressable>
                </View>

                {topListings.length === 0 ? (
                  <Text style={styles.emptyProducts}>No active listings yet. Publish a product from the Sell tab.</Text>
                ) : (
                  <View style={styles.productList}>
                    {topListings.map((item, index) => {
                      const sold = listingSoldCounts.get(item.id) ?? 0;
                      const rank = index + 1;
                      return (
                        <View key={item.id} style={styles.productCard}>
                          <View style={styles.productThumbWrap}>
                            <Image source={{ uri: item.image_url }} style={styles.productThumb} contentFit="cover" />
                            <View style={styles.rankBadge} accessibilityLabel={`Rank ${rank}`}>
                              <Text style={styles.rankBadgeText}>{rank}</Text>
                            </View>
                          </View>
                          <View style={styles.productBody}>
                            <View style={styles.productTop}>
                              {rank === 1 && sold > 0 ? (
                                <View style={styles.sigBadge}>
                                  <Text style={styles.sigBadgeText}>Top seller</Text>
                                </View>
                              ) : null}
                              <Text style={styles.productTitle} numberOfLines={2}>
                                {item.title}
                              </Text>
                              <Text style={styles.productPrice}>{formatSgd(item.price_cents)}</Text>
                            </View>
                            <Text style={styles.soldLine}>
                              {sold > 0 ? `${sold} sold` : 'No sales yet'}
                            </Text>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                )}

                <Text style={[styles.sectionKicker, styles.sectionKickerSpaced]}>Preview</Text>
                <Text style={styles.sectionTitleSmall}>Insights</Text>
                <Text style={styles.previewDisclaimer}>
                  Sample visuals below — detailed location & cohort analytics are on the roadmap.
                </Text>

                <View style={styles.trafficCard}>
                  <View style={styles.previewBadgeRow}>
                    <Text style={styles.trafficCardTitle}>Top locations</Text>
                    <View style={styles.samplePill}>
                      <Text style={styles.samplePillText}>Sample</Text>
                    </View>
                  </View>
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

                <View style={styles.comingCard}>
                  <View style={styles.comingTextCol}>
                    <View style={styles.comingTitleRow}>
                      <Text style={styles.comingTitle}>Customer snapshot</Text>
                      <View style={styles.soonPill}>
                        <Text style={styles.soonPillText}>Soon</Text>
                      </View>
                    </View>
                    <Text style={styles.comingBody}>
                      Demographics, repeat buyers, and weekend trends will land here.
                    </Text>
                  </View>
                  <View style={styles.comingIconWrap}>
                    <Ionicons name="people-outline" size={22} color={ACCENT} />
                  </View>
                </View>

                <Text style={styles.sectionKickerSmall}>Activity</Text>
                <Text style={[styles.sectionTitle, styles.sectionTitleTight]}>Recent orders</Text>
                <View style={styles.card}>
                  {recentOrders.length === 0 ? (
                    <Text style={styles.emptyActivity}>No recent orders yet.</Text>
                  ) : (
                    recentOrders.map((order, index) => (
                      <View key={order.id}>
                        {index > 0 ? <View style={styles.divider} /> : null}
                        <RecentOrderRow order={order} />
                      </View>
                    ))
                  )}
                </View>
              </View>
            </ScrollView>
          )}
        </View>
      </View>
    </Screen>
  );
}

function RecentOrderRow({ order }: { order: Order }) {
  const b = order.buyer;
  const avatarUri = b?.avatar_url?.trim();
  const displayName = b?.display_name?.trim();
  const username = b?.username?.trim();

  const titleLine = displayName ?? (username ? `@${username}` : 'Buyer');
  const usernameLine = displayName && username ? `@${username}` : null;

  const detailLine = `${formatTransactionId(order.order_number)} · ${formatSgd(order.total_cents)} · ${formatTimeAgo(order.created_at)}`;

  const pickupLine = order.pickup_date
    ? `Pickup: ${new Date(order.pickup_date + 'T00:00:00').toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short' })}${order.pickup_start_time && order.pickup_end_time ? `, ${order.pickup_start_time.slice(0, 5)}–${order.pickup_end_time.slice(0, 5)}` : ''}`
    : null;

  return (
    <View style={styles.recentOrderRow}>
      {avatarUri ? (
        <Image source={{ uri: avatarUri }} style={styles.buyerAvatar} contentFit="cover" accessibilityIgnoresInvertColors />
      ) : (
        <View style={[styles.buyerAvatar, styles.buyerAvatarPlaceholder]} accessibilityRole="image">
          <Text style={styles.buyerAvatarInitial}>{buyerAvatarInitial(order)}</Text>
        </View>
      )}
      <View style={styles.activityTextCol}>
        <Text style={styles.activityTitle} numberOfLines={1}>
          {titleLine}
        </Text>
        {usernameLine ? (
          <Text style={styles.buyerUsernameLine} numberOfLines={1}>
            {usernameLine}
          </Text>
        ) : null}
        <Text style={styles.activityMeta} numberOfLines={2}>
          {detailLine}
        </Text>
        {pickupLine ? (
          <Text style={styles.pickupMeta} numberOfLines={1}>
            {pickupLine}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  /** Same shell as marketplace: white page + rounded gradient header band only. */
  pageRoot: {
    flex: 1,
    backgroundColor: ui.marketLightBg,
  },
  marketHeroBand: {
    paddingHorizontal: 20,
    paddingBottom: 8,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  mainColumn: {
    flex: 1,
    backgroundColor: ui.marketLightBg,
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
  heroStrip: {
    paddingTop: 2,
    paddingBottom: 0,
  },
  dashboardBody: {
    paddingHorizontal: 20,
    paddingTop: 15,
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
  avatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    backgroundColor: ui.surface2,
  },
  avatarPlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: ui.border,
  },
  avatarInitial: {
    fontSize: 16,
    fontWeight: '700',
    color: MUTED,
  },
  scroll: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  scrollContent: {
    paddingBottom: 32,
  },
  loadingBody: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 280,
  },
  hello: {
    fontSize: 26,
    fontWeight: '800',
    color: INK,
    letterSpacing: -0.5,
  },
  subHero: {
    fontSize: 15,
    lineHeight: 22,
    color: BODY,
  },
  loadingHint: {
    marginTop: 14,
    fontSize: 14,
    fontWeight: '600',
    color: MUTED,
  },
  sectionKicker: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: MUTED,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  sectionKickerSpaced: {
    marginTop: 6,
    marginBottom: 14,
  },
  sectionKickerSmall: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    color: MUTED,
    textTransform: 'uppercase',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 26,
  },
  actionPressed: {
    opacity: 0.88,
  },
  actionPillPrimary: {
    flex: 1.15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: ACCENT,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 12,
  },
  actionPillPrimaryText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  actionPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: CARD,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(198, 40, 40, 0.2)',
    paddingVertical: 14,
    paddingHorizontal: 8,
  },
  /** Anchor for notification badge (matches Sell tab Orders chip). */
  actionPillOrders: {
    position: 'relative',
  },
  orderBadge: {
    position: 'absolute',
    top: -7,
    right: -7,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  orderBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
    lineHeight: 14,
  },
  actionPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: ACCENT,
  },
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 28,
  },
  metricTile: {
    flexBasis: '47%',
    flexGrow: 1,
    minWidth: '46%',
    backgroundColor: CARD,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'rgba(32, 26, 24, 0.07)',
    ...Platform.select({
      ios: {
        shadowColor: '#201A18',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
      android: { elevation: 1 },
    }),
  },
  metricTileHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  metricIconBg: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: 'rgba(198, 40, 40, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricTileLabel: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    color: MUTED,
    textTransform: 'uppercase',
  },
  metricTileValue: {
    fontSize: 20,
    fontWeight: '800',
    color: INK,
    marginBottom: 4,
    letterSpacing: -0.3,
  },
  metricTileValueSm: {
    fontSize: 22,
    fontWeight: '800',
    color: INK,
    marginBottom: 4,
    letterSpacing: -0.4,
  },
  metricTileDelta: {
    fontSize: 12,
    fontWeight: '700',
    color: GREEN,
  },
  metricTileStable: {
    fontSize: 12,
    fontWeight: '600',
    color: MUTED,
  },
  chartCard: {
    backgroundColor: CARD,
    borderRadius: 18,
    padding: 20,
    marginBottom: 28,
    borderWidth: 1,
    borderColor: 'rgba(32, 26, 24, 0.07)',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
      },
      android: { elevation: 2 },
      default: {},
    }),
  },
  chartHeader: {
    gap: 14,
    marginBottom: 8,
  },
  chartHeaderText: {
    gap: 4,
  },
  chartTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
    color: INK,
  },
  chartSub: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    color: MUTED,
  },
  pillRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  pillMuted: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 9999,
    backgroundColor: ui.surface2,
    borderWidth: 1,
    borderColor: ui.border,
  },
  pillMutedText: {
    fontSize: 13,
    fontWeight: '700',
    color: MUTED,
  },
  pillActive: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 9999,
    backgroundColor: ACCENT,
  },
  pillActiveText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  chartEmpty: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 16,
    gap: 8,
  },
  chartEmptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: INK,
    textAlign: 'center',
  },
  chartEmptyBody: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: MUTED,
    textAlign: 'center',
  },
  lineChartClip: {
    marginTop: 8,
    alignSelf: 'center',
    overflow: 'hidden',
    borderRadius: 12,
  },
  chartAxisText: {
    fontSize: 10,
    fontWeight: '600',
    color: MUTED,
  },
  chartXLabel: {
    fontSize: 9,
    fontWeight: '700',
    color: MUTED,
  },
  chartDetail: {
    marginTop: 12,
    paddingVertical: 10,
    paddingHorizontal: 8,
    minHeight: 44,
    justifyContent: 'center',
  },
  chartDetailHint: {
    fontSize: 13,
    fontWeight: '600',
    color: MUTED,
    textAlign: 'center',
    lineHeight: 18,
  },
  chartDetailText: {
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
  chartDetailStrong: {
    fontWeight: '800',
    color: INK,
  },
  chartDetailMuted: {
    fontWeight: '600',
    color: MUTED,
  },
  sectionTitleSmall: {
    fontSize: 20,
    fontWeight: '800',
    color: INK,
    letterSpacing: -0.4,
    marginBottom: 6,
  },
  previewDisclaimer: {
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '500',
    color: MUTED,
    marginBottom: 16,
  },
  trafficCard: {
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: 'rgba(32, 26, 24, 0.07)',
    borderStyle: 'dashed',
  },
  previewBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    gap: 8,
  },
  trafficCardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: INK,
  },
  samplePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: ui.accentMuted,
  },
  samplePillText: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
    color: ui.accent,
    textTransform: 'uppercase',
  },
  locList: {
    gap: 14,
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
    fontWeight: '600',
    color: INK,
  },
  locPct: {
    fontSize: 13,
    fontWeight: '700',
    color: MUTED,
  },
  track: {
    height: 8,
    borderRadius: 9999,
    backgroundColor: ui.surface2,
    overflow: 'hidden',
  },
  trackFill: {
    height: '100%',
    borderRadius: 9999,
  },
  comingCard: {
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: ui.border,
  },
  comingTextCol: {
    flex: 1,
    gap: 6,
  },
  comingTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  comingTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: INK,
  },
  soonPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: ui.surface2,
  },
  soonPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: MUTED,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  comingBody: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: MUTED,
  },
  comingIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: 'rgba(198, 40, 40, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: 16,
    gap: 12,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: INK,
    letterSpacing: -0.4,
    marginTop: 2,
  },
  sectionTitleTight: {
    marginBottom: 12,
    marginTop: 2,
  },
  sectionSubline: {
    fontSize: 13,
    fontWeight: '600',
    color: MUTED,
    marginTop: 4,
  },
  viewAll: {
    fontSize: 14,
    fontWeight: '700',
    color: ACCENT,
  },
  emptyProducts: {
    fontSize: 14,
    lineHeight: 20,
    color: MUTED,
    marginBottom: 16,
  },
  productList: {
    gap: 12,
    marginBottom: 24,
  },
  productCard: {
    flexDirection: 'row',
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 12,
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(32, 26, 24, 0.06)',
    ...Platform.select({
      ios: {
        shadowColor: '#201A18',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.04,
        shadowRadius: 4,
      },
      android: { elevation: 1 },
    }),
  },
  productThumbWrap: {
    position: 'relative',
    width: 72,
    height: 72,
  },
  productThumb: {
    width: 72,
    height: 72,
    borderRadius: 12,
    backgroundColor: ui.surface2,
  },
  rankBadge: {
    position: 'absolute',
    top: -4,
    left: -4,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 6,
    borderRadius: 11,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  rankBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  productBody: {
    flex: 1,
    minWidth: 0,
  },
  productTop: {
    gap: 4,
  },
  sigBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(198, 40, 40, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginBottom: 2,
  },
  sigBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: ACCENT,
    letterSpacing: 0.4,
  },
  productTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: INK,
  },
  productPrice: {
    fontSize: 16,
    fontWeight: '800',
    color: ACCENT,
  },
  trendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 4,
  },
  trendPct: {
    fontSize: 13,
    fontWeight: '800',
  },
  trendUp: {
    color: GREEN,
  },
  trendDown: {
    color: RED,
  },
  trendSub: {
    fontSize: 12,
    fontWeight: '600',
    color: MUTED,
  },
  steadyLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: MUTED,
    marginTop: 4,
  },
  activeLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: MUTED,
    marginTop: 4,
  },
  soldLine: {
    fontSize: 12,
    color: MUTED,
    marginTop: 4,
  },
  card: {
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 4,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(32, 26, 24, 0.07)',
    ...Platform.select({
      ios: {
        shadowColor: '#201A18',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 8,
      },
      android: { elevation: 1 },
    }),
  },
  emptyActivity: {
    fontSize: 14,
    lineHeight: 20,
    color: MUTED,
    paddingVertical: 16,
    paddingHorizontal: 12,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(32, 26, 24, 0.08)',
    marginLeft: 12 + BUYER_AVATAR_SIZE + 12,
  },
  recentOrderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  buyerAvatar: {
    width: BUYER_AVATAR_SIZE,
    height: BUYER_AVATAR_SIZE,
    borderRadius: BUYER_AVATAR_SIZE / 2,
    backgroundColor: ui.surface2,
  },
  buyerAvatarPlaceholder: {
    borderWidth: 1,
    borderColor: ui.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buyerAvatarInitial: {
    fontSize: 17,
    fontWeight: '700',
    color: MUTED,
  },
  buyerUsernameLine: {
    fontSize: 12,
    fontWeight: '600',
    color: MUTED,
    marginTop: 2,
  },
  activityTextCol: {
    flex: 1,
    minWidth: 0,
  },
  activityTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: INK,
  },
  activityMeta: {
    fontSize: 12,
    color: MUTED,
    marginTop: 2,
  },
  pickupMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: ui.listingAccent,
    marginTop: 3,
  },
  tipCard: {
    backgroundColor: 'rgba(198, 40, 40, 0.08)',
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(198, 40, 40, 0.15)',
  },
  tipTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: INK,
    marginBottom: 8,
  },
  tipBody: {
    fontSize: 13,
    lineHeight: 20,
    color: BODY,
    marginBottom: 12,
  },
  tipCta: {
    alignSelf: 'flex-start',
    backgroundColor: ACCENT,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 999,
  },
  tipCtaText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
