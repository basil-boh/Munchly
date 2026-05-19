import { Ionicons } from '@expo/vector-icons';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { type ReactNode, useCallback, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Modal,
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
import { UnreadBadge } from '@/components/ui/UnreadBadge';
import { tabScrollContentPaddingBottom } from '@/constants/Navigation';
import { useAuth } from '@/contexts/AuthContext';
import { fetchSellerOrders, fetchSellerStats, isChatOpenForOrder, updateOrderStatus } from '@/lib/api';
import { cancelOrderWithRefund } from '@/lib/stripe';
import { toast } from '@/lib/toast';
import { useUnreadOrderCounts } from '@/lib/useUnreadOrderCounts';
import { isSupabaseConfigured } from '@/lib/env';
import { formatTransactionId } from '@/lib/orderFormat';
import type { Order, OrderStatus } from '@/lib/types';

const INK = '#303333';
const MUTED = '#5D605F';
const BORDER = '#EEEEED';
const CARD = '#FFFFFF';
const METRIC_LABEL = '#58423A';
const METRIC_ACCENT = '#C62828';
/** Primary buttons (CTAs) — same red as seller dashboard */
const BUTTON = '#C62828';

const HIST_INK = '#201A18';
const HIST_BODY = '#58423A';
const HIST_BODY_MUTED = 'rgba(88, 66, 58, 0.6)';
const HIST_BODY_FAINT = 'rgba(88, 66, 58, 0.4)';
const HIST_ACCENT = '#C62828';
const HIST_BORDER_SOFT = 'rgba(224, 192, 181, 0.15)';
const HIST_BORDER_ROW = 'rgba(224, 192, 181, 0.1)';
const HIST_FILTER_BG = '#F8EBE7';
/** Selected month / All time filter pills — soft rose-red, distinct from green/red status badges */
const HIST_RANGE_PILL_ACTIVE_BG = '#FBE9E8';
const HIST_RANGE_PILL_ACTIVE_BORDER = '#E8958F';
const HIST_RANGE_PILL_ACTIVE_TEXT = '#8B1538';
const HIST_GREEN_BADGE_BG = '#DCFCE7';
const HIST_GREEN_BADGE_TEXT = '#15803D';
const HIST_RED_BADGE_BG = '#FFDAD6';
const HIST_RED_BADGE_TEXT = '#BA1A1A';

/** Revenue card fill (solid via gradient). */
const REVENUE_GRADIENT = ['#C62828', '#C62828'] as const;

const MARKET_HERO_GRADIENT_COLORS = [ui.marketHeroFrom, ui.marketHeroTo] as const;

const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;

const ORDER_TABS = [
  { key: 'active' as const, label: 'Active' },
  { key: 'ready' as const, label: 'Ready' },
  { key: 'history' as const, label: 'History' },
];

type OrderTab = (typeof ORDER_TABS)[number]['key'];

type HistoryTimeRange = 'month' | 'all';

const ACTIVE_STATUSES = new Set<OrderStatus>(['pending', 'confirmed', 'preparing']);
const HISTORY_STATUSES = new Set<OrderStatus>(['completed', 'cancelled', 'picked_up']);

const currencyFormatter = new Intl.NumberFormat('en-SG', {
  style: 'currency',
  currency: 'SGD',
});

const dateTimeFormatter = new Intl.DateTimeFormat('en-SG', {
  dateStyle: 'medium',
  timeStyle: 'short',
});

const timeHourFormatter = new Intl.DateTimeFormat('en-SG', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

function formatSgd(cents: number): string {
  return currencyFormatter.format(cents / 100);
}

function buyerDisplayName(order: Order): string {
  const n = order.buyer?.display_name?.trim();
  if (n) return n;
  return 'Buyer';
}

function buyerUsernameLabel(order: Order): string | null {
  const u = order.buyer?.username?.trim();
  if (!u) return null;
  return u.startsWith('@') ? u : `@${u}`;
}

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function activeStatusLabel(status: OrderStatus): string {
  switch (status) {
    case 'pending':
      return 'Pending';
    case 'confirmed':
      return 'Confirmed';
    case 'preparing':
      return 'Preparing';
    default:
      return 'In preparation';
  }
}

function readyStatusLine(order: Order): string {
  return order.delivery_method === 'pickup' ? 'Waiting for pickup' : 'Ready for delivery';
}

function historyStatusMeta(order: Order): { label: string; variant: 'green' | 'red' | 'muted' } {
  switch (order.status) {
    case 'completed':
      return { label: 'Completed', variant: 'green' };
    case 'picked_up':
      return { label: 'Picked up', variant: 'green' };
    case 'cancelled':
      return { label: 'Cancelled', variant: 'red' };
    default:
      return { label: order.status, variant: 'muted' };
  }
}

function isOrderInMonth(iso: string, year: number, month: number): boolean {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return false;
  return d.getFullYear() === year && d.getMonth() === month;
}

type YearMonth = { year: number; month: number };

function compareYearMonth(a: YearMonth, b: YearMonth): number {
  if (a.year !== b.year) return a.year - b.year;
  return a.month - b.month;
}

function formatYearMonthLabel(ym: YearMonth): string {
  const d = new Date(ym.year, ym.month, 1);
  return new Intl.DateTimeFormat('en-SG', { month: 'short', year: 'numeric' }).format(d);
}

function historySubtitle(order: Order): string {
  const n = order.items?.length ?? 0;
  const itemPart = `${n} item${n === 1 ? '' : 's'}`;
  if (order.status === 'cancelled') {
    return `${itemPart} · Order cancelled`;
  }
  const dm =
    order.delivery_method === 'pickup'
      ? order.status === 'picked_up'
        ? 'Pickup completed'
        : 'Pickup'
      : 'Delivery';
  return `${itemPart} · ${dm}`;
}

function OrdersFilterChip({
  active,
  label,
  onPress,
  accessibilityLabel,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
  accessibilityLabel: string;
}) {
  const liquidGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();
  const nativeGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable();
  const tintIdle = liquidGlass ? 'rgba(255,255,255,0.4)' : '#ffffff';
  const inner = (
    <Pressable
      onPress={onPress}
      style={styles.filterChipPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={accessibilityLabel}>
      <Text
        style={[styles.filterChipLabel, active ? styles.filterChipLabelActive : styles.filterChipLabelIdle]}
        numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );

  if (liquidGlass) {
    return (
      <GlassView
        glassEffectStyle="clear"
        isInteractive
        colorScheme="light"
        tintColor={active ? BUTTON : tintIdle}
        style={styles.filterChipGlass}>
        {inner}
      </GlassView>
    );
  }
  if (nativeGlass) {
    return (
      <GlassView
        glassEffectStyle="regular"
        isInteractive
        colorScheme="light"
        tintColor={active ? BUTTON : '#ffffff'}
        style={styles.filterChipGlass}>
        {inner}
      </GlassView>
    );
  }

  return (
    <View style={[styles.filterChipFallback, active && styles.filterChipFallbackActive]}>{inner}</View>
  );
}

/** Label/icon colors: white on tinted liquid/regular glass; solid fallback on Android. */
function historyFilterControlColors(active: boolean): {
  fg: string;
  fgMuted: string;
  weight: '500' | '700';
} {
  const liquidGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();
  const nativeGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable();
  const glass = liquidGlass || nativeGlass;
  if (glass) {
    if (active) {
      return { fg: '#FFFFFF', fgMuted: 'rgba(255,255,255,0.42)', weight: '700' };
    }
    return { fg: HIST_INK, fgMuted: HIST_BODY_FAINT, weight: '500' };
  }
  if (active) {
    return { fg: HIST_RANGE_PILL_ACTIVE_TEXT, fgMuted: HIST_BODY_FAINT, weight: '700' };
  }
  return { fg: HIST_INK, fgMuted: HIST_BODY_FAINT, weight: '500' };
}

function HistoryGlassFilterChip({
  active,
  accessibilityLabel,
  onPress,
  children,
  wide,
}: {
  active: boolean;
  accessibilityLabel: string;
  onPress?: () => void;
  children: ReactNode;
  /** Wider pill for month navigator */
  wide?: boolean;
}) {
  const liquidGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();
  const nativeGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable();
  const tintIdle = liquidGlass ? 'rgba(255,255,255,0.4)' : '#ffffff';
  const tintActive = BUTTON;

  const inner = onPress ? (
    <Pressable
      onPress={onPress}
      style={[styles.histGlassChipPress, styles.histGlassChipRow, wide && styles.histGlassChipPressWide]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={accessibilityLabel}>
      {children}
    </Pressable>
  ) : (
    <View
      style={[styles.histGlassChipPress, styles.histGlassChipRow, wide && styles.histGlassChipPressWide]}
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}>
      {children}
    </View>
  );

  const outerStyle = [styles.histGlassChipOuter, wide && styles.histGlassChipOuterWide];

  if (liquidGlass) {
    return (
      <GlassView
        glassEffectStyle="clear"
        isInteractive
        colorScheme="light"
        tintColor={active ? tintActive : tintIdle}
        style={outerStyle}>
        {inner}
      </GlassView>
    );
  }
  if (nativeGlass) {
    return (
      <GlassView
        glassEffectStyle="regular"
        isInteractive
        colorScheme="light"
        tintColor={active ? tintActive : tintIdle}
        style={outerStyle}>
        {inner}
      </GlassView>
    );
  }
  return (
    <View style={[outerStyle, styles.histFilterPill, active && styles.histFilterPillSelected]}>{inner}</View>
  );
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

export default function ManageOrdersScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const [orderTab, setOrderTab] = useState<OrderTab>('active');
  const [orders, setOrders] = useState<Order[]>([]);
  const [stats, setStats] = useState<{
    totalOrders: number;
    completedOrders: number;
    totalRevenueCents: number;
    activeListings: number;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [statsLoading, setStatsLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const { counts: unreadByOrder } = useUnreadOrderCounts();
  const [historyTimeRange, setHistoryTimeRange] = useState<HistoryTimeRange>('all');
  const [historyMonthY, setHistoryMonthY] = useState(() => {
    const n = new Date();
    return { year: n.getFullYear(), month: n.getMonth() };
  });
  const [historyMonthModalVisible, setHistoryMonthModalVisible] = useState(false);

  const sellerId = user?.id;

  const load = useCallback(async () => {
    if (!sellerId || !isSupabaseConfigured) {
      setOrders([]);
      setStats(null);
      setLoading(false);
      setStatsLoading(false);
      return;
    }
    setLoading(true);
    setStatsLoading(true);
    try {
      const [orderRows, statRow] = await Promise.all([
        fetchSellerOrders(sellerId, { limit: 100 }),
        fetchSellerStats(sellerId),
      ]);
      setOrders(orderRows);
      setStats(statRow);
    } catch {
      setOrders([]);
      setStats(null);
    } finally {
      setLoading(false);
      setStatsLoading(false);
    }
  }, [sellerId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const activeOrders = useMemo(
    () => orders.filter((o) => ACTIVE_STATUSES.has(o.status)),
    [orders]
  );
  const readyOrders = useMemo(() => orders.filter((o) => o.status === 'ready'), [orders]);
  const historyOrders = useMemo(
    () => orders.filter((o) => HISTORY_STATUSES.has(o.status)),
    [orders]
  );

  const filteredHistoryOrders = useMemo(() => {
    if (historyTimeRange === 'all') return historyOrders;
    return historyOrders.filter((o) => isOrderInMonth(o.created_at, historyMonthY.year, historyMonthY.month));
  }, [historyOrders, historyTimeRange, historyMonthY]);

  const historyMonthLabel = useMemo(() => formatYearMonthLabel(historyMonthY), [historyMonthY]);

  /**
   * Newest-first: from the current month back through the same month one year ago
   * (13 months inclusive), e.g. Apr 2025 … Apr 2026 — not tied to order dates.
   */
  const selectableHistoryMonths = useMemo((): YearMonth[] => {
    const now = new Date();
    const end: YearMonth = { year: now.getFullYear(), month: now.getMonth() };
    const startDate = new Date(end.year, end.month - 12, 1);
    const start: YearMonth = { year: startDate.getFullYear(), month: startDate.getMonth() };

    const months: YearMonth[] = [];
    let y = start.year;
    let m = start.month;
    while (compareYearMonth({ year: y, month: m }, end) <= 0) {
      months.push({ year: y, month: m });
      const next = new Date(y, m + 1, 1);
      y = next.getFullYear();
      m = next.getMonth();
    }
    return months.reverse();
  }, [historyMonthModalVisible]);

  const canGoNextHistoryMonth = useMemo(() => {
    const now = new Date();
    if (historyMonthY.year < now.getFullYear()) return true;
    if (historyMonthY.year === now.getFullYear()) return historyMonthY.month < now.getMonth();
    return false;
  }, [historyMonthY]);

  const histGlassMonthNav = useMemo(() => historyFilterControlColors(true), []);
  const histGlassByMonthEntry = useMemo(() => historyFilterControlColors(false), []);
  const histGlassAllTime = useMemo(
    () => historyFilterControlColors(historyTimeRange === 'all'),
    [historyTimeRange]
  );

  const padMetric = (n: number) => (n < 10 ? `0${n}` : String(n));

  const onBackFallback = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/sell/seller-dashboard');
  }, [router]);

  const setHistoryRange = useCallback((range: HistoryTimeRange) => {
    void Haptics.selectionAsync();
    setHistoryTimeRange(range);
  }, []);

  const clearHistoryFilters = useCallback(() => {
    void Haptics.selectionAsync();
    setHistoryTimeRange('all');
    const n = new Date();
    setHistoryMonthY({ year: n.getFullYear(), month: n.getMonth() });
  }, []);

  const goPrevHistoryMonth = useCallback(() => {
    void Haptics.selectionAsync();
    setHistoryMonthY(({ year, month }) => {
      const d = new Date(year, month - 1, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  }, []);

  const goNextHistoryMonth = useCallback(() => {
    if (!canGoNextHistoryMonth) return;
    void Haptics.selectionAsync();
    setHistoryMonthY(({ year, month }) => {
      const d = new Date(year, month + 1, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  }, [canGoNextHistoryMonth]);

  const openHistoryMonthModal = useCallback(() => {
    void Haptics.selectionAsync();
    setHistoryMonthModalVisible(true);
  }, []);

  const pickHistoryMonthFromModal = useCallback((ym: YearMonth) => {
    void Haptics.selectionAsync();
    setHistoryMonthY(ym);
    setHistoryMonthModalVisible(false);
  }, []);

  const advanceStatus = useCallback(
    async (orderId: string, next: OrderStatus) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      setUpdatingId(orderId);
      try {
        await updateOrderStatus(orderId, next);
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        await load();
      } catch {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      } finally {
        setUpdatingId(null);
      }
    },
    [load]
  );

  // Seller cancellation: confirm, then issue an immediate full refund through
  // the server (reverses the seller transfer). Shares the per-order `busy`
  // lock with advanceStatus so the two actions can't fire at once.
  const cancelOrder = useCallback(
    (order: Order) => {
      Alert.alert(
        'Cancel this order?',
        `This refunds ${formatSgd(order.total_cents)} to ${buyerDisplayName(order)} in full and ` +
          `pulls the funds back from your account. This can't be undone.`,
        [
          { text: 'Keep order', style: 'cancel' },
          {
            text: 'Cancel & refund',
            style: 'destructive',
            onPress: async () => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              setUpdatingId(order.id);
              try {
                await cancelOrderWithRefund(order.id);
                void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                toast.success({
                  title: 'Order cancelled',
                  message: 'The buyer has been refunded in full.',
                });
                await load();
              } catch (err) {
                void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
                toast.error({
                  title: 'Could not cancel order',
                  message: err instanceof Error ? err.message : 'Please try again.',
                });
              } finally {
                setUpdatingId(null);
              }
            },
          },
        ],
      );
    },
    [load]
  );

  const contentGap = orderTab === 'history' ? 32 : 20;
  const bottomPad = tabScrollContentPaddingBottom(insets);

  const showConfiguredEmpty = !isSupabaseConfigured || !sellerId;
  const initialLoading = !showConfiguredEmpty && loading && orders.length === 0;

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
                  <Ionicons name="chevron-back" size={26} color={BUTTON} />
                </Pressable>
              </BackButtonChrome>
            </View>
            <Text
              style={[
                styles.topNavTitle,
                {
                  zIndex: 1,
                  fontSize: 18,
                  letterSpacing: 0.35,
                  fontWeight: '800',
                },
              ]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}>
              Manage Orders
            </Text>
            <View style={[styles.topNavSide, { zIndex: 1 }]} />
          </View>
          <View style={styles.heroStrip}>
            <Text style={styles.heroSubline}>Active, ready & history</Text>
          </View>
        </LinearGradient>

        <View style={styles.mainColumn}>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[
              orderTab === 'history' ? styles.scrollContentHistory : styles.scrollContent,
              { paddingBottom: bottomPad, gap: contentGap },
            ]}
            showsVerticalScrollIndicator={false}>
          <View style={styles.segmentRow}>
            {ORDER_TABS.map(({ key, label }) => (
              <OrdersFilterChip
                key={key}
                active={orderTab === key}
                label={label}
                onPress={() => setOrderTab(key)}
                accessibilityLabel={`Orders: ${label}`}
              />
            ))}
          </View>

          {showConfiguredEmpty ? (
            <View style={styles.activePlaceholder}>
              <Ionicons name="cloud-offline-outline" size={40} color={METRIC_ACCENT} />
              <Text style={styles.activePlaceholderTitle}>
                {!isSupabaseConfigured ? 'Backend not configured' : 'Sign in required'}
              </Text>
              <Text style={styles.activePlaceholderBody}>
                {!isSupabaseConfigured
                  ? 'Configure Supabase to load seller orders.'
                  : 'Sign in to load and manage your orders.'}
              </Text>
            </View>
          ) : initialLoading ? (
            <View style={styles.loadingBlock}>
              <ActivityIndicator size="large" color={METRIC_ACCENT} />
              <Text style={styles.loadingHint}>Loading orders…</Text>
            </View>
          ) : null}

          {!showConfiguredEmpty && !initialLoading && orderTab === 'active' ? (
            <>
              <View style={styles.activeSummaryCard}>
                <View style={styles.activeSummaryIconCircle}>
                  <Ionicons name="flame" size={26} color={BUTTON} />
                </View>
                <View style={styles.activeSummaryCenter}>
                  <Text style={styles.activeSummaryTitle}>In the kitchen</Text>
                  <Text style={styles.activeSummarySubtitle}>
                    {activeOrders.length === 0
                      ? 'New orders show up here as soon as buyers place them.'
                      : 'Keep cooking — mark ready when each order can go out.'}
                  </Text>
                </View>
                <View style={styles.activeSummaryCountBadge}>
                  <Text style={styles.activeSummaryCount}>{padMetric(activeOrders.length)}</Text>
                </View>
              </View>

              <View style={styles.activeQueueIntro}>
                <Text style={styles.activeQueueKicker}>Working on</Text>
                <Text style={styles.activeQueueHeadline}>Active orders</Text>
              </View>

              {loading && orders.length > 0 ? (
                <View style={styles.inlineLoading}>
                  <ActivityIndicator size="small" color={METRIC_ACCENT} />
                </View>
              ) : null}
              {activeOrders.length === 0 ? (
                <View style={styles.activeEmptyWrap}>
                  <View style={styles.activeEmptyIconCircle}>
                    <Ionicons name="restaurant-outline" size={34} color={BUTTON} />
                  </View>
                  <Text style={styles.activePlaceholderTitle}>Nothing in the kitchen</Text>
                  <Text style={styles.activePlaceholderBody}>
                    Pending, confirmed, and preparing orders will appear here so you can track what is still cooking.
                  </Text>
                </View>
              ) : (
                activeOrders.map((order) => {
                  const name = buyerDisplayName(order);
                  const usernameLabel = buyerUsernameLabel(order);
                  const busy = updatingId === order.id;
                  const isPickup = order.delivery_method === 'pickup';
                  const created = new Date(order.created_at);
                  const timeLabel = Number.isNaN(created.getTime())
                    ? '—'
                    : timeHourFormatter.format(created);
                  return (
                    <View key={order.id} style={styles.orderCard}>
                      <View style={styles.orderRowHeader}>
                        {order.buyer?.avatar_url ? (
                          <Image
                            source={{ uri: order.buyer.avatar_url }}
                            style={[styles.avatarSmImg, styles.avatarRingActive]}
                            contentFit="cover"
                          />
                        ) : (
                          <View style={[styles.avatarSm, styles.avatarRingActive]}>
                            <Text style={styles.avatarSmText}>{initialsFromName(name)}</Text>
                          </View>
                        )}
                        <View style={styles.orderHeaderText}>
                          <Text style={styles.customerNameFlat}>{name}</Text>
                          {usernameLabel ? (
                            <Text style={styles.histBuyerUsername} numberOfLines={1}>
                              {usernameLabel}
                            </Text>
                          ) : null}
                          <View style={styles.activeOrderTimeMeta}>
                            <Ionicons name="time-outline" size={14} color={BUTTON} />
                            <Text style={styles.activeOrderTimeMetaText}>Order · {timeLabel}</Text>
                          </View>
                        </View>
                        <View style={styles.readyFulfillmentPill}>
                          <Ionicons
                            name={isPickup ? 'storefront-outline' : 'bicycle-outline'}
                            size={13}
                            color={METRIC_LABEL}
                          />
                          <Text style={styles.readyFulfillmentPillText}>
                            {isPickup ? 'Pickup' : 'Delivery'}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.statusLine}>{activeStatusLabel(order.status)}</Text>
                      <Text style={styles.orderId}>{formatTransactionId(order.order_number)}</Text>

                      {order.pickup_date ? (
                        <View style={styles.pickupInfoRow}>
                          <Ionicons name="calendar-outline" size={15} color={BUTTON} />
                          <Text style={styles.pickupInfoText}>
                            Pickup: {new Date(order.pickup_date + 'T00:00:00').toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short' })}
                            {order.pickup_start_time && order.pickup_end_time ? `, ${order.pickup_start_time.slice(0, 5)}–${order.pickup_end_time.slice(0, 5)}` : ''}
                          </Text>
                        </View>
                      ) : null}

                      <View style={styles.lineItems}>
                        {(order.items ?? []).map((item) => (
                          <View key={item.id} style={styles.lineItem}>
                            <Text style={styles.lineQty}>
                              {item.quantity}× {item.title}
                            </Text>
                            <Text style={styles.lineDesc}>{formatSgd(item.unit_price_cents)} each</Text>
                          </View>
                        ))}
                      </View>

                      <View style={styles.totalRow}>
                        <Text style={styles.totalLabel}>Total Amount</Text>
                        <Text style={styles.totalValue}>{formatSgd(order.total_cents)}</Text>
                      </View>

                      <View style={styles.orderActionsRow}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Message customer"
                          disabled={!isChatOpenForOrder(order)}
                          onPress={() => router.push(`/chat/${order.id}`)}
                          style={({ pressed }) => [
                            styles.secondaryBtn,
                            !isChatOpenForOrder(order) && styles.secondaryBtnDisabled,
                            pressed && isChatOpenForOrder(order) && { opacity: 0.88 },
                          ]}>
                          <Ionicons
                            name="chatbubble-outline"
                            size={16}
                            color={isChatOpenForOrder(order) ? BUTTON : MUTED}
                          />
                          <Text
                            style={[
                              styles.secondaryBtnText,
                              !isChatOpenForOrder(order) && styles.secondaryBtnTextDisabled,
                            ]}>
                            Message
                          </Text>
                          {isChatOpenForOrder(order) ? (
                            <UnreadBadge count={unreadByOrder[order.id] ?? 0} />
                          ) : null}
                        </Pressable>
                        <Pressable
                          style={[styles.primaryBtn, styles.primaryBtnFlex, busy && styles.primaryBtnDisabled]}
                          accessibilityRole="button"
                          accessibilityState={{ disabled: busy }}
                          disabled={busy}
                          onPress={() => void advanceStatus(order.id, 'ready')}>
                          {busy ? (
                            <ActivityIndicator color="#FFF7F5" />
                          ) : (
                            <Text style={styles.primaryBtnText}>Mark as Ready</Text>
                          )}
                        </Pressable>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Cancel order and refund buyer"
                        disabled={busy}
                        onPress={() => cancelOrder(order)}
                        style={({ pressed }) => [
                          styles.cancelOrderBtn,
                          busy && { opacity: 0.5 },
                          pressed && !busy && { opacity: 0.7 },
                        ]}>
                        <Ionicons name="close-circle-outline" size={15} color="#B91C1C" />
                        <Text style={styles.cancelOrderBtnText}>Cancel order &amp; refund buyer</Text>
                      </Pressable>
                    </View>
                  );
                })
              )}
            </>
          ) : null}

          {!showConfiguredEmpty && !initialLoading && orderTab === 'ready' ? (
            <>
              <View style={styles.readySummaryCard}>
                <View style={styles.readySummaryIconCircle}>
                  <Ionicons name="bag-check-outline" size={26} color={HIST_GREEN_BADGE_TEXT} />
                </View>
                <View style={styles.readySummaryCenter}>
                  <Text style={styles.readySummaryTitle}>Handover queue</Text>
                  <Text style={styles.readySummarySubtitle}>
                    {readyOrders.length === 0
                      ? 'When you mark an order ready, it appears here.'
                      : 'Tap below when the buyer has picked up or received their order.'}
                  </Text>
                </View>
                <View style={styles.readySummaryCountBadge}>
                  <Text style={styles.readySummaryCount}>{padMetric(readyOrders.length)}</Text>
                </View>
              </View>

              <View style={styles.readyQueueIntro}>
                <Text style={styles.readyQueueKicker}>Up next</Text>
                <Text style={styles.readyQueueHeadline}>Ready for pickup</Text>
              </View>

              {loading && orders.length > 0 ? (
                <View style={styles.inlineLoading}>
                  <ActivityIndicator size="small" color={METRIC_ACCENT} />
                </View>
              ) : null}

              {readyOrders.length === 0 ? (
                <View style={styles.readyEmptyWrap}>
                  <View style={styles.readyEmptyIconCircle}>
                    <Ionicons name="checkmark-done-outline" size={34} color={HIST_GREEN_BADGE_TEXT} />
                  </View>
                  <Text style={styles.activePlaceholderTitle}>All caught up</Text>
                  <Text style={styles.activePlaceholderBody}>
                    Orders you mark as ready will show up here until they are picked up or delivered.
                  </Text>
                </View>
              ) : (
                readyOrders.map((order) => {
                  const name = buyerDisplayName(order);
                  const usernameLabel = buyerUsernameLabel(order);
                  const busy = updatingId === order.id;
                  const isPickup = order.delivery_method === 'pickup';
                  const created = new Date(order.created_at);
                  const timeLabel = Number.isNaN(created.getTime())
                    ? '—'
                    : timeHourFormatter.format(created);

                  return (
                    <View key={order.id} style={styles.orderCard}>
                      <View style={styles.orderRowHeader}>
                        {order.buyer?.avatar_url ? (
                          <Image
                            source={{ uri: order.buyer.avatar_url }}
                            style={[styles.avatarSmImg, styles.avatarRingReady]}
                            contentFit="cover"
                          />
                        ) : (
                          <View style={[styles.avatarSm, styles.avatarRingReady]}>
                            <Text style={styles.avatarSmText}>{initialsFromName(name)}</Text>
                          </View>
                        )}
                        <View style={styles.orderHeaderText}>
                          <Text style={styles.customerNameFlat}>{name}</Text>
                          {usernameLabel ? (
                            <Text style={styles.histBuyerUsername} numberOfLines={1}>
                              {usernameLabel}
                            </Text>
                          ) : null}
                          {isPickup ? (
                            <View style={styles.readyOrderTimeMeta}>
                              <Ionicons name="time-outline" size={14} color={HIST_GREEN_BADGE_TEXT} />
                              <Text style={styles.readyOrderTimeMetaText}>Order · {timeLabel}</Text>
                            </View>
                          ) : null}
                        </View>
                        <View style={styles.readyFulfillmentPill}>
                          <Ionicons
                            name={isPickup ? 'storefront-outline' : 'bicycle-outline'}
                            size={13}
                            color={METRIC_LABEL}
                          />
                          <Text style={styles.readyFulfillmentPillText}>
                            {isPickup ? 'Pickup' : 'Delivery'}
                          </Text>
                        </View>
                      </View>
                      <Text style={styles.statusLineReady}>{readyStatusLine(order)}</Text>
                      <Text style={styles.orderId}>{formatTransactionId(order.order_number)}</Text>

                      {order.pickup_date ? (
                        <View style={styles.pickupInfoRow}>
                          <Ionicons name="calendar-outline" size={15} color={BUTTON} />
                          <Text style={styles.pickupInfoText}>
                            Pickup: {new Date(order.pickup_date + 'T00:00:00').toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short' })}
                            {order.pickup_start_time && order.pickup_end_time ? `, ${order.pickup_start_time.slice(0, 5)}–${order.pickup_end_time.slice(0, 5)}` : ''}
                          </Text>
                        </View>
                      ) : null}

                      <View style={styles.lineItems}>
                        {(order.items ?? []).map((item) => (
                          <View key={item.id} style={styles.lineItem}>
                            <Text style={styles.lineQty}>
                              {item.quantity}× {item.title}
                            </Text>
                            <Text style={styles.lineDesc}>{formatSgd(item.unit_price_cents)} each</Text>
                          </View>
                        ))}
                      </View>

                      <View style={styles.totalRow}>
                        <Text style={styles.totalLabel}>Total Amount</Text>
                        <Text style={styles.totalValue}>{formatSgd(order.total_cents)}</Text>
                      </View>

                      <View style={styles.orderActionsRow}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel="Message customer"
                          disabled={!isChatOpenForOrder(order)}
                          onPress={() => router.push(`/chat/${order.id}`)}
                          style={({ pressed }) => [
                            styles.secondaryBtn,
                            !isChatOpenForOrder(order) && styles.secondaryBtnDisabled,
                            pressed && isChatOpenForOrder(order) && { opacity: 0.88 },
                          ]}>
                          <Ionicons
                            name="chatbubble-outline"
                            size={16}
                            color={isChatOpenForOrder(order) ? BUTTON : MUTED}
                          />
                          <Text
                            style={[
                              styles.secondaryBtnText,
                              !isChatOpenForOrder(order) && styles.secondaryBtnTextDisabled,
                            ]}>
                            Message
                          </Text>
                          {isChatOpenForOrder(order) ? (
                            <UnreadBadge count={unreadByOrder[order.id] ?? 0} />
                          ) : null}
                        </Pressable>
                        <Pressable
                          style={[styles.primaryBtn, styles.primaryBtnFlex, busy && styles.primaryBtnDisabled]}
                          accessibilityRole="button"
                          accessibilityState={{ disabled: busy }}
                          disabled={busy}
                          onPress={() => void advanceStatus(order.id, 'picked_up')}>
                          {busy ? (
                            <ActivityIndicator color="#FFF7F5" />
                          ) : (
                            <Text style={styles.primaryBtnText}>Mark as Picked Up</Text>
                          )}
                        </Pressable>
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Cancel order and refund buyer"
                        disabled={busy}
                        onPress={() => cancelOrder(order)}
                        style={({ pressed }) => [
                          styles.cancelOrderBtn,
                          busy && { opacity: 0.5 },
                          pressed && !busy && { opacity: 0.7 },
                        ]}>
                        <Ionicons name="close-circle-outline" size={15} color="#B91C1C" />
                        <Text style={styles.cancelOrderBtnText}>Cancel order &amp; refund buyer</Text>
                      </Pressable>
                    </View>
                  );
                })
              )}
            </>
          ) : null}

          {!showConfiguredEmpty && !initialLoading && orderTab === 'history' ? (
            <>
              <View style={styles.histBentoWrap}>
                <View style={styles.histStatsRow}>
                  <View style={[styles.histLifetimeCard, styles.histStatHalf]}>
                    <View style={styles.histLifetimeTop}>
                      <Text style={styles.histLifetimeLabel}>All-time orders</Text>
                      <View style={styles.histOrdersHeroRow}>
                        <Text style={styles.histOrdersHeroNumCompact} adjustsFontSizeToFit numberOfLines={1}>
                          {statsLoading ? '—' : stats?.totalOrders ?? 0}
                        </Text>
                        <Text style={styles.histOrdersHeroWordCompact}>orders</Text>
                      </View>
                    </View>
                    <View style={styles.histLifetimeFooter}>
                      <View style={styles.histTopSellerPill}>
                        <Ionicons name="checkmark-circle" size={12} color={HIST_GREEN_BADGE_TEXT} />
                        <Text style={styles.histTopSellerText}>
                          {statsLoading ? '…' : `${stats?.completedOrders ?? 0} done`}
                        </Text>
                      </View>
                    </View>
                  </View>

                  <LinearGradient
                    colors={REVENUE_GRADIENT}
                    start={{ x: 0.15, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={[styles.histRevenueCard, styles.histStatHalf]}>
                    <Text style={styles.histRevenueLabel}>Revenue</Text>
                    <View style={styles.histRevenueAmountBlock}>
                      <Text
                        style={styles.histRevenueAmountCompact}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.65}>
                        {statsLoading ? '—' : formatSgd(stats?.totalRevenueCents ?? 0)}
                      </Text>
                    </View>
                    <View style={styles.histRevenueBadge}>
                      <Ionicons name="storefront-outline" size={11} color="#FFFFFF" />
                      <Text style={styles.histRevenueBadgeText} numberOfLines={1}>
                        {statsLoading ? '…' : `${stats?.activeListings ?? 0} listings`}
                      </Text>
                    </View>
                  </LinearGradient>
                </View>
              </View>

              <View style={styles.histPastOrdersSection}>
                <View style={styles.histPastOrdersHead}>
                  <View style={styles.histPastOrdersHeadText}>
                    <Text style={styles.histPastOrdersKicker}>Past orders</Text>
                    <Text style={styles.histPastOrdersSub}>Completed, picked up & cancelled</Text>
                  </View>
                </View>

                <View style={styles.histFilterRowWrap}>
                  <View style={styles.histFilterRow}>
                    <View style={styles.histFilterLeft}>
                      <HistoryGlassFilterChip
                        active={historyTimeRange === 'all'}
                        onPress={() => setHistoryRange('all')}
                        accessibilityLabel="Filter past orders: all time">
                        <Text
                          style={{
                            fontSize: 14,
                            lineHeight: 20,
                            color: histGlassAllTime.fg,
                            fontWeight: histGlassAllTime.weight,
                          }}>
                          All time
                        </Text>
                        <Ionicons name="time-outline" size={16} color={histGlassAllTime.fg} />
                      </HistoryGlassFilterChip>
                      {historyTimeRange === 'month' ? (
                        <HistoryGlassFilterChip
                          active
                          wide
                          accessibilityLabel={`Past orders for ${historyMonthLabel}`}>
                          <Pressable
                            onPress={goPrevHistoryMonth}
                            style={styles.histMonthNavArrow}
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel="Previous month">
                            <Ionicons name="chevron-back" size={18} color={histGlassMonthNav.fg} />
                          </Pressable>
                          <Pressable
                            onPress={openHistoryMonthModal}
                            style={styles.histMonthNavLabelHit}
                            hitSlop={6}
                            accessibilityRole="button"
                            accessibilityLabel={`Choose month, ${historyMonthLabel}`}>
                            <Text
                              style={[
                                styles.histMonthNavLabelText,
                                { color: histGlassMonthNav.fg, fontWeight: histGlassMonthNav.weight },
                              ]}
                              numberOfLines={1}>
                              {historyMonthLabel}
                            </Text>
                            <Ionicons name="chevron-down" size={14} color={histGlassMonthNav.fg} />
                          </Pressable>
                          <Pressable
                            onPress={goNextHistoryMonth}
                            disabled={!canGoNextHistoryMonth}
                            style={[styles.histMonthNavArrow, !canGoNextHistoryMonth && styles.histMonthNavArrowDisabled]}
                            hitSlop={8}
                            accessibilityRole="button"
                            accessibilityLabel="Next month"
                            accessibilityState={{ disabled: !canGoNextHistoryMonth }}>
                            <Ionicons
                              name="chevron-forward"
                              size={18}
                              color={canGoNextHistoryMonth ? histGlassMonthNav.fg : histGlassMonthNav.fgMuted}
                            />
                          </Pressable>
                        </HistoryGlassFilterChip>
                      ) : (
                        <HistoryGlassFilterChip
                          active={false}
                          onPress={() => setHistoryRange('month')}
                          accessibilityLabel="View past orders by month">
                          <Text
                            style={{
                              fontSize: 14,
                              lineHeight: 20,
                              color: histGlassByMonthEntry.fg,
                              fontWeight: histGlassByMonthEntry.weight,
                            }}>
                            By month
                          </Text>
                          <Ionicons name="calendar-outline" size={16} color={histGlassByMonthEntry.fg} />
                        </HistoryGlassFilterChip>
                      )}
                    </View>
                    <Pressable
                      onPress={clearHistoryFilters}
                      style={styles.histClearRow}
                      accessibilityRole="button"
                      hitSlop={8}
                      accessibilityLabel="Clear time filter">
                      <Ionicons name="options-outline" size={16} color={HIST_ACCENT} />
                      <Text style={styles.histClearText}>Clear</Text>
                    </Pressable>
                  </View>
                </View>

                {loading && orders.length > 0 ? (
                  <View style={styles.inlineLoading}>
                    <ActivityIndicator size="small" color={HIST_ACCENT} />
                  </View>
                ) : null}

                <View style={styles.histListGap}>
                {historyOrders.length === 0 ? (
                  <View style={styles.histEmptyWrap}>
                    <View style={styles.histEmptyIconWrap}>
                      <Ionicons name="receipt-outline" size={32} color={HIST_BODY_MUTED} />
                    </View>
                    <Text style={styles.histEmptyTitle}>No history yet</Text>
                    <Text style={styles.histEmptyText}>
                      Completed, picked up, and cancelled orders will appear here.
                    </Text>
                  </View>
                ) : filteredHistoryOrders.length === 0 ? (
                  <View style={styles.histEmptyWrap}>
                    <View style={styles.histEmptyIconWrap}>
                      <Ionicons name="calendar-outline" size={32} color={HIST_BODY_MUTED} />
                    </View>
                    <Text style={styles.histEmptyTitle}>No orders in {historyMonthLabel}</Text>
                    <Text style={styles.histEmptyText}>
                      Tap the month to pick a date, use the arrows, or switch to All time for your full history.
                    </Text>
                  </View>
                ) : (
                  filteredHistoryOrders.map((order) => {
                    const name = buyerDisplayName(order);
                    const usernameLabel = buyerUsernameLabel(order);
                    const meta = historyStatusMeta(order);
                    const dt = new Date(order.created_at);
                    const metaStr = Number.isNaN(dt.getTime()) ? '' : dateTimeFormatter.format(dt);
                    const cancelled = order.status === 'cancelled';

                    return (
                      <Pressable
                        key={order.id}
                        onPress={() => router.push(`/sell/order-details/${order.id}`)}
                        style={({ pressed }) => [styles.histOrderCard, pressed && styles.histOrderCardPressed]}
                        accessibilityRole="button"
                        accessibilityLabel={`View details for order ${order.order_number}`}>
                        <View style={styles.histOrderMain}>
                          <View style={styles.histOrderRow}>
                            {order.buyer?.avatar_url ? (
                              cancelled ? (
                                <View style={styles.histThumbDim}>
                                  <Image
                                    source={{ uri: order.buyer.avatar_url }}
                                    style={styles.histThumbInner}
                                    contentFit="cover"
                                  />
                                </View>
                              ) : (
                                <Image
                                  source={{ uri: order.buyer.avatar_url }}
                                  style={styles.histThumb}
                                  contentFit="cover"
                                />
                              )
                            ) : (
                              <View style={[styles.histThumb, styles.histThumbInitials]}>
                                <Text style={styles.histThumbInitialsText}>{initialsFromName(name)}</Text>
                              </View>
                            )}
                            <View style={styles.histOrderBody}>
                              <View style={styles.histNameRow}>
                                <View style={styles.histNameBlock}>
                                  <Text style={styles.histNameText} numberOfLines={2}>
                                    {name}
                                  </Text>
                                  {usernameLabel ? (
                                    <Text style={styles.histBuyerUsername} numberOfLines={1}>
                                      {usernameLabel}
                                    </Text>
                                  ) : null}
                                </View>
                                {meta.variant === 'green' ? (
                                  <View style={styles.histBadgeGreen}>
                                    <Text style={styles.histBadgeGreenText}>{meta.label}</Text>
                                  </View>
                                ) : meta.variant === 'red' ? (
                                  <View style={styles.histBadgeRed}>
                                    <Text style={styles.histBadgeRedText}>{meta.label}</Text>
                                  </View>
                                ) : null}
                              </View>
                              <Text style={styles.histOrderId} numberOfLines={1}>
                                {formatTransactionId(order.order_number)}
                              </Text>
                              <Text
                                style={cancelled ? styles.histOrderSubRed : styles.histOrderSub}
                                numberOfLines={cancelled ? 2 : 1}>
                                {historySubtitle(order)}
                              </Text>
                              <Text style={styles.histOrderMeta}>{metaStr}</Text>
                              {order.pickup_date ? (
                                <Text style={styles.histPickupMeta} numberOfLines={1}>
                                  Pickup: {new Date(order.pickup_date + 'T00:00:00').toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short' })}
                                  {order.pickup_start_time && order.pickup_end_time ? `, ${order.pickup_start_time.slice(0, 5)}–${order.pickup_end_time.slice(0, 5)}` : ''}
                                </Text>
                              ) : null}
                            </View>
                          </View>
                          <View style={styles.histOrderFooter}>
                            <Text style={cancelled ? styles.histPriceStruck : styles.histPriceBold}>
                              {formatSgd(order.total_cents)}
                            </Text>
                            <Pressable
                              onPress={() => router.push(`/sell/order-details/${order.id}`)}
                              style={cancelled ? styles.histViewDetailsMuted : styles.histViewDetails}
                              accessibilityRole="button">
                              <Text
                                style={cancelled ? styles.histViewDetailsTextMuted : styles.histViewDetailsText}>
                                View details
                              </Text>
                              <Ionicons
                                name="chevron-forward"
                                size={14}
                                color={cancelled ? HIST_BODY : HIST_ACCENT}
                              />
                            </Pressable>
                          </View>
                        </View>
                      </Pressable>
                    );
                  })
                )}
                </View>
              </View>
            </>
          ) : null}
          </ScrollView>
        </View>
      </View>

      <Modal
        visible={historyMonthModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setHistoryMonthModalVisible(false)}>
        <View style={styles.histMonthModalRoot}>
          <Pressable
            style={StyleSheet.absoluteFillObject}
            onPress={() => setHistoryMonthModalVisible(false)}
            accessibilityLabel="Dismiss month picker"
            accessibilityRole="button"
          />
          <View style={styles.histMonthModalCard}>
            <View style={styles.histMonthModalHeader}>
              <Text style={styles.histMonthModalTitle}>Choose month</Text>
              <Pressable
                onPress={() => setHistoryMonthModalVisible(false)}
                accessibilityRole="button"
                accessibilityLabel="Cancel"
                hitSlop={8}>
                <Text style={styles.histMonthModalCancel}>Cancel</Text>
              </Pressable>
            </View>
            <ScrollView
              style={styles.histMonthModalScroll}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled">
              {selectableHistoryMonths.map((ym) => {
                const sel = ym.year === historyMonthY.year && ym.month === historyMonthY.month;
                const label = formatYearMonthLabel(ym);
                return (
                  <Pressable
                    key={`${ym.year}-${ym.month}`}
                    onPress={() => pickHistoryMonthFromModal(ym)}
                    style={[styles.histMonthModalRow, sel && styles.histMonthModalRowSelected]}
                    accessibilityRole="button"
                    accessibilityState={{ selected: sel }}>
                    <Text style={[styles.histMonthModalRowText, sel && styles.histMonthModalRowTextSelected]}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  /** Same shell as seller dashboard: white page + rounded gradient header band only. */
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
  scroll: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  heroStrip: {
    paddingTop: 2,
    paddingBottom: 0,
  },
  heroSubline: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600',
    color: ui.listingBody,
    opacity: 0.95,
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
    lineHeight: 24,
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
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 15,
  },
  scrollContentHistory: {
    paddingHorizontal: 20,
    paddingTop: 18,
  },
  segmentRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
  },
  filterChipGlass: {
    maxWidth: 200,
    alignSelf: 'flex-start',
    borderRadius: 9999,
    overflow: 'hidden',
  },
  filterChipPress: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filterChipLabel: {
    fontSize: 14,
    lineHeight: 20,
  },
  filterChipLabelActive: {
    fontWeight: '700',
    color: ui.accentText,
  },
  filterChipLabelIdle: {
    fontWeight: '500',
    color: ui.label,
  },
  filterChipFallback: {
    maxWidth: 200,
    alignSelf: 'flex-start',
    borderRadius: 9999,
    borderWidth: 1,
    borderColor: ui.border,
    backgroundColor: ui.surface2,
    overflow: 'hidden',
  },
  filterChipFallbackActive: {
    borderColor: BUTTON,
    backgroundColor: BUTTON,
  },
  activePlaceholder: {
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 16,
    gap: 12,
  },
  activePlaceholderTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: INK,
  },
  activePlaceholderBody: {
    fontSize: 14,
    lineHeight: 22,
    color: MUTED,
    textAlign: 'center',
  },
  loadingBlock: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    gap: 12,
  },
  loadingHint: {
    fontSize: 14,
    color: MUTED,
    fontWeight: '500',
  },
  inlineLoading: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  histEmptyWrap: {
    paddingVertical: 32,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 10,
  },
  histEmptyIconWrap: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: 'rgba(32, 26, 24, 0.05)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  histEmptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: HIST_INK,
    textAlign: 'center',
  },
  histEmptyText: {
    fontSize: 14,
    lineHeight: 22,
    color: HIST_BODY,
    textAlign: 'center',
    maxWidth: 280,
  },
  activeSummaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 16,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: '#FFF5F4',
    borderWidth: 1,
    borderColor: 'rgba(198, 40, 40, 0.16)',
    alignSelf: 'stretch',
    ...Platform.select({
      ios: {
        shadowColor: '#301010',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
      },
      android: { elevation: 2 },
      default: {},
    }),
  },
  activeSummaryIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(198, 40, 40, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeSummaryCenter: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  activeSummaryTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: INK,
    letterSpacing: -0.2,
  },
  activeSummarySubtitle: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: MUTED,
  },
  activeSummaryCountBadge: {
    minWidth: 48,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: 'rgba(198, 40, 40, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  activeSummaryCount: {
    fontSize: 22,
    fontWeight: '800',
    color: BUTTON,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  activeQueueIntro: {
    gap: 4,
    marginTop: 2,
    marginBottom: 2,
  },
  activeQueueKicker: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: MUTED,
  },
  activeQueueHeadline: {
    fontSize: 15,
    fontWeight: '700',
    color: INK,
    letterSpacing: -0.1,
  },
  activeEmptyWrap: {
    alignItems: 'center',
    paddingVertical: 36,
    paddingHorizontal: 16,
    gap: 12,
  },
  activeEmptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 24,
    backgroundColor: 'rgba(198, 40, 40, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  readySummaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 16,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: '#EEF6F0',
    borderWidth: 1,
    borderColor: 'rgba(21, 128, 61, 0.18)',
    alignSelf: 'stretch',
    ...Platform.select({
      ios: {
        shadowColor: '#1a3d28',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
      },
      android: { elevation: 2 },
      default: {},
    }),
  },
  readySummaryIconCircle: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: 'rgba(21, 128, 61, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  readySummaryCenter: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  readySummaryTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: INK,
    letterSpacing: -0.2,
  },
  readySummarySubtitle: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: MUTED,
  },
  readySummaryCountBadge: {
    minWidth: 48,
    minHeight: 48,
    borderRadius: 14,
    backgroundColor: CARD,
    borderWidth: 1,
    borderColor: 'rgba(21, 128, 61, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  readySummaryCount: {
    fontSize: 22,
    fontWeight: '800',
    color: HIST_GREEN_BADGE_TEXT,
    letterSpacing: -0.5,
    fontVariant: ['tabular-nums'],
  },
  readyQueueIntro: {
    gap: 4,
    marginTop: 2,
    marginBottom: 2,
  },
  readyQueueKicker: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: MUTED,
  },
  readyQueueHeadline: {
    fontSize: 15,
    fontWeight: '700',
    color: INK,
    letterSpacing: -0.1,
  },
  readyEmptyWrap: {
    alignItems: 'center',
    paddingVertical: 36,
    paddingHorizontal: 16,
    gap: 12,
  },
  readyEmptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 24,
    backgroundColor: 'rgba(21, 128, 61, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  orderCard: {
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: BORDER,
    gap: 12,
    shadowColor: '#303333',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 2,
  },
  activeOrderTimeMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  activeOrderTimeMetaText: {
    fontSize: 13,
    fontWeight: '600',
    color: BUTTON,
  },
  readyOrderTimeMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 4,
  },
  readyOrderTimeMetaText: {
    fontSize: 13,
    fontWeight: '600',
    color: HIST_GREEN_BADGE_TEXT,
  },
  readyFulfillmentPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 6,
    paddingHorizontal: 11,
    borderRadius: 999,
    backgroundColor: 'rgba(88, 66, 58, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(88, 66, 58, 0.1)',
  },
  readyFulfillmentPillText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
    color: METRIC_LABEL,
  },
  customerNameFlat: {
    fontSize: 17,
    fontWeight: '700',
    color: INK,
  },
  statusLine: {
    fontSize: 14,
    fontWeight: '500',
    color: BUTTON,
  },
  statusLineReady: {
    fontSize: 14,
    fontWeight: '600',
    color: HIST_GREEN_BADGE_TEXT,
  },
  orderId: {
    fontSize: 13,
    fontWeight: '600',
    color: MUTED,
  },
  pickupInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: 'rgba(242, 107, 56, 0.08)',
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  pickupInfoText: {
    fontSize: 13,
    fontWeight: '600',
    color: BUTTON,
  },
  orderRowHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  avatarSm: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(198, 40, 40, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarSmImg: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(198, 40, 40, 0.08)',
  },
  /** Ring on avatar only — state cue without tinting the whole card */
  avatarRingActive: {
    borderWidth: 2,
    borderColor: BUTTON,
  },
  avatarRingReady: {
    borderWidth: 2,
    borderColor: HIST_GREEN_BADGE_TEXT,
  },
  avatarSmText: {
    fontSize: 15,
    fontWeight: '800',
    color: BUTTON,
  },
  orderHeaderText: {
    flex: 1,
    justifyContent: 'center',
    gap: 2,
  },
  lineItems: {
    gap: 14,
    paddingTop: 4,
  },
  lineItem: {
    gap: 4,
  },
  lineQty: {
    fontSize: 15,
    fontWeight: '600',
    color: INK,
  },
  lineDesc: {
    fontSize: 13,
    lineHeight: 18,
    color: MUTED,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: BORDER,
    marginTop: 4,
  },
  totalLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: MUTED,
  },
  totalValue: {
    fontSize: 20,
    fontWeight: '800',
    color: INK,
    letterSpacing: -0.4,
  },
  primaryBtn: {
    marginTop: 4,
    backgroundColor: BUTTON,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  primaryBtnFlex: {
    flex: 1,
    marginTop: 0,
  },
  primaryBtnDisabled: {
    opacity: 0.7,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFF7F5',
  },
  orderActionsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
    marginTop: 4,
  },
  cancelOrderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 10,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(32,26,24,0.1)',
  },
  cancelOrderBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#B91C1C',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(198,40,40,0.35)',
    backgroundColor: 'rgba(198,40,40,0.06)',
  },
  secondaryBtnDisabled: {
    borderColor: 'rgba(93,96,95,0.25)',
    backgroundColor: 'rgba(93,96,95,0.06)',
  },
  secondaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: BUTTON,
  },
  secondaryBtnTextDisabled: {
    color: MUTED,
    fontWeight: '600',
  },
  histBentoWrap: {
    marginBottom: 4,
  },
  histStatsRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 12,
  },
  histStatHalf: {
    flex: 1,
    minWidth: 0,
    minHeight: 152,
    justifyContent: 'space-between',
  },
  histLifetimeCard: {
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: HIST_BORDER_SOFT,
    shadowColor: '#201A18',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 3,
  },
  histLifetimeTop: {
    gap: 6,
  },
  histLifetimeLabel: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-SemiBold', default: 'System' }),
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: HIST_BODY,
  },
  histOrdersHeroRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    flexWrap: 'wrap',
  },
  histOrdersHeroNum: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-ExtraBold', default: 'System' }),
    fontSize: 36,
    lineHeight: 40,
    fontWeight: '800',
    letterSpacing: -0.9,
    color: HIST_INK,
  },
  histOrdersHeroNumCompact: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-ExtraBold', default: 'System' }),
    fontSize: 28,
    lineHeight: 32,
    fontWeight: '800',
    letterSpacing: -0.6,
    color: HIST_INK,
    flexShrink: 1,
  },
  histOrdersHeroWord: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-Medium', default: 'System' }),
    fontSize: 18,
    lineHeight: 28,
    fontWeight: '500',
    color: HIST_BODY,
  },
  histOrdersHeroWordCompact: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-Medium', default: 'System' }),
    fontSize: 15,
    lineHeight: 32,
    fontWeight: '600',
    color: HIST_BODY,
  },
  histLifetimeFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 14,
    flexWrap: 'wrap',
  },
  histTopSellerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingHorizontal: 12,
    backgroundColor: HIST_GREEN_BADGE_BG,
    borderRadius: 9999,
  },
  histTopSellerText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    color: HIST_GREEN_BADGE_TEXT,
  },
  histVsMonth: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: HIST_BODY,
  },
  histRevenueCard: {
    borderRadius: 16,
    padding: 18,
    gap: 6,
    shadowColor: '#C62828',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.2,
    shadowRadius: 20,
    elevation: 5,
  },
  histRevenueLabel: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-SemiBold', default: 'System' }),
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: 'rgba(255, 255, 255, 0.8)',
  },
  histRevenueAmountBlock: {
    paddingBottom: 4,
    flexGrow: 1,
    justifyContent: 'center',
  },
  histRevenueAmount: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-ExtraBold', default: 'System' }),
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '800',
    letterSpacing: -0.75,
    color: '#FFFFFF',
  },
  histRevenueAmountCompact: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-ExtraBold', default: 'System' }),
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
    color: '#FFFFFF',
  },
  histRevenueBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderRadius: 10,
    maxWidth: '100%',
  },
  histRevenueBadgeText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  histPastOrdersSection: {
    gap: 12,
  },
  histPastOrdersHead: {
    paddingTop: 4,
  },
  histPastOrdersHeadText: {
    gap: 4,
  },
  histPastOrdersKicker: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: MUTED,
  },
  histPastOrdersSub: {
    fontSize: 14,
    fontWeight: '600',
    color: HIST_BODY,
    lineHeight: 20,
  },
  histFilterRowWrap: {
    paddingVertical: 4,
  },
  histFilterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap',
  },
  histFilterLeft: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    flex: 1,
  },
  histFilterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    paddingHorizontal: 16,
    backgroundColor: HIST_FILTER_BG,
    borderWidth: 1,
    borderColor: HIST_BORDER_SOFT,
    borderRadius: 9999,
  },
  histFilterPillSelected: {
    backgroundColor: HIST_RANGE_PILL_ACTIVE_BG,
    borderColor: HIST_RANGE_PILL_ACTIVE_BORDER,
  },
  histGlassChipOuter: {
    alignSelf: 'flex-start',
    maxWidth: 220,
    borderRadius: 9999,
    overflow: 'hidden',
  },
  histGlassChipOuterWide: {
    maxWidth: '100%',
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  histGlassChipPress: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  histGlassChipPressWide: {
    paddingHorizontal: 8,
    gap: 4,
  },
  histGlassChipRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  histMonthNavArrow: {
    paddingVertical: 2,
    paddingHorizontal: 2,
  },
  histMonthNavArrowDisabled: {
    opacity: 0.45,
  },
  histMonthNavLabelHit: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 0,
  },
  histMonthNavLabelText: {
    flexShrink: 1,
    minWidth: 0,
    textAlign: 'center',
    fontSize: 14,
    lineHeight: 20,
  },
  histMonthModalRoot: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  histMonthModalCard: {
    backgroundColor: CARD,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: BORDER,
    maxHeight: '72%',
    alignSelf: 'stretch',
  },
  histMonthModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  histMonthModalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: INK,
  },
  histMonthModalCancel: {
    fontSize: 14,
    fontWeight: '600',
    color: HIST_ACCENT,
  },
  histMonthModalScroll: {
    flexGrow: 0,
  },
  histMonthModalRow: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: BORDER,
  },
  histMonthModalRowSelected: {
    backgroundColor: BUTTON,
    borderBottomColor: BUTTON,
  },
  histMonthModalRowText: {
    fontSize: 16,
    fontWeight: '500',
    color: INK,
  },
  histMonthModalRowTextSelected: {
    fontWeight: '700',
    color: ui.accentText,
  },
  histFilterPillText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: HIST_INK,
  },
  histFilterPillTextSelected: {
    fontWeight: '700',
    color: HIST_RANGE_PILL_ACTIVE_TEXT,
  },
  histClearRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 4,
  },
  histClearText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    color: HIST_ACCENT,
  },
  histListGap: {
    gap: 12,
    paddingTop: 4,
  },
  histOrderCard: {
    backgroundColor: CARD,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: HIST_BORDER_SOFT,
    ...Platform.select({
      ios: {
        shadowColor: '#201A18',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 12,
      },
      android: { elevation: 2 },
      default: {},
    }),
  },
  histOrderCardPressed: {
    opacity: 0.9,
    transform: [{ scale: 0.995 }],
  },
  histOrderMain: {
    gap: 14,
  },
  histOrderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  histThumb: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: HIST_FILTER_BG,
  },
  histThumbDim: {
    width: 56,
    height: 56,
    borderRadius: 12,
    overflow: 'hidden',
    opacity: 0.6,
    backgroundColor: '#FFFFFF',
  },
  histThumbInner: {
    width: 56,
    height: 56,
  },
  histThumbInitials: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  histThumbInitialsText: {
    fontSize: 18,
    fontWeight: '800',
    color: HIST_ACCENT,
  },
  histOrderBody: {
    flex: 1,
    gap: 6,
    minWidth: 0,
    paddingTop: 2,
  },
  histNameRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    flexWrap: 'wrap',
  },
  histNameBlock: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  histNameText: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-Bold', default: 'System' }),
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '700',
    color: HIST_INK,
  },
  histBuyerUsername: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: HIST_BODY_MUTED,
  },
  histBadgeGreen: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    backgroundColor: HIST_GREEN_BADGE_BG,
    borderRadius: 8,
  },
  histBadgeGreenText: {
    fontSize: 10,
    lineHeight: 15,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: HIST_GREEN_BADGE_TEXT,
  },
  histBadgeRed: {
    paddingVertical: 4,
    paddingHorizontal: 8,
    backgroundColor: HIST_RED_BADGE_BG,
    borderRadius: 8,
  },
  histBadgeRedText: {
    fontSize: 10,
    lineHeight: 15,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: HIST_RED_BADGE_TEXT,
  },
  histOrderId: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    color: HIST_BODY_MUTED,
    marginTop: 2,
  },
  histOrderSub: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: HIST_BODY,
  },
  histOrderSubRed: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: HIST_RED_BADGE_TEXT,
  },
  histOrderMeta: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: HIST_BODY_MUTED,
  },
  histPickupMeta: {
    fontSize: 12,
    fontWeight: '600',
    color: BUTTON,
    marginTop: 3,
  },
  histOrderFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 14,
    marginTop: 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: HIST_BORDER_ROW,
  },
  histPriceBold: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-ExtraBold', default: 'System' }),
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '800',
    color: HIST_INK,
    letterSpacing: -0.3,
  },
  histPriceStruck: {
    fontFamily: Platform.select({ ios: 'PlusJakartaSans-ExtraBold', default: 'System' }),
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '800',
    color: HIST_BODY_FAINT,
    textDecorationLine: 'line-through',
    letterSpacing: -0.3,
  },
  histViewDetails: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 6,
    paddingLeft: 4,
  },
  histViewDetailsText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: HIST_ACCENT,
  },
  histViewDetailsMuted: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  histViewDetailsTextMuted: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: HIST_BODY,
  },
});
