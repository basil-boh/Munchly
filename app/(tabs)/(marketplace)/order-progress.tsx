import { Ionicons } from '@expo/vector-icons';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { OrderProgressEmptyIllustration } from '@/components/icons/OrderProgressEmptyIllustration';
import { Screen } from '@/components/ui/Screen';
import { ui } from '@/components/ui/theme';
import { UnreadBadge } from '@/components/ui/UnreadBadge';
import { useAuth } from '@/contexts/AuthContext';
import { fetchBuyerOrders, isChatOpenForOrder } from '@/lib/api';
import { useUnreadOrderCounts } from '@/lib/useUnreadOrderCounts';
import { isSupabaseConfigured } from '@/lib/env';
import { toast } from '@/lib/toast';
import {
  feesCents,
  formatPickupWindow,
  formatPlacedFriendly,
  heroProgressPercent,
  heroStageMeta,
  mapsQueryUrl,
  stepNumbers,
  storeAddressLine,
  storeDisplayName,
  TIMELINE_FLOW,
  VERTICAL_STEP_COPY,
  statusToFlowIndex,
} from '@/lib/orderProgressUi';
import { formatTransactionId } from '@/lib/orderFormat';
import type { Order, OrderStatus } from '@/lib/types';

const TITLE = '#201A18';
const BODY = '#58423A';
const ACCENT = '#A93702';
const PRIMARY_CTA = '#F26B38';
const MUTED = '#78716C';

const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;

const ILLUSTRATION_SIZE = 326;

const RECENT_FETCH_LIMIT = 20;

/** Active pipeline + recently completed (reference Recent list). */
const RECENT_ORDER_STATUSES: OrderStatus[] = [
  'pending',
  'confirmed',
  'preparing',
  'ready',
  'picked_up',
  'completed',
];

const STATUS_TEXT: Record<OrderStatus, { label: string; text: string; bg: string }> = {
  pending: { label: 'Pending', text: '#B45309', bg: 'rgba(245, 158, 11, 0.22)' },
  confirmed: { label: 'Confirmed', text: '#1D4ED8', bg: 'rgba(59, 130, 246, 0.16)' },
  preparing: { label: 'Preparing', text: '#C2410C', bg: 'rgba(249, 115, 22, 0.18)' },
  ready: { label: 'Ready', text: '#15803D', bg: 'rgba(34, 197, 94, 0.16)' },
  picked_up: { label: 'Picked up', text: '#0F766E', bg: 'rgba(45, 212, 191, 0.2)' },
  completed: { label: 'Completed', text: BODY, bg: 'rgba(88, 66, 58, 0.12)' },
  cancelled: { label: 'Cancelled', text: '#B91C1C', bg: 'rgba(248, 113, 113, 0.18)' },
};

const currency = (cents: number) =>
  new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);

function stepIconName(step: OrderStatus): keyof typeof Ionicons.glyphMap {
  switch (step) {
    case 'pending':
      return 'hourglass-outline';
    case 'confirmed':
      return 'receipt-outline';
    case 'preparing':
      return 'flame-outline';
    case 'ready':
      return 'cube-outline';
    case 'picked_up':
      return 'bag-handle-outline';
    default:
      return 'ellipse-outline';
  }
}

function timelineRowState(status: OrderStatus, stepIndex: number) {
  if (status === 'cancelled') {
    return { done: false, active: false, upcoming: true };
  }
  const cur = status === 'completed' ? TIMELINE_FLOW.length : statusToFlowIndex(status);
  const done = stepIndex < cur;
  const active = status !== 'completed' && stepIndex === cur;
  const upcoming = stepIndex > cur;
  return { done, active, upcoming };
}

