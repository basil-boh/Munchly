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

export default function ResetPasswordScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, updatePassword, signOut } = useAuth();

  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Without an active session the recovery link expired or never landed; gently
  // bounce the user back to the forgot-password flow rather than crashing.
  if (!user) {
    return (
      <Screen>
        <View style={[styles.topBar, { paddingTop: insets.top + 6 }]}>
          <Pressable onPress={() => router.replace('/login')} hitSlop={12} style={styles.closeBtn}>
            <Ionicons name="chevron-back" size={22} color={ui.text} />
          </Pressable>
        </View>
        <View style={styles.content}>
          <ScreenTitle style={styles.title}>Link expired</ScreenTitle>
          <Body style={styles.subtitle}>
            This reset link is no longer valid. Request a new one to continue.
          </Body>
          <PrimaryButton
            onPress={() => router.replace('/auth/forgot-password' as never)}
            style={styles.submitBtn}>
            Request a new link
          </PrimaryButton>
        </View>
      </Screen>
    );
  }

  async function onSubmit() {
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const { error: err } = await updatePassword(password);
      if (err) {
        toast.error({ title: 'Could not update password', message: err.message });
        return;
      }
      toast.success({ title: 'Password updated', message: 'Sign in with your new password.' });
      // Sign out and route to login — explicit re-auth is the pattern users expect
      // after a reset and avoids leaving a recovery-flow session lingering.
      await signOut();
      router.replace('/login');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <View style={[styles.topBar, { paddingTop: insets.top + 6 }]}>
        <Pressable onPress={() => router.replace('/login')} hitSlop={12} style={styles.closeBtn}>
          <Ionicons name="close" size={22} color={ui.text} />
        </Pressable>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}>
        <View style={styles.content}>
          <ScreenTitle style={styles.title}>Set a new password</ScreenTitle>
          <Body style={styles.subtitle}>Pick something at least 8 characters long.</Body>

          <View style={styles.fieldWrap}>
            <Ionicons name="lock-closed-outline" size={18} color={ui.textMuted} />
            <TextInput
              value={password}
              onChangeText={(t) => {
                setPassword(t);
                if (error) setError(null);
              }}
              placeholder="New password"
              placeholderTextColor={ui.textMuted}
              secureTextEntry={!show}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              textContentType="newPassword"
              style={styles.fieldInput}
            />
            <Pressable onPress={() => setShow((s) => !s)} hitSlop={8}>
              <Ionicons
                name={show ? 'eye-off-outline' : 'eye-outline'}
                size={18}
                color={ui.textMuted}
              />
            </Pressable>
          </View>

          <View style={styles.fieldWrap}>
            <Ionicons name="lock-closed-outline" size={18} color={ui.textMuted} />
            <TextInput
              value={confirm}
              onChangeText={(t) => {
                setConfirm(t);
                if (error) setError(null);
              }}
              placeholder="Confirm new password"
              placeholderTextColor={ui.textMuted}
              secureTextEntry={!show}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              textContentType="newPassword"
              returnKeyType="done"
              onSubmitEditing={() => void onSubmit()}
              style={styles.fieldInput}
            />
          </View>

          {error ? <ErrorText style={styles.errorText}>{error}</ErrorText> : null}

          <PrimaryButton
            onPress={() => void onSubmit()}
            disabled={busy}
            style={styles.submitBtn}>
            {busy ? <ActivityIndicator color="#fff" /> : 'Save new password'}
          </PrimaryButton>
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
  content: { flex: 1, paddingHorizontal: 24, paddingTop: 24, gap: 12 },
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
  },
  fieldInput: { flex: 1, fontSize: 16, color: ui.text },
  errorText: { marginTop: 2, marginLeft: 4 },
  submitBtn: { marginTop: 12 },
});
