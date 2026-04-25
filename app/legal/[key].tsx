import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui';
import { ui } from '@/components/ui/theme';
import { LEGAL_DOCS, formatLegalLastUpdated } from '@/lib/legalContent';
import type { LegalPathKey } from '@/lib/legalUrls';

const MARKET_HERO = [ui.marketHeroFrom, ui.marketHeroTo] as const;

export default function LegalDocScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { key } = useLocalSearchParams<{ key: string }>();

  const doc = key && key !== 'index' ? LEGAL_DOCS[key as Exclude<LegalPathKey, 'index'>] : undefined;

  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/legal');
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
                {doc?.title ?? 'Legal'}
              </Text>
            </View>
            <View style={styles.topNavSide} />
          </View>
          {doc ? (
            <Text style={styles.heroFootnote}>Last updated: {formatLegalLastUpdated()}</Text>
          ) : null}
        </LinearGradient>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}>
          {!doc ? (
            <View style={styles.emptyWrap}>
              <Text style={styles.emptyTitle}>Document not found</Text>
              <Text style={styles.emptyBody}>
                This legal document is unavailable. Tap the back button to return to the legal index.
              </Text>
            </View>
          ) : (
            <>
              {doc.intro?.map((line, i) => (
                <Text key={`intro-${i}`} style={styles.intro}>
                  {line}
                </Text>
              ))}

              {doc.sections.map((section) => (
                <View key={section.heading} style={styles.section}>
                  <Text style={styles.sectionHeading}>{section.heading}</Text>
                  {section.paragraphs?.map((p, i) => (
                    <Text key={`p-${i}`} style={styles.bodyText}>
                      {p}
                    </Text>
                  ))}
                  {section.bullets?.map((b, i) => (
                    <View key={`b-${i}`} style={styles.bulletRow}>
                      <View style={styles.bulletDot} />
                      <Text style={styles.bulletText}>
                        {typeof b === 'string' ? (
                          b
                        ) : (
                          <>
                            <Text style={styles.bulletLead}>{b.lead} </Text>
                            {b.body}
                          </>
                        )}
                      </Text>
                    </View>
                  ))}
                </View>
              ))}

              {doc.table ? (
                <View style={styles.table}>
                  <View style={[styles.tableRow, styles.tableHeaderRow]}>
                    <Text style={[styles.tableCell, styles.tableHeaderCell, styles.tableCol1]}>
                      {doc.table.headers[0]}
                    </Text>
                    <Text style={[styles.tableCell, styles.tableHeaderCell, styles.tableCol2]}>
                      {doc.table.headers[1]}
                    </Text>
                  </View>
                  {doc.table.rows.map((row, idx) => (
                    <View
                      key={row.name}
                      style={[
                        styles.tableRow,
                        idx < doc.table!.rows.length - 1 && styles.tableRowDivider,
                      ]}>
                      <Text style={[styles.tableCell, styles.tableNameCell, styles.tableCol1]}>
                        {row.name}
                      </Text>
                      <Text style={[styles.tableCell, styles.tablePurposeCell, styles.tableCol2]}>
                        {row.purpose}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </>
          )}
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
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
    color: ui.listingTitle,
  },
  heroFootnote: {
    marginTop: 10,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    color: ui.marketCardMuted,
    textTransform: 'uppercase',
  },
  scroll: { flex: 1 },
  scrollContent: {
    padding: 20,
    paddingBottom: 60,
    maxWidth: 672,
    width: '100%',
    alignSelf: 'center',
  },
  intro: {
    fontSize: 14,
    lineHeight: 22,
    color: ui.listingBody,
    fontWeight: '500',
    marginBottom: 18,
  },
  section: {
    marginBottom: 22,
    gap: 8,
  },
  sectionHeading: {
    fontSize: 15,
    fontWeight: '800',
    color: ui.listingTitle,
    letterSpacing: -0.1,
  },
  bodyText: {
    fontSize: 14,
    lineHeight: 22,
    color: ui.listingBody,
    fontWeight: '500',
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingLeft: 4,
  },
  bulletDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: ui.marketCardMuted,
    marginTop: 9,
  },
  bulletText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 22,
    color: ui.listingBody,
    fontWeight: '500',
  },
  bulletLead: {
    fontWeight: '700',
    color: ui.listingTitle,
  },
  table: {
    borderWidth: 1,
    borderColor: 'rgba(32, 26, 24, 0.1)',
    borderRadius: 12,
    overflow: 'hidden',
    marginTop: 4,
    backgroundColor: '#FFFFFF',
  },
  tableRow: {
    flexDirection: 'row',
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 12,
  },
  tableRowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(32, 26, 24, 0.08)',
  },
  tableHeaderRow: {
    backgroundColor: 'rgba(32, 26, 24, 0.04)',
  },
  tableCell: {
    fontSize: 13,
    lineHeight: 18,
  },
  tableHeaderCell: {
    fontWeight: '800',
    color: ui.listingTitle,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    fontSize: 11,
  },
  tableNameCell: {
    fontWeight: '700',
    color: ui.listingTitle,
  },
  tablePurposeCell: {
    color: ui.listingBody,
    fontWeight: '500',
  },
  tableCol1: { width: 110 },
  tableCol2: { flex: 1 },
  emptyWrap: {
    paddingTop: 40,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: ui.listingTitle,
  },
  emptyBody: {
    fontSize: 14,
    lineHeight: 20,
    color: ui.marketCardMuted,
    textAlign: 'center',
    maxWidth: 320,
  },
});
