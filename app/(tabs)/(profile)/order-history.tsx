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
import { fetchBuyerOrders } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import { formatTransactionId } from '@/lib/orderFormat';
import { BUYER_ORDER_HISTORY_STATUSES, type Order, type OrderItem } from '@/lib/types';

const INK = '#201A18';
const BODY = '#58423A';
const ORANGE = '#F26B38';
const RUST = '#A93702';
const CARD_SOFT = '#FEF1ED';
const CANCELLED_BADGE = '#78716C';
const BENTO_BG = '#ECE0DC';
const SUCCESS = '#15803D';
const SUCCESS_BG = '#DCFCE7';
const CARD_BORDER = 'rgba(224, 192, 181, 0.35)';

const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;

const MARKET_HERO_GRADIENT = [ui.marketHeroFrom, ui.marketHeroTo] as const;

const HISTORY_FETCH_LIMIT = 100;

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

function formatSgd(cents: number) {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

function buildItemSummary(items: OrderItem[] | undefined): string {
  if (!items?.length) return 'No items';
  return items.map((i) => `${i.quantity}× ${i.title}`).join(', ');
}

function orderCardTitle(order: Order): string {
  const items = order.items ?? [];
  if (items.length === 0) return 'Order';
  if (items.length === 1) return items[0].title;
  return `${items[0].title} +${items.length - 1} more`;
}

function statusLabelText(status: Order['status']): string {
  if (status === 'cancelled') return 'Cancelled';
  if (status === 'completed') return 'Completed';
  if (status === 'picked_up') return 'Picked up';
  return status.replace(/_/g, ' ');
}

function deliveryLabel(method: Order['delivery_method']): string {
  return method === 'pickup' ? 'Pickup' : 'Standard delivery';
}

function OrderThumb({ order }: { order: Order }) {
  const url = order.items?.[0]?.image_url?.trim();
  if (url) {
    return <Image source={{ uri: url }} style={styles.orderThumb} contentFit="cover" />;
  }
  return (
    <View style={[styles.orderThumb, styles.orderThumbPlaceholder]} accessibilityLabel="No photo for this order">
      <Ionicons name="restaurant-outline" size={38} color={BODY} />
    </View>
  );
}

function storeNameOnly(o: Order): string {
  const name = o.seller?.store?.name?.trim();
  if (name) return name;
  return '\u2014';
}

function SellerAvatar({ uri }: { uri: string | null | undefined }) {
  const trimmed = uri?.trim();
  if (trimmed) {
    return <Image source={{ uri: trimmed }} style={styles.sellerAvatar} contentFit="cover" />;
  }
  return (
    <View style={[styles.sellerAvatar, styles.sellerAvatarPlaceholder]} accessibilityLabel="Seller">
      <Ionicons name="person" size={22} color={BODY} />
    </View>
  );
}

export default function OrderHistoryScreen() {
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
      const rows = await fetchBuyerOrders(user.id, {
        status: [...BUYER_ORDER_HISTORY_STATUSES],
        limit: HISTORY_FETCH_LIMIT,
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

  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/(profile)' as const);
  };

  const goMarketplace = () => {
    router.push('/(tabs)/(marketplace)' as const);
  };

  const goListing = (listingId: string) => {
    router.push(`/(tabs)/(marketplace)/listing/${listingId}` as const);
  };

  return (
    <Screen variant="market" bg={ui.marketLightBg} safeAreaEdges={['bottom']}>
      <View style={styles.pageRoot}>
        <LinearGradient
          colors={MARKET_HERO_GRADIENT}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={[styles.marketHeroBand, { paddingTop: insets.top + 6 }]}>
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
              Order history
            </Text>
            <View style={styles.headerSide} />
          </View>
        </LinearGradient>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 40) }]}
          showsVerticalScrollIndicator={false}>
        {loading ? (
          <View style={styles.loadingWrap} accessibilityLabel="Loading orders">
            <ActivityIndicator size="large" color={ORANGE} />
          </View>
        ) : orders.length === 0 ? (
          <View style={styles.emptyState}>
            <View style={styles.emptyIconTile}>
              <Ionicons name="receipt-outline" size={44} color={ORANGE} />
            </View>
            <Text style={styles.emptyHeading}>
              {!user?.id ? 'No orders to show' : 'No past orders yet'}
            </Text>
            <Text style={styles.emptyBody}>
              {!user?.id
                ? 'Sign in to see orders you have finished, picked up, or cancelled.'
                : 'When an order is completed, picked up, or cancelled, it will show here.'}
            </Text>
            <Pressable
              style={({ pressed }) => [
                styles.emptyCta,
                pressed && { opacity: 0.92, transform: [{ scale: 0.985 }] },
              ]}
              onPress={goMarketplace}
              accessibilityRole="button"
              accessibilityLabel="Browse marketplace">
              <Ionicons name="storefront-outline" size={18} color="#FFFFFF" />
              <Text style={styles.emptyCtaText}>Browse marketplace</Text>
              <Ionicons name="arrow-forward" size={18} color="#FFFFFF" style={{ marginLeft: 4 }} />
            </Pressable>
          </View>
        ) : (
          <View style={styles.orderStack}>
            <Text style={styles.sectionLabel}>
              Past orders · {orders.length}
            </Text>
            {orders.map((o) => {
              const dateStr = new Date(o.created_at).toLocaleDateString('en-SG', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              });
              const summary = buildItemSummary(o.items);
              const isCancelled = o.status === 'cancelled';
              const isSuccess = o.status === 'completed' || o.status === 'picked_up';
              const firstListingId = o.items?.[0]?.listing_id;
              const metaParts = [dateStr, formatTransactionId(o.order_number), deliveryLabel(o.delivery_method)];

              return (
                <View key={o.id} style={styles.orderCard}>
                  {/* Header: seller + status pill */}
                  <View style={styles.orderHeader}>
                    <SellerAvatar uri={o.seller?.avatar_url} />
                    <View style={styles.orderHeaderText}>
                      <Text style={styles.orderStoreName} numberOfLines={1}>
                        {storeNameOnly(o)}
                      </Text>
                      <Text style={styles.orderHeaderMeta} numberOfLines={1}>
                        {dateStr}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.statusPill,
                        isCancelled && styles.statusPillCancelled,
                        !isCancelled && isSuccess && styles.statusPillSuccess,
                        !isCancelled && !isSuccess && styles.statusPillMuted,
                      ]}>
                      <Text
                        style={[
                          styles.statusPillText,
                          isCancelled && styles.statusPillTextCancelled,
                          !isCancelled && isSuccess && styles.statusPillTextSuccess,
                          !isCancelled && !isSuccess && styles.statusPillTextMuted,
                        ]}>
                        {statusLabelText(o.status)}
                      </Text>
                    </View>
                  </View>

                  {/* Body: thumbnail + product info */}
                  <View style={styles.orderBody}>
                    <View style={styles.orderThumbWrap}>
                      <OrderThumb order={o} />
                    </View>
                    <View style={styles.orderContent}>
                      <Text style={styles.productTitle} numberOfLines={2}>
                        {orderCardTitle(o)}
                      </Text>
                      <Text style={styles.productSummary} numberOfLines={2}>
                        {summary}
                      </Text>
                      <Text style={styles.metaLine} numberOfLines={1}>
                        {[formatTransactionId(o.order_number), deliveryLabel(o.delivery_method)].join(' · ')}
                      </Text>
                    </View>
                  </View>

                  {/* Footer: total + reorder link */}
                  <View style={styles.orderFooter}>
                    <View style={styles.totalCol}>
                      <Text style={styles.totalLabel}>Total</Text>
                      <Text style={styles.totalValue}>{formatSgd(o.total_cents)}</Text>
                    </View>
                    <Pressable
                      style={({ pressed }) => [styles.reorderLink, pressed && { opacity: 0.55 }]}
                      onPress={() => (firstListingId ? goListing(firstListingId) : goMarketplace())}
                      accessibilityRole="button"
                      accessibilityLabel="Reorder"
                      hitSlop={8}>
                      <Text style={styles.reorderLinkText}>Reorder</Text>
                      <Ionicons name="arrow-forward" size={16} color={ui.accent} />
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pageRoot: {
    flex: 1,
    backgroundColor: ui.marketLightBg,
  },
  marketHeroBand: {
    paddingHorizontal: 20,
    paddingBottom: 8,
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
    backgroundColor: ui.marketLightBg,
  },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 12,
    maxWidth: 520,
    alignSelf: 'center',
    width: '100%',
    gap: 24,
  },
  sectionLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: ui.brandBody,
  },
  loadingWrap: {
    width: '100%',
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyState: {
    width: '100%',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
    gap: 12,
  },
  emptyIconTile: {
    width: 96,
    height: 96,
    borderRadius: 24,
    backgroundColor: ui.brandPeachMist,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyHeading: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '800',
    letterSpacing: -0.4,
    color: ui.brandInk,
    textAlign: 'center',
  },
  emptyBody: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400',
    color: ui.brandBody,
    textAlign: 'center',
    maxWidth: 300,
    marginBottom: 16,
  },
  emptyCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 24,
    borderRadius: 14,
    backgroundColor: ui.accent,
    shadowColor: ui.accent,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 12,
    elevation: 4,
  },
  emptyCtaText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  orderStack: {
    gap: 12,
    width: '100%',
  },
  orderCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(32, 26, 24, 0.14)',
  },

  // ── Header strip (avatar + store + status) ──
  orderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  orderHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  orderStoreName: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '800',
    color: ui.brandInk,
    letterSpacing: -0.2,
  },
  orderHeaderMeta: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: ui.brandBody,
    marginTop: 1,
  },
  sellerAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: ui.brandPeachMist,
    overflow: 'hidden',
  },
  sellerAvatarPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },

  // ── Status pill ──
  statusPill: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 9999,
    alignSelf: 'flex-start',
  },
  statusPillSuccess: { backgroundColor: SUCCESS_BG },
  statusPillCancelled: { backgroundColor: 'rgba(120, 113, 108, 0.14)' },
  statusPillMuted: { backgroundColor: ui.brandPeachMist },
  statusPillText: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  statusPillTextSuccess: { color: SUCCESS },
  statusPillTextCancelled: { color: CANCELLED_BADGE },
  statusPillTextMuted: { color: ui.brandEmberRed },

  // ── Body (thumb + content) ──
  orderBody: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginTop: 12,
  },
  orderThumbWrap: {
    width: 72,
    height: 72,
    borderRadius: 12,
    backgroundColor: BENTO_BG,
    overflow: 'hidden',
  },
  orderThumb: {
    width: '100%',
    height: '100%',
  },
  orderThumbPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: '100%',
  },
  orderContent: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  productTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    color: ui.brandInk,
    letterSpacing: -0.2,
  },
  productSummary: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '400',
    color: ui.brandBody,
  },
  metaLine: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: ui.brandBody,
    opacity: 0.85,
    marginTop: 4,
  },

  // ── Footer (total + reorder) ──
  orderFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(32, 26, 24, 0.10)',
  },
  totalCol: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
  },
  totalLabel: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: ui.brandBody,
  },
  totalValue: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '800',
    color: ui.brandInk,
    letterSpacing: -0.3,
  },
  reorderLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
    paddingLeft: 10,
  },
  reorderLinkText: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '800',
    color: ui.accent,
    letterSpacing: -0.1,
  },
});
