import { Ionicons } from '@expo/vector-icons';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { type ReactNode } from 'react';
import {
  ImageBackground,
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

const PAGE_BG = '#FFF8F6';
const INK = '#201A18';
const BODY = '#58423A';
const ORANGE = '#F26B38';
const RUST = '#A93702';
const CARD_SOFT = '#FEF1ED';
const BORDER_SOFT = 'rgba(224, 192, 181, 0.3)';
const PROMO_DARK = '#561700';
const BENTO_BG = '#ECE0DC';

const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;

type OrderRow = {
  id: string;
  imageUri: string;
  label: string;
  title: string;
  description: string;
  total: string;
};

const MOCK_ORDERS: OrderRow[] = [
  {
    id: '1',
    imageUri: 'https://images.unsplash.com/photo-1490645935967-10de6ba17061?w=800&q=80',
    label: 'Completed',
    title: 'Weekend brunch box',
    description: 'Smoked salmon, eggs & sourdough · Order #8824 · 24 Mar 2026',
    total: 'S$ 128.00',
  },
  {
    id: '2',
    imageUri: 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?w=800&q=80',
    label: 'Completed',
    title: 'Wood-fired margherita ×2',
    description: 'Fresh basil & bufala · Order #8791 · 18 Mar 2026',
    total: 'S$ 89.50',
  },
];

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

export default function OrderHistoryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/(profile)' as const);
  };

  const goProfile = () => {
    router.replace('/(tabs)/(profile)' as const);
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
              View completed orders, download invoices, and reorder meals you love.
            </Text>
          </View>
        </View>

        <View style={styles.orderStack}>
          {MOCK_ORDERS.map((o) => (
            <View key={o.id} style={styles.orderCard}>
              <Image source={{ uri: o.imageUri }} style={styles.orderHero} contentFit="cover" />
              <View style={styles.orderBody}>
                <View style={styles.orderTopRow}>
                  <View style={styles.orderLeftCol}>
                    <Text style={styles.statusLabel}>{o.label}</Text>
                    <Text style={styles.productTitle}>{o.title}</Text>
                    <Text style={styles.productDesc}>{o.description}</Text>
                  </View>
                  <View style={styles.priceCol}>
                    <Text style={styles.priceMain}>{o.total}</Text>
                    <Text style={styles.priceSub}>Total</Text>
                  </View>
                </View>
                <View style={styles.actionRow}>
                  <Pressable
                    style={({ pressed }) => [styles.btnPrimary, pressed && { opacity: 0.92 }]}
                    onPress={() => router.push('/(tabs)/(marketplace)' as const)}
                    accessibilityRole="button"
                    accessibilityLabel="Reorder">
                    <Ionicons name="bag-handle-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.btnPrimaryText}>Reorder</Text>
                  </Pressable>
                  <Pressable
                    style={({ pressed }) => [styles.btnGhost, pressed && { opacity: 0.9 }]}
                    onPress={() => {}}
                    accessibilityRole="button"
                    accessibilityLabel="Download invoice">
                    <Ionicons name="document-text-outline" size={15} color={BODY} />
                    <Text style={styles.btnGhostText}>Invoice</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          ))}
        </View>

        <View style={styles.featuredSection}>
          <Text style={styles.featuredHeading}>Inspired by your history</Text>

          <View style={styles.bentoWrap}>
            <Pressable
              onPress={() => router.push('/(tabs)/(marketplace)' as const)}
              style={({ pressed }) => [styles.bentoHero, pressed && { opacity: 0.96 }]}
              accessibilityRole="button"
              accessibilityLabel="Shop chef-curated meal kits">
              <ImageBackground
                source={{
                  uri: 'https://images.unsplash.com/photo-1604908176997-125f25cc6f3d?w=900&q=80',
                }}
                style={styles.bentoHeroBg}
                imageStyle={styles.bentoHeroImageStyle}>
                <View style={styles.bentoHeroOverlay} />
                <View style={styles.bentoHeroContent}>
                  <View style={styles.featuredBadge}>
                    <Text style={styles.featuredBadgeText}>Featured</Text>
                  </View>
                  <Text style={styles.bentoHeroTitle}>Chef-curated meal kits</Text>
                  <View style={styles.bentoHeroCta}>
                    <Text style={styles.bentoHeroCtaText}>Shop collection</Text>
                    <Ionicons name="arrow-forward" size={16} color={RUST} />
                  </View>
                </View>
              </ImageBackground>
            </Pressable>

            <View style={styles.promoCard}>
              <Ionicons name="sparkles" size={40} color={PROMO_DARK} />
              <Text style={styles.promoTitle}>More from local kitchens</Text>
              <Text style={styles.promoBody}>
                Discover dishes and meal prep tailored to tastes like yours.
              </Text>
              <Pressable
                style={({ pressed }) => [styles.promoBtn, pressed && { opacity: 0.92 }]}
                onPress={() => router.push('/(tabs)/(marketplace)' as const)}
                accessibilityRole="button">
                <Text style={styles.promoBtnText}>Browse marketplace</Text>
              </Pressable>
            </View>
          </View>
        </View>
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
    color: RUST,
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
  btnGhost: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: BORDER_SOFT,
    minHeight: 48,
  },
  btnGhostText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: BODY,
  },
  featuredSection: {
    paddingTop: 8,
    gap: 32,
    width: '100%',
  },
  featuredHeading: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
    color: INK,
  },
  bentoWrap: {
    gap: 24,
  },
  bentoHero: {
    borderRadius: 16,
    overflow: 'hidden',
    minHeight: 320,
  },
  bentoHeroBg: {
    width: '100%',
    minHeight: 320,
    justifyContent: 'flex-end',
  },
  bentoHeroImageStyle: {
    borderRadius: 16,
    opacity: 0.92,
  },
  bentoHeroOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(236, 224, 220, 0.35)',
    borderRadius: 16,
  },
  bentoHeroContent: {
    padding: 32,
    paddingTop: 100,
    gap: 9,
  },
  featuredBadge: {
    alignSelf: 'flex-start',
    backgroundColor: RUST,
    paddingHorizontal: 12,
    paddingVertical: 3,
    borderRadius: 9999,
  },
  featuredBadgeText: {
    fontSize: 10,
    lineHeight: 15,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: '#FFFFFF',
  },
  bentoHeroTitle: {
    fontSize: 30,
    lineHeight: 38,
    fontWeight: '800',
    color: INK,
    maxWidth: 320,
  },
  bentoHeroCta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 8,
  },
  bentoHeroCtaText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: RUST,
  },
  promoCard: {
    backgroundColor: ORANGE,
    borderRadius: 16,
    padding: 32,
    alignItems: 'center',
    gap: 16,
    minHeight: 256,
    justifyContent: 'center',
  },
  promoTitle: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '700',
    color: PROMO_DARK,
    textAlign: 'center',
  },
  promoBody: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: 'rgba(86, 23, 0, 0.85)',
    textAlign: 'center',
    maxWidth: 278,
  },
  promoBtn: {
    marginTop: 8,
    backgroundColor: PAGE_BG,
    paddingVertical: 8,
    paddingHorizontal: 24,
    borderRadius: 8,
  },
  promoBtnText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    color: RUST,
  },
});
