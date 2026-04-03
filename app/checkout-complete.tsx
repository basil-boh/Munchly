import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as WebBrowser from 'expo-web-browser';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui/Screen';
import { ui } from '@/components/ui/theme';
import { useCart } from '@/contexts/CartContext';
import { createOrder, ensureUserProfile, requireAuthedUserId } from '@/lib/api';
import { isStripeConfigured } from '@/lib/env';
import { getCheckoutSession } from '@/lib/stripe';

const CHECKOUT_DONE_PREFIX = '@mealprep/checkout_done_';
const PENDING_ORDER_PREFIX = '@mealprep/pending_order_';
const CHECKOUT_QUEUE_KEY = '@mealprep/checkout_queue';

const MARKET_HERO_GRADIENT_COLORS = [ui.marketHeroFrom, ui.marketHeroTo] as const;
const INK = '#201A18';
const BODY = '#58423A';
const ACCENT = '#A93702';
const GREEN = '#15803D';

function formatSgd(cents: number) {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

function sessionIdFromParams(raw: string | string[] | undefined): string | null {
  if (raw == null) return null;
  const s = Array.isArray(raw) ? raw[0] : raw;
  return typeof s === 'string' && s.trim() ? s.trim() : null;
}

type QueueEntry = { sessionId: string; url: string };

export default function CheckoutCompleteScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { clearCart } = useCart();
  const { session_id: sessionIdParam } = useLocalSearchParams<{ session_id?: string | string[] }>();
  const sessionId = sessionIdFromParams(sessionIdParam);

  const [phase, setPhase] = useState<'loading' | 'success' | 'error' | 'missing' | 'next'>('loading');
  const [amountLabel, setAmountLabel] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [nextSellerLabel, setNextSellerLabel] = useState<string | null>(null);

  const goToOrders = useCallback(() => {
    router.replace('/order-progress' as const);
  }, [router]);

  const goToMarketplace = useCallback(() => {
    router.replace('/(tabs)/(marketplace)' as const);
  }, [router]);

  useEffect(() => {
    if (!sessionId) {
      setPhase('missing');
      return;
    }
    if (!isStripeConfigured) {
      setPhase('error');
      setErrorMessage('Payments are not configured.');
      return;
    }

    let cancelled = false;

    async function run() {
      try {
        const doneKey = `${CHECKOUT_DONE_PREFIX}${sessionId}`;
        const existing = await AsyncStorage.getItem(doneKey);
        if (existing === '1') {
          await handleQueueAfterSuccess();
          return;
        }
        if (existing === 'pending') {
          for (let i = 0; i < 40; i++) {
            await new Promise((r) => setTimeout(r, 100));
            const v = await AsyncStorage.getItem(doneKey);
            if (v === '1') {
              await handleQueueAfterSuccess();
              return;
            }
            if (v !== 'pending') break;
          }
        }
        await AsyncStorage.setItem(doneKey, 'pending');

        const session = await getCheckoutSession(sessionId);
        if (cancelled) return;

        const paid = session.paymentStatus === 'paid';
        if (session.amountTotal != null) {
          setAmountLabel(formatSgd(session.amountTotal));
        }

        if (!paid) {
          await AsyncStorage.removeItem(doneKey);
          setPhase('error');
          setErrorMessage('Payment was not completed.');
          return;
        }

        // Try reading pending order data saved by the checkout screen.
        const pendingStr = await AsyncStorage.getItem(`${PENDING_ORDER_PREFIX}${sessionId}`);

        if (pendingStr) {
          const pending = JSON.parse(pendingStr);

          let buyerId: string;
          try {
            const authed = await requireAuthedUserId();
            buyerId = authed.id;
          } catch {
            await AsyncStorage.removeItem(doneKey);
            setPhase('error');
            setErrorMessage('Sign in as the account that placed this order to finish.');
            return;
          }

          if (buyerId !== pending.buyerId) {
            await AsyncStorage.removeItem(doneKey);
            setPhase('error');
            setErrorMessage('Sign in as the account that placed this order.');
            return;
          }

          await ensureUserProfile(buyerId, 'You');

          await createOrder({
            buyer_id: pending.buyerId,
            seller_id: pending.sellerId,
            delivery_method: pending.deliveryMethod,
            delivery_address: pending.deliveryAddress,
            subtotal_cents: pending.subtotalCents,
            shipping_cents: pending.shippingCents,
            tax_cents: pending.taxCents,
            total_cents: pending.totalCents,
            notes: null,
            status: 'confirmed',
            items: pending.items,
          });

          await AsyncStorage.removeItem(`${PENDING_ORDER_PREFIX}${sessionId}`);
          await AsyncStorage.setItem(doneKey, '1');

          if (!cancelled) {
            await handleQueueAfterSuccess();
          }
        } else {
          // Fallback: read from Stripe session metadata (legacy single-item flow).
          const m = session.metadata ?? {};
          const listingId = m.listing_id;
          const buyerIdMeta = m.buyer_id;
          const sellerId = m.seller_id;

          if (!listingId || !sellerId || !buyerIdMeta) {
            await AsyncStorage.setItem(doneKey, '1');
            await handleQueueAfterSuccess();
            return;
          }

          let buyerId: string;
          try {
            const authed = await requireAuthedUserId();
            buyerId = authed.id;
          } catch {
            await AsyncStorage.removeItem(doneKey);
            setPhase('error');
            setErrorMessage('Sign in as the account that placed this order to finish.');
            return;
          }

          if (buyerId !== buyerIdMeta) {
            await AsyncStorage.removeItem(doneKey);
            setPhase('error');
            setErrorMessage('Sign in as the account that placed this order.');
            return;
          }

          await ensureUserProfile(buyerId, 'You');

          const subtotalCents = Number.parseInt(m.subtotal_cents ?? '', 10);
          const shippingCents = Number.parseInt(m.shipping_cents ?? '', 10);
          const taxCents = Number.parseInt(m.tax_cents ?? '', 10);
          const totalCents = Number.parseInt(m.total_cents ?? '', 10);
          const unitPriceCents = Number.parseInt(m.unit_price_cents ?? '', 10);

          if (!Number.isFinite(subtotalCents)) {
            await AsyncStorage.setItem(doneKey, '1');
            await handleQueueAfterSuccess();
            return;
          }

          const deliveryMethod = m.delivery_method === 'pickup' ? 'pickup' : 'standard';
          const addr = m.delivery_address?.trim();
          const deliveryAddress = deliveryMethod === 'standard' && addr ? addr : null;

          const total =
            Number.isFinite(totalCents) ? totalCents : subtotalCents + shippingCents + taxCents;

          await createOrder({
            buyer_id: buyerId,
            seller_id: sellerId,
            delivery_method: deliveryMethod,
            delivery_address: deliveryAddress,
            subtotal_cents: subtotalCents,
            shipping_cents: Number.isFinite(shippingCents) ? shippingCents : 0,
            tax_cents: Number.isFinite(taxCents) ? taxCents : 0,
            total_cents: total,
            notes: null,
            status: 'confirmed',
            items: [
              {
                listing_id: listingId,
                title: m.listing_title?.trim() || 'Order item',
                quantity: 1,
                unit_price_cents: Number.isFinite(unitPriceCents) ? unitPriceCents : subtotalCents,
                image_url: m.image_url?.trim() || null,
              },
            ],
          });

          await AsyncStorage.setItem(doneKey, '1');
          if (!cancelled) {
            await handleQueueAfterSuccess();
          }
        }
      } catch (e) {
        if (sessionId) {
          try {
            await AsyncStorage.removeItem(`${CHECKOUT_DONE_PREFIX}${sessionId}`);
          } catch {
            /* ignore */
          }
        }
        if (!cancelled) {
          setPhase('error');
          setErrorMessage(e instanceof Error ? e.message : 'Something went wrong.');
        }
      }
    }

    async function handleQueueAfterSuccess() {
      if (cancelled) return;
      try {
        const queueStr = await AsyncStorage.getItem(CHECKOUT_QUEUE_KEY);
        if (!queueStr) {
          clearCart();
          setPhase('success');
          return;
        }

        const queue: QueueEntry[] = JSON.parse(queueStr);
        const remaining = queue.filter((e) => e.sessionId !== sessionId);

        if (remaining.length === 0) {
          await AsyncStorage.removeItem(CHECKOUT_QUEUE_KEY);
          clearCart();
          setPhase('success');
          return;
        }

        // More sellers to process — save updated queue and open next browser session.
        await AsyncStorage.setItem(CHECKOUT_QUEUE_KEY, JSON.stringify(remaining));

        const next = remaining[0];

        // Try to read seller name for the next pending order.
        try {
          const nextPendingStr = await AsyncStorage.getItem(`${PENDING_ORDER_PREFIX}${next.sessionId}`);
          if (nextPendingStr) {
            const np = JSON.parse(nextPendingStr);
            setNextSellerLabel(np.sellerName ?? null);
          }
        } catch { /* ignore */ }

        setPhase('next');

        // Brief delay so the user sees the "next payment" UI, then open browser.
        await new Promise((r) => setTimeout(r, 1500));
        if (cancelled) return;

        await WebBrowser.openBrowserAsync(next.url);

        // If the deep link didn't fire, try verifying the session manually.
        try {
          const s = await getCheckoutSession(next.sessionId);
          if (s.paymentStatus === 'paid' && !cancelled) {
            router.replace(
              `/checkout-complete?session_id=${encodeURIComponent(next.sessionId)}` as const,
            );
          }
        } catch {
          /* deep link or manual retry */
        }
      } catch {
        clearCart();
        setPhase('success');
      }
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [sessionId, clearCart, router]);

  return (
    <Screen variant="market" safeAreaEdges={['bottom']}>
      <LinearGradient
        colors={MARKET_HERO_GRADIENT_COLORS}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={[styles.gradientFill, { paddingTop: insets.top }]}>
        <View style={styles.center}>
          {phase === 'loading' ? (
            <>
              <ActivityIndicator size="large" color={ACCENT} />
              <Text style={styles.loadingText}>Confirming your payment…</Text>
            </>
          ) : null}

          {phase === 'next' ? (
            <>
              <View style={styles.iconCircle}>
                <Ionicons name="checkmark-circle" size={72} color={GREEN} />
              </View>
              <Text style={styles.title}>Payment successful</Text>
              <Text style={styles.subtitle}>
                Opening next payment{nextSellerLabel ? ` for ${nextSellerLabel}` : ''}…
              </Text>
              <ActivityIndicator size="small" color={ACCENT} style={{ marginTop: 12 }} />
            </>
          ) : null}

          {phase === 'success' ? (
            <>
              <View style={styles.iconCircle}>
                <Ionicons name="checkmark-circle" size={72} color={GREEN} />
              </View>
              <Text style={styles.title}>Payment successful</Text>
              <Text style={styles.subtitle}>
                {amountLabel != null
                  ? `Your card was charged ${amountLabel}.`
                  : 'Your order is confirmed.'}
              </Text>
              <Text style={styles.hint}>You can track your order from Order progress.</Text>
              <Pressable style={styles.primaryBtn} onPress={goToOrders} accessibilityRole="button">
                <Text style={styles.primaryBtnText}>View order</Text>
              </Pressable>
              <Pressable style={styles.secondaryBtn} onPress={goToMarketplace} accessibilityRole="button">
                <Text style={styles.secondaryBtnText}>Back to marketplace</Text>
              </Pressable>
            </>
          ) : null}

          {phase === 'error' ? (
            <>
              <View style={styles.iconCircleMuted}>
                <Ionicons name="alert-circle-outline" size={56} color={ACCENT} />
              </View>
              <Text style={styles.title}>Payment issue</Text>
              <Text style={styles.subtitle}>{errorMessage ?? 'Something went wrong.'}</Text>
              <Pressable style={styles.primaryBtn} onPress={goToMarketplace} accessibilityRole="button">
                <Text style={styles.primaryBtnText}>Back to marketplace</Text>
              </Pressable>
            </>
          ) : null}

          {phase === 'missing' ? (
            <>
              <Text style={styles.title}>Missing checkout</Text>
              <Text style={styles.subtitle}>No payment session was found. Return to the marketplace and try again.</Text>
              <Pressable style={styles.primaryBtn} onPress={goToMarketplace} accessibilityRole="button">
                <Text style={styles.primaryBtnText}>Back to marketplace</Text>
              </Pressable>
            </>
          ) : null}
        </View>
      </LinearGradient>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gradientFill: { flex: 1 },
  center: {
    flex: 1,
    paddingHorizontal: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: { marginTop: 16, fontSize: 16, color: BODY },
  iconCircle: { marginBottom: 20 },
  iconCircleMuted: { marginBottom: 16 },
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: INK,
    textAlign: 'center',
    marginBottom: 10,
  },
  subtitle: {
    fontSize: 16,
    lineHeight: 24,
    color: BODY,
    textAlign: 'center',
    marginBottom: 8,
  },
  hint: {
    fontSize: 14,
    lineHeight: 20,
    color: BODY,
    textAlign: 'center',
    marginBottom: 28,
    opacity: 0.9,
  },
  primaryBtn: {
    alignSelf: 'stretch',
    backgroundColor: ACCENT,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 12,
    maxWidth: 400,
  },
  primaryBtnText: { fontSize: 17, fontWeight: '700', color: '#FFFFFF' },
  secondaryBtn: {
    alignSelf: 'stretch',
    paddingVertical: 14,
    alignItems: 'center',
    maxWidth: 400,
  },
  secondaryBtnText: { fontSize: 16, fontWeight: '600', color: ACCENT },
});
