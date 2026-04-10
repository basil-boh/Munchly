import { Ionicons } from '@expo/vector-icons';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { type ReactNode, useCallback, useMemo, useState } from 'react';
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

import { OrderProgressEmptyIllustration } from '@/components/icons/OrderProgressEmptyIllustration';
import { Screen } from '@/components/ui/Screen';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import { fetchBuyerOrders } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import { formatTransactionId } from '@/lib/orderFormat';
import type { Order, OrderStatus } from '@/lib/types';

const TITLE = '#201A18';
const BODY = '#58423A';
const ACCENT = '#A93702';
const PRIMARY_CTA = '#F26B38';
const WARM_BROWN = '#7A5C46';

const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;

const ILLUSTRATION_SIZE = 326;

/** Horizontal timeline: fixed geometry so the track bisects dots (avoids % + padding misalignment). */
const TIMELINE_ROW_H = 24;
const TIMELINE_BAR_H = 5;
const TIMELINE_DOT = 22;
const TIMELINE_BAR_TOP = (TIMELINE_ROW_H - TIMELINE_BAR_H) / 2;
/** Minimal horizontal inset so the track runs nearly edge-to-edge inside the timeline panel. */
const TIMELINE_BAR_SIDE_INSET = 4;
/** Width used to center each dot + label on its anchor point (0% … 100% along the bar). */
const TIMELINE_NODE_ANCHOR_W = 68;
const TIMELINE_LABEL_BLOCK_H = 24;

const ACTIVE_ORDER_STATUSES: OrderStatus[] = [
  'pending',
  'confirmed',
  'preparing',
  'ready',
  'picked_up',
];

const TIMELINE_STATUSES: OrderStatus[] = [
  'pending',
  'confirmed',
  'preparing',
  'ready',
  'picked_up',
];

const STATUS_BADGE: Record<
  OrderStatus,
  { label: string; bg: string; text: string }
> = {
  pending: { label: 'Pending', bg: 'rgba(245, 158, 11, 0.18)', text: '#B45309' },
  confirmed: { label: 'Confirmed', bg: 'rgba(37, 99, 235, 0.14)', text: '#1D4ED8' },
  preparing: { label: 'Preparing', bg: 'rgba(234, 88, 12, 0.16)', text: '#C2410C' },
  ready: { label: 'Ready', bg: 'rgba(22, 163, 74, 0.16)', text: '#15803D' },
  picked_up: { label: 'Picked up', bg: 'rgba(13, 148, 136, 0.16)', text: '#0F766E' },
  completed: { label: 'Completed', bg: 'rgba(88, 66, 58, 0.12)', text: BODY },
  cancelled: { label: 'Cancelled', bg: 'rgba(220, 38, 38, 0.12)', text: '#B91C1C' },
};

const currency = (cents: number) =>
  new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);

