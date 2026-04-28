import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui';
import { ui } from '@/components/ui/theme';
import { toast } from '@/lib/toast';

const MARKET_HERO = [ui.marketHeroFrom, ui.marketHeroTo] as const;
export const SUPPORT_EMAIL = 'basil.boh001@gmail.com';

const FAQ: { q: string; a: string }[] = [
  {
    q: 'How do I place an order?',
    a: 'Browse listings on the marketplace, tap a dish to open it, then add it to your cart. Review the cart, choose a pickup window if the dish is a preorder, and pay through the secure Stripe checkout.',
  },
  {
    q: 'How does pickup work?',
    a: 'After payment, the seller is notified and starts preparing your order. The order details page shows the seller’s pickup address and any pickup window you selected. You can message the seller from the order details page.',
  },
  {
    q: 'Can I cancel an order?',
    a: 'Reach out to the seller via the order details message thread first. Refund eligibility depends on whether preparation has started — see the Refunds & cancellations policy in Legal & policies.',
  },
  {
    q: 'How do I become a seller?',
    a: 'Open the Sell tab and complete the three onboarding steps: store details, Stripe Connect for payouts, and your first listing. After Stripe verifies you, your dishes become live on the marketplace.',
  },
  {
    q: 'How are platform fees calculated?',
    a: 'Each completed order is reduced by a 9% GST charged to the buyer plus Stripe’s payment processing fee (3.4% + S$0.50) and a 10% Munchly platform fee. The remainder is paid out to the seller. Tap the “info” icon next to Overview on the seller dashboard for a worked example.',
  },
  {
    q: 'I’m having a problem — what should I do?',
    a: 'Use “Send feedback” below to tell us what went wrong, or email us at ' + SUPPORT_EMAIL + '. Bug reports get fastest with a screenshot and the steps to reproduce.',
  },
];

export default function SupportIndexScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/(profile)' as const);
  };

  const onEmailSupport = async () => {
    const subject = encodeURIComponent('Munchly support');
    const url = `mailto:${SUPPORT_EMAIL}?subject=${subject}`;
    const can = await Linking.canOpenURL(url);
    if (!can) {
      toast.info({ title: 'No mail client', message: `Email us at ${SUPPORT_EMAIL}` });
      return;
    }
    await Linking.openURL(url);
  };

  return (
    <Screen variant="market" safeAreaEdges={['bottom']}>
      <View style={styles.root}>
        <LinearGradient
          colors={MARKET_HERO}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={[styles.heroBand, { paddingTop: insets.top + 8 }]}>
          <View style={styles.topNav}>
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={12}
              style={({ pressed }) => [styles.backFab, pressed && { opacity: 0.86 }]}>
              <Ionicons name="chevron-back" size={24} color={ui.listingAccent} />
            </Pressable>
            <View style={styles.topNavCenter}>
              <Text style={styles.heroTitle} numberOfLines={1}>Help & support</Text>
            </View>
            <View style={styles.topNavSide} />
          </View>
          <Text style={styles.heroSubtitle}>
            Get answers, send us feedback, or reach the team directly.
          </Text>
        </LinearGradient>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}>
          {/* Contact card */}
          <Text style={styles.kicker}>CONTACT</Text>
          <View style={styles.card}>
            <Pressable
              onPress={() => router.push('/support/feedback')}
              accessibilityRole="button"
              accessibilityLabel="Send feedback"
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
              <View style={[styles.rowIconBg, { backgroundColor: 'rgba(234, 88, 12, 0.1)' }]}>
                <Ionicons name="chatbox-ellipses-outline" size={18} color={ui.accent} />
              </View>
              <View style={styles.rowTextCol}>
                <Text style={styles.rowTitle}>Send feedback</Text>
                <Text style={styles.rowSubtitle}>Tell us what's broken or what would help.</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color="rgba(32, 26, 24, 0.3)" />
            </Pressable>
            <View style={styles.rowDivider} />
            <Pressable
              onPress={() => void onEmailSupport()}
              accessibilityRole="button"
              accessibilityLabel="Email support"
              style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
              <View style={[styles.rowIconBg, { backgroundColor: 'rgba(15, 23, 42, 0.06)' }]}>
                <Ionicons name="mail-outline" size={18} color={ui.text} />
              </View>
              <View style={styles.rowTextCol}>
                <Text style={styles.rowTitle}>Email us</Text>
                <Text style={styles.rowSubtitle}>{SUPPORT_EMAIL}</Text>
              </View>
              <Ionicons name="open-outline" size={16} color="rgba(32, 26, 24, 0.3)" />
            </Pressable>
          </View>

          {/* Help centre / FAQ */}
          <Text style={[styles.kicker, styles.kickerSpaced]}>HELP CENTRE</Text>
          <View style={styles.card}>
            {FAQ.map((item, i) => {
              const open = openFaq === i;
              return (
                <View key={item.q}>
                  {i > 0 ? <View style={styles.rowDivider} /> : null}
                  <Pressable
                    onPress={() => setOpenFaq(open ? null : i)}
                    accessibilityRole="button"
                    accessibilityLabel={item.q}
                    style={({ pressed }) => [styles.faqHead, pressed && { opacity: 0.6 }]}>
                    <Text style={styles.faqQuestion}>{item.q}</Text>
                    <Ionicons
                      name={open ? 'chevron-up' : 'chevron-down'}
                      size={16}
                      color={ui.marketCardMuted}
                    />
                  </Pressable>
                  {open ? <Text style={styles.faqAnswer}>{item.a}</Text> : null}
                </View>
              );
            })}
          </View>

          <Text style={styles.disclaimer}>
            We typically reply to support emails within 1–2 business days.
          </Text>
        </ScrollView>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: ui.marketLightBg },
  heroBand: {
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  topNav: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  backFab: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    justifyContent: 'center',
    alignItems: 'center',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.06,
        shadowRadius: 2,
      },
      android: { elevation: 1 },
      default: {},
    }),
  },
  topNavCenter: { flex: 1, minWidth: 0, alignItems: 'center' },
  topNavSide: { width: 44 },
  heroTitle: { fontSize: 20, fontWeight: '800', letterSpacing: -0.3, color: ui.listingTitle },
  heroSubtitle: {
    marginTop: 12,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: ui.listingBody,
    opacity: 0.92,
  },
  scroll: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: 40, gap: 8 },
  kicker: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: ui.marketCardMuted,
    paddingHorizontal: 4,
  },
  kickerSpaced: { marginTop: 18 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(32, 26, 24, 0.07)',
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
      android: { elevation: 1 },
      default: {},
    }),
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  rowIconBg: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTextCol: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { fontSize: 15, fontWeight: '800', color: ui.listingTitle, letterSpacing: -0.1 },
  rowSubtitle: { fontSize: 12, lineHeight: 17, fontWeight: '500', color: ui.marketCardMuted },
  rowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(32, 26, 24, 0.08)',
    marginLeft: 64,
  },
  faqHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 12,
  },
  faqQuestion: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: ui.listingTitle,
    letterSpacing: -0.1,
  },
  faqAnswer: {
    fontSize: 13,
    lineHeight: 20,
    fontWeight: '500',
    color: ui.listingBody,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  disclaimer: {
    marginTop: 18,
    fontSize: 12,
    color: ui.marketCardMuted,
    textAlign: 'center',
  },
});