/** iOS: liquid glass when available, else UIVibrancy regular glass; Android: frosted fallback. */
function HeaderGlassCircle({
  children,
  style,
}: {
  children: ReactNode;
  style?: ViewStyle | ViewStyle[];
}) {
  const liquidGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();
  const nativeGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable();
  const tintIdle = liquidGlass ? 'rgba(255, 255, 255, 0.42)' : '#ffffff';

  if (liquidGlass) {
    return (
      <GlassView
        glassEffectStyle="clear"
        isInteractive
        colorScheme="light"
        tintColor={tintIdle}
        style={style}>
        {children}
      </GlassView>
    );
  }
  if (nativeGlass) {
    return (
      <GlassView
        glassEffectStyle="regular"
        isInteractive
        colorScheme="light"
        tintColor="#ffffff"
        style={style}>
        {children}
      </GlassView>
    );
  }
  return <View style={[style, styles.backGlassFallback]}>{children}</View>;
}

function StatusHeroCard({ order }: { order: Order }) {
  const meta = heroStageMeta(order.status);
  const methodLabel = order.delivery_method === 'pickup' ? 'Pickup' : 'Standard delivery';
  const pct = heroProgressPercent(order.status);
  const { step, of } = stepNumbers(order.status);
  const pickupLine = formatPickupWindow(order);

  // Smooth fill: animate from 0 on mount, retarget whenever pct changes (e.g.
  // status flips from 'preparing' → 'ready' via realtime / refresh).
  const progress = useSharedValue(0);
  useEffect(() => {
    progress.value = withTiming(pct, { duration: 600, easing: Easing.out(Easing.cubic) });
  }, [pct, progress]);
  const fillStyle = useAnimatedStyle(() => ({
    width: `${progress.value}%` as `${number}%`,
  }));

  return (
    <View style={styles.statusHeroCardShell}>
      <LinearGradient
        colors={[
          'rgba(255, 218, 200, 0.42)',
          'rgba(255, 236, 228, 0.94)',
          'rgba(255, 244, 238, 0.98)',
        ]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.heroGradientFill}>
        <View style={styles.heroTopRow}>
          <View style={styles.heroTopLeft}>
            <Text style={styles.heroTxnId}>{formatTransactionId(order.order_number)}</Text>
            <Text style={styles.heroStageTitle}>{meta.title}</Text>
            <Text style={styles.heroStageDesc}>{meta.description}</Text>
          </View>
          <View style={styles.methodBadge}>
            <Text style={styles.methodBadgeText}>{methodLabel}</Text>
          </View>
        </View>

        <View style={styles.progressRow}>
          <Text style={styles.progressLabel}>Progress</Text>
          <Text style={styles.progressStepText}>
            Step {step} of {of}
          </Text>
        </View>
        <View style={styles.progressTrack}>
          <Animated.View style={[styles.progressFill, fillStyle]} />
        </View>

        {pickupLine ? (
          <View style={styles.pickupWindowRow}>
            <Ionicons name="time-outline" size={18} color={PRIMARY_CTA} />
            <Text style={styles.pickupWindowMuted}>Pickup window:</Text>
            <Text style={styles.pickupWindowValue} numberOfLines={2}>
              {pickupLine}
            </Text>
          </View>
        ) : null}
      </LinearGradient>
    </View>
  );
}

