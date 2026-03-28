import { Ionicons } from '@expo/vector-icons';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { useRouter } from 'expo-router';
import { type ReactNode } from 'react';
import {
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

const PAGE_BG = '#F8EBE7';
const TITLE = '#201A18';
const BODY = '#58423A';
const ACCENT = '#A93702';
const PRIMARY_CTA = '#F26B38';

const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;

const ILLUSTRATION_SIZE = 326;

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

export default function OrderProgressScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <Screen variant="market" bg={PAGE_BG} safeAreaEdges={['bottom']}>
      <View style={[styles.header, { paddingTop: insets.top, paddingLeft: Math.max(insets.left, 16), paddingRight: Math.max(insets.right, 16) }]}>
        <View style={styles.headerRow}>
          <View style={styles.headerSide}>
            <BackButtonChrome style={styles.glassBackButton}>
              <Pressable
                onPress={() => router.back()}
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
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 32) }]}
        showsVerticalScrollIndicator={false}
        bounces>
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
            onPress={() => router.back()}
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
