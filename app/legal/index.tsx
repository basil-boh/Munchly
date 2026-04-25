import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui';
import { ui } from '@/components/ui/theme';
import {
  LEGAL_DOCS,
  LEGAL_INDEX_DESCRIPTION,
  LEGAL_INDEX_KEYS,
  LEGAL_INDEX_TITLE,
  formatLegalLastUpdated,
} from '@/lib/legalContent';

const MARKET_HERO = [ui.marketHeroFrom, ui.marketHeroTo] as const;

export default function LegalIndexScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/(profile)' as const);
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
              <Text style={styles.heroTitle} numberOfLines={1}>
                {LEGAL_INDEX_TITLE}
              </Text>
            </View>
            <View style={styles.topNavSide} />
          </View>
          <Text style={styles.heroSubtitle}>{LEGAL_INDEX_DESCRIPTION}</Text>
          <Text style={styles.heroFootnote}>Last updated: {formatLegalLastUpdated()}</Text>
        </LinearGradient>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}>
          <View style={styles.list}>
            {LEGAL_INDEX_KEYS.map((key, i) => {
              const doc = LEGAL_DOCS[key];
              return (
                <Pressable
                  key={key}
                  onPress={() => router.push({ pathname: '/legal/[key]', params: { key } })}
                  accessibilityRole="button"
                  accessibilityLabel={`Open ${doc.title}`}
                  style={({ pressed }) => [
                    styles.row,
                    i > 0 && styles.rowDivider,
                    pressed && { opacity: 0.6 },
                  ]}>
                  <View style={styles.rowTextCol}>
                    <Text style={styles.rowTitle}>{doc.title}</Text>
                    <Text style={styles.rowSubtitle}>{doc.summary}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color="rgba(32, 26, 24, 0.3)" />
                </Pressable>
              );
            })}
          </View>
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
  heroTitle: {
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: -0.3,
    color: ui.listingTitle,
  },
  heroSubtitle: {
    marginTop: 12,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: ui.listingBody,
    opacity: 0.92,
  },
  heroFootnote: {
    marginTop: 8,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    color: ui.marketCardMuted,
    textTransform: 'uppercase',
  },
  scroll: { flex: 1 },
  scrollContent: { padding: 20, paddingBottom: 40 },
  list: {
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
    paddingVertical: 16,
    paddingHorizontal: 16,
  },
  rowDivider: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(32, 26, 24, 0.08)',
  },
  rowTextCol: { flex: 1, minWidth: 0, gap: 4 },
  rowTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: ui.listingTitle,
    letterSpacing: -0.1,
  },
  rowSubtitle: {
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500',
    color: ui.marketCardMuted,
  },
});
