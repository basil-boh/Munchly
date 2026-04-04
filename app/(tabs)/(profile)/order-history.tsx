import { Ionicons } from '@expo/vector-icons';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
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

import { Screen } from '@/components/ui/Screen';
import { useAuth } from '@/contexts/AuthContext';
import { fetchBuyerOrders } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import { BUYER_ORDER_HISTORY_STATUSES, type Order, type OrderItem } from '@/lib/types';

const PAGE_BG = '#FFF8F6';
const INK = '#201A18';
const BODY = '#58423A';
const ORANGE = '#F26B38';
const RUST = '#A93702';
const CARD_SOFT = '#FEF1ED';
const CANCELLED_BADGE = '#78716C';
const BENTO_BG = '#ECE0DC';

const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;

const HISTORY_FETCH_LIMIT = 100;
const MAX_ORDER_AGAIN_ITEMS = 8;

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

/** Most recently ordered listings first (orders already sorted newest first). */
function orderAgainListings(orders: Order[]): { listingId: string; title: string; imageUrl: string | null }[] {
  const seen = new Set<string>();
  const out: { listingId: string; title: string; imageUrl: string | null }[] = [];
  for (const o of orders) {
    for (const item of o.items ?? []) {
      if (seen.has(item.listing_id)) continue;
      seen.add(item.listing_id);
      out.push({
        listingId: item.listing_id,
        title: item.title,
        imageUrl: item.image_url,
      });
      if (out.length >= MAX_ORDER_AGAIN_ITEMS) return out;
    }
  }
  return out;
}

