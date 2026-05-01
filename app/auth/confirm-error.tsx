import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Body, Caption, OutlineButton, PrimaryButton, Screen, ScreenTitle, ui } from '@/components/ui';

const REASON_COPY: Record<string, { title: string; body: string }> = {
  expired: {
    title: 'This link has expired.',
    body: "Confirmation links are valid for 24 hours. Sign up again and we'll send a fresh one.",
  },
  used: {
    title: 'This link has already been used.',
    body: "Looks like you've already confirmed this email. Sign in to continue.",
  },
  exchange_failed: {
    title: "We couldn't confirm your email.",
    body: 'Something went wrong on our end while finalising your account. Try again, or contact support if it keeps happening.',
  },
  default: {
    title: "We couldn't confirm your email.",
    body: "The link may be invalid or expired. Sign up again and we'll send a fresh confirmation email.",
  },
};

export default function ConfirmErrorScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ reason?: string; description?: string }>();
  const copy = REASON_COPY[params.reason ?? ''] ?? REASON_COPY.default;

  return (
    <Screen>
      <View style={styles.container}>
        <View style={styles.dangerStripe} />

        <View style={styles.content}>
          <Image
            source={require('@/assets/icon/MunchlyIcon.png')}
            style={styles.logo}
            contentFit="cover"
          />

          <View style={styles.iconWrap}>
            <Ionicons name="alert-circle" size={56} color={ui.danger} />
          </View>

          <ScreenTitle style={styles.title}>{copy.title}</ScreenTitle>
          <Body style={styles.subtitle}>{copy.body}</Body>

          {params.description ? (
            <Caption style={styles.detail} numberOfLines={3}>
              {params.description}
            </Caption>
          ) : null}

          <View style={styles.buttons}>
            <PrimaryButton onPress={() => router.replace('/login')}>Try again</PrimaryButton>
            <OutlineButton onPress={() => router.replace('/(tabs)/(marketplace)')}>
              Browse without an account
            </OutlineButton>
          </View>
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: ui.screenBg },
  dangerStripe: { height: 6, backgroundColor: ui.danger },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, gap: 14 },
  logo: { width: 56, height: 56, borderRadius: 12, marginBottom: 8 },
  iconWrap: {
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: '#fee2e2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { textAlign: 'center', marginTop: 4 },
  subtitle: { textAlign: 'center', color: ui.textMuted, maxWidth: 320 },
  detail: {
    color: ui.textMuted,
    backgroundColor: ui.surface2,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    fontSize: 11,
    maxWidth: 320,
  },
  buttons: { width: '100%', maxWidth: 360, gap: 10, marginTop: 16 },
});
