import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui/Screen';
import { ui } from '@/components/ui/theme';

const MARKET_HERO_GRADIENT_COLORS = [ui.marketHeroFrom, ui.marketHeroTo] as const;
const INK = '#201A18';
const BODY = '#58423A';
const ACCENT = '#A93702';

export default function CheckoutCancelScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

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
          <Text style={styles.title}>Checkout cancelled</Text>
          <Text style={styles.subtitle}>No payment was taken. You can return to the listing and try again when you’re ready.</Text>
          <Pressable style={styles.primaryBtn} onPress={goToMarketplace} accessibilityRole="button">
            <Text style={styles.primaryBtnText}>Back to marketplace</Text>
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
  },
  primaryBtnText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