function OrderVerticalTimeline({ order }: { order: Order }) {
  const status = order.status;

  return (
    <View style={[styles.detailCard, styles.timelineCardPad]}>
      <Text style={styles.cardSectionTitle}>Timeline</Text>
      <View style={styles.vTimeline}>
        {TIMELINE_FLOW.map((step, idx) => {
          const { done, active, upcoming } = timelineRowState(status, idx);
          const copy = VERTICAL_STEP_COPY[step];
          const iconName = stepIconName(step);
          const showTime = idx === 0 && order.created_at;
          const timeLabel = showTime
            ? new Date(order.created_at).toLocaleTimeString('en-SG', {
                hour: 'numeric',
                minute: '2-digit',
              })
            : null;

          return (
            <View key={step} style={styles.vRow}>
              <View style={styles.vColLeft}>
                <View
                  style={[
                    styles.vCircle,
                    done && styles.vCircleDone,
                    active && styles.vCircleActive,
                    upcoming && styles.vCircleUpcoming,
                  ]}>
                  {done ? (
                    <Ionicons name="checkmark" size={18} color="#FFFFFF" />
                  ) : (
                    <Ionicons name={iconName} size={18} color={active ? PRIMARY_CTA : MUTED} />
                  )}
                </View>
                {idx < TIMELINE_FLOW.length - 1 ? (
                  <View style={[styles.vConnector, done && styles.vConnectorDone]} />
                ) : null}
              </View>
              <View style={styles.vColRight}>
                <View style={styles.vTitleRow}>
                  <Text style={[styles.vTitle, upcoming && styles.vTitleMuted]}>{copy.title}</Text>
                  {timeLabel ? <Text style={styles.vTime}>{timeLabel}</Text> : null}
                </View>
                <Text style={styles.vDesc}>{copy.description}</Text>
              </View>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function StoreCard({ order, unreadCount }: { order: Order; unreadCount: number }) {
  const router = useRouter();
  const name = storeDisplayName(order);
  const address = storeAddressLine(order);
  const rawPhone = order.seller?.store?.phone?.trim() ?? '';
  const phoneReady = rawPhone.length > 0;
  const chatOpen = isChatOpenForOrder(order);

  const onDirections = () => {
    void Linking.openURL(mapsQueryUrl(address));
  };

  const onCall = () => {
    if (!phoneReady) return;
    const dialable = rawPhone.replace(/[^\d+]/g, '');
    if (!dialable) {
      toast.error({ title: 'Invalid phone', message: 'This store has not set a valid phone number.' });
      return;
    }
    void Linking.openURL(`tel:${dialable}`);
  };

  const onMessage = () => {
    if (!chatOpen) return;
    router.push(`/chat/${order.id}`);
  };

  return (
    <View style={styles.detailCard}>
      <View style={styles.storeRow}>
        <View style={styles.storePinWrap}>
          <Ionicons name="location-outline" size={22} color={PRIMARY_CTA} />
        </View>
        <View style={styles.storeTextCol}>
          <Text style={styles.storeName}>{name}</Text>
          <Text style={styles.storeAddress}>{address}</Text>
        </View>
      </View>
      <View style={styles.storeActions}>
        <Pressable
          onPress={onDirections}
          style={({ pressed }) => [styles.outlineBtn, pressed && { opacity: 0.88 }]}>
          <Ionicons name="navigate-outline" size={17} color={ACCENT} />
          <Text style={styles.outlineBtnText}>Directions</Text>
        </Pressable>
        <Pressable
          disabled={!phoneReady}
          onPress={onCall}
          style={({ pressed }) => [
            styles.outlineBtn,
            !phoneReady && styles.outlineBtnDisabled,
            pressed && { opacity: 0.88 },
          ]}>
          <Ionicons name="call-outline" size={17} color={phoneReady ? ACCENT : MUTED} />
          <Text style={[styles.outlineBtnText, !phoneReady && styles.outlineBtnTextMuted]}>Call</Text>
        </Pressable>
        <Pressable
          disabled={!chatOpen}
          onPress={onMessage}
          style={({ pressed }) => [
            styles.outlineBtn,
            styles.messageBtnWithBadge,
            !chatOpen && styles.outlineBtnDisabled,
            pressed && { opacity: 0.88 },
          ]}>
          <Ionicons name="chatbubble-outline" size={17} color={chatOpen ? ACCENT : MUTED} />
          <Text style={[styles.outlineBtnText, !chatOpen && styles.outlineBtnTextMuted]}>
            {chatOpen ? 'Message' : 'Chat closed'}
          </Text>
          {chatOpen && unreadCount > 0 ? (
            <UnreadBadge count={unreadCount} style={styles.msgBadgeInBtn} />
          ) : null}
        </Pressable>
      </View>
    </View>
  );
}

function OrderSummaryCard({ order }: { order: Order }) {
  const items = order.items ?? [];
  const feeTotal = feesCents(order);

  return (
    <View style={styles.detailCard}>
      <Text style={styles.cardSectionTitle}>Order summary</Text>
      <View style={styles.summaryLines}>
        {items.length === 0 ? (
          <Text style={styles.summaryEmpty}>No line items loaded</Text>
        ) : (
          items.map((line) => {
            const lineTotal = line.unit_price_cents * line.quantity;
            return (
              <View key={line.id} style={styles.summaryItemRow}>
                <Text style={styles.summaryItemLeft} numberOfLines={2}>
                  <Text style={styles.summaryQty}>{line.quantity}×</Text> {line.title}
                </Text>
                <Text style={styles.summaryItemRight}>{currency(lineTotal)}</Text>
              </View>
            );
          })
        )}
      </View>
      <View style={styles.summaryFees}>
        <View style={styles.feeRow}>
          <Text style={styles.feeLabel}>Subtotal</Text>
          <Text style={styles.feeValue}>{currency(order.subtotal_cents)}</Text>
        </View>
        {feeTotal > 0 ? (
          <View style={styles.feeRow}>
            <Text style={styles.feeLabel}>Fees</Text>
            <Text style={styles.feeValue}>{currency(feeTotal)}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.summaryTotalRow}>
        <Text style={styles.summaryTotalLabel}>Total</Text>
        <Text style={styles.summaryTotalAmount}>{currency(order.total_cents)}</Text>
      </View>
    </View>
  );
}

function ReviewPromptCard({ order, onReview }: { order: Order; onReview: () => void }) {
  if (order.status !== 'completed') return null;
  return (
    <View style={styles.reviewCard}>
      <View style={styles.reviewRow}>
        <Ionicons name="star" size={28} color={PRIMARY_CTA} />
        <View style={styles.reviewTextCol}>
          <Text style={styles.reviewTitle}>How was your order?</Text>
          <Text style={styles.reviewSubtitle}>Leave a review to help other customers.</Text>
        </View>
      </View>
      <Pressable
        onPress={onReview}
        style={({ pressed }) => [styles.reviewCta, pressed && { opacity: 0.92 }]}>
        <Text style={styles.reviewCtaText}>Write review</Text>
      </Pressable>
    </View>
  );
}

function RecentOrderChip({
  order,
  selected,
  unreadCount,
  onSelect,
}: {
  order: Order;
  selected: boolean;
  unreadCount: number;
  onSelect: () => void;
}) {
  const badge = STATUS_TEXT[order.status] ?? STATUS_TEXT.pending;
  const store = storeDisplayName(order);

  return (
    <Pressable
      onPress={onSelect}
      style={({ pressed }) => [
        styles.recentChip,
        selected && styles.recentChipSelected,
        pressed && { opacity: 0.92 },
      ]}>
      <View style={styles.recentChipTop}>
        <Text style={styles.recentChipId} numberOfLines={1}>
          {formatTransactionId(order.order_number)}
        </Text>
        <View style={styles.recentChipTopRight}>
          {unreadCount > 0 ? <UnreadBadge count={unreadCount} /> : null}
          <View style={[styles.recentBadge, { backgroundColor: badge.bg }]}>
            <Text style={[styles.recentBadgeTxt, { color: badge.text }]} numberOfLines={1}>
              {badge.label}
            </Text>
          </View>
        </View>
      </View>
      <Text style={styles.recentChipStore} numberOfLines={2}>
        {store}
      </Text>
      <Text style={styles.recentChipTime} numberOfLines={1}>
        {formatPlacedFriendly(order.created_at)}
      </Text>
      <Text style={styles.recentChipPrice}>{currency(order.total_cents)}</Text>
    </Pressable>
  );
}

function OrderDetailStack({
  order,
  unreadCount,
  onWriteReview,
}: {
  order: Order;
  unreadCount: number;
  onWriteReview: () => void;
}) {
  return (
    <View style={styles.detailStack}>
      <StatusHeroCard order={order} />
      <OrderVerticalTimeline order={order} />
      <StoreCard order={order} unreadCount={unreadCount} />
      <OrderSummaryCard order={order} />
      <ReviewPromptCard order={order} onReview={onWriteReview} />
    </View>
  );
}

export default function OrderProgressScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, loading: authLoading } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const { counts: unreadByOrder } = useUnreadOrderCounts();

  const load = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setOrders([]);
      setLoading(false);
      return;
    }
    if (authLoading) {
      setLoading(true);
      return;
    }
    if (!user?.id) {
      setOrders([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const rows = await fetchBuyerOrders(user.id, {
        status: RECENT_ORDER_STATUSES,
        limit: RECENT_FETCH_LIMIT,
      });
      setOrders(rows);
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [user?.id, authLoading]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  useEffect(() => {
    if (orders.length === 0) {
      setSelectedOrderId(null);
      return;
    }
    setSelectedOrderId((prev) => {
      if (prev && orders.some((o) => o.id === prev)) return prev;
      return orders[0]!.id;
    });
  }, [orders]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? null,
    [orders, selectedOrderId]
  );

  const onWriteReview = useCallback(() => {
    const firstListing = selectedOrder?.items?.[0]?.listing_id;
    if (firstListing) {
      router.push(`/(tabs)/(marketplace)/listing/${firstListing}` as const);
    } else {
      router.push('/(tabs)/(profile)/order-history' as const);
    }
  }, [router, selectedOrder]);

  const showLoading = loading;
  const showEmpty = !showLoading && orders.length === 0;

  const heroColors = useMemo(() => [ui.marketHeroFrom, ui.marketHeroTo] as const, []);

  return (
    <Screen variant="market" safeAreaEdges={['bottom']}>
      <LinearGradient
        colors={heroColors}
        style={[
          styles.heroGradient,
          {
            paddingTop: insets.top + 6,
            paddingLeft: Math.max(insets.left, 20),
            paddingRight: Math.max(insets.right, 20),
          },
        ]}>
        <View style={styles.headerRow}>
          <View style={styles.headerSide}>
            <HeaderGlassCircle style={styles.glassBackButton}>
              <Pressable
                onPress={() => router.replace('/(tabs)/(marketplace)' as const)}
                accessibilityRole="button"
                accessibilityLabel="Back"
                hitSlop={12}
                style={({ pressed }) => [styles.backHit, pressed && styles.headerIconPressed]}>
                <Ionicons name="chevron-back" size={26} color={ACCENT} />
              </Pressable>
            </HeaderGlassCircle>
          </View>
          <View style={styles.headerTitleBlock}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              Your orders
            </Text>
            {!showLoading && orders.length > 0 ? (
              <Text style={styles.headerSubtitle} numberOfLines={2}>
                Track your active and recent orders from home cooks.
              </Text>
            ) : null}
          </View>
          <View style={[styles.headerSide, styles.headerSideEnd]}>
            <HeaderGlassCircle style={styles.glassBackButton}>
              <Pressable
                onPress={() => router.push('/(tabs)/(profile)/order-history' as const)}
                accessibilityRole="button"
                accessibilityLabel="Order history"
                hitSlop={8}
                style={({ pressed }) => [styles.backHit, pressed && styles.headerIconPressed]}>
                <Ionicons name="receipt-outline" size={20} color={ACCENT} />
              </Pressable>
            </HeaderGlassCircle>
          </View>
        </View>
      </LinearGradient>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom, 32) },
          showEmpty && styles.scrollContentEmpty,
        ]}
        showsVerticalScrollIndicator={false}
        bounces>
        {showLoading ? (
          <View style={styles.loadingBlock}>
            <ActivityIndicator size="large" color={PRIMARY_CTA} />
            <Text style={styles.loadingText}>Loading your orders…</Text>
          </View>
        ) : showEmpty ? (
          <>
            <View style={styles.illustrationSection}>
              <OrderProgressEmptyIllustration size={ILLUSTRATION_SIZE} />
            </View>

            <View style={styles.emptyPanel}>
              <View style={styles.typographyBlock}>
                <Text style={styles.heading}>No orders yet</Text>
                <Text style={styles.subtitle}>
                  When you order from a home cook, preparation and pickup updates show up here.
                </Text>
              </View>

              <View style={styles.ctaBlock}>
                <Pressable
                  onPress={() => router.replace('/(tabs)/(marketplace)' as const)}
                  accessibilityRole="button"
                  accessibilityLabel="Browse marketplace"
                  style={({ pressed }) => [styles.primaryBtnWrap, pressed && { opacity: 0.92 }]}>
                  <View style={styles.primaryBtn}>
                    <Ionicons name="storefront-outline" size={20} color="#FFFFFF" style={styles.primaryBtnIcon} />
                    <Text style={styles.primaryBtnText}>Browse marketplace</Text>
                  </View>
                </Pressable>
                <Pressable
                  onPress={() => router.push('/(tabs)/(profile)/order-history' as const)}
                  accessibilityRole="button"
                  accessibilityLabel="View past orders"
                  style={({ pressed }) => [styles.secondaryBtn, pressed && { opacity: 0.88 }]}>
                  <Ionicons name="time-outline" size={18} color={ACCENT} />
                  <Text style={styles.secondaryBtnText}>Order history</Text>
                </Pressable>
              </View>
            </View>
          </>
        ) : (
          <>
            <Text style={styles.recentHeading}>
              RECENT ({orders.length})
            </Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.recentStripContent}
              style={styles.recentStrip}>
              {orders.map((o) => (
                <RecentOrderChip
                  key={o.id}
                  order={o}
                  selected={o.id === selectedOrderId}
                  unreadCount={unreadByOrder[o.id] ?? 0}
                  onSelect={() => setSelectedOrderId(o.id)}
                />
              ))}
            </ScrollView>
            {selectedOrder ? (
              <OrderDetailStack
                order={selectedOrder}
                unreadCount={unreadByOrder[selectedOrder.id] ?? 0}
                onWriteReview={onWriteReview}
              />
            ) : null}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  heroGradient: {
    paddingBottom: 12,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
    zIndex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    minHeight: 44,
  },
  headerSide: {
    width: GLASS_BACK_SIZE,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  headerSideEnd: {
    alignItems: 'flex-end',
  },
  headerTitleBlock: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 0,
    paddingHorizontal: 8,
  },
  headerTitle: {
    textAlign: 'center',
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
    letterSpacing: -0.36,
    color: TITLE,
  },
  headerSubtitle: {
    marginTop: 4,
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: BODY,
    opacity: 0.72,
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
  headerIconPressed: {
    opacity: 0.88,
  },
  scroll: {
    flex: 1,
    backgroundColor: ui.marketLightBg,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 12,
    maxWidth: 480,
    alignSelf: 'center',
    width: '100%',
  },
  scrollContentEmpty: {
    justifyContent: 'flex-start',
  },
  loadingBlock: {
    paddingVertical: 48,
    alignItems: 'center',
    gap: 16,
  },
  loadingText: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600',
    color: BODY,
    opacity: 0.85,
  },
  recentHeading: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: MUTED,
    marginBottom: 10,
  },
  recentStrip: {
    marginHorizontal: -4,
    marginBottom: 16,
  },
  recentStripContent: {
    gap: 12,
    paddingHorizontal: 4,
    paddingBottom: 4,
  },
  recentChip: {
    width: 268,
    padding: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.97)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.06)',
  },
  recentChipTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  messageBtnWithBadge: {
    position: 'relative',
  },
  msgBadgeInBtn: {
    position: 'absolute',
    top: 4,
    right: 6,
  },
  recentChipSelected: {
    borderColor: PRIMARY_CTA,
    borderWidth: 2,
    shadowColor: PRIMARY_CTA,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 3,
  },
  recentChipTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginBottom: 8,
  },
  recentChipId: {
    flex: 1,
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    color: MUTED,
    minWidth: 0,
  },
  recentBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    maxWidth: 110,
    flexShrink: 1,
  },
  recentBadgeTxt: {
    fontSize: 11,
    fontWeight: '700',
  },
  recentChipStore: {
    fontSize: 16,
    fontWeight: '700',
    color: TITLE,
    marginBottom: 4,
  },
  recentChipTime: {
    fontSize: 12,
    color: MUTED,
    marginBottom: 8,
  },
  recentChipPrice: {
    fontSize: 15,
    fontWeight: '800',
    color: PRIMARY_CTA,
  },
  detailStack: {
    gap: 16,
    paddingBottom: 8,
  },
  /** Status hero: gradient fills entire card (no inset white ring). */
  statusHeroCardShell: {
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(169, 55, 2, 0.1)',
    shadowColor: '#201A18',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 2,
  },
  detailCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.97)',
    borderRadius: 16,
    padding: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(169, 55, 2, 0.1)',
    shadowColor: '#201A18',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 2,
  },
  heroGradientFill: {
    width: '100%',
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 18,
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 16,
  },
  heroTopLeft: {
    flex: 1,
    minWidth: 0,
  },
  heroTxnId: {
    fontSize: 11,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    color: MUTED,
    marginBottom: 6,
  },
  heroStageTitle: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '800',
    letterSpacing: -0.5,
    color: TITLE,
  },
  heroStageDesc: {
    marginTop: 6,
    fontSize: 14,
    lineHeight: 21,
    color: BODY,
    opacity: 0.88,
  },
  methodBadge: {
    backgroundColor: PRIMARY_CTA,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  methodBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  progressLabel: {
    fontSize: 13,
    color: MUTED,
    fontWeight: '500',
  },
  progressStepText: {
    fontSize: 13,
    fontWeight: '700',
    color: TITLE,
  },
  progressTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(88, 66, 58, 0.12)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: PRIMARY_CTA,
  },
  pickupWindowRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 16,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.65)',
  },
  pickupWindowMuted: {
    fontSize: 13,
    color: MUTED,
  },
  pickupWindowValue: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: TITLE,
    minWidth: '60%',
  },
  timelineCardPad: {
    paddingTop: 16,
  },
  cardSectionTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: TITLE,
    marginBottom: 14,
    letterSpacing: -0.3,
  },
  vTimeline: {
    gap: 0,
  },
  vRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  vColLeft: {
    width: 44,
    alignItems: 'center',
  },
  vCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    borderColor: 'rgba(120, 113, 108, 0.25)',
  },
  vCircleDone: {
    backgroundColor: PRIMARY_CTA,
    borderColor: PRIMARY_CTA,
  },
  vCircleActive: {
    borderColor: PRIMARY_CTA,
    backgroundColor: 'rgba(242, 107, 56, 0.12)',
  },
  vCircleUpcoming: {
    backgroundColor: 'rgba(245, 245, 244, 0.9)',
    borderColor: 'rgba(120, 113, 108, 0.2)',
  },
  vConnector: {
    width: 3,
    height: 28,
    marginVertical: 2,
    backgroundColor: 'rgba(120, 113, 108, 0.2)',
    borderRadius: 2,
  },
  vConnectorDone: {
    backgroundColor: PRIMARY_CTA,
  },
  vColRight: {
    flex: 1,
    paddingLeft: 12,
    paddingBottom: 20,
  },
  vTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  vTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: TITLE,
  },
  vTitleMuted: {
    color: MUTED,
    fontWeight: '600',
  },
  vTime: {
    fontSize: 12,
    color: MUTED,
    fontWeight: '500',
  },
  vDesc: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 19,
    color: BODY,
    opacity: 0.85,
  },
  storeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  storePinWrap: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(242, 107, 56, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  storeTextCol: {
    flex: 1,
    minWidth: 0,
  },
  storeName: {
    fontSize: 17,
    fontWeight: '700',
    color: TITLE,
  },
  storeAddress: {
    marginTop: 4,
    fontSize: 14,
    lineHeight: 20,
    color: BODY,
    opacity: 0.85,
  },
  storeActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 16,
  },
  outlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(169, 55, 2, 0.35)',
    backgroundColor: 'rgba(255, 255, 255, 0.8)',
  },
  outlineBtnDisabled: {
    opacity: 0.75,
  },
  outlineBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: ACCENT,
  },
  outlineBtnTextMuted: {
    color: MUTED,
    fontWeight: '600',
  },
  summaryLines: {
    gap: 12,
    marginBottom: 12,
  },
  summaryEmpty: {
    fontSize: 14,
    color: BODY,
    opacity: 0.65,
    fontStyle: 'italic',
  },
  summaryItemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  summaryItemLeft: {
    flex: 1,
    fontSize: 14,
    lineHeight: 21,
    color: TITLE,
    fontWeight: '500',
  },
  summaryQty: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontWeight: '700',
    color: ACCENT,
  },
  summaryItemRight: {
    fontSize: 14,
    fontWeight: '700',
    color: TITLE,
  },
  summaryFees: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(88, 66, 58, 0.12)',
    paddingTop: 12,
    gap: 8,
  },
  feeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  feeLabel: {
    fontSize: 13,
    color: MUTED,
    fontWeight: '500',
  },
  feeValue: {
    fontSize: 13,
    color: BODY,
    fontWeight: '600',
  },
  summaryTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(88, 66, 58, 0.15)',
  },
  summaryTotalLabel: {
    fontSize: 16,
    fontWeight: '800',
    color: TITLE,
  },
  summaryTotalAmount: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.4,
    color: PRIMARY_CTA,
  },
  reviewCard: {
    borderRadius: 16,
    padding: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(242, 107, 56, 0.35)',
    backgroundColor: 'rgba(242, 107, 56, 0.06)',
    marginBottom: 8,
  },
  reviewRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 14,
  },
  reviewTextCol: {
    flex: 1,
  },
  reviewTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: TITLE,
  },
  reviewSubtitle: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 19,
    color: BODY,
    opacity: 0.85,
  },
  reviewCta: {
    backgroundColor: PRIMARY_CTA,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  reviewCtaText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  illustrationSection: {
    width: '100%',
    maxWidth: 384,
    alignSelf: 'center',
    alignItems: 'center',
    paddingVertical: 16,
    paddingBottom: 24,
  },
  emptyPanel: {
    width: '100%',
    maxWidth: 360,
    alignSelf: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
    borderRadius: 20,
    paddingHorizontal: 22,
    paddingTop: 28,
    paddingBottom: 28,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(169, 55, 2, 0.1)',
    shadowColor: '#201A18',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.05,
    shadowRadius: 16,
    elevation: 2,
  },
  typographyBlock: {
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 4,
    marginBottom: 4,
  },
  heading: {
    fontSize: 30,
    lineHeight: 38,
    fontWeight: '700',
    letterSpacing: -0.75,
    color: TITLE,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 26,
    fontWeight: '500',
    color: BODY,
    textAlign: 'center',
    opacity: 0.8,
    maxWidth: 320,
  },
  ctaBlock: {
    paddingTop: 24,
    width: '100%',
    gap: 12,
  },
  primaryBtnWrap: {
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: ACCENT,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.18,
    shadowRadius: 14,
    elevation: 4,
  },
  primaryBtn: {
    flexDirection: 'row',
    backgroundColor: PRIMARY_CTA,
    paddingVertical: 16,
    paddingHorizontal: 28,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  primaryBtnIcon: {
    marginTop: 1,
  },
  primaryBtnText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 52,
    paddingHorizontal: 20,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: 'rgba(169, 55, 2, 0.35)',
    backgroundColor: 'rgba(255, 255, 255, 0.65)',
  },
  secondaryBtnText: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '700',
    color: ACCENT,
  },
});
