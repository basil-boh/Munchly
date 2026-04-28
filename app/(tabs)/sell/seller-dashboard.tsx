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
  Modal,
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

import { MascotPullRefresh } from '@/components/MascotPullRefresh';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Screen } from '@/components/ui/Screen';
import { DashboardSkeleton } from '@/components/ui/Skeleton';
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
  const [refreshing, setRefreshing] = useState(false);
  const [feeInfoOpen, setFeeInfoOpen] = useState(false);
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
              style={[{ flex: 1, paddingBottom: bottomPad }]}
              accessibilityLabel="Loading seller dashboard">
              <DashboardSkeleton />
            </View>
          ) : (
            <MascotPullRefresh
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                try {
                  await load();
                } finally {
                  setRefreshing(false);
                }
              }}
              style={styles.scroll}
              contentContainerStyle={[styles.scrollContent, { paddingBottom: bottomPad }]}
              showsVerticalScrollIndicator={false}>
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

                <View style={styles.overviewKickerRow}>
                  <Text style={[styles.sectionKicker, styles.overviewKickerText]}>Overview</Text>
                  <Pressable
                    onPress={() => setFeeInfoOpen(true)}
                    accessibilityRole="button"
                    accessibilityLabel="How fees work"
                    hitSlop={10}
                    style={({ pressed }) => [styles.overviewInfoBtn, pressed && { opacity: 0.7 }]}>
                    <Ionicons name="information-circle-outline" size={18} color={MUTED} />
                  </Pressable>
                </View>

                {/* Earnings hero — pairs the two currency stats on a branded fill */}
                <View style={styles.earningsHero}>
                  <View style={styles.earningsCol}>
                    <Text style={styles.earningsEyebrow}>TOTAL SALES</Text>
                    {stats != null ? (
                      <AnimatedNumber
                        value={stats.totalRevenueCents}
                        format="sgdCents"
                        style={styles.earningsValueSm}
                      />
                    ) : (
                      <Text style={styles.earningsValueSm} numberOfLines={1} adjustsFontSizeToFit>
                        —
                      </Text>
                    )}
                    <Text style={styles.earningsFoot}>
                      {stats != null ? `${stats.completedOrders} completed` : ' '}
                    </Text>
                  </View>
                  <View style={styles.earningsDivider} />
                  <View style={styles.earningsCol}>
                    <View style={styles.earningsLabelRow}>
                      <Ionicons name="wallet-outline" size={12} color="rgba(255,255,255,0.85)" />
                      <Text style={styles.earningsEyebrow}>FUTURE PAYOUTS</Text>
                    </View>
                    {stats != null ? (
                      <AnimatedNumber
                        value={stats.totalPayoutCents}
                        format="sgdCents"
                        style={styles.earningsValueSm}
                      />
                    ) : (
                      <Text style={styles.earningsValueSm} numberOfLines={1} adjustsFontSizeToFit>
                        —
                      </Text>
                    )}
                    <Text style={styles.earningsFoot}>{stats != null ? 'Net after fees' : ' '}</Text>
                  </View>
                </View>

                {/* Counts strip — operational stats, no card, hairline divider */}
                <View style={styles.countsStrip}>
                  <View style={styles.countsCol}>
                    <View style={styles.countsLabelRow}>
                      <Ionicons name="bag-handle-outline" size={13} color={MUTED} />
                      <Text style={styles.countsLabel}>Total orders</Text>
                    </View>
                    {stats != null ? (
                      <AnimatedNumber
                        value={stats.totalOrders}
                        format="int"
                        style={styles.countsValue}
                      />
                    ) : (
                      <Text style={styles.countsValue}>—</Text>
                    )}
                    <Text style={styles.countsFoot}>{stats != null ? 'All time' : ' '}</Text>
                  </View>
                  <View style={styles.countsDivider} />
                  <View style={styles.countsCol}>
                    <View style={styles.countsLabelRow}>
                      <Ionicons name="storefront-outline" size={13} color={MUTED} />
                      <Text style={styles.countsLabel}>Active listings</Text>
                    </View>
                    {stats != null ? (
                      <AnimatedNumber
                        value={stats.activeListings}
                        format="int"
                        style={styles.countsValue}
                      />
                    ) : (
                      <Text style={styles.countsValue}>—</Text>
                    )}
                    <Text style={styles.countsFoot}>{stats != null ? 'Live on marketplace' : ' '}</Text>
                  </View>
                </View>

                {/* Rating row — distinct shape (horizontal pill with star row) */}
                <Pressable
                  onPress={() => router.push('/sell/reviews')}
                  accessibilityRole="button"
                  accessibilityLabel="View all reviews"
                  style={({ pressed }) => [styles.ratingRow, pressed && { opacity: 0.92 }]}>
                  <View style={styles.ratingLeft}>
                    <Text style={styles.ratingLabel}>Store rating</Text>
                    <View style={styles.ratingStars}>
                      {[0, 1, 2, 3, 4].map((i) => {
                        const avg = storeRating?.avg_rating ?? 0;
                        const filled = i + 1 <= Math.floor(avg);
                        const half = !filled && i + 0.5 <= avg;
                        return (
                          <Ionicons
                            key={i}
                            name={filled ? 'star' : half ? 'star-half' : 'star-outline'}
                            size={16}
                            color={
                              storeRating?.avg_rating != null && storeRating.avg_rating > 0
                                ? '#F59E0B'
                                : ui.borderStrong
                            }
                          />
                        );
                      })}
                    </View>
                  </View>
                  <View style={styles.ratingRight}>
                    <Text style={styles.ratingValue}>
                      {storeRating?.avg_rating != null ? storeRating.avg_rating.toFixed(1) : '—'}
                    </Text>
                    <Text style={styles.ratingCount}>
                      {storeRating != null && storeRating.review_count > 0
                        ? `${storeRating.review_count} ${storeRating.review_count === 1 ? 'review' : 'reviews'}`
                        : storeRating != null
                          ? 'No reviews yet'
                          : ' '}
                    </Text>
                  </View>
                </Pressable>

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
            </MascotPullRefresh>
          )}
        </View>
      </View>

      <Modal
        visible={feeInfoOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setFeeInfoOpen(false)}>
        <Pressable style={styles.feeBackdrop} onPress={() => setFeeInfoOpen(false)}>
          <Pressable style={styles.feeSheet} onPress={() => {}}>
            <View style={styles.feeSheetHeader}>
              <View style={styles.feeIconWrap}>
                <Ionicons name="receipt-outline" size={20} color={ACCENT} />
              </View>
              <View style={styles.feeSheetHeadText}>
                <Text style={styles.feeSheetTitle}>How fees work</Text>
                <Text style={styles.feeSheetSubtitle}>
                  Buyers pay your listing price plus 9% GST. Stripe and Munchly fees come out of the GST-inclusive total.
                </Text>
              </View>
              <Pressable
                onPress={() => setFeeInfoOpen(false)}
                hitSlop={10}
                accessibilityLabel="Close"
                accessibilityRole="button"
                style={({ pressed }) => [styles.feeCloseBtn, pressed && { opacity: 0.6 }]}>
                <Ionicons name="close" size={20} color={MUTED} />
              </Pressable>
            </View>

            <View style={styles.feeRow}>
              <View style={styles.feeRowText}>
                <Text style={styles.feeRowLabel}>GST</Text>
                <Text style={styles.feeRowSub}>Added to the buyer’s total at checkout.</Text>
              </View>
              <Text style={styles.feeRowValue}>+ 9%</Text>
            </View>

            <View style={styles.feeRow}>
              <View style={styles.feeRowText}>
                <Text style={styles.feeRowLabel}>Stripe processing</Text>
                <Text style={styles.feeRowSub}>Charged by Stripe on the GST-inclusive total.</Text>
              </View>
              <Text style={styles.feeRowValue}>3.4% + S$0.50</Text>
            </View>

            <View style={styles.feeRow}>
              <View style={styles.feeRowText}>
                <Text style={styles.feeRowLabel}>Munchly platform fee</Text>
                <Text style={styles.feeRowSub}>Keeps the marketplace running.</Text>
              </View>
              <Text style={styles.feeRowValue}>10%</Text>
            </View>

            <View style={styles.feeNetRow}>
              <Text style={styles.feeNetLabel}>You receive</Text>
              <Text style={styles.feeNetValue}>≈ 94.4% of listing − S$0.50</Text>
            </View>

            <View style={styles.feeExample}>
              <Text style={styles.feeExampleEyebrow}>EXAMPLE · S$20 LISTING</Text>
              <View style={styles.feeExampleRow}>
                <Text style={styles.feeExampleLabel}>Subtotal</Text>
                <Text style={styles.feeExampleValue}>S$20.00</Text>
              </View>
              <View style={styles.feeExampleRow}>
                <Text style={styles.feeExampleLabel}>GST (9%)</Text>
                <Text style={styles.feeExampleValue}>+ S$1.80</Text>
              </View>
              <View style={styles.feeExampleRow}>
                <Text style={styles.feeExampleLabelStrong}>Buyer pays</Text>
                <Text style={styles.feeExampleValueStrong}>S$21.80</Text>
              </View>
              <View style={styles.feeExampleDivider} />
              <View style={styles.feeExampleRow}>
                <Text style={styles.feeExampleLabel}>Stripe (3.4% + S$0.50)</Text>
                <Text style={styles.feeExampleValue}>− S$1.24</Text>
              </View>
              <View style={styles.feeExampleRow}>
                <Text style={styles.feeExampleLabel}>Munchly (10%)</Text>
                <Text style={styles.feeExampleValue}>− S$2.18</Text>
              </View>
              <View style={styles.feeExampleDivider} />
              <View style={styles.feeExampleRow}>
                <Text style={styles.feeExampleNetLabel}>Your payout</Text>
                <Text style={styles.feeExampleNetValue}>S$18.38</Text>
              </View>
            </View>

            <Text style={styles.feeFinePrint}>
              Payouts are sent to your Stripe-connected bank on Stripe’s standard schedule. If you’re GST-registered, you’re responsible for remitting the GST portion to IRAS.
            </Text>
          </Pressable>
        </Pressable>
      </Modal>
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
  overviewKickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    marginBottom: 14,
  },
  overviewKickerText: {
    marginBottom: 0,
  },
  overviewInfoBtn: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /* === Fee explainer modal === */
  feeBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 12, 11, 0.5)',
    justifyContent: 'flex-end',
  },
  feeSheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 28,
    gap: 14,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: -4 },
        shadowOpacity: 0.15,
        shadowRadius: 16,
      },
      android: { elevation: 12 },
    }),
  },
  feeSheetHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingBottom: 6,
  },
  feeIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: 'rgba(198, 40, 40, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  feeSheetHeadText: {
    flex: 1,
    gap: 4,
    paddingTop: 2,
  },
  feeSheetTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: INK,
    letterSpacing: -0.2,
  },
  feeSheetSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    color: MUTED,
    fontWeight: '500',
  },
  feeCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(32, 26, 24, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  feeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingTop: 10,
    paddingBottom: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(32, 26, 24, 0.1)',
  },
  feeRowText: {
    flex: 1,
    gap: 2,
  },
  feeRowLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: INK,
  },
  feeRowSub: {
    fontSize: 12,
    color: MUTED,
    fontWeight: '500',
  },
  feeRowValue: {
    fontSize: 14,
    fontWeight: '800',
    color: INK,
    paddingTop: 1,
  },
  feeNetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 10,
    paddingBottom: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(32, 26, 24, 0.1)',
  },
  feeNetLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: MUTED,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
  feeNetValue: {
    fontSize: 14,
    fontWeight: '800',
    color: GREEN,
  },
  feeExample: {
    backgroundColor: 'rgba(32, 26, 24, 0.04)',
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  feeExampleEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: MUTED,
    marginBottom: 4,
  },
  feeExampleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  feeExampleLabel: {
    fontSize: 13,
    color: INK,
    fontWeight: '500',
  },
  feeExampleValue: {
    fontSize: 13,
    color: INK,
    fontWeight: '700',
  },
  feeExampleLabelStrong: {
    fontSize: 13,
    color: INK,
    fontWeight: '800',
  },
  feeExampleValueStrong: {
    fontSize: 13,
    color: INK,
    fontWeight: '800',
  },
  feeExampleDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(32, 26, 24, 0.15)',
    marginVertical: 4,
  },
  feeExampleNetLabel: {
    fontSize: 14,
    color: INK,
    fontWeight: '800',
  },
  feeExampleNetValue: {
    fontSize: 16,
    color: GREEN,
    fontWeight: '800',
  },
  feeFinePrint: {
    fontSize: 11,
    color: MUTED,
    lineHeight: 16,
    fontWeight: '500',
    textAlign: 'center',
    paddingTop: 4,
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
  /* === Earnings hero — paired currency stats on accent fill === */
  earningsHero: {
    flexDirection: 'row',
    backgroundColor: ACCENT,
    borderRadius: 18,
    paddingVertical: 18,
    paddingHorizontal: 18,
    marginBottom: 18,
    ...Platform.select({
      ios: {
        shadowColor: ACCENT,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.22,
        shadowRadius: 12,
      },
      android: { elevation: 4 },
    }),
  },
  earningsCol: {
    flex: 1,
    gap: 6,
  },
  earningsLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  earningsEyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: 'rgba(255, 255, 255, 0.85)',
  },
  earningsValueSm: {
    fontSize: 20,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.4,
  },
  earningsFoot: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.78)',
  },
  earningsDivider: {
    width: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
    marginHorizontal: 16,
  },
  /* === Counts strip — operational counts, no card === */
  countsStrip: {
    flexDirection: 'row',
    alignItems: 'stretch',
    paddingHorizontal: 18,
    marginBottom: 18,
  },
  countsCol: {
    flex: 1,
    gap: 6,
  },
  countsLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  countsLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
    color: MUTED,
  },
  countsValue: {
    fontSize: 22,
    fontWeight: '800',
    color: INK,
    letterSpacing: -0.4,
  },
  countsFoot: {
    fontSize: 11,
    fontWeight: '600',
    color: MUTED,
  },
  countsDivider: {
    width: StyleSheet.hairlineWidth,
    backgroundColor: ui.border,
    marginHorizontal: 14,
  },
  /* === Rating row — horizontal pill with star row === */
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: CARD,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(32, 26, 24, 0.07)',
    paddingVertical: 14,
    paddingHorizontal: 16,
    marginBottom: 28,
    ...Platform.select({
      ios: {
        shadowColor: '#201A18',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.04,
        shadowRadius: 4,
      },
      android: { elevation: 1 },
    }),
  },
  ratingLeft: {
    flex: 1,
    gap: 6,
  },
  ratingLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
    color: MUTED,
    textTransform: 'uppercase',
  },
  ratingStars: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  ratingRight: {
    alignItems: 'flex-end',
    gap: 2,
  },
  ratingValue: {
    fontSize: 22,
    fontWeight: '800',
    color: INK,
    letterSpacing: -0.4,
  },
  ratingCount: {
    fontSize: 11,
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
