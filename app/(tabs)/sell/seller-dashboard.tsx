import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import {
    type ComponentProps,
    type ReactNode,
    useCallback,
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
    View,
    type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui/Screen';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import {
    fetchMyActiveListings,
    fetchMyProfile,
    fetchSellerDashboardPayoutStats,
    fetchSellerListingPurchaseCounts,
    fetchSellerOrders,
} from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import type { Listing, Order } from '@/lib/types';

const INK = '#201A18';
const BODY = '#58423A';
const ACCENT = '#A93702';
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

export default function SellerDashboardScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const { user } = useAuth();
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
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

  const load = useCallback(async () => {
    if (!user?.id || !isSupabaseConfigured) {
      setListings([]);
      setDisplayName(null);
      setAvatarUrl(null);
      setStats(null);
      setRecentOrders([]);
      setListingSoldCounts(new Map());
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [rows, profile, sellerStats, orders, soldCounts] = await Promise.all([
        fetchMyActiveListings(user.id),
        fetchMyProfile(user.id),
        fetchSellerDashboardPayoutStats(user.id),
        fetchSellerOrders(user.id, { limit: 3 }),
        fetchSellerListingPurchaseCounts(user.id),
      ]);
      setListings(rows);
      setDisplayName(profile.display_name?.trim() || null);
      setAvatarUrl(profile.avatar_url);
      setStats(sellerStats);
      setRecentOrders(orders);
      setListingSoldCounts(soldCounts);
    } catch {
      setListings([]);
      setStats(null);
      setRecentOrders([]);
      setListingSoldCounts(new Map());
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

  const onBackFallback = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/sell' as const);
  }, [router]);

  const shopLabel = displayName ?? 'Your shop';
  const topListings = useMemo(() => listings.slice(0, 3), [listings]);

  const topSellerListingId = useMemo(() => {
    let bestId: string | null = null;
    let bestSold = -1;
    for (const item of topListings) {
      const sold = listingSoldCounts.get(item.id) ?? 0;
      if (sold > bestSold) {
        bestSold = sold;
        bestId = item.id;
      }
    }
    return bestSold > 0 ? bestId : null;
  }, [topListings, listingSoldCounts]);

  const subHeroText =
    stats != null
      ? `Est. payout ${formatSgd(stats.totalPayoutCents)} from completed sales`
      : 'Your seller overview and latest orders.';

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
                },
              ]}
              numberOfLines={1}>
              Ember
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

        {loading ? (
            <View
              style={[
                styles.loadingBody,
                { paddingBottom: Math.max(insets.bottom, 32) },
              ]}
              accessibilityLabel="Loading seller dashboard">
              <ActivityIndicator size="large" color={ACCENT} />
            </View>
          ) : (
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 32) }]}
              showsVerticalScrollIndicator={false}
              bounces>
              <View style={styles.dashboardBody}>
                <Text style={styles.hello}>Hello, {shopLabel}</Text>
                <Text style={styles.subHero}>{subHeroText}</Text>

                <View style={styles.actionRow}>
                  <Pressable
                    style={styles.actionPill}
                    onPress={() => router.replace('/(tabs)/sell' as const)}
                    accessibilityRole="button">
                    <Ionicons name="add-circle-outline" size={18} color={ACCENT} />
                    <Text style={styles.actionPillText}>Add New Product</Text>
                  </Pressable>
                  <Pressable
                    style={styles.actionPill}
                    onPress={() => router.push('/sell/manage-orders')}
                    accessibilityRole="button">
                    <Ionicons name="receipt-outline" size={18} color={ACCENT} />
                    <Text style={styles.actionPillText}>Manage Orders</Text>
                  </Pressable>
                </View>
                <Pressable
                  style={styles.actionWide}
                  onPress={() => router.push('/sell/seller-analytics')}
                  accessibilityRole="button">
                  <Ionicons name="bar-chart-outline" size={18} color={ACCENT} />
                  <Text style={styles.actionWideText}>View Analytics</Text>
                </Pressable>

                <View style={styles.metricsGrid}>
                  <View style={styles.metricTile}>
                    <Text style={styles.metricTileLabel}>Total Sales</Text>
                    <Text style={styles.metricTileValue}>
                      {stats != null ? formatSgd(stats.totalRevenueCents) : '—'}
                    </Text>
                    <Text style={styles.metricTileStable}>
                      {stats != null ? `${stats.completedOrders} completed` : ''}
                    </Text>
                  </View>
                  <View style={styles.metricTile}>
                    <Text style={styles.metricTileLabel}>Future Payouts</Text>
                    <Text style={styles.metricTileValue}>
                      {stats != null ? formatSgd(stats.totalPayoutCents) : '—'}
                    </Text>
                    <Text style={styles.metricTileStable}>{stats != null ? 'Net after fees' : ''}</Text>
                  </View>
                  <View style={styles.metricTile}>
                    <Text style={styles.metricTileLabel}>Total Orders</Text>
                    <Text style={styles.metricTileValue}>{stats != null ? String(stats.totalOrders) : '—'}</Text>
                    <Text style={styles.metricTileStable}>{stats != null ? 'All time' : ''}</Text>
                  </View>
                  <View style={styles.metricTile}>
                    <Text style={styles.metricTileLabel}>Active Listings</Text>
                    <Text style={styles.metricTileValue}>{stats != null ? String(stats.activeListings) : '—'}</Text>
                    <Text style={styles.metricTileStable}>{stats != null ? 'Live' : ''}</Text>
                  </View>
                </View>

                <View style={styles.sectionHead}>
                  <Text style={styles.sectionTitle}>Product Performance</Text>
                  <Pressable onPress={() => {}} accessibilityRole="button" hitSlop={8}>
                    <Text style={styles.viewAll}>View All</Text>
                  </Pressable>
                </View>

                {topListings.length === 0 ? (
                  <Text style={styles.emptyProducts}>No active listings yet. Publish a product from the Sell tab.</Text>
                ) : (
                  <View style={styles.productList}>
                    {topListings.map((item) => {
                      const sold = listingSoldCounts.get(item.id) ?? 0;
                      return (
                        <View key={item.id} style={styles.productCard}>
                          <Image source={{ uri: item.image_url }} style={styles.productThumb} contentFit="cover" />
                          <View style={styles.productBody}>
                            <View style={styles.productTop}>
                              {item.id === topSellerListingId ? (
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

                <Text style={styles.sectionTitlePad}>Recent Activity</Text>
                <View style={styles.card}>
                  {recentOrders.length === 0 ? (
                    <Text style={styles.emptyActivity}>No recent orders yet.</Text>
                  ) : (
                    recentOrders.map((order, index) => (
                      <View key={order.id}>
                        {index > 0 ? <View style={styles.divider} /> : null}
                        <ActivityRow
                          icon="receipt-outline"
                          title={`Order #${order.order_number}`}
                          meta={`${formatTimeAgo(order.created_at)} · ${formatSgd(order.total_cents)}`}
                        />
                      </View>
                    ))
                  )}
                </View>

                <Text style={styles.tabHint}>Marketplace · Map · Sell · Profile</Text>
              </View>
            </ScrollView>
          )}
      </LinearGradient>
    </Screen>
  );
}

function ActivityRow({
  icon,
  title,
  meta,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  meta: string;
}) {
  return (
    <View style={styles.activityRow}>
      <View style={styles.activityIconWrap}>
        <Ionicons name={icon} size={18} color={ACCENT} />
      </View>
      <View style={styles.activityTextCol}>
        <Text style={styles.activityTitle}>{title}</Text>
        <Text style={styles.activityMeta}>{meta}</Text>
      </View>
    </View>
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
  dashboardBody: {
    paddingHorizontal: 20,
    paddingTop: 16,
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
    marginBottom: 8,
  },
  subHero: {
    fontSize: 15,
    lineHeight: 22,
    color: BODY,
    marginBottom: 20,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 10,
  },
  actionPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: CARD,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(169, 55, 2, 0.2)',
    paddingVertical: 14,
    paddingHorizontal: 10,
  },
  actionPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: ACCENT,
  },
  actionWide: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: CARD,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(169, 55, 2, 0.2)',
    paddingVertical: 14,
    marginBottom: 22,
  },
  actionWideText: {
    fontSize: 14,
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
    flexBasis: '48%',
    minWidth: '48%',
    backgroundColor: CARD,
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: 'rgba(32, 26, 24, 0.06)',
  },
  metricTileLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
    color: MUTED,
    marginBottom: 6,
  },
  metricTileValue: {
    fontSize: 18,
    fontWeight: '800',
    color: INK,
    marginBottom: 4,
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
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: INK,
  },
  sectionTitlePad: {
    fontSize: 18,
    fontWeight: '800',
    color: INK,
    marginBottom: 12,
    marginTop: 8,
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
  },
  productThumb: {
    width: 72,
    height: 72,
    borderRadius: 12,
    backgroundColor: ui.surface2,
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
    backgroundColor: 'rgba(169, 55, 2, 0.12)',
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
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(32, 26, 24, 0.06)',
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
    marginLeft: 44,
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
  activityIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: 'rgba(169, 55, 2, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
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
  tipCard: {
    backgroundColor: 'rgba(169, 55, 2, 0.08)',
    borderRadius: 16,
    padding: 16,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(169, 55, 2, 0.15)',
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
  tabHint: {
    fontSize: 11,
    color: MUTED,
    textAlign: 'center',
    letterSpacing: 0.3,
    paddingBottom: 8,
  },
});
