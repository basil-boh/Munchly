import { Ionicons } from '@expo/vector-icons';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui/Screen';

const PAGE_BG = '#FFF8F6';
const INK = '#201A18';
const BODY = '#58423A';
const ORANGE = '#F26B38';
const RUST = '#A93702';
const CARD = '#FFFFFF';
const ICON_BOX = '#F8EBE7';
const DIVIDER = 'rgba(224, 192, 181, 0.15)';
const DEFAULT_PILL_BG = '#DDE1D5';
const DEFAULT_PILL_TEXT = '#5F645A';
const CARD_DARK = '#201A18';
const MUTED_SECURITY = 'rgba(88, 66, 58, 0.6)';

const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;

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

function SectionHeader({ title }: { title: string }) {
  return (
    <View style={styles.sectionHeaderRow}>
      <Text style={styles.sectionHeaderText}>{title}</Text>
      <View style={styles.sectionDivider} />
    </View>
  );
}

function WalletRow({
  title,
  subtitle,
  showDefault,
  onPress,
}: {
  title: string;
  subtitle: string;
  showDefault?: boolean;
  onPress?: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.walletCard, pressed && { opacity: 0.95 }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title}, ${subtitle}`}>
      <View style={styles.walletLeft}>
        <View style={styles.walletIconBox}>
          {title === 'PayLah!' ? (
            <Ionicons name="phone-portrait-outline" size={22} color={RUST} />
          ) : (
            <Ionicons name="wallet-outline" size={22} color={RUST} />
          )}
        </View>
        <View style={styles.walletTextCol}>
          <Text style={styles.walletTitle}>{title}</Text>
          <Text style={styles.walletSub}>{subtitle}</Text>
        </View>
      </View>
      <View style={styles.walletRight}>
        {showDefault ? (
          <View style={styles.defaultPill}>
            <Text style={styles.defaultPillText}>Default</Text>
          </View>
        ) : null}
        <Ionicons name="chevron-forward" size={14} color="#8C7168" />
      </View>
    </Pressable>
  );
}

function PremiumVisaCard() {
  return (
    <View style={styles.visaShell}>
      <View style={styles.visaGlow} pointerEvents="none" />
      <LinearGradient colors={['#2C2624', CARD_DARK]} style={styles.visaGradient}>
        <View style={styles.visaTopRow}>
          <View>
            <Text style={styles.platinumLabel}>Platinum card</Text>
            <View style={styles.chipPlaceholder}>
              <Ionicons name="hardware-chip-outline" size={28} color="rgba(255,255,255,0.9)" />
            </View>
          </View>
          <Text style={styles.visaWordmark}>VISA</Text>
        </View>
        <Text style={styles.panText}>•••• •••• •••• 4412</Text>
        <View style={styles.visaBottomRow}>
          <View>
            <Text style={styles.visaLabel}>Cardholder</Text>
            <Text style={styles.visaValue}>Basil Tan</Text>
          </View>
          <View style={styles.visaExpiryCol}>
            <Text style={styles.visaLabel}>Expires</Text>
            <Text style={styles.visaValue}>09/28</Text>
          </View>
        </View>
      </LinearGradient>
    </View>
  );
}

export default function PaymentMethodsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/(profile)' as const);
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
            Payment methods
          </Text>
          <View style={styles.headerSide} />
        </View>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 36) }]}
        showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <Text style={styles.heroTitle}>Payment Methods</Text>
          <Text style={styles.heroSubtitle}>
            Securely manage your preferred ways to pay for handcrafted treasures.
          </Text>
        </View>

        <View style={styles.section}>
          <SectionHeader title="Digital wallets" />
          <View style={styles.walletStack}>
            <WalletRow title="PayLah!" subtitle="DBS · Ending ***821" showDefault />
            <WalletRow title="GrabPay" subtitle="Linked to your account" />
          </View>
        </View>

        <View style={styles.section}>
          <SectionHeader title="Credit / debit cards" />
          <View style={styles.creditBlock}>
            <PremiumVisaCard />
            <Pressable
              style={({ pressed }) => [styles.mcCard, pressed && { opacity: 0.95 }]}
              onPress={() => {}}
              accessibilityRole="button"
              accessibilityLabel="Mastercard ending 9012">
              <View style={styles.walletLeft}>
                <View style={styles.walletIconBox}>
                  <Ionicons name="card-outline" size={22} color={RUST} />
                </View>
                <View style={styles.walletTextCol}>
                  <Text style={styles.walletTitle}>Mastercard</Text>
                  <Text style={styles.walletSub}>•••• •••• •••• 9012</Text>
                </View>
              </View>
              <Text style={styles.editLink}>Edit</Text>
            </Pressable>
          </View>
        </View>

        <Pressable
          style={({ pressed }) => [styles.addPaymentBtn, pressed && { opacity: 0.94 }]}
          onPress={() => {}}
          accessibilityRole="button"
          accessibilityLabel="Add new payment method">
          <Ionicons name="add" size={22} color="#FFFFFF" />
          <Text style={styles.addPaymentText}>Add new payment method</Text>
        </Pressable>

        <View style={styles.securityRow}>
          <Ionicons name="lock-closed-outline" size={22} color={MUTED_SECURITY} />
          <Text style={styles.securityText}>
            Your details are encrypted. We never store your full card number on device.
          </Text>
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
    maxWidth: 672,
    alignSelf: 'center',
    width: '100%',
    gap: 32,
  },
  hero: {
    gap: 8,
  },
  heroTitle: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '800',
    letterSpacing: -0.75,
    color: INK,
  },
  heroSubtitle: {
    fontSize: 16,
    lineHeight: 26,
    fontWeight: '400',
    color: BODY,
  },
  section: {
    gap: 24,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  sectionHeaderText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: BODY,
  },
  sectionDivider: {
    flex: 1,
    marginLeft: 16,
    height: 1,
    backgroundColor: DIVIDER,
  },
  walletStack: {
    gap: 16,
  },
  walletCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 20,
    backgroundColor: CARD,
    borderRadius: 12,
    ...Platform.select({
      ios: {
        shadowColor: '#201A18',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.04,
        shadowRadius: 32,
      },
      android: { elevation: 3 },
    }),
  },
  walletLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    flex: 1,
    minWidth: 0,
  },
  walletIconBox: {
    width: 48,
    height: 48,
    borderRadius: 8,
    backgroundColor: ICON_BOX,
    alignItems: 'center',
    justifyContent: 'center',
  },
  walletTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  walletTitle: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: INK,
  },
  walletSub: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: BODY,
  },
  walletRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  defaultPill: {
    backgroundColor: DEFAULT_PILL_BG,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 9999,
  },
  defaultPillText: {
    fontSize: 10,
    lineHeight: 15,
    fontWeight: '700',
    letterSpacing: -0.5,
    textTransform: 'uppercase',
    color: DEFAULT_PILL_TEXT,
  },
  creditBlock: {
    gap: 16,
  },
  visaShell: {
    borderRadius: 16,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 20 },
        shadowOpacity: 0.1,
        shadowRadius: 25,
      },
      android: { elevation: 8 },
    }),
  },
  visaGlow: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(169, 55, 2, 0.18)',
    transform: [{ scale: 1.2 }],
  },
  visaGradient: {
    padding: 32,
    minHeight: 220,
    gap: 20,
  },
  visaTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  platinumLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: 'rgba(255,255,255,0.6)',
    marginBottom: 8,
  },
  chipPlaceholder: {
    opacity: 0.85,
  },
  visaWordmark: {
    fontSize: 22,
    fontWeight: '800',
    fontStyle: 'italic',
    color: '#FFFFFF',
    letterSpacing: 2,
  },
  panText: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '400',
    letterSpacing: 4,
    color: '#FFFFFF',
  },
  visaBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
  },
  visaLabel: {
    fontSize: 10,
    lineHeight: 15,
    fontWeight: '400',
    letterSpacing: -0.5,
    textTransform: 'uppercase',
    color: 'rgba(255,255,255,0.5)',
  },
  visaValue: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
    letterSpacing: 0.35,
    color: '#FFFFFF',
  },
  visaExpiryCol: {
    alignItems: 'flex-end',
  },
  mcCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 20,
    backgroundColor: CARD,
    borderRadius: 12,
    ...Platform.select({
      ios: {
        shadowColor: '#201A18',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 0.04,
        shadowRadius: 32,
      },
      android: { elevation: 3 },
    }),
  },
  editLink: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    color: RUST,
  },
  addPaymentBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: ORANGE,
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 12,
    minHeight: 56,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.1,
        shadowRadius: 15,
      },
      android: { elevation: 4 },
    }),
  },
  addPaymentText: {
    fontSize: 18,
    lineHeight: 28,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  securityRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 8,
    maxWidth: 280,
    alignSelf: 'center',
  },
  securityText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    textAlign: 'center',
    color: MUTED_SECURITY,
  },
});
