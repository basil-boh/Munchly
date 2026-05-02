import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  Body,
  ErrorText,
  PrimaryButton,
  Screen,
  ScreenTitle,
  ui,
} from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/lib/toast';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function ForgotPasswordScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { resetPassword } = useAuth();

  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<'form' | 'sent'>('form');

  async function onSubmit() {
    const trimmed = email.trim();
    if (!EMAIL_RE.test(trimmed)) {
      setEmailError('Enter a valid email address.');
      return;
    }
    setEmailError(null);
    setBusy(true);
    try {
      const { error } = await resetPassword(trimmed);
      if (error) {
        toast.error({ title: 'Could not send reset link', message: error.message });
        return;
      }
      setPhase('sent');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={[styles.topBar, { paddingTop: insets.top + 6 }]}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={12}
          style={({ pressed }) => [styles.closeBtn, pressed && { opacity: 0.6 }]}>
          <Ionicons name="chevron-back" size={22} color={ui.text} />
        </Pressable>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}>
        <View style={styles.content}>
          {phase === 'form' ? (
            <>
              <ScreenTitle style={styles.title}>Reset your password</ScreenTitle>
              <Body style={styles.subtitle}>
                Enter the email tied to your Munchly account. We&apos;ll send a link to set a new
                password.
              </Body>

              <View style={styles.fieldWrap}>
                <Ionicons name="mail-outline" size={18} color={ui.textMuted} />
                <TextInput
                  value={email}
                  onChangeText={(t) => {
                    setEmail(t);
                    if (emailError) setEmailError(null);
                  }}
                  placeholder="you@example.com"
                  placeholderTextColor={ui.textMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  textContentType="emailAddress"
                  returnKeyType="send"
                  onSubmitEditing={() => void onSubmit()}
                  style={styles.fieldInput}
                />
              </View>
              {emailError ? <ErrorText style={styles.errorText}>{emailError}</ErrorText> : null}

              <PrimaryButton
                onPress={() => void onSubmit()}
                disabled={busy}
                style={styles.submitBtn}>
                {busy ? <ActivityIndicator color="#fff" /> : 'Send reset link'}
              </PrimaryButton>
            </>
          ) : (
            <>
              <View style={styles.iconWrap}>
                <Ionicons name="mail-open-outline" size={56} color={ui.accent} />
              </View>
              <ScreenTitle style={styles.title}>Check your email</ScreenTitle>
              <Body style={styles.subtitle}>
                If an account exists for {email.trim()}, we&apos;ve sent a reset link. Tap it on
                this device to set a new password.
              </Body>
              <PrimaryButton
                onPress={() => router.replace('/login')}
                style={styles.submitBtn}>
                Back to sign in
              </PrimaryButton>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: { paddingHorizontal: 16, paddingBottom: 8 },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { flex: 1, paddingHorizontal: 24, paddingTop: 24, gap: 16 },
  title: { textAlign: 'center', marginTop: 8 },
  subtitle: { color: ui.textMuted, textAlign: 'center', maxWidth: 360, alignSelf: 'center' },
  fieldWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: '#fff',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: ui.border,
    marginTop: 16,
  },
  fieldInput: { flex: 1, fontSize: 16, color: ui.text },
  errorText: { marginTop: 4, marginLeft: 4 },
  submitBtn: { marginTop: 16 },
  iconWrap: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: ui.accentMuted,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
});
