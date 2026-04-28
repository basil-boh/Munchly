import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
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
import { submitFeedback, type FeedbackCategory } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import { toast } from '@/lib/toast';

const MARKET_HERO = [ui.marketHeroFrom, ui.marketHeroTo] as const;
const MAX_LENGTH = 5000;

const CATEGORIES: { key: FeedbackCategory; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { key: 'general', label: 'General', icon: 'chatbubble-outline' },
  { key: 'bug', label: 'Bug', icon: 'bug-outline' },
  { key: 'suggestion', label: 'Suggestion', icon: 'bulb-outline' },
  { key: 'other', label: 'Other', icon: 'ellipsis-horizontal-circle-outline' },
];

export default function SupportFeedbackScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();

  const [category, setCategory] = useState<FeedbackCategory>('general');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState(user?.email ?? '');
  const [submitting, setSubmitting] = useState(false);

  const onBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/support');
  };

  const onSubmit = async () => {
    const trimmed = message.trim();
    if (!trimmed) {
      toast.error({ title: 'Add a message', message: 'Tell us what you’d like us to know.' });
      return;
    }
    if (!isSupabaseConfigured) {
      toast.error({ title: 'Not configured', message: 'Set up Supabase to send feedback.' });
      return;
    }
    setSubmitting(true);
    try {
      await submitFeedback({
        user_id: user?.id ?? null,
        email: email.trim() || user?.email || null,
        category,
        message: trimmed.slice(0, MAX_LENGTH),
        platform: Platform.OS,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toast.success({
        title: 'Thanks for the feedback',
        message: 'We read every message — we’ll follow up if we need more details.',
      });
      setMessage('');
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
              accessibilityLabel="Back"
              hitSlop={12}
              style={({ pressed }) => [styles.backFab, pressed && { opacity: 0.86 }]}>
              <Ionicons name="chevron-back" size={24} color={ui.listingAccent} />
            </Pressable>
            <View style={styles.topNavCenter}>
              <Text style={styles.heroTitle} numberOfLines={1}>Send feedback</Text>
            </View>
            <View style={styles.topNavSide} />
          </View>
          <Text style={styles.heroSubtitle}>
            Spotted a bug or have an idea? We read every message.
          </Text>
        </LinearGradient>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <Text style={styles.kicker}>WHAT'S THIS ABOUT?</Text>
          <View style={styles.categoryRow}>
            {CATEGORIES.map((c) => {
              const active = category === c.key;
              return (
                <Pressable
                  key={c.key}
                  onPress={() => setCategory(c.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={c.label}
                  style={({ pressed }) => [
                    styles.categoryChip,
                    active && styles.categoryChipActive,
                    pressed && { opacity: 0.85 },
                  ]}>
                  <Ionicons
                    name={c.icon}
                    size={14}
                    color={active ? '#FFFFFF' : ui.marketCardMuted}
                  />
                  <Text style={[styles.categoryText, active && styles.categoryTextActive]}>
                    {c.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.kicker, styles.kickerSpaced]}>YOUR MESSAGE</Text>
          <TextInput
            value={message}
            onChangeText={setMessage}
            placeholder="What happened, or what would you like us to add?"
            placeholderTextColor="rgba(32, 26, 24, 0.4)"
            multiline
            numberOfLines={6}
            textAlignVertical="top"
            maxLength={MAX_LENGTH}
            style={styles.textArea}
            editable={!submitting}
          />
          <Text style={styles.charCount}>
            {message.length}/{MAX_LENGTH}
          </Text>

          <Text style={[styles.kicker, styles.kickerSpaced]}>REPLY TO (OPTIONAL)</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="you@example.com"
            placeholderTextColor="rgba(32, 26, 24, 0.4)"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            style={styles.textInput}
            editable={!submitting}
          />
          <Text style={styles.hint}>
            Leave blank if you don't want a reply. We won't share your email.
          </Text>

          <Pressable
            onPress={() => void onSubmit()}
            disabled={submitting || message.trim().length === 0}
            accessibilityRole="button"
            accessibilityLabel="Send feedback"
            style={({ pressed }) => [
              styles.primaryCta,
              (submitting || message.trim().length === 0) && styles.primaryCtaDisabled,
              pressed && { opacity: 0.9 },
            ]}>
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Ionicons name="paper-plane-outline" size={16} color="#FFFFFF" />
                <Text style={styles.primaryCtaText}>Send feedback</Text>
              </>
            )}
          </Pressable>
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
  kicker: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: ui.marketCardMuted,
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  kickerSpaced: { marginTop: 22 },
  categoryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(32, 26, 24, 0.12)',
    backgroundColor: '#FFFFFF',
  },
  categoryChipActive: {
    backgroundColor: ui.accent,
    borderColor: ui.accent,
  },
  categoryText: {
    fontSize: 13,
    fontWeight: '700',
    color: ui.marketCardMuted,
  },
  categoryTextActive: { color: '#FFFFFF' },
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
  textInput: {
    borderWidth: 1,
    borderColor: 'rgba(32, 26, 24, 0.12)',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontSize: 15,
    lineHeight: 22,
    color: ui.listingTitle,
    backgroundColor: '#FFFFFF',
  },
  hint: {
    fontSize: 12,
    color: ui.marketCardMuted,
    marginTop: 6,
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
  primaryCtaDisabled: {
    opacity: 0.5,
  },
  primaryCtaText: { fontSize: 14, fontWeight: '800', color: '#FFFFFF', letterSpacing: 0.2 },
});
