import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui/Screen';
import { ui } from '@/components/ui/theme';
import { useCart } from '@/contexts/CartContext';
import {
  legacyPendingCheckoutKey,
  primaryPendingCheckoutKey,
} from '@/lib/checkoutStorage';

const MARKET_HERO_GRADIENT_COLORS = [ui.marketHeroFrom, ui.marketHeroTo] as const;
const INK = '#201A18';
const BODY = '#58423A';
const ACCENT = '#A93702';

export default function CheckoutCancelScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { items: cartItems } = useCart();
  const { session_id: sessionIdParam } = useLocalSearchParams<{
    session_id?: string | string[];
  }>();
  const sessionId = Array.isArray(sessionIdParam) ? sessionIdParam[0] : sessionIdParam;

  // The pending-order stash was written before opening Stripe Checkout. The
  // session is dead now (cancelled or expired), so the stash is debris.
  useEffect(() => {
    if (!sessionId) return;
    void AsyncStorage.removeItem(primaryPendingCheckoutKey(sessionId));
    void AsyncStorage.removeItem(legacyPendingCheckoutKey(sessionId));
  }, [sessionId]);

  const hasCartItems = cartItems.length > 0;

  const tryAgain = useCallback(() => {
    router.replace('/(tabs)/(marketplace)/checkout' as const);
  }, [router]);

  const goToMarketplace = useCallback(() => {
    router.replace('/(tabs)/(marketplace)' as const);
  }, [router]);

  return (
    <Screen variant="market" safeAreaEdges={['bottom']}>
      <LinearGradient
        colors={MARKET_HERO_GRADIENT_COLORS}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={[styles.gradientFill, { paddingTop: insets.top }]}>
        <View style={styles.center}>
          <View style={styles.iconWrap}>
            <Ionicons name="close-circle-outline" size={64} color={ACCENT} />
          </View>
          <Text style={styles.title}>Payment wasn’t completed</Text>
          <Text style={styles.subtitle}>
            {hasCartItems
              ? 'No payment was taken. Your cart is still saved — try again whenever you’re ready.'
              : 'No payment was taken. You can return to the marketplace and try again.'}
          </Text>
          {hasCartItems ? (
            <Pressable style={styles.primaryBtn} onPress={tryAgain} accessibilityRole="button">
              <Text style={styles.primaryBtnText}>Try again</Text>
            </Pressable>
          ) : null}
          <Pressable
            style={hasCartItems ? styles.secondaryBtn : styles.primaryBtn}
            onPress={goToMarketplace}
            accessibilityRole="button">
            <Text style={hasCartItems ? styles.secondaryBtnText : styles.primaryBtnText}>
              Back to marketplace
            </Text>
          </Pressable>
        </View>
      </LinearGradient>
    </Screen>
  );
}

const styles = StyleSheet.create({
  gradientFill: {
    flex: 1,
  },
  center: {
    flex: 1,
    paddingHorizontal: 28,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconWrap: {
    marginBottom: 20,
  },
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
    marginBottom: 28,
  },
  primaryBtn: {
    alignSelf: 'stretch',
    backgroundColor: ACCENT,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    maxWidth: 400,
    marginBottom: 12,
  },
  primaryBtnText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  secondaryBtn: {
    alignSelf: 'stretch',
    paddingVertical: 14,
    alignItems: 'center',
    maxWidth: 400,
  },
  secondaryBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: BODY,
  },
});
