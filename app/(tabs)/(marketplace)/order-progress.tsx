import { Ionicons } from '@expo/vector-icons';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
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

import { OrderProgressEmptyIllustration } from '@/components/icons/OrderProgressEmptyIllustration';
import { Screen } from '@/components/ui/Screen';
import { useAuth } from '@/contexts/AuthContext';
import { fetchBuyerOrders } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import type { Order, OrderStatus } from '@/lib/types';

const PAGE_BG = '#F8EBE7';
const TITLE = '#201A18';
const BODY = '#58423A';
const ACCENT = '#A93702';
const PRIMARY_CTA = '#F26B38';

const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;

const ILLUSTRATION_SIZE = 326;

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

function OrderStatusTimeline({ status }: { status: OrderStatus }) {
  const rawIdx = TIMELINE_STATUSES.indexOf(status);
  const currentIdx = rawIdx >= 0 ? rawIdx : 0;
  const progressPct =
    TIMELINE_STATUSES.length <= 1 ? 100 : (currentIdx / (TIMELINE_STATUSES.length - 1)) * 100;

  return (
    <View style={styles.timelineWrap}>
      <Text style={styles.timelineTitle}>Progress</Text>
      <View style={styles.timelineBarRow}>
        <View style={styles.timelineBarBg}>
          <View style={[styles.timelineBarFill, { width: `${progressPct}%` }]} />
        </View>
        <View style={styles.timelineDotsRow} pointerEvents="none">
          {TIMELINE_STATUSES.map((step, i) => {
            const done = i <= currentIdx;
            return (
              <View key={step} style={styles.timelineDotSlot}>
                <View style={[styles.timelineDot, done ? styles.timelineDotActive : styles.timelineDotIdle]}>
                  {done ? <View style={styles.timelineDotInner} /> : null}
                </View>
              </View>
            );
          })}
        </View>
      </View>
      <View style={styles.timelineLabels}>
        {TIMELINE_STATUSES.map((step, i) => {
          const done = i <= currentIdx;
          const short =
            step === 'picked_up'
              ? 'Picked up'
              : step.charAt(0).toUpperCase() + step.slice(1);
          return (
            <Text
              key={step}
              numberOfLines={2}
              style={[styles.timelineLabel, done ? styles.timelineLabelActive : styles.timelineLabelIdle]}>
              {short}
            </Text>
          );
        })}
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
        <Text style={styles.orderNumber}>Order #{order.order_number}</Text>
        <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
          <Text style={[styles.statusBadgeText, { color: badge.text }]}>{badge.label}</Text>
        </View>
      </View>

      <View style={styles.sellerRow}>
        <Ionicons name="storefront-outline" size={18} color={ACCENT} />
        <Text style={styles.sellerName} numberOfLines={1}>
          {sellerName}
        </Text>
      </View>

      <OrderStatusTimeline status={order.status} />

      <View style={styles.itemsSection}>
        <Text style={styles.sectionLabel}>Items</Text>
        {items.length === 0 ? (
          <Text style={styles.itemsEmpty}>No line items loaded</Text>
        ) : (
          items.map((line) => (
            <View key={line.id} style={styles.itemRow}>
              <Text style={styles.itemTitle} numberOfLines={2}>
                {line.title}
              </Text>
              <Text style={styles.itemQty}>×{line.quantity}</Text>
            </View>
          ))
        )}
      </View>

      <View style={styles.metaRow}>
        <View style={styles.deliveryPill}>
          <Ionicons
            name={order.delivery_method === 'pickup' ? 'bag-handle-outline' : 'bicycle-outline'}
            size={16}
            color={ACCENT}
          />
          <Text style={styles.deliveryPillText}>
            {order.delivery_method === 'pickup' ? 'Pickup' : 'Standard delivery'}
          </Text>
        </View>
        <Text style={styles.createdAt}>{formatCreatedAt(order.created_at)}</Text>
      </View>

      <View style={styles.totalRow}>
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
                onPress={() => router.replace('/(tabs)/(marketplace)' as const)}
                accessibilityRole="button"
                accessibilityLabel="Back"
                hitSlop={12}
                style={styles.backHit}>
                <Ionicons name="chevron-back" size={26} color={ACCENT} />
              </Pressable>
            </BackButtonChrome>
          </View>
          <Text style={styles.headerTitle} numberOfLines={1}>
            Order progress
          </Text>
          <View style={styles.headerSide} />
        </View>
      </View>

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

            <View style={styles.typographyBlock}>
              <Text style={styles.heading}>No orders yet</Text>
              <Text style={styles.subtitle}>
                When you order from a home cook, you’ll see preparation and pickup updates here.
              </Text>
            </View>

            <View style={styles.ctaBlock}>
              <Pressable
                onPress={() => router.replace('/(tabs)/(marketplace)' as const)}
                accessibilityRole="button"
                accessibilityLabel="Browse marketplace"
                style={({ pressed }) => [styles.primaryBtnWrap, pressed && { opacity: 0.92 }]}>
                <View style={styles.primaryBtn}>
                  <Text style={styles.primaryBtnText}>Browse marketplace</Text>
                </View>
              </Pressable>
              <Pressable
                onPress={() => {}}
                accessibilityRole="button"
                accessibilityLabel="View past history"
                style={({ pressed }) => [styles.pastHistoryBtn, pressed && { opacity: 0.85 }]}>
                <Text style={styles.pastHistoryText}>View Past History</Text>
              </Pressable>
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
  header: {
    backgroundColor: PAGE_BG,
    paddingBottom: 12,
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
    color: TITLE,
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
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 16,
    padding: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(169, 55, 2, 0.12)',
    shadowColor: '#201A18',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 3,
  },
  orderCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
  },
  orderNumber: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: TITLE,
    flex: 1,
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
  sellerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  sellerName: {
    flex: 1,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '600',
    color: BODY,
  },
  timelineWrap: {
    marginBottom: 16,
    paddingVertical: 12,
    paddingHorizontal: 4,
    backgroundColor: 'rgba(248, 235, 231, 0.65)',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(169, 55, 2, 0.08)',
  },
  timelineTitle: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    color: BODY,
    opacity: 0.7,
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  timelineBarRow: {
    position: 'relative',
    marginBottom: 4,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  timelineBarBg: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(88, 66, 58, 0.12)',
    overflow: 'hidden',
    marginHorizontal: 10,
  },
  timelineBarFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: 'rgba(242, 107, 56, 0.55)',
  },
  timelineDotsRow: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 3,
  },
  timelineDotSlot: {
    width: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  timelineDotActive: {
    borderColor: PRIMARY_CTA,
    backgroundColor: 'rgba(242, 107, 56, 0.2)',
  },
  timelineDotIdle: {
    borderColor: 'rgba(88, 66, 58, 0.25)',
    backgroundColor: 'rgba(255, 255, 255, 0.95)',
  },
  timelineDotInner: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: PRIMARY_CTA,
  },
  timelineLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
    paddingHorizontal: 0,
    gap: 2,
  },
  timelineLabel: {
    flex: 1,
    fontSize: 9,
    lineHeight: 12,
    textAlign: 'center',
    fontWeight: '600',
  },
  timelineLabelActive: {
    color: ACCENT,
  },
  timelineLabelIdle: {
    color: BODY,
    opacity: 0.45,
  },
  itemsSection: {
    marginBottom: 12,
    gap: 8,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    color: BODY,
    opacity: 0.65,
  },
  itemsEmpty: {
    fontSize: 14,
    color: BODY,
    opacity: 0.6,
    fontStyle: 'italic',
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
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
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 12,
    flexWrap: 'wrap',
  },
  deliveryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(169, 55, 2, 0.08)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  deliveryPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: BODY,
  },
  createdAt: {
    fontSize: 12,
    lineHeight: 18,
    fontWeight: '500',
    color: BODY,
    opacity: 0.75,
    flexShrink: 1,
    textAlign: 'right',
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(88, 66, 58, 0.12)',
  },
  totalLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: BODY,
  },
  totalAmount: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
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
  typographyBlock: {
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 8,
    marginBottom: 8,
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
    paddingTop: 32,
    width: '100%',
    maxWidth: 320,
    alignSelf: 'center',
    gap: 16,
  },
  primaryBtnWrap: {
    borderRadius: 8,
    overflow: 'hidden',
    shadowColor: ACCENT,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 4,
  },
  primaryBtn: {
    backgroundColor: PRIMARY_CTA,
    paddingVertical: 16,
    paddingHorizontal: 32,
    minHeight: 56,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  pastHistoryBtn: {
    minHeight: 20,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
  },
  pastHistoryText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    color: ACCENT,
    textAlign: 'center',
  },
});
