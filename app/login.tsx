import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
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
import Animated, {
  FadeInDown,
  FadeOutUp,
  LinearTransition,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GoogleColorLogo } from '@/components/icons/GoogleColorLogo';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from '@/lib/toast';

const INK = '#1C1917';
const BODY = '#57534E';
const MUTED = '#8B8682';
const HAIRLINE = 'rgba(28, 25, 23, 0.10)';
const FIELD_BG = '#FFFFFF';
const PAGE_TOP = '#FFE2D5';
const PAGE_BOT = '#FFF7F5';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { signIn, signUp, signInWithGoogle, signInWithApple, configured } = useAuth();

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [appleBusy, setAppleBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [emailError, setEmailError] = useState<string | undefined>();
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [nameError, setNameError] = useState<string | undefined>();

  const emailValid = useMemo(() => EMAIL_RE.test(email.trim()), [email]);
  const isSignup = mode === 'signup';
  const anyBusy = busy || googleBusy || appleBusy;

  if (!configured) {
    return (
      <View style={[styles.root, { paddingTop: insets.top + 8 }]}>
        <LinearGradient colors={[PAGE_TOP, PAGE_BOT]} style={StyleSheet.absoluteFill} />
        <View style={styles.unconfiguredCenter}>
          <Text style={styles.unconfiguredText}>
            Configure Supabase in .env before signing in.
          </Text>
          <Pressable
            onPress={() => router.back()}
            style={({ pressed }) => [styles.primaryBtn, pressed && styles.primaryBtnPressed]}>
            <Text style={styles.primaryBtnText}>Close</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  function validate(): boolean {
    let ok = true;
    if (!emailValid) {
      setEmailError('Enter a valid email address.');
      ok = false;
    }
    if (password.length < 6) {
      setPasswordError('Password must be at least 6 characters.');
      ok = false;
    }
    if (isSignup && name.trim().length < 2) {
      setNameError('Add a display name.');
      ok = false;
    }
    return ok;
  }

  async function onSubmit() {
    if (!validate()) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }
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
      if (mode === 'signup') {
        toast.success({
          title: 'Check your email',
          message: `We sent a confirmation link to ${email.trim()}. Tap it to finish creating your account.`,
        });
      }
      router.back();
    } finally {
      setBusy(false);
    }
  }

  async function onGoogle() {
    setGoogleBusy(true);
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const { error } = await signInWithGoogle();
      if (error) toast.error({ title: 'Google sign-in failed', message: error.message });
    } finally {
      setGoogleBusy(false);
    }
  }

  async function onApple() {
    setAppleBusy(true);
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const { error } = await signInWithApple();
      if (error) toast.error({ title: 'Apple sign-in failed', message: error.message });
    } finally {
      setAppleBusy(false);
    }
  }

  const toggleMode = () => {
    void Haptics.selectionAsync();
    setMode((m) => (m === 'signin' ? 'signup' : 'signin'));
    setEmailError(undefined);
    setPasswordError(undefined);
    setNameError(undefined);
  };

  return (
    <View style={styles.root}>
      <LinearGradient colors={[PAGE_TOP, PAGE_BOT]} style={StyleSheet.absoluteFill} />

      {/* Top bar — close button only */}
      <View style={[styles.topBar, { paddingTop: insets.top + 6 }]}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={12}
          style={({ pressed }) => [styles.closeBtn, pressed && { opacity: 0.6 }]}>
          <Ionicons name="close" size={22} color={INK} />
        </Pressable>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 16}>
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: insets.bottom + 24 },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          {/* Brand */}
          <Animated.View entering={FadeInDown.duration(360)} style={styles.brandWrap}>
            <Text style={styles.wordmark}>Munchly</Text>
            <Text style={styles.tagline}>Homemade food, from your neighbors.</Text>
          </Animated.View>

          {/* Title */}
          <Animated.View
            entering={FadeInDown.delay(80).duration(360)}
            layout={LinearTransition.duration(280)}
            style={styles.titleWrap}>
            <Text style={styles.title}>
              {isSignup ? 'Create your account' : 'Welcome back'}
            </Text>
            <Text style={styles.subtitle}>
              {isSignup
                ? 'Sign up to save listings, message cooks, and place orders.'
                : 'Sign in to pick up where you left off.'}
            </Text>
          </Animated.View>

          {/* Social auth */}
          <Animated.View
            entering={FadeInDown.delay(140).duration(360)}
            layout={LinearTransition.duration(280)}
            style={styles.socialWrap}>
            <Pressable
              onPress={() => void onApple()}
              disabled={anyBusy}
              accessibilityRole="button"
              accessibilityLabel="Continue with Apple"
              style={({ pressed }) => [
                styles.appleBtn,
                pressed && { opacity: 0.92 },
                anyBusy && !appleBusy && { opacity: 0.5 },
              ]}>
              {appleBusy ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Ionicons name="logo-apple" size={20} color="#FFFFFF" />
              )}
              <Text style={styles.appleBtnText}>Continue with Apple</Text>
            </Pressable>

            <Pressable
              onPress={() => void onGoogle()}
              disabled={anyBusy}
              accessibilityRole="button"
              accessibilityLabel="Continue with Google"
              style={({ pressed }) => [
                styles.googleBtn,
                pressed && { backgroundColor: '#F8F4F1' },
                anyBusy && !googleBusy && { opacity: 0.5 },
              ]}>
              {googleBusy ? <ActivityIndicator size="small" color={INK} /> : <GoogleColorLogo size={20} />}
              <Text style={styles.googleBtnText}>Continue with Google</Text>
            </Pressable>
          </Animated.View>

          {/* Divider */}
          <Animated.View
            entering={FadeInDown.delay(200).duration(360)}
            layout={LinearTransition.duration(280)}
            style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>or with email</Text>
            <View style={styles.dividerLine} />
          </Animated.View>

          {/* Form */}
          <Animated.View
            entering={FadeInDown.delay(260).duration(360)}
            layout={LinearTransition.duration(280)}
            style={styles.form}>
            {isSignup ? (
              <Animated.View
                entering={FadeInDown.duration(220)}
                exiting={FadeOutUp.duration(180)}
                layout={LinearTransition.duration(220)}>
                <FieldRow
                  icon="person-outline"
                  placeholder="Display name"
                  value={name}
                  onChangeText={(t) => {
                    setName(t);
                    if (nameError) setNameError(undefined);
                  }}
                  autoCapitalize="words"
                  textContentType="name"
                  error={nameError}
                />
              </Animated.View>
            ) : null}
            <Animated.View layout={LinearTransition.duration(220)}>
              <FieldRow
                icon="mail-outline"
                placeholder="Email address"
                value={email}
                onChangeText={(t) => {
                  setEmail(t);
                  if (emailError) setEmailError(undefined);
                }}
                autoCapitalize="none"
                keyboardType="email-address"
                textContentType="emailAddress"
                autoComplete="email"
                trailing={
                  email.length > 0 && emailValid ? (
                    <Ionicons name="checkmark-circle" size={18} color="#15803D" />
                  ) : null
                }
                error={emailError}
              />
            </Animated.View>
            <Animated.View layout={LinearTransition.duration(220)}>
              <FieldRow
                icon="lock-closed-outline"
                placeholder="Password"
                value={password}
                onChangeText={(t) => {
                  setPassword(t);
                  if (passwordError) setPasswordError(undefined);
                }}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                textContentType={isSignup ? 'newPassword' : 'password'}
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                trailing={
                  <Pressable
                    onPress={() => setShowPassword((v) => !v)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}>
                    <Ionicons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={18}
                      color={MUTED}
                    />
                  </Pressable>
                }
                error={passwordError}
              />
            </Animated.View>

            {!isSignup ? (
              <Animated.View
                entering={FadeInDown.duration(220)}
                exiting={FadeOutUp.duration(180)}
                style={{ alignSelf: 'flex-end', marginTop: 4 }}>
                <Pressable
                  onPress={() =>
                    toast.info({
                      title: 'Reset coming soon',
                      message: 'Email reset will land in the next update.',
                    })
                  }
                  hitSlop={6}
                  style={({ pressed }) => [pressed && { opacity: 0.55 }]}>
                  <Text style={styles.forgotText}>Forgot password?</Text>
                </Pressable>
              </Animated.View>
            ) : null}

            <Animated.View layout={LinearTransition.duration(220)} style={{ marginTop: 18 }}>
              <Pressable
                onPress={() => void onSubmit()}
                disabled={anyBusy}
                accessibilityRole="button"
                accessibilityLabel={isSignup ? 'Create account' : 'Sign in'}
                style={({ pressed }) => [
                  styles.primaryBtn,
                  pressed && styles.primaryBtnPressed,
                  anyBusy && !busy && { opacity: 0.5 },
                ]}>
                {busy ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <>
                    <Text style={styles.primaryBtnText}>
                      {isSignup ? 'Create account' : 'Sign in'}
                    </Text>
                    <Ionicons
                      name="arrow-forward"
                      size={18}
                      color="#FFFFFF"
                      style={{ marginLeft: 6 }}
                    />
                  </>
                )}
              </Pressable>
            </Animated.View>
          </Animated.View>

          {/* Mode toggle */}
          <Animated.View
            entering={FadeInDown.delay(320).duration(360)}
            layout={LinearTransition.duration(280)}
            style={styles.modeToggleWrap}>
            <Text style={styles.modeText}>
              {isSignup ? 'Already have an account?' : 'New to Munchly?'}
            </Text>
            <Pressable onPress={toggleMode} hitSlop={8} disabled={anyBusy}>
              <Text style={styles.modeLink}>{isSignup ? 'Sign in' : 'Create one'}</Text>
            </Pressable>
          </Animated.View>

          {/* Legal footer */}
          <Animated.View
            entering={FadeInDown.delay(380).duration(360)}
            style={styles.legalWrap}>
            <Text style={styles.legalText}>
              By continuing, you agree to Munchly's{' '}
              <Text style={styles.legalLink}>Terms of Service</Text> and{' '}
              <Text style={styles.legalLink}>Privacy Policy</Text>.
            </Text>
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