function OrderHeroImage({ order }: { order: Order }) {
  const url = order.items?.[0]?.image_url?.trim();
  if (url) {
    return <Image source={{ uri: url }} style={styles.orderHero} contentFit="cover" />;
  }
  return (
    <View style={[styles.orderHero, styles.orderHeroPlaceholder]} accessibilityLabel="No photo for this order">
      <Ionicons name="restaurant-outline" size={48} color={BODY} />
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

  const orderAgain = useMemo(() => orderAgainListings(orders), [orders]);

  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/(profile)' as const);
  };

  const goProfile = () => {
    router.replace('/(tabs)/(profile)' as const);
  };

  const goMarketplace = () => {
    router.push('/(tabs)/(marketplace)' as const);
  };

  const goListing = (listingId: string) => {
    router.push(`/(tabs)/(marketplace)/listing/${listingId}` as const);
  };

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
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 40) }]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.topSection}>
          <View style={styles.breadcrumbRow}>
            <Pressable onPress={goProfile} accessibilityRole="link" accessibilityLabel="Profile">
              <Text style={styles.crumbMuted}>Profile</Text>
            </Pressable>
            <Ionicons name="chevron-forward" size={12} color={BODY} style={styles.crumbChevron} />
            <Text style={styles.crumbActive}>Order history</Text>
          </View>
          <View style={styles.pageHeadingBlock}>
            <Text style={styles.heroTitle}>Order history</Text>
            <Text style={styles.heroSubtitle}>
              Completed, picked up, and cancelled orders from your account.
            </Text>
          </View>
        </View>

        {loading ? (
          <View style={styles.loadingWrap} accessibilityLabel="Loading orders">
            <ActivityIndicator size="large" color={ORANGE} />
          </View>
        ) : orders.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyTitle}>
              {!user?.id ? 'No orders to show' : 'No past orders yet'}
            </Text>
            <Text style={styles.emptyBody}>
              {!user?.id
                ? 'Sign in to see orders you have finished, picked up, or cancelled.'
                : 'When an order is completed, picked up, or cancelled, it will show here.'}
            </Text>
            <Pressable
              style={({ pressed }) => [styles.btnPrimary, pressed && { opacity: 0.92 }]}
              onPress={goMarketplace}
              accessibilityRole="button"
              accessibilityLabel="Browse marketplace">
              <Ionicons name="storefront-outline" size={16} color="#FFFFFF" />
              <Text style={styles.btnPrimaryText}>Browse marketplace</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.orderStack}>
            {orders.map((o) => {
              const dateStr = new Date(o.created_at).toLocaleDateString();
              const summary = buildItemSummary(o.items);
              const sellerBit = o.seller?.display_name?.trim()
                ? ` · ${o.seller.display_name.trim()}`
                : '';
              const desc = `${summary} · Order #${o.order_number} · ${dateStr} · ${deliveryLabel(o.delivery_method)}${sellerBit}`;
              const isCancelled = o.status === 'cancelled';
              const firstListingId = o.items?.[0]?.listing_id;

              return (
                <View key={o.id} style={styles.orderCard}>
                  <OrderHeroImage order={o} />
                  <View style={styles.orderBody}>
                    <View style={styles.orderTopRow}>
                      <View style={styles.orderLeftCol}>
                        <Text
                          style={[
                            styles.statusLabel,
                            isCancelled ? styles.statusLabelCancelled : styles.statusLabelCompleted,
                          ]}>
                          {statusLabelText(o.status)}
                        </Text>
                        <Text style={styles.productTitle}>{orderCardTitle(o)}</Text>
                        <Text style={styles.productDesc}>{desc}</Text>
                      </View>
                      <View style={styles.priceCol}>
                        <Text style={styles.priceMain}>{formatSgd(o.total_cents)}</Text>
                        <Text style={styles.priceSub}>Total</Text>
                      </View>
                    </View>
                    <View style={styles.actionRow}>
                      <Pressable
                        style={({ pressed }) => [styles.btnPrimary, pressed && { opacity: 0.92 }]}
                        onPress={() => (firstListingId ? goListing(firstListingId) : goMarketplace())}
                        accessibilityRole="button"
                        accessibilityLabel="Reorder">
                        <Ionicons name="bag-handle-outline" size={16} color="#FFFFFF" />
                        <Text style={styles.btnPrimaryText}>Reorder</Text>
                      </Pressable>
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {!loading && orderAgain.length > 0 ? (
          <View style={styles.orderAgainSection}>
            <Text style={styles.orderAgainHeading}>Order again</Text>
            <Text style={styles.orderAgainSub}>From your past orders</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.orderAgainScroll}>
              {orderAgain.map((row) => {
                const uri = row.imageUrl?.trim();
                return (
                  <Pressable
                    key={row.listingId}
                    onPress={() => goListing(row.listingId)}
                    style={({ pressed }) => [styles.orderAgainCard, pressed && { opacity: 0.94 }]}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${row.title}`}>
                    {uri ? (
                      <Image source={{ uri }} style={styles.orderAgainImage} contentFit="cover" />
                    ) : (
                      <View style={[styles.orderAgainImage, styles.orderAgainImagePlaceholder]}>
                        <Ionicons name="image-outline" size={28} color={BODY} />
                      </View>
                    )}
                    <Text style={styles.orderAgainTitle} numberOfLines={2}>
                      {row.title}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: PAGE_BG,
    paddingBottom: 8,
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
    backgroundColor: PAGE_BG,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 16,
    maxWidth: 520,
    alignSelf: 'center',
    width: '100%',
    gap: 48,
  },
  topSection: {
    gap: 16,
  },
  breadcrumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  crumbMuted: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: BODY,
  },
  crumbChevron: {
    marginTop: 1,
  },
  crumbActive: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: RUST,
  },
  pageHeadingBlock: {
    gap: 8,
  },
  heroTitle: {
    fontSize: 36,
    lineHeight: 40,
    fontWeight: '800',
    letterSpacing: -0.9,
    color: INK,
  },
  heroSubtitle: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '400',
    color: BODY,
    maxWidth: 512,
  },
  loadingWrap: {
    width: '100%',
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyWrap: {
    width: '100%',
    gap: 16,
    alignItems: 'flex-start',
  },
  emptyTitle: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '700',
    color: INK,
  },
  emptyBody: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: BODY,
    maxWidth: 400,
  },
  orderStack: {
    gap: 48,
    width: '100%',
  },
  orderCard: {
    backgroundColor: CARD_SOFT,
    borderRadius: 12,
    padding: 24,
    gap: 32,
  },
  orderHero: {
    width: '100%',
    height: 192,
    borderRadius: 8,
    backgroundColor: BENTO_BG,
  },
  orderHeroPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderBody: {
    gap: 0,
  },
  orderTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 16,
  },
  orderLeftCol: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  statusLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  statusLabelCompleted: {
    color: RUST,
  },
  statusLabelCancelled: {
    color: CANCELLED_BADGE,
  },
  productTitle: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '700',
    color: INK,
  },
  productDesc: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: BODY,
  },
  priceCol: {
    alignItems: 'flex-end',
  },
  priceMain: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
    color: INK,
    textAlign: 'right',
  },
  priceSub: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    color: BODY,
    textAlign: 'right',
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 16,
    marginTop: 32,
  },
  btnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: ORANGE,
    paddingVertical: 12,
    paddingHorizontal: 32,
    borderRadius: 8,
    ...Platform.select({
      ios: {
        shadowColor: RUST,
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.1,
        shadowRadius: 15,
      },
      android: { elevation: 3 },
    }),
  },
  btnPrimaryText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  orderAgainSection: {
    gap: 12,
    width: '100%',
    paddingTop: 8,
  },
  orderAgainHeading: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
    color: INK,
  },
  orderAgainSub: {
    fontSize: 14,
    lineHeight: 20,
    color: BODY,
    marginTop: -4,
  },
  orderAgainScroll: {
    gap: 16,
    paddingVertical: 8,
    paddingRight: 8,
  },
  orderAgainCard: {
    width: 140,
    gap: 10,
  },
  orderAgainImage: {
    width: 140,
    height: 140,
    borderRadius: 12,
    backgroundColor: BENTO_BG,
  },
  orderAgainImagePlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  orderAgainTitle: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '600',
    color: INK,
  },
});
