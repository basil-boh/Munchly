import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui/Screen';
import { ui } from '@/components/ui/theme';
import { useCart } from '@/contexts/CartContext';
import { ensureUserProfile, requireAuthedUserId } from '@/lib/api';
import { isStripeConfigured } from '@/lib/env';
import {
  legacyCheckoutDoneKey,
  legacyPendingCheckoutKey,
  primaryCheckoutDoneKey,
  primaryPendingCheckoutKey,
} from '@/lib/checkoutStorage';
import {
  createPostPaymentTransfers,
  finalizeCheckout,
  getCheckoutSession,
} from '@/lib/stripe';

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

export default function CheckoutCompleteScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { clearCart } = useCart();
  const { session_id: sessionIdParam } = useLocalSearchParams<{ session_id?: string | string[] }>();
  const sessionId = sessionIdFromParams(sessionIdParam);

  const [phase, setPhase] = useState<'loading' | 'success' | 'error' | 'missing'>('loading');
  const [amountLabel, setAmountLabel] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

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
      if (!sessionId) return;
      const sid = sessionId;
      try {
        const doneKey = primaryCheckoutDoneKey(sid);
        let existing = await AsyncStorage.getItem(doneKey);
        if (existing == null) {
          const legacyDone = legacyCheckoutDoneKey(sid);
          const fromLegacy = await AsyncStorage.getItem(legacyDone);
          if (fromLegacy != null) {
            await AsyncStorage.setItem(doneKey, fromLegacy);
            await AsyncStorage.removeItem(legacyDone);
            existing = fromLegacy;
          }
        }

        // Prevent double-processing (e.g. deep-link + manual return).
        if (existing === '1') {
          clearCart();
          setPhase('success');
          return;
        }
        if (existing === 'pending') {
          for (let i = 0; i < 40; i++) {
            await new Promise((r) => setTimeout(r, 100));
            const v = await AsyncStorage.getItem(doneKey);
            if (v === '1') {
              clearCart();
              setPhase('success');
              return;
            }
            if (v !== 'pending') break;
          }
        }
        await AsyncStorage.setItem(doneKey, 'pending');

        // ── Verify payment with Stripe ──
        const session = await getCheckoutSession(sid);
        if (cancelled) return;

        if (session.amountTotal != null) {
          setAmountLabel(formatSgd(session.amountTotal));
        }

        if (session.paymentStatus !== 'paid') {
          await AsyncStorage.removeItem(doneKey);
          setPhase('error');
          setErrorMessage('Payment was not completed.');
          return;
        }

        // ── Load pending checkout data ──
        const pendingKey = primaryPendingCheckoutKey(sid);
        let pendingStr = await AsyncStorage.getItem(pendingKey);
        if (pendingStr == null) {
          const legP = legacyPendingCheckoutKey(sid);
          const fromLeg = await AsyncStorage.getItem(legP);
          if (fromLeg != null) {
            await AsyncStorage.setItem(pendingKey, fromLeg);
            await AsyncStorage.removeItem(legP);
            pendingStr = fromLeg;
          }
        }

        if (pendingStr) {
          const { buyerId, pendingOrders } = JSON.parse(pendingStr);

          // Verify the buyer is the same user who placed the order.
          let authedBuyerId: string;
          try {
            const authed = await requireAuthedUserId();
            authedBuyerId = authed.id;
          } catch {
            await AsyncStorage.removeItem(doneKey);
            setPhase('error');
            setErrorMessage('Sign in as the account that placed this order to finish.');
            return;
          }

          if (authedBuyerId !== buyerId) {
            await AsyncStorage.removeItem(doneKey);
            setPhase('error');
            setErrorMessage('Sign in as the account that placed this order.');
            return;
          }

          await ensureUserProfile(authedBuyerId, 'You');

          if (
            Array.isArray(pendingOrders) &&
            pendingOrders.some(
              (po: { buyerId: string; sellerId: string }) => po.buyerId === po.sellerId,
            )
          ) {
            await AsyncStorage.removeItem(doneKey);
            await AsyncStorage.removeItem(pendingKey);
            await AsyncStorage.removeItem(legacyPendingCheckoutKey(sid));
            setPhase('error');
            setErrorMessage('You cannot purchase your own listing.');
            return;
          }

          // ── Ask the server to fan out transfers (best-effort) ──
          // The server reads the allocation it stored on session.metadata
          // at session-creation time and verifies we are the original buyer;
          // we send no amounts or destinations from here.
          try {
            await createPostPaymentTransfers({ sessionId: sid });
          } catch (e) {
            console.warn('[checkout-complete] Transfer creation failed:', e);
          }

          // ── Ask the server to create the order rows ──
          // Amounts come from session.metadata + Stripe line items, not us.
          // We only send pickup-slot info (date/time strings) per seller.
          const bySellerId: Record<
            string,
            {
              pickup_date?: string | null;
              pickup_start_time?: string | null;
              pickup_end_time?: string | null;
            }
          > = {};
          if (Array.isArray(pendingOrders)) {
            for (const po of pendingOrders as Array<{
              sellerId: string;
              pickupDate?: string | null;
              pickupStartTime?: string | null;
              pickupEndTime?: string | null;
            }>) {
              if (po.pickupDate || po.pickupStartTime || po.pickupEndTime) {
                bySellerId[po.sellerId] = {
                  pickup_date: po.pickupDate ?? null,
                  pickup_start_time: po.pickupStartTime ?? null,
                  pickup_end_time: po.pickupEndTime ?? null,
                };
              }
            }
          }
          await finalizeCheckout({
            sessionId: sid,
            deliveryInfo: { bySellerId },
          });

          await AsyncStorage.removeItem(pendingKey);
          await AsyncStorage.removeItem(legacyPendingCheckoutKey(sid));
          await AsyncStorage.setItem(doneKey, '1');

          if (!cancelled) {
            clearCart();
            setPhase('success');
          }
        } else {
          // No AsyncStorage data — typically because the deep link landed
          // on a different device than the one that started checkout. The
          // server can still finalize using session.metadata (no pickup
          // slots will be applied). Best-effort transfers first.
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

          await ensureUserProfile(buyerId, 'You');

          try {
            await createPostPaymentTransfers({ sessionId: sid });
          } catch (e) {
            console.warn('[checkout-complete] Transfer creation failed:', e);
          }

          await finalizeCheckout({ sessionId: sid });

          await AsyncStorage.setItem(doneKey, '1');
          if (!cancelled) {
            clearCart();
            setPhase('success');
          }
        }
      } catch (e) {
        if (sid) {
          try {
            await AsyncStorage.removeItem(primaryCheckoutDoneKey(sid));
            await AsyncStorage.removeItem(legacyCheckoutDoneKey(sid));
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

    void run();
    return () => {
      cancelled = true;
    };
  }, [sessionId, clearCart]);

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
