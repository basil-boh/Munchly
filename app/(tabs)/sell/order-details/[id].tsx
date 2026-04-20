import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui/Screen';
import { ui } from '@/components/ui/theme';
import { tabScrollContentPaddingBottom } from '@/constants/Navigation';
import { useAuth } from '@/contexts/AuthContext';
import { UnreadBadge } from '@/components/ui/UnreadBadge';
import { fetchSellerOrderById, isChatOpenForOrder } from '@/lib/api';
import { useUnreadOrderCounts } from '@/lib/useUnreadOrderCounts';
import { isSupabaseConfigured } from '@/lib/env';
import { formatTransactionId } from '@/lib/orderFormat';
import type { Order, OrderStatus } from '@/lib/types';

const INK = '#201A18';
const BODY = '#58423A';
const MUTED = '#5D605F';
const ACCENT = '#C62828';
const CARD = '#FFFFFF';

function formatSgd(cents: number) {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

function formatDate(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('en-SG', { dateStyle: 'medium', timeStyle: 'short' }).format(d);
}

function statusMeta(status: OrderStatus): { label: string; bg: string; fg: string; icon: string } {
  switch (status) {
    case 'completed':
    case 'picked_up':
      return { label: status === 'picked_up' ? 'Picked up' : 'Completed', bg: '#DCFCE7', fg: '#15803D', icon: 'checkmark-circle' };
    case 'cancelled':
      return { label: 'Cancelled', bg: '#FFDAD6', fg: '#BA1A1A', icon: 'close-circle' };
    case 'ready':
      return { label: 'Ready', bg: '#DBEAFE', fg: '#1D4ED8', icon: 'bag-check-outline' };
    case 'preparing':
      return { label: 'Preparing', bg: '#FEF3C7', fg: '#92400E', icon: 'flame-outline' };
    case 'confirmed':
      return { label: 'Confirmed', bg: '#E0E7FF', fg: '#4338CA', icon: 'checkmark-outline' };
    case 'pending':
    default:
      return { label: 'Pending', bg: '#FFF7ED', fg: '#C2410C', icon: 'time-outline' };
  }
}

function buyerInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function SellerOrderDetailsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const { counts: unreadByOrder } = useUnreadOrderCounts();

  const load = useCallback(async () => {
    if (!id || !user?.id || !isSupabaseConfigured) {
      setOrder(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      setOrder(await fetchSellerOrderById(user.id, id));
    } catch {
      setOrder(null);
    } finally {
      setLoading(false);
    }
  }, [id, user?.id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const bottomPad = tabScrollContentPaddingBottom(insets);
  const buyerName = useMemo(() => order?.buyer?.display_name?.trim() || 'Buyer', [order?.buyer?.display_name]);
  const badge = useMemo(() => (order ? statusMeta(order.status) : null), [order?.status]);
  const itemCount = useMemo(
    () => (order?.items ?? []).reduce((s, i) => s + i.quantity, 0),
    [order?.items],
  );

  return (
    <Screen variant="market" safeAreaEdges={['bottom']}>
      <View style={s.root}>
        {/* Header band */}
        <LinearGradient
          colors={[ui.marketHeroFrom, ui.marketHeroTo]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={[s.heroBand, { paddingTop: insets.top + 6 }]}>
          <View style={s.topNav}>
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/sell/manage-orders'))}
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={12}
              style={({ pressed }) => [s.backBtn, pressed && { opacity: 0.86 }]}>
              <Ionicons name="chevron-back" size={22} color={ACCENT} />
            </Pressable>
            <Text style={s.topTitle} numberOfLines={1}>Order Details</Text>
            <View style={{ width: 40 }} />
          </View>
        </LinearGradient>

        {loading ? (
          <View style={s.loadingWrap}>
            <ActivityIndicator size="large" color={ACCENT} />
            <Text style={s.loadingText}>Loading order…</Text>
          </View>
        ) : !order || !badge ? (
          <View style={s.emptyWrap}>
            <View style={s.emptyIconWrap}>
              <Ionicons name="receipt-outline" size={36} color={MUTED} />
            </View>
            <Text style={s.emptyTitle}>Order not found</Text>
            <Text style={s.emptyBody}>This order may not exist or you may not have access to it.</Text>
          </View>
        ) : (
          <ScrollView
            style={s.scroll}
            contentContainerStyle={[s.scrollContent, { paddingBottom: bottomPad }]}
            showsVerticalScrollIndicator={false}>

            {/* ── Order header card ── */}
            <View style={s.card}>
              <View style={s.orderHeaderRow}>
                <View style={s.orderHeaderText}>
                  <Text style={s.orderNum}>{formatTransactionId(order.order_number)}</Text>
                  <Text style={s.orderDate}>{formatDate(order.created_at)}</Text>
                </View>
                <View style={[s.statusBadge, { backgroundColor: badge.bg }]}>
                  <Ionicons name={badge.icon as keyof typeof Ionicons.glyphMap} size={14} color={badge.fg} />
                  <Text style={[s.statusBadgeText, { color: badge.fg }]}>{badge.label}</Text>
                </View>
              </View>

              {/* Quick summary strip */}
              <View style={s.summaryStrip}>
                <View style={s.summaryItem}>
                  <Text style={s.summaryLabel}>Items</Text>
                  <Text style={s.summaryVal}>{itemCount}</Text>
                </View>
                <View style={s.summaryDivider} />
                <View style={s.summaryItem}>
                  <Text style={s.summaryLabel}>Method</Text>
                  <Text style={s.summaryVal}>
                    {order.delivery_method === 'pickup' ? 'Pickup' : 'Delivery'}
                  </Text>
                </View>
                <View style={s.summaryDivider} />
                <View style={s.summaryItem}>
                  <Text style={s.summaryLabel}>Total</Text>
                  <Text style={[s.summaryVal, s.summaryValAccent]}>{formatSgd(order.total_cents)}</Text>
                </View>
              </View>
            </View>

            {/* ── Customer + Items (combined) ── */}
            <View style={s.card}>
              <Text style={s.sectionKicker}>Customer</Text>
              <View style={s.buyerRow}>
                {order.buyer?.avatar_url ? (
                  <Image source={{ uri: order.buyer.avatar_url }} style={s.buyerAvatar} contentFit="cover" />
                ) : (
                  <View style={[s.buyerAvatar, s.buyerAvatarPlaceholder]}>
                    <Text style={s.buyerAvatarInitial}>{buyerInitials(buyerName)}</Text>
                  </View>
                )}
                <View style={s.buyerTextCol}>
                  <Text style={s.buyerName}>{buyerName}</Text>
                  {order.buyer?.username ? (
                    <Text style={s.buyerUsername}>@{order.buyer.username}</Text>
                  ) : null}
                </View>
                {(() => {
                  const chatOpen = isChatOpenForOrder(order);
                  const unread = unreadByOrder[order.id] ?? 0;
                  return (
                    <Pressable
                      disabled={!chatOpen}
                      onPress={() => router.push(`/chat/${order.id}`)}
                      accessibilityRole="button"
                      accessibilityLabel={chatOpen ? 'Message customer' : 'Chat closed'}
                      style={({ pressed }) => [
                        s.messageBtn,
                        !chatOpen && s.messageBtnDisabled,
                        pressed && chatOpen && { opacity: 0.88 },
                      ]}>
                      <Ionicons
                        name="chatbubble-outline"
                        size={16}
                        color={chatOpen ? ACCENT : MUTED}
                      />
                      <Text
                        style={[
                          s.messageBtnText,
                          !chatOpen && s.messageBtnTextDisabled,
                        ]}>
                        {chatOpen ? 'Message' : 'Closed'}
                      </Text>
                      {chatOpen && unread > 0 ? <UnreadBadge count={unread} /> : null}
                    </Pressable>
                  );
                })()}
              </View>
              <View style={s.sectionDivider} />
              <Text style={s.sectionKicker}>Items ordered</Text>
              {(order.items ?? []).map((item, idx) => (
                <View key={item.id}>
                  {idx > 0 ? <View style={s.itemDivider} /> : null}
                  <View style={s.itemRow}>
                    {item.image_url ? (
                      <Image source={{ uri: item.image_url }} style={s.itemImg} contentFit="cover" />
                    ) : (
                      <View style={[s.itemImg, s.itemImgPlaceholder]}>
                        <Ionicons name="fast-food-outline" size={22} color={MUTED} />
                      </View>
                    )}
                    <View style={s.itemBody}>
                      <Text style={s.itemTitle} numberOfLines={2}>{item.title}</Text>
                      <View style={s.itemMetaRow}>
                        <Text style={s.itemQty}>Qty {item.quantity}</Text>
                        <Text style={s.itemUnitPrice}>{formatSgd(item.unit_price_cents)} ea</Text>
                      </View>
                    </View>
                    <Text style={s.itemLineTotal}>{formatSgd(item.quantity * item.unit_price_cents)}</Text>
                  </View>
                </View>
              ))}

              {/* Totals breakdown */}
              <View style={s.totalsBlock}>
                {order.subtotal_cents !== order.total_cents ? (
                  <>
                    <View style={s.totalsLine}>
                      <Text style={s.totalsLabel}>Subtotal</Text>
                      <Text style={s.totalsAmount}>{formatSgd(order.subtotal_cents)}</Text>
                    </View>
                    {order.shipping_cents > 0 ? (
                      <View style={s.totalsLine}>
                        <Text style={s.totalsLabel}>Shipping</Text>
                        <Text style={s.totalsAmount}>{formatSgd(order.shipping_cents)}</Text>
                      </View>
                    ) : null}
                    {order.tax_cents > 0 ? (
                      <View style={s.totalsLine}>
                        <Text style={s.totalsLabel}>Tax</Text>
                        <Text style={s.totalsAmount}>{formatSgd(order.tax_cents)}</Text>
                      </View>
                    ) : null}
                  </>
                ) : null}
                <View style={s.totalFinalRow}>
                  <Text style={s.totalFinalLabel}>Total</Text>
                  <Text style={s.totalFinalValue}>{formatSgd(order.total_cents)}</Text>
                </View>
              </View>
            </View>

            {/* ── Pickup / Delivery ── */}
            {order.pickup_date ? (
              <View style={s.card}>
                <Text style={s.sectionKicker}>Pickup details</Text>
                <View style={s.pickupRow}>
                  <View style={s.pickupIconWrap}>
                    <Ionicons name="calendar-outline" size={20} color={ACCENT} />
                  </View>
                  <View style={s.pickupTextCol}>
                    <Text style={s.pickupDate}>
                      {new Date(order.pickup_date + 'T00:00:00').toLocaleDateString('en-SG', {
                        weekday: 'long',
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </Text>
                    {order.pickup_start_time && order.pickup_end_time ? (
                      <View style={s.pickupTimeRow}>
                        <Ionicons name="time-outline" size={14} color={MUTED} />
                        <Text style={s.pickupTime}>
                          {order.pickup_start_time.slice(0, 5)} – {order.pickup_end_time.slice(0, 5)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              </View>
            ) : null}

            {/* ── Notes ── */}
            {order.notes ? (
              <View style={s.card}>
                <Text style={s.sectionKicker}>Notes</Text>
                <Text style={s.notesText}>{order.notes}</Text>
              </View>
            ) : null}
          </ScrollView>
        )}
      </View>
    </Screen>
  );
}

const AVATAR_SIZE = 44;
const ITEM_IMG_SIZE = 64;

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: ui.marketLightBg },

  heroBand: {
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.06)',
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 2 },
      android: { elevation: 1 },
      default: {},
    }),
  },
  topTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 18,
    fontWeight: '800',
    color: INK,
    letterSpacing: -0.2,
  },

  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  loadingText: { fontSize: 14, color: MUTED, fontWeight: '600' },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, gap: 12 },
  emptyIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 22,
    backgroundColor: 'rgba(32,26,24,0.05)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: INK },
  emptyBody: { fontSize: 14, color: MUTED, textAlign: 'center', lineHeight: 21 },

  scroll: { flex: 1 },
  scrollContent: { padding: 16, gap: 14 },

  card: {
    backgroundColor: CARD,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(32,26,24,0.07)',
    padding: 18,
    gap: 14,
    ...Platform.select({
      ios: { shadowColor: '#201A18', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 10 },
      android: { elevation: 2 },
      default: {},
    }),
  },

  /* Order header */
  orderHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  orderHeaderText: { flex: 1, gap: 4 },
  orderNum: { fontSize: 20, fontWeight: '800', color: INK, letterSpacing: -0.3 },
  orderDate: { fontSize: 13, fontWeight: '500', color: MUTED },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 999,
  },
  statusBadgeText: { fontSize: 12, fontWeight: '800', letterSpacing: 0.3 },

  /* Summary strip */
  summaryStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(32,26,24,0.03)',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 6,
  },
  summaryItem: { flex: 1, alignItems: 'center', gap: 3 },
  summaryDivider: { width: 1, height: 28, backgroundColor: 'rgba(32,26,24,0.08)' },
  summaryLabel: { fontSize: 10, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', color: MUTED },
  summaryVal: { fontSize: 15, fontWeight: '800', color: INK },
  summaryValAccent: { color: ACCENT },

  /* Section kicker */
  sectionKicker: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: MUTED,
    marginBottom: -4,
  },
  sectionDivider: {
    height: 1,
    backgroundColor: 'rgba(32,26,24,0.08)',
    marginTop: 2,
    marginBottom: 2,
  },

  /* Buyer */
  buyerRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  buyerAvatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    backgroundColor: ui.surface2,
  },
  buyerAvatarPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: ui.border,
  },
  buyerAvatarInitial: { fontSize: 17, fontWeight: '700', color: MUTED },
  buyerTextCol: { flex: 1, gap: 2 },
  buyerName: { fontSize: 16, fontWeight: '700', color: INK },
  buyerUsername: { fontSize: 13, fontWeight: '500', color: MUTED },
  messageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(198,40,40,0.35)',
    backgroundColor: 'rgba(198,40,40,0.06)',
  },
  messageBtnDisabled: {
    borderColor: 'rgba(32,26,24,0.15)',
    backgroundColor: 'rgba(32,26,24,0.04)',
  },
  messageBtnText: { fontSize: 13, fontWeight: '700', color: ACCENT },
  messageBtnTextDisabled: { color: MUTED, fontWeight: '600' },

  /* Items */
  itemDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(32,26,24,0.08)',
    marginVertical: 4,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 6,
  },
  itemImg: {
    width: ITEM_IMG_SIZE,
    height: ITEM_IMG_SIZE,
    borderRadius: 14,
    backgroundColor: ui.surface2,
  },
  itemImgPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: ui.border,
  },
  itemBody: { flex: 1, gap: 4, minWidth: 0 },
  itemTitle: { fontSize: 15, fontWeight: '700', color: INK },
  itemMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  itemQty: { fontSize: 13, fontWeight: '600', color: BODY },
  itemUnitPrice: { fontSize: 12, fontWeight: '500', color: MUTED },
  itemLineTotal: { fontSize: 15, fontWeight: '800', color: INK, letterSpacing: -0.2 },

  /* Totals */
  totalsBlock: {
    gap: 8,
    paddingTop: 12,
    marginTop: 4,
    borderTopWidth: 1,
    borderTopColor: 'rgba(32,26,24,0.06)',
  },
  totalsLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  totalsLabel: { fontSize: 13, fontWeight: '500', color: MUTED },
  totalsAmount: { fontSize: 14, fontWeight: '600', color: INK },
  totalFinalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(32,26,24,0.06)',
  },
  totalFinalLabel: { fontSize: 15, fontWeight: '700', color: INK },
  totalFinalValue: { fontSize: 22, fontWeight: '800', color: ACCENT, letterSpacing: -0.4 },

  /* Pickup */
  pickupRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  pickupIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(198,40,40,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickupTextCol: { flex: 1, gap: 4 },
  pickupDate: { fontSize: 15, fontWeight: '700', color: INK },
  pickupTimeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pickupTime: { fontSize: 13, fontWeight: '600', color: MUTED },

  /* Notes */
  notesText: { fontSize: 14, lineHeight: 21, color: BODY },
});
