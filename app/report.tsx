import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import { submitReport, type ReportTargetType } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import { toast } from '@/lib/toast';

const MARKET_HERO = [ui.marketHeroFrom, ui.marketHeroTo] as const;
const MAX_LENGTH = 2000;

const TARGET_LABEL: Record<ReportTargetType, string> = {
  profile: 'this user',
  listing: 'this listing',
  store: 'this store',
  message: 'this message',
  order: 'this order',
};

const VALID_TARGETS: ReportTargetType[] = ['profile', 'listing', 'store', 'message', 'order'];

const QUICK_REASONS = [
  'Inappropriate content',
  'Looks like a scam',
  'Misleading description',
  'Food safety concern',
  'Harassment or abuse',
];

export default function ReportScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ target_type?: string; target_id?: string }>();

  const targetTypeRaw = (params.target_type || '') as ReportTargetType;
  const targetType = VALID_TARGETS.includes(targetTypeRaw) ? targetTypeRaw : null;
  const targetId = (params.target_id || '').trim();

  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/(marketplace)' as const);
  };

  const onSubmit = async () => {
    const trimmed = reason.trim();
    if (!trimmed) {
      toast.error({ title: 'Add a reason', message: 'Tell us what is wrong.' });
      return;
    }
    if (!user?.id) {
      toast.error({ title: 'Sign in required', message: 'You need an account to submit a report.' });
      return;
    }
    if (!targetType || !targetId) {
      toast.error({ title: 'Missing details', message: 'Could not determine what to report.' });
      return;
    }
    if (!isSupabaseConfigured) {
      toast.error({ title: 'Not configured', message: 'Set up Supabase to submit reports.' });
      return;
    }
    setSubmitting(true);
    try {
      await submitReport({
        reporter_id: user.id,
        target_type: targetType,
        target_id: targetId,
        reason: trimmed,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toast.success({
        title: 'Report submitted',
        message: "Thanks for letting us know. Our team will take a look.",
      });
      setReason('');
      router.back();
    } catch (e) {
      toast.error({ title: 'Could not send', message: e instanceof Error ? e.message : 'Try again.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Screen variant="market" safeAreaEdges={['bottom']}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.root}>
        <LinearGradient
          colors={MARKET_HERO}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={[styles.heroBand, { paddingTop: insets.top + 8 }]}>
          <View style={styles.topNav}>
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={12}
              style={({ pressed }) => [styles.backFab, pressed && { opacity: 0.86 }]}>
              <Ionicons name="close" size={24} color={ui.listingAccent} />
            </Pressable>
            <View style={styles.topNavCenter}>
              <Text style={styles.heroTitle} numberOfLines={1}>
                Report {targetType ? TARGET_LABEL[targetType] : 'an item'}
              </Text>
            </View>
            <View style={styles.topNavSide} />
          </View>
          <Text style={styles.heroSubtitle}>
            Reports are private. Our team reviews each one and decides what to
            do — we don&apos;t share who reported what.
          </Text>
        </LinearGradient>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {!targetType || !targetId ? (
            <Text style={styles.errorText}>
              We couldn&apos;t figure out what to report. Open the report from a
              listing or store page.
            </Text>
          ) : (
            <>
              <Text style={styles.kicker}>QUICK PICK</Text>
              <View style={styles.chipsRow}>
                {QUICK_REASONS.map((r) => {
                  const active = reason.startsWith(r);
                  return (
                    <Pressable
                      key={r}
                      onPress={() => setReason(active ? '' : r + ' — ')}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      style={({ pressed }) => [
                        styles.chip,
                        active && styles.chipActive,
                        pressed && { opacity: 0.85 },
                      ]}>
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {r}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={[styles.kicker, styles.kickerSpaced]}>WHAT&apos;S WRONG?</Text>
              <TextInput
                value={reason}
                onChangeText={setReason}
                placeholder="Add as much detail as you can — what happened, when, screenshots if you have them."
                placeholderTextColor="rgba(32, 26, 24, 0.4)"
                multiline
                numberOfLines={6}
                textAlignVertical="top"
                maxLength={MAX_LENGTH}
                style={styles.textArea}
                editable={!submitting}
              />
              <Text style={styles.charCount}>
                {reason.length}/{MAX_LENGTH}
              </Text>

              <Pressable
                onPress={() => void onSubmit()}
                disabled={submitting || reason.trim().length === 0}
                accessibilityRole="button"
                accessibilityLabel="Submit report"
                style={({ pressed }) => [
                  styles.primaryCta,
                  (submitting || reason.trim().length === 0) && styles.primaryCtaDisabled,
                  pressed && { opacity: 0.9 },
                ]}>
                {submitting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <Ionicons name="flag-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.primaryCtaText}>Submit report</Text>
                  </>
                )}
              </Pressable>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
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
  scrollContent: { padding: 20, paddingBottom: 60 },
  errorText: {
    marginTop: 24,
    fontSize: 15,
    color: ui.textMuted,
    textAlign: 'center',
  },
  kicker: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: ui.marketCardMuted,
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  kickerSpaced: { marginTop: 22 },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(32, 26, 24, 0.12)',
    backgroundColor: '#FFFFFF',
  },
  chipActive: {
    backgroundColor: ui.accent,
    borderColor: ui.accent,
  },
  chipText: { fontSize: 13, fontWeight: '700', color: ui.marketCardMuted },
  chipTextActive: { color: '#FFFFFF' },
  textArea: {
    minHeight: 140,
    borderWidth: 1,
    borderColor: 'rgba(32, 26, 24, 0.12)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    lineHeight: 22,
    color: ui.listingTitle,
    backgroundColor: '#FFFFFF',
  },
  charCount: {
    marginTop: 6,
    fontSize: 11,
    color: ui.marketCardMuted,
    textAlign: 'right',
  },
  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: ui.accent,
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: 26,
  },
  primaryCtaDisabled: { opacity: 0.5 },
  primaryCtaText: { fontSize: 14, fontWeight: '800', color: '#FFFFFF', letterSpacing: 0.2 },
});
