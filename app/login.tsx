import * as Haptics from 'expo-haptics';
import { Box, KeyboardAvoidingView, Text, VStack } from '@gluestack-ui/themed';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text as RNText } from 'react-native';

import { AppTextInput, BackLink, PrimaryButton, Screen } from '@/components/ui';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/lib/toast';

export default function LoginScreen() {
  const router = useRouter();
  const { signIn, signUp, configured } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [busy, setBusy] = useState(false);

  if (!configured) {
    return (
      <Screen>
        <VStack flex={1} justifyContent="center" px="$6" space="md">
          <Text color={ui.textMuted} textAlign="center">
            Configure Supabase in .env before signing in.
          </Text>
          <PrimaryButton onPress={() => router.back()}>Close</PrimaryButton>
        </VStack>
      </Screen>
    );
  }

  async function onSubmit() {
    setBusy(true);
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const { error } =
        mode === 'signin'
          ? await signIn(email.trim(), password)
          : await signUp(email.trim(), password, name.trim() || undefined);
      if (error) {
        toast.error({ title: 'Could not continue', message: error.message });
        return;
      }
      router.back();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <KeyboardAvoidingView
        flex={1}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        px="$5"
        justifyContent="center">
        <BackLink label="Close" onPress={() => router.back()} />
        <Box bg={ui.surface} rounded="$2xl" p="$5" borderWidth={1} borderColor={ui.border}>
          <VStack space="md">
            <Text fontSize="$2xl" fontWeight="$bold" color={ui.text}>
              {mode === 'signin' ? 'Welcome back' : 'Create account'}
            </Text>
            {mode === 'signup' ? (
              <AppTextInput
                label="Display name"
                placeholder="Your name"
                autoCapitalize="words"
                value={name}
                onChangeText={setName}
              />
            ) : null}
            <AppTextInput
              label="Email"
              placeholder="you@example.com"
              autoCapitalize="none"
              keyboardType="email-address"
              value={email}
              onChangeText={setEmail}
            />
            <AppTextInput
              label="Password"
              placeholder="••••••••"
              secureTextEntry
              value={password}
              onChangeText={setPassword}
            />
            <PrimaryButton onPress={() => void onSubmit()} loading={busy}>
              {mode === 'signin' ? 'Sign in' : 'Sign up'}
            </PrimaryButton>
            <Pressable
              onPress={() => setMode((m) => (m === 'signin' ? 'signup' : 'signin'))}
              disabled={busy}
              accessibilityRole="button"
              hitSlop={10}
              style={({ pressed }) => [loginStyles.modeLinkWrap, pressed && loginStyles.modeLinkPressed]}>
              <RNText style={loginStyles.modeLinkText}>
                {mode === 'signin' ? 'Need an account? Sign up' : 'Have an account? Sign in'}
              </RNText>
            </Pressable>
          </VStack>
        </Box>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const loginStyles = StyleSheet.create({
  modeLinkWrap: {
    alignSelf: 'center',
    paddingVertical: 6,
    marginTop: 2,
  },
  modeLinkPressed: {
    opacity: 0.65,
  },
  modeLinkText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    color: ui.accent,
    textAlign: 'center',
  },
});