function formatCreatedAt(iso: string) {
  try {
    const d = new Date(iso);
    return d.toLocaleString('en-SG', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  } catch {
    return iso;
  }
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

function stepLabel(step: OrderStatus) {
  return step === 'picked_up' ? 'Picked up' : step.charAt(0).toUpperCase() + step.slice(1);
}

/** Shorter labels so five columns fit without ugly wraps under the timeline. */
function stepLabelCompact(step: OrderStatus) {
  switch (step) {
    case 'pending':
      return 'Pending';
    case 'confirmed':
      return 'Confirmed';
    case 'preparing':
      return 'Preparing';
    case 'ready':
      return 'Ready';
    case 'picked_up':
      return 'Pickup';
    default:
      return stepLabel(step);
  }
}

function OrderStatusTimeline({ status }: { status: OrderStatus }) {
  const rawIdx = TIMELINE_STATUSES.indexOf(status);
  const currentIdx = rawIdx >= 0 ? rawIdx : 0;
  const progressPct =
    TIMELINE_STATUSES.length <= 1 ? 100 : (currentIdx / (TIMELINE_STATUSES.length - 1)) * 100;

  return (
    <View style={styles.timelineWrap}>
      <View style={styles.timelineTrackBlock}>
        <View style={styles.timelineBarBg}>
          <View style={[styles.timelineBarFill, { width: `${progressPct}%` }]} />
        </View>
        <View style={styles.timelineNodesLayer} pointerEvents="none">
          {TIMELINE_STATUSES.map((step, i) => {
            const done = i < currentIdx;
            const current = i === currentIdx;
            const upcoming = i > currentIdx;
            const reached = i <= currentIdx;
            const n = TIMELINE_STATUSES.length - 1;
            const leftPct = n <= 0 ? 0 : (i / n) * 100;
            return (
              <View
                key={step}
                style={[styles.timelineNodeAt, { left: `${leftPct}%` }]}>
                <View style={styles.timelineDotCellAbs}>
                  <View
                    style={[
                      styles.hDot,
                      done && styles.hDotDone,
                      current && styles.hDotCurrent,
                      upcoming && styles.hDotUpcoming,
                    ]}>
                    {done ? <Ionicons name="checkmark" size={11} color="#FFFFFF" /> : null}
                  </View>
                </View>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.78}
                  style={[
                    styles.hLabel,
                    reached ? styles.hLabelReached : styles.hLabelUpcoming,
                    current && styles.hLabelCurrent,
                  ]}>
                  {stepLabelCompact(step)}
                </Text>
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

function OrderCard({ order }: { order: Order }) {
  const badge = STATUS_BADGE[order.status] ?? STATUS_BADGE.pending;
  const sellerName = order.seller?.display_name?.trim() || 'Seller';
  const items = order.items ?? [];

  return (
    <View style={styles.orderCard}>
      <View style={styles.orderCardTop}>
        <View style={styles.orderNumberBlock}>
          <View style={styles.orderIconWrap}>
            <Ionicons name="receipt-outline" size={20} color={WARM_BROWN} />
          </View>
          <View style={styles.orderNumberTextCol}>
            <Text style={styles.orderNumberLabel}>Transaction</Text>
            <Text style={styles.orderNumber}>{formatTransactionId(order.order_number)}</Text>
          </View>
        </View>
        <View style={styles.statusBlock}>
          <Text style={styles.statusOverline}>Status</Text>
          <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
            <Text style={[styles.statusBadgeText, { color: badge.text }]}>{badge.label}</Text>
          </View>
        </View>
      </View>

      <View style={styles.sellerChip}>
        <View style={styles.sellerChipIcon}>
          <Ionicons name="storefront-outline" size={18} color={WARM_BROWN} />
        </View>
        <View style={styles.sellerChipText}>
          <Text style={styles.sellerChipOverline}>From</Text>
          <Text style={styles.sellerName} numberOfLines={1}>
            {sellerName}
          </Text>
        </View>
      </View>

      <OrderStatusTimeline status={order.status} />

      <View style={styles.itemsSection}>
        <Text style={styles.sectionLabel}>Items</Text>
        <View style={styles.itemsPanel}>
          {items.length === 0 ? (
            <Text style={styles.itemsEmpty}>No line items loaded</Text>
          ) : (
            items.map((line, idx) => (
              <View key={line.id} style={[styles.itemRow, idx > 0 && styles.itemRowDivider]}>
                <Text style={styles.itemTitle} numberOfLines={2}>
                  {line.title}
                </Text>
                <Text style={styles.itemQty}>×{line.quantity}</Text>
              </View>
            ))
          )}
        </View>
      </View>

      <View style={styles.metaRow}>
        <View style={styles.deliveryPill}>
          <Ionicons
            name={order.delivery_method === 'pickup' ? 'bag-handle-outline' : 'bicycle-outline'}
            size={16}
            color={WARM_BROWN}
          />
          <Text style={styles.deliveryPillText}>
            {order.delivery_method === 'pickup' ? 'Pickup' : 'Standard delivery'}
          </Text>
        </View>
        <View style={styles.createdAtBlock}>
          <Text style={styles.createdAtOverline}>Placed</Text>
          <Text style={styles.createdAt}>{formatCreatedAt(order.created_at)}</Text>
        </View>
      </View>

      <View style={styles.totalWrap}>
        <Text style={styles.totalLabel}>Total</Text>
        <Text style={styles.totalAmount}>{currency(order.total_cents)}</Text>
      </View>
    </View>
  );
}

export default function OrderProgressScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, loading: authLoading } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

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
      const rows = await fetchBuyerOrders(user.id, { status: ACTIVE_ORDER_STATUSES });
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
            <BackButtonChrome style={styles.glassBackButton}>
              <Pressable
                onPress={() => router.replace('/(tabs)/(marketplace)' as const)}
                accessibilityRole="button"
                accessibilityLabel="Back"
                hitSlop={12}
                style={styles.backHit}>
                <Ionicons name="chevron-back" size={26} color={ACCENT} />
              </Pressable>
            </BackButtonChrome>
          </View>
          <View style={styles.headerTitleBlock}>
            <Text style={styles.headerTitle} numberOfLines={1}>
              Order progress
            </Text>
            {!showLoading && orders.length > 0 ? (
              <Text style={styles.headerSubtitle} numberOfLines={1}>
                {orders.length === 1 ? '1 active order' : `${orders.length} active orders`}
              </Text>
            ) : null}
          </View>
          <View style={styles.headerSide} />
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
              <View style={styles.illustrationFrame}>
                <View style={styles.illustrationSvgWrap}>
                  <OrderProgressEmptyIllustration size={ILLUSTRATION_SIZE} />
                </View>
              </View>
            </View>

            <View style={styles.emptyPanel}>
              <View style={styles.typographyBlock}>
                <Text style={styles.heading}>No active orders</Text>
                <Text style={styles.subtitle}>
                  When you order from a home cook, preparation and pickup updates show up here in real time.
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
                  <Text style={styles.secondaryBtnText}>View past orders</Text>
                </Pressable>
              </View>
            </View>
          </>
        ) : (
          <View style={styles.ordersList}>
            {orders.map((o) => (
              <OrderCard key={o.id} order={o} />
            ))}
          </View>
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
    alignItems: 'center',
    minHeight: 44,
  },
  headerSide: {
    width: GLASS_BACK_SIZE,
    alignItems: 'flex-start',
    justifyContent: 'center',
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
    marginTop: 2,
    textAlign: 'center',
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    color: BODY,
    opacity: 0.62,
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
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 8,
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
  ordersList: {
    gap: 20,
    paddingBottom: 8,
  },
  orderCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.97)',
    borderRadius: 20,
    padding: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(169, 55, 2, 0.1)',
    shadowColor: '#201A18',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.07,
    shadowRadius: 20,
    elevation: 4,
  },
  orderCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 16,
    paddingBottom: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(88, 66, 58, 0.1)',
  },
  orderNumberBlock: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minWidth: 0,
  },
  orderIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(120, 90, 70, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderNumberTextCol: {
    flex: 1,
    minWidth: 0,
  },
  orderNumberLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
    color: BODY,
    opacity: 0.65,
    textTransform: 'uppercase',
    letterSpacing: 0.35,
  },
  orderNumber: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '800',
    letterSpacing: -0.35,
    color: TITLE,
  },
  statusBlock: {
    alignItems: 'center',
    flexShrink: 0,
    gap: 4,
  },
  statusOverline: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
    color: BODY,
    opacity: 0.5,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  statusBadgeText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
  },
  sellerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 18,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(120, 90, 70, 0.06)',
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(120, 90, 70, 0.08)',
  },
  sellerChipIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sellerChipText: {
    flex: 1,
    minWidth: 0,
  },
  sellerChipOverline: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
    color: BODY,
    opacity: 0.55,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    marginBottom: 2,
  },
  sellerName: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    color: TITLE,
  },
  timelineWrap: {
    marginBottom: 18,
    paddingVertical: 16,
    paddingHorizontal: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(169, 55, 2, 0.07)',
    overflow: 'visible',
  },
  timelineTrackBlock: {
    position: 'relative',
    height: TIMELINE_ROW_H + TIMELINE_LABEL_BLOCK_H,
    marginBottom: 4,
  },
  timelineBarBg: {
    position: 'absolute',
    left: TIMELINE_BAR_SIDE_INSET,
    right: TIMELINE_BAR_SIDE_INSET,
    top: TIMELINE_BAR_TOP,
    height: TIMELINE_BAR_H,
    borderRadius: TIMELINE_BAR_H / 2,
    backgroundColor: 'rgba(88, 66, 58, 0.12)',
    overflow: 'hidden',
    zIndex: 0,
  },
  timelineBarFill: {
    height: '100%',
    borderRadius: TIMELINE_BAR_H / 2,
    backgroundColor: PRIMARY_CTA,
  },
  timelineNodesLayer: {
    position: 'absolute',
    left: TIMELINE_BAR_SIDE_INSET,
    right: TIMELINE_BAR_SIDE_INSET,
    top: 0,
    zIndex: 1,
    height: TIMELINE_ROW_H + TIMELINE_LABEL_BLOCK_H,
  },
  timelineNodeAt: {
    position: 'absolute',
    top: 0,
    width: TIMELINE_NODE_ANCHOR_W,
    marginLeft: -TIMELINE_NODE_ANCHOR_W / 2,
    alignItems: 'center',
  },
  timelineDotCellAbs: {
    height: TIMELINE_ROW_H,
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hDot: {
    width: TIMELINE_DOT,
    height: TIMELINE_DOT,
    borderRadius: TIMELINE_DOT / 2,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(88, 66, 58, 0.22)',
    backgroundColor: '#FFFFFF',
  },
  hDotDone: {
    backgroundColor: PRIMARY_CTA,
    borderColor: PRIMARY_CTA,
  },
  hDotCurrent: {
    borderWidth: 2,
    borderColor: PRIMARY_CTA,
    backgroundColor: '#FFFFFF',
    shadowColor: PRIMARY_CTA,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 3,
  },
  hDotUpcoming: {
    backgroundColor: '#FFFFFF',
    borderColor: 'rgba(88, 66, 58, 0.16)',
  },
  hLabel: {
    marginTop: 4,
    fontSize: 10,
    lineHeight: 13,
    textAlign: 'center',
    fontWeight: '600',
    width: TIMELINE_NODE_ANCHOR_W,
    maxWidth: TIMELINE_NODE_ANCHOR_W,
    alignSelf: 'center',
  },
  hLabelReached: {
    color: BODY,
    opacity: 0.85,
  },
  hLabelCurrent: {
    color: ACCENT,
    fontWeight: '800',
    opacity: 1,
  },
  hLabelUpcoming: {
    color: BODY,
    opacity: 0.4,
    fontWeight: '500',
  },
  itemsSection: {
    marginBottom: 14,
    gap: 10,
  },
  itemsPanel: {
    backgroundColor: 'rgba(120, 90, 70, 0.05)',
    borderRadius: 14,
    paddingVertical: 4,
    paddingHorizontal: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(120, 90, 70, 0.08)',
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    color: WARM_BROWN,
    opacity: 0.75,
  },
  itemsEmpty: {
    fontSize: 14,
    lineHeight: 22,
    paddingVertical: 12,
    color: BODY,
    opacity: 0.6,
    fontStyle: 'italic',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
  },
  itemRowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(88, 66, 58, 0.1)',
  },
  itemTitle: {
    flex: 1,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '500',
    color: TITLE,
  },
  itemQty: {
    fontSize: 14,
    lineHeight: 22,
    fontWeight: '700',
    color: BODY,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 4,
    flexWrap: 'wrap',
  },
  deliveryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(120, 90, 70, 0.08)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  deliveryPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: BODY,
  },
  createdAtBlock: {
    alignItems: 'flex-end',
    flexShrink: 1,
  },
  createdAtOverline: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700',
    color: BODY,
    opacity: 0.5,
    textTransform: 'uppercase',
    letterSpacing: 0.35,
  },
  createdAt: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    color: BODY,
    opacity: 0.85,
    textAlign: 'right',
  },
  totalWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 16,
    paddingTop: 16,
    paddingHorizontal: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(88, 66, 58, 0.12)',
  },
  totalLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: BODY,
    textTransform: 'uppercase',
    letterSpacing: 0.35,
    opacity: 0.75,
  },
  totalAmount: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
    color: TITLE,
  },
  illustrationSection: {
    paddingBottom: 24,
    alignItems: 'center',
  },
  illustrationFrame: {
    width: '100%',
    maxWidth: 384,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
  },
  illustrationSvgWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#201A18',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.04,
    shadowRadius: 24,
    elevation: 3,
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
