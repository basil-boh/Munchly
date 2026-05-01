import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Body, OutlineButton, PrimaryButton, Screen, ScreenTitle, ui } from '@/components/ui';
import { supabase } from '@/lib/supabase';

type Phase = 'verifying' | 'ready' | 'failed';

export default function ConfirmedScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string; error?: string; error_description?: string }>();
  const [phase, setPhase] = useState<Phase>(params.code ? 'verifying' : 'ready');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  /**
   * If we arrived from a deep-link with `?code=...`, finalise the session here.
   * Without a code we assume the session is already active (e.g. user navigated here directly).
   */
  useEffect(() => {
    let cancelled = false;
    if (params.error) {
      setPhase('failed');
      setErrorMessage(params.error_description ?? params.error);
      return;
    }
    if (!params.code) return;

    void supabase.auth.exchangeCodeForSession(params.code).then(({ error }) => {
      if (cancelled) return;
      if (error) {
        setPhase('failed');
        setErrorMessage(error.message);
        return;
      }
      setPhase('ready');
    });
    return () => {
      cancelled = true;
    };
  }, [params.code, params.error, params.error_description]);

  if (phase === 'failed') {
    router.replace({
      pathname: '/auth/confirm-error',
      params: { reason: 'exchange_failed', description: errorMessage ?? '' },
    });
    return null;
  }

  if (phase === 'verifying') {
    return (
      <Screen>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={ui.accent} />
          <Body style={{ marginTop: 16, color: ui.textMuted }}>Confirming your email…</Body>
        </View>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={styles.container}>
        <View style={styles.accentStripe} />

        <View style={styles.content}>
          <Image
            source={require('@/assets/icon/MunchlyIcon.png')}
            style={styles.logo}
            contentFit="cover"
          />

          <View style={styles.iconWrap}>
            <Ionicons name="checkmark-circle" size={56} color={ui.accent} />
          </View>

          <ScreenTitle style={styles.title}>You&apos;re in.</ScreenTitle>
          <Body style={styles.subtitle}>
            Your email is confirmed. Welcome to Munchly &mdash; let&apos;s get you cooking.
          </Body>

          <View style={styles.buttons}>
            <PrimaryButton onPress={() => router.replace('/(tabs)/(marketplace)')}>
              Browse the marketplace
            </PrimaryButton>
            <OutlineButton onPress={() => router.replace('/(tabs)/sell')}>
              Set up your store
            </OutlineButton>
          </View>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  container: { flex: 1, backgroundColor: ui.screenBg },
  accentStripe: { height: 6, backgroundColor: ui.accent },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 16 },
  logo: { width: 56, height: 56, borderRadius: 12, marginBottom: 8 },
  iconWrap: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: ui.accentMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { textAlign: 'center', marginTop: 4 },
  subtitle: { textAlign: 'center', color: ui.textMuted, maxWidth: 320 },
  buttons: { width: '100%', maxWidth: 360, gap: 10, marginTop: 16 },
});