// ─────────────────────────────────────────────────────────────────────────────

function FieldRow({
  icon,
  trailing,
  error,
  ...inputProps
}: {
  icon: keyof typeof Ionicons.glyphMap;
  trailing?: React.ReactNode;
  error?: string;
} & React.ComponentProps<typeof TextInput>) {
  const [focused, setFocused] = useState(false);
  return (
    <View>
      <View
        style={[
          styles.fieldRow,
          focused && styles.fieldRowFocused,
          error && styles.fieldRowError,
        ]}>
        <Ionicons name={icon} size={18} color={focused ? ui.accent : MUTED} />
        <TextInput
          {...inputProps}
          onFocus={(e) => {
            setFocused(true);
            inputProps.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            inputProps.onBlur?.(e);
          }}
          placeholderTextColor={MUTED}
          style={styles.fieldInput}
        />
        {trailing}
      </View>
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingBottom: 4,
    minHeight: 44,
  },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: HAIRLINE,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 16,
  },

  brandWrap: {
    alignItems: 'center',
    marginBottom: 32,
    marginTop: 8,
  },
  wordmark: {
    fontSize: 36,
    fontWeight: '800',
    letterSpacing: -1,
    color: ui.accent,
  },
  tagline: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '500',
    color: BODY,
    letterSpacing: 0.1,
  },

  titleWrap: {
    marginBottom: 24,
  },
  title: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '800',
    letterSpacing: -0.5,
    color: INK,
  },
  subtitle: {
    marginTop: 6,
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400',
    color: BODY,
  },

  socialWrap: {
    gap: 10,
    marginBottom: 18,
  },
  appleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#000000',
    borderRadius: 14,
    paddingVertical: 14,
  },
  appleBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: -0.1,
  },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingVertical: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: HAIRLINE,
  },
  googleBtnText: {
    fontSize: 15,
    fontWeight: '600',
    color: INK,
    letterSpacing: -0.1,
  },

  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginVertical: 14,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
    backgroundColor: HAIRLINE,
  },
  dividerText: {
    fontSize: 12,
    fontWeight: '600',
    color: MUTED,
    letterSpacing: 0.2,
    textTransform: 'uppercase',
  },

  form: {
    gap: 12,
  },
  fieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: FIELD_BG,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: HAIRLINE,
    minHeight: 50,
  },
  fieldRowFocused: {
    borderColor: ui.accent,
    borderWidth: 1.5,
  },
  fieldRowError: {
    borderColor: ui.danger,
    borderWidth: 1.5,
  },
  fieldInput: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    color: INK,
    padding: 0,
    fontWeight: '500',
  },
  fieldError: {
    marginTop: 6,
    marginLeft: 6,
    fontSize: 12,
    fontWeight: '500',
    color: ui.danger,
    letterSpacing: 0.1,
  },

  forgotText: {
    fontSize: 13,
    fontWeight: '600',
    color: ui.accent,
    letterSpacing: -0.1,
  },

  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ui.accent,
    paddingVertical: 16,
    borderRadius: 14,
    shadowColor: ui.accent,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.28,
    shadowRadius: 16,
    elevation: 8,
  },
  primaryBtnPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.99 }],
  },
  primaryBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.1,
  },

  modeToggleWrap: {
    marginTop: 22,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
  },
  modeText: {
    fontSize: 14,
    fontWeight: '500',
    color: BODY,
  },
  modeLink: {
    fontSize: 14,
    fontWeight: '700',
    color: ui.accent,
    letterSpacing: -0.1,
  },

  legalWrap: {
    marginTop: 22,
    paddingHorizontal: 8,
  },
  legalText: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '500',
    color: MUTED,
    textAlign: 'center',
  },
  legalLink: {
    color: BODY,
    fontWeight: '600',
  },

  unconfiguredCenter: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
    gap: 16,
  },
  unconfiguredText: {
    fontSize: 15,
    color: BODY,
    textAlign: 'center',
  },
});
