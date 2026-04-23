import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
    ActivityIndicator,
    Alert,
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
import { useCart, type CartItem } from '@/contexts/CartContext';
import {
    createOrder,
    ensureUserProfile,
    fetchListingStockRows,
    fetchPickupSlotsForListing,
    fetchStoreByOwnerId,
    requireAuthedUserId,
} from '@/lib/api';
import { isStripeConfigured } from '@/lib/env';
import { openLegalDocument } from '@/lib/openLegalDocument';
import type { PickupSlot } from '@/lib/types';
import {
    legacyCheckoutDoneKey,
    primaryCheckoutDoneKey,
    primaryPendingCheckoutKey,
} from '@/lib/checkoutStorage';
import { createCheckoutSession, getCheckoutSession } from '@/lib/stripe';

/** Card stroke — aligned with cart / saved listings */
const CARD_BORDER = 'rgba(32, 26, 24, 0.08)';
const THUMB_BG = '#F3F2F0';

/** Full-bleed shell — same as cart (`marketHeroFrom` → white) */
const CHECKOUT_PAGE_GRADIENT = [ui.marketHeroFrom, ui.marketLightBg, ui.marketLightBg] as const;

const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;

function formatSgd(cents: number) {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

/**
 * Matches the fee formula in server.js and lib/api.ts so the seller
 * payout displayed on the dashboard stays consistent.
 */
function estimateSellerPayoutCents(totalCents: number): number {
  const stripeFeeCents = Math.round(totalCents * 0.034 + 50);
  const platformCommissionCents = Math.round(totalCents * 0.1);
  return Math.max(0, totalCents - stripeFeeCents - platformCommissionCents);
}

type SellerGroup = {
  sellerId: string;
  sellerName: string | null;
  storeName: string | null;
  items: CartItem[];
  subtotalCents: number;
};

type ListingStockSnapshot = { quantity: number | null; is_available: boolean; title: string };

function checkoutStockBlockingMessage(
  items: CartItem[],
  stock: Record<string, ListingStockSnapshot | undefined>,
  stockReady: boolean,
): string | null {
  if (!stockReady) return null;
  for (const item of items) {
    const s = stock[item.listingId];
    if (!s) {
      return `We could not verify stock for "${item.title}". Try again in a moment.`;
    }
    if (!s.is_available) {
      return `"${item.title}" is no longer available. Remove it from your cart to continue.`;
    }
    if (s.quantity === 0) {
      return `"${item.title}" is sold out. Remove it from your cart to continue.`;
    }
    if (s.quantity != null && item.quantity > s.quantity) {
      return `Only ${s.quantity} left for "${item.title}". Reduce the quantity or remove it.`;
    }
  }
  return null;
}

function groupBySeller(items: CartItem[]): SellerGroup[] {
  const map = new Map<string, SellerGroup>();
  for (const item of items) {
    let group = map.get(item.sellerId);
    if (!group) {
      group = {
        sellerId: item.sellerId,
        sellerName: item.sellerName,
        storeName: item.storeName,
        items: [],
        subtotalCents: 0,
      };
      map.set(item.sellerId, group);
    }
    group.items.push(item);
    group.subtotalCents += item.priceCents * item.quantity;
  }
  return Array.from(map.values());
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

export default function CheckoutScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, loading: authLoading } = useAuth();
  const { items: cartItems, clearCart } = useCart();

  // Checkout is pickup-only for now (Stripe will handle delivery/payment details).
  const delivery: 'pickup' = 'pickup';
  const [placingOrder, setPlacingOrder] = useState(false);

  const sellerGroups = useMemo(() => groupBySeller(cartItems), [cartItems]);
  const numSellers = sellerGroups.length;
  const hasMultipleSellers = numSellers > 1;

  const hasPreorderItems = cartItems.some((i) => i.listingType === 'preorder');
  const preorderListingIds = useMemo(
    () => cartItems.filter((i) => i.listingType === 'preorder').map((i) => i.listingId),
    [cartItems],
  );

  const [preorderSlots, setPreorderSlots] = useState<Record<string, PickupSlot[]>>({});
  const [selectedSlots, setSelectedSlots] = useState<Record<string, string>>({});

  const listingIdsKey = useMemo(
    () => [...new Set(cartItems.map((i) => i.listingId))].sort().join(','),
    [cartItems],
  );
  const [stockById, setStockById] = useState<Record<string, ListingStockSnapshot>>({});
  const [stockFetchState, setStockFetchState] = useState<'idle' | 'loading' | 'ready' | 'error'>(
    'idle',
  );

  useEffect(() => {
    if (cartItems.length === 0) {
      setStockById({});
      setStockFetchState('ready');
      return;
    }
    const ids = listingIdsKey ? listingIdsKey.split(',') : [];
    if (ids.length === 0) {
      setStockById({});
      setStockFetchState('ready');
      return;
    }
    let cancelled = false;
    setStockFetchState('loading');
    void fetchListingStockRows(ids)
      .then((rows) => {
        if (cancelled) return;
        const m: Record<string, ListingStockSnapshot> = {};
        for (const r of rows) {
          m[r.id] = { quantity: r.quantity, is_available: r.is_available, title: r.title };
        }
        setStockById(m);
        setStockFetchState('ready');
      })
      .catch(() => {
        if (!cancelled) setStockFetchState('error');
      });
    return () => {
      cancelled = true;
    };
  }, [listingIdsKey, cartItems.length]);

  useEffect(() => {
    if (preorderListingIds.length === 0) return;
    let cancelled = false;
    void (async () => {
      const result: Record<string, PickupSlot[]> = {};
      for (const lid of preorderListingIds) {
        try {
          result[lid] = await fetchPickupSlotsForListing(lid);
        } catch {
          result[lid] = [];
        }
      }
      if (!cancelled) setPreorderSlots(result);
    })();
    return () => { cancelled = true; };
  }, [preorderListingIds.join(',')]);

  const allPreorderSlotsSelected = useMemo(() => {
    if (!hasPreorderItems) return true;
    return preorderListingIds.every((lid) => selectedSlots[lid]);
  }, [hasPreorderItems, preorderListingIds, selectedSlots]);

  const stockReady = stockFetchState === 'ready';
  const checkoutStockError = useMemo(() => {
    if (stockFetchState === 'error') {
      return 'Could not verify inventory. Check your connection and try again.';
    }
    return checkoutStockBlockingMessage(cartItems, stockById, stockReady);
  }, [cartItems, stockById, stockFetchState, stockReady]);

  const checkoutBlocked =
    (cartItems.length > 0 && stockFetchState !== 'ready') || checkoutStockError != null;

  const totalShippingCents = 0;
  const subtotalCents = cartItems.reduce((s, i) => s + i.priceCents * i.quantity, 0);
  const taxCents = Math.round((subtotalCents + totalShippingCents) * 0.09);
  const grandTotalCents = subtotalCents + totalShippingCents + taxCents;

  const onBackFallback = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/(marketplace)' as const);
  }, [router]);

  // ── Place order ──
  const placeOrder = useCallback(async () => {
    if (placingOrder) return;
    if (cartItems.length === 0) {
      Alert.alert('Empty cart', 'Add items to your cart before checking out.');
      return;
    }
    if (authLoading) return;
    if (!user) {
      Alert.alert('Sign in required', 'Sign in to place an order.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign in', onPress: () => router.push('/login') },
      ]);
      return;
    }

    if (cartItems.some((i) => i.sellerId === user.id)) {
      Alert.alert(
        'Cannot purchase your own listing',
        'Remove items you are selling from your cart to continue.',
      );
      return;
    }

    if (hasPreorderItems && !allPreorderSlotsSelected) {
      Alert.alert('Select pickup dates', 'Choose a pickup date for all pre-order items before placing your order.');
      return;
    }

    if (cartItems.length > 0 && stockFetchState !== 'ready') {
      Alert.alert(
        'Inventory',
        stockFetchState === 'error'
          ? 'Could not verify inventory. Check your connection and try again.'
          : 'Still loading inventory — try again in a moment.',
      );
      return;
    }
    const stockMsg = checkoutStockBlockingMessage(cartItems, stockById, true);
    if (stockMsg) {
      Alert.alert('Cannot place order', stockMsg);
      return;
    }

    setPlacingOrder(true);
    try {
      const { id: buyerId, email } = await requireAuthedUserId();
      await ensureUserProfile(buyerId, email?.split('@')[0] ?? user.email?.split('@')[0] ?? 'You');

      const groups = groupBySeller(cartItems);
      const deliveryAddr = null;

      // Build per-seller order data and Stripe line items in one pass.
      const allLineItems: { name: string; unitAmount: number; quantity: number }[] = [];
      const sellerAllocations: { connectedAccountId: string; amount: number }[] = [];
      const pendingOrders: {
        buyerId: string;
        sellerId: string;
        deliveryMethod: 'standard' | 'pickup';
        deliveryAddress: string | null;
        subtotalCents: number;
        shippingCents: number;
        taxCents: number;
        totalCents: number;
        pickupDate: string | null;
        pickupStartTime: string | null;
        pickupEndTime: string | null;
        items: { listing_id: string; title: string; quantity: number; unit_price_cents: number; image_url: string | null }[];
      }[] = [];

      let anySellerHasStripe = false;

      for (const group of groups) {
        const groupSubtotal = group.subtotalCents;
        const groupShipping = 0;
        const groupTax = Math.round((groupSubtotal + groupShipping) * 0.09);
        const groupTotal = groupSubtotal + groupShipping + groupTax;

        const orderItems = group.items.map((i) => ({
          listing_id: i.listingId,
          title: i.title,
          quantity: i.quantity,
          unit_price_cents: i.priceCents,
          image_url: i.imageUrl,
        }));

        const preorderItem = group.items.find((i) => i.listingType === 'preorder');
        let pickupDate: string | null = null;
        let pickupStartTime: string | null = null;
        let pickupEndTime: string | null = null;
        if (preorderItem) {
          const slotId = selectedSlots[preorderItem.listingId];
          const slot = preorderSlots[preorderItem.listingId]?.find((s) => s.id === slotId);
          if (slot) {
            pickupDate = slot.pickup_date;
            pickupStartTime = slot.start_time;
            pickupEndTime = slot.end_time;
          }
        }

        pendingOrders.push({
          buyerId,
          sellerId: group.sellerId,
          deliveryMethod: delivery,
          deliveryAddress: deliveryAddr,
          subtotalCents: groupSubtotal,
          shippingCents: groupShipping,
          taxCents: groupTax,
          totalCents: groupTotal,
          pickupDate,
          pickupStartTime,
          pickupEndTime,
          items: orderItems,
        });

        // Stripe line items for every seller's products.
        for (const item of group.items) {
          allLineItems.push({
            name: item.title,
            unitAmount: item.priceCents,
            quantity: item.quantity,
          });
        }
        if (groupShipping > 0) {
          allLineItems.push({
            name: hasMultipleSellers
              ? `Delivery (${group.storeName ?? group.sellerName ?? 'Seller'})`
              : 'Delivery',
            unitAmount: groupShipping,
            quantity: 1,
          });
        }
        if (groupTax > 0) {
          allLineItems.push({
            name: hasMultipleSellers
              ? `GST – ${group.storeName ?? group.sellerName ?? 'Seller'}`
              : 'GST (9%)',
            unitAmount: groupTax,
            quantity: 1,
          });
        }

        // Seller payout allocation for Stripe transfers.
        let stripeAccountId: string | null = null;
        if (isStripeConfigured) {
          const sellerStore = await fetchStoreByOwnerId(group.sellerId);
          stripeAccountId = sellerStore?.stripe_account_id ?? null;
        }

        if (stripeAccountId) {
          anySellerHasStripe = true;
          sellerAllocations.push({
            connectedAccountId: stripeAccountId,
            amount: estimateSellerPayoutCents(groupTotal),
          });
        }
      }

      if (isStripeConfigured && anySellerHasStripe) {
        // ── Single platform-charge checkout session for ALL items ──
        const { url, sessionId } = await createCheckoutSession({
          lineItems: allLineItems,
          currency: 'sgd',
          metadata: { buyer_id: buyerId },
        });

        // Persist everything the completion screen needs.
        await AsyncStorage.setItem(
          primaryPendingCheckoutKey(sessionId),
          JSON.stringify({ buyerId, sellerAllocations, pendingOrders }),
        );

        await WebBrowser.openBrowserAsync(url);

        // If the OS returns without a deep-link, verify manually.
        // Skip if the deep link already navigated to checkout-complete.
        try {
          const doneKey = primaryCheckoutDoneKey(sessionId);
          const alreadyHandled =
            (await AsyncStorage.getItem(doneKey)) ??
            (await AsyncStorage.getItem(legacyCheckoutDoneKey(sessionId)));
          if (alreadyHandled) return;

          const session = await getCheckoutSession(sessionId);
          if (session.paymentStatus === 'paid') {
            router.replace(
              `/checkout-complete?session_id=${encodeURIComponent(sessionId)}` as const,
            );
          }
        } catch {
          /* deep link or retry from order progress */
        }
      } else {
        // No Stripe sellers — create orders directly.
        for (const po of pendingOrders) {
          await createOrder({
            buyer_id: po.buyerId,
            seller_id: po.sellerId,
            delivery_method: po.deliveryMethod,
            delivery_address: po.deliveryAddress,
            subtotal_cents: po.subtotalCents,
            shipping_cents: po.shippingCents,
            tax_cents: po.taxCents,
            total_cents: po.totalCents,
            notes: null,
            pickup_date: po.pickupDate,
            pickup_start_time: po.pickupStartTime,
            pickup_end_time: po.pickupEndTime,
            items: po.items,
          });
        }
        clearCart();
        Alert.alert('Order placed!', undefined, [
          { text: 'OK', onPress: () => router.replace('/order-progress') },
        ]);
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Something went wrong.';
      Alert.alert('Order failed', message);
    } finally {
      setPlacingOrder(false);
    }
  }, [
    placingOrder,
    cartItems,
    authLoading,
    user,
    router,
    clearCart,
    hasMultipleSellers,
    hasPreorderItems,
    allPreorderSlotsSelected,
    selectedSlots,
    preorderSlots,
    stockFetchState,
    stockById,
  ]);

  // ── Empty cart ──
  if (cartItems.length === 0) {
    return (
      <Screen variant="market" bg={ui.marketLightBg} safeAreaEdges={['bottom']}>
        <View style={styles.pageRoot}>
          <LinearGradient
            colors={CHECKOUT_PAGE_GRADIENT}
            locations={[0, 0.38, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            pointerEvents="none"
            style={StyleSheet.absoluteFillObject}
          />
          <View style={styles.pageForeground}>
            <View
              style={[
                styles.heroBand,
                {
                  paddingTop: insets.top + 6,
                  paddingLeft: Math.max(insets.left, 8),
                  paddingRight: Math.max(insets.right, 8),
                },
              ]}>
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
                    { zIndex: 1, fontSize: 20, letterSpacing: 0.5, fontWeight: '800' },
                  ]}
                  numberOfLines={1}>
                  Checkout
                </Text>
                <View style={[styles.topNavSide, { zIndex: 1 }]} />
              </View>
            </View>
            <View style={styles.pageWrap}>
              <View style={styles.emptyCenter}>
                <Ionicons name="cart-outline" size={48} color={ui.listingAccent} />
                <Text style={styles.emptyTitle}>Nothing to check out</Text>
                <Text style={styles.emptySub}>Add items to your cart first.</Text>
                <Pressable
                  style={({ pressed }) => [styles.emptyBtn, pressed && styles.emptyBtnPressed]}
                  onPress={() => router.replace('/(tabs)/(marketplace)' as const)}
                  accessibilityRole="button">
                  <Text style={styles.emptyBtnText}>Browse marketplace</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </View>
      </Screen>
    );
  }

  // ── Main checkout UI ──
  return (
    <Screen variant="market" bg={ui.marketLightBg} safeAreaEdges={['bottom']}>
      <View style={styles.pageRoot}>
        <LinearGradient
          colors={CHECKOUT_PAGE_GRADIENT}
          locations={[0, 0.38, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          pointerEvents="none"
          style={StyleSheet.absoluteFillObject}
        />
        <View style={styles.pageForeground}>
          <View
            style={[
              styles.heroBand,
              {
                paddingTop: insets.top + 6,
                paddingLeft: Math.max(insets.left, 8),
                paddingRight: Math.max(insets.right, 8),
              },
            ]}>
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
                  { zIndex: 1, fontSize: 20, letterSpacing: 0.5, fontWeight: '800' },
                ]}
                numberOfLines={1}>
                Checkout
              </Text>
              <View style={[styles.topNavSide, { zIndex: 1 }]} />
            </View>
          </View>

          <View style={styles.pageWrap}>
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={[
                styles.scrollContent,
                { paddingBottom: Math.max(insets.bottom, 40) },
              ]}
              showsVerticalScrollIndicator={false}>
              <View style={styles.introBlock}>
                <Text style={styles.subtitle}>
                  Review your order before payment — pickup from each seller&apos;s location.
                </Text>
              </View>

              <View style={styles.sectionGap}>
                <View style={styles.stepRow}>
                  <View style={styles.stepBadge}>
                    <Text style={styles.stepBadgeText}>1</Text>
                  </View>
                  <Text style={styles.stepTitle}>Delivery Option</Text>
                </View>

                <View style={styles.deliveryCard}>
                  <View style={styles.deliveryCardTop}>
                    <Ionicons name="storefront-outline" size={20} color={ui.listingAccent} />
                    <Ionicons name="checkmark-circle" size={22} color={ui.listingCta} />
                  </View>
                  <Text style={styles.deliveryCardTitle}>Self-pickup</Text>
                  <Text style={styles.deliveryCardSub}>Collect from the seller when your order is ready.</Text>
                </View>
              </View>

              {hasPreorderItems && (
                <View style={styles.sectionGap}>
                  <View style={styles.stepRow}>
                    <View style={styles.stepBadge}>
                      <Text style={styles.stepBadgeText}>2</Text>
                    </View>
                    <Text style={styles.stepTitle}>Pickup Date</Text>
                  </View>

                  {preorderListingIds.map((lid) => {
                    const item = cartItems.find((i) => i.listingId === lid);
                    const slots = preorderSlots[lid] ?? [];
                    const selected = selectedSlots[lid];
                    return (
                      <View key={lid} style={styles.pickupDateCard}>
                        <Text style={styles.pickupDateItemTitle} numberOfLines={1}>
                          {item?.title ?? 'Pre-order item'}
                        </Text>
                        {slots.length === 0 ? (
                          <Text style={styles.pickupDateNoSlots}>Loading available dates…</Text>
                        ) : (
                          <View style={styles.pickupDateSlots}>
                            {slots.map((slot) => {
                              const isSelected = selected === slot.id;
                              return (
                                <Pressable
                                  key={slot.id}
                                  onPress={() => setSelectedSlots((prev) => ({ ...prev, [lid]: slot.id }))}
                                  style={[styles.pickupSlotChip, isSelected && styles.pickupSlotChipSelected]}
                                  accessibilityRole="button">
                                  <Ionicons
                                    name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                                    size={18}
                                    color={isSelected ? '#FFFFFF' : ui.listingAccent}
                                  />
                                  <View style={styles.pickupSlotChipText}>
                                    <Text style={[styles.pickupSlotChipDate, isSelected && styles.pickupSlotChipDateSelected]}>
                                      {new Date(slot.pickup_date + 'T00:00:00').toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short' })}
                                    </Text>
                                    <Text style={[styles.pickupSlotChipTime, isSelected && styles.pickupSlotChipTimeSelected]}>
                                      {slot.start_time.slice(0, 5)} – {slot.end_time.slice(0, 5)}
                                    </Text>
                                  </View>
                                </Pressable>
                              );
                            })}
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              )}

              <View style={styles.summaryCard}>
                <Text style={styles.summaryH3}>Order summary</Text>

                {sellerGroups.map((group, gi) => (
                  <View key={group.sellerId}>
                    {hasMultipleSellers && (
                      <View style={styles.sellerSummaryHeader}>
                        <Ionicons name="storefront-outline" size={16} color={ui.listingAccent} />
                        <Text style={styles.sellerSummaryName}>
                          {group.storeName ?? group.sellerName ?? 'Seller'}
                        </Text>
                      </View>
                    )}

                    {group.items.map((item) => (
                      <View key={item.listingId} style={styles.summaryItemRow}>
                        {item.imageUrl ? (
                          <Image
                            source={{ uri: item.imageUrl }}
                            style={styles.summaryThumb}
                            contentFit="cover"
                          />
                        ) : (
                          <View style={[styles.summaryThumb, styles.summaryThumbPlaceholder]} />
                        )}
                        <View style={styles.summaryItemText}>
                          <Text style={styles.summaryItemTitle} numberOfLines={2}>
                            {item.title}
                          </Text>
                          <Text style={styles.summaryItemSub}>
                            Qty {item.quantity} × {formatSgd(item.priceCents)}
                          </Text>
                        </View>
                        <Text style={styles.summaryItemPrice}>
                          {formatSgd(item.priceCents * item.quantity)}
                        </Text>
                      </View>
                    ))}

                    {gi < sellerGroups.length - 1 && <View style={styles.sellerDivider} />}
                  </View>
                ))}

                <View style={styles.priceBlock}>
                  <View style={styles.priceRow}>
                    <Text style={styles.priceLabel}>Subtotal</Text>
                    <Text style={styles.priceValue}>{formatSgd(subtotalCents)}</Text>
                  </View>
                  <View style={styles.priceRow}>
                    <Text style={styles.priceLabel}>GST (9%)</Text>
                    <Text style={styles.priceValue}>{formatSgd(taxCents)}</Text>
                  </View>
                </View>

                <View style={styles.totalBlock}>
                  <Text style={styles.totalLabel}>Total due</Text>
                  <Text style={styles.totalValue}>{formatSgd(grandTotalCents)}</Text>
                </View>

                <View style={styles.noteBox}>
                  <Ionicons name="information-circle-outline" size={18} color={ui.listingAccent} />
                  <Text style={styles.noteText}>
                    Secure payment. Sellers prepare your order after confirmation.
                  </Text>
                </View>

                {checkoutStockError ? (
                  <View style={styles.stockErrorBox}>
                    <Ionicons name="alert-circle-outline" size={20} color={ui.danger} />
                    <Text style={styles.stockErrorText}>{checkoutStockError}</Text>
                  </View>
                ) : null}

                <Pressable
                  style={({ pressed }) => [
                    styles.ctaOuter,
                    (placingOrder ||
                      authLoading ||
                      !allPreorderSlotsSelected ||
                      checkoutBlocked) &&
                      styles.ctaDisabled,
                    pressed && styles.ctaOuterPressed,
                  ]}
                  accessibilityRole="button"
                  onPress={() => void placeOrder()}
                  disabled={
                    placingOrder || authLoading || !allPreorderSlotsSelected || checkoutBlocked
                  }>
                  <View style={styles.ctaInner}>
                    <Text style={styles.ctaText}>Place order</Text>
                    {placingOrder ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Ionicons name="arrow-forward" size={20} color="#FFFFFF" />
                    )}
                  </View>
                </Pressable>

                <Text style={styles.legalText}>
                  By placing you agree to our{' '}
                  <Text
                    style={styles.link}
                    accessibilityRole="link"
                    onPress={() => void openLegalDocument('terms')}>
                    Terms
                  </Text>{' '}
                  and{' '}
                  <Text
                    style={styles.link}
                    accessibilityRole="link"
                    onPress={() => void openLegalDocument('privacy')}>
                    Privacy
                  </Text>
                  .
                </Text>
              </View>
            </ScrollView>
          </View>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pageRoot: {
    flex: 1,
    backgroundColor: ui.marketLightBg,
  },
  pageForeground: {
    flex: 1,
    zIndex: 1,
  },
  heroBand: {
    paddingBottom: 8,
  },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'transparent',
    paddingVertical: 4,
    gap: 4,
    minHeight: 44,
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
  pageWrap: { flex: 1, backgroundColor: 'transparent' },
  scroll: { flex: 1, backgroundColor: 'transparent' },
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 16,
    gap: 22,
    maxWidth: 520,
    alignSelf: 'center',
    width: '100%',
  },
  introBlock: { marginBottom: 2 },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400',
    color: ui.listingBody,
    maxWidth: 420,
  },
  sectionGap: { gap: 14 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: ui.listingCta,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadgeText: { fontSize: 14, fontWeight: '800', color: ui.accentText },
  stepTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
    color: ui.listingTitle,
  },
  deliveryCard: {
    borderRadius: 16,
    padding: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: ui.border,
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
  deliveryCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  deliveryCardTitle: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: '800',
    color: ui.listingTitle,
  },
  deliveryCardSub: { fontSize: 14, lineHeight: 20, color: ui.listingBody, marginTop: 4 },
  pickupDateCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    gap: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: ui.border,
    ...Platform.select({
      ios: { shadowColor: '#201A18', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.05, shadowRadius: 12 },
      android: { elevation: 2 },
      default: {},
    }),
  },
  pickupDateItemTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: ui.listingTitle,
  },
  pickupDateNoSlots: {
    fontSize: 14,
    color: ui.textMuted,
    fontStyle: 'italic',
  },
  pickupDateSlots: {
    gap: 8,
  },
  pickupSlotChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: ui.surface,
    borderWidth: 1,
    borderColor: ui.border,
  },
  pickupSlotChipSelected: {
    backgroundColor: ui.listingCta,
    borderColor: ui.listingCta,
  },
  pickupSlotChipText: {
    flex: 1,
    gap: 2,
  },
  pickupSlotChipDate: {
    fontSize: 15,
    fontWeight: '700',
    color: ui.listingTitle,
  },
  pickupSlotChipDateSelected: {
    color: '#FFFFFF',
  },
  pickupSlotChipTime: {
    fontSize: 13,
    color: ui.textMuted,
  },
  pickupSlotChipTimeSelected: {
    color: 'rgba(255, 255, 255, 0.85)',
  },
  summaryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 20,
    gap: 18,
    borderWidth: 1,
    borderColor: CARD_BORDER,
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
  summaryH3: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '800',
    letterSpacing: -0.4,
    color: ui.listingTitle,
  },
  sellerSummaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 10,
    marginBottom: 4,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: ui.border,
  },
  sellerSummaryName: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    color: ui.listingAccent,
  },
  sellerDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: ui.border,
    marginVertical: 14,
  },
  summaryItemRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  summaryThumb: {
    width: 68,
    height: 68,
    borderRadius: 12,
    backgroundColor: THUMB_BG,
  },
  summaryThumbPlaceholder: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: ui.border,
  },
  summaryItemText: { flex: 1, minWidth: 0, gap: 2 },
  summaryItemTitle: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: ui.listingTitle },
  summaryItemSub: { fontSize: 13, lineHeight: 18, color: ui.textMuted },
  summaryItemPrice: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '800',
    color: ui.listingPrice,
    marginTop: 2,
    minWidth: 72,
    textAlign: 'right',
  },
  priceBlock: {
    paddingTop: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: ui.border,
    gap: 10,
  },
  priceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  priceLabel: { fontSize: 15, lineHeight: 22, color: ui.listingBody },
  priceValue: { fontSize: 15, lineHeight: 22, fontWeight: '600', color: ui.listingTitle },
  totalBlock: {
    paddingTop: 18,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: ui.borderStrong,
    gap: 6,
  },
  totalLabel: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: ui.textMuted,
  },
  totalValue: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '800',
    letterSpacing: -0.8,
    color: ui.listingPrice,
  },
  noteBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 14,
    backgroundColor: ui.surface2,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: ui.border,
  },
  noteText: { flex: 1, fontSize: 13, lineHeight: 20, color: ui.listingBody },
  stockErrorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 14,
    marginTop: 10,
    backgroundColor: 'rgba(220, 38, 38, 0.08)',
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(220, 38, 38, 0.35)',
  },
  stockErrorText: { flex: 1, fontSize: 14, lineHeight: 20, fontWeight: '600', color: ui.danger },
  ctaOuter: {
    alignSelf: 'stretch',
    borderRadius: 14,
    overflow: 'hidden',
    marginTop: 4,
    ...Platform.select({
      ios: {
        shadowColor: ui.listingCta,
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.28,
        shadowRadius: 16,
      },
      android: { elevation: 6 },
    }),
  },
  ctaOuterPressed: { opacity: 0.94, transform: [{ scale: 0.985 }] },
  ctaDisabled: { opacity: 0.55 },
  ctaInner: {
    backgroundColor: ui.listingCta,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 16,
    paddingHorizontal: 20,
    minHeight: 56,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  ctaText: { fontSize: 17, lineHeight: 24, fontWeight: '800', color: '#FFFFFF' },
  legalText: {
    fontSize: 11,
    lineHeight: 16,
    color: ui.textMuted,
    textAlign: 'center',
    marginTop: 4,
  },
  link: { textDecorationLine: 'underline', color: ui.listingAccent, fontWeight: '600' },
  emptyCenter: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
    gap: 10,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: ui.listingTitle,
    textAlign: 'center',
  },
  emptySub: { fontSize: 15, lineHeight: 22, color: ui.listingBody, textAlign: 'center' },
  emptyBtn: {
    marginTop: 16,
    paddingVertical: 14,
    paddingHorizontal: 28,
    borderRadius: 14,
    backgroundColor: ui.listingCta,
    ...Platform.select({
      ios: {
        shadowColor: ui.listingCta,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.25,
        shadowRadius: 12,
      },
      android: { elevation: 4 },
    }),
  },
  emptyBtnPressed: { opacity: 0.92, transform: [{ scale: 0.985 }] },
  emptyBtnText: { fontSize: 16, fontWeight: '800', color: '#FFFFFF' },
});
