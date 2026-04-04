import * as Haptics from 'expo-haptics';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import * as Notifications from 'expo-notifications';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Box, Text as GSText, VStack } from '@gluestack-ui/themed';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { tabScrollContentPaddingBottom } from '@/constants/Navigation';
import { ConfigBanner } from '@/components/ConfigBanner';
import { GoogleColorLogo } from '@/components/icons/GoogleColorLogo';
import { AppTextInput, PrimaryButton, Screen } from '@/components/ui';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import { fetchBuyerPastOrdersCount, fetchMyProfile, uploadProfileAvatar } from '@/lib/api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/** Profile UI tokens */
const p = {
  ink: '#0F172A',
  body: '#475569',
  sand: '#E2E8F0',
  sandDark: '#F8FAFC',
  editBadge: '#0D9488',
  orange: '#F26B38',
  /** Activity card — white / neutral border (matches marketplace surfaces) */
  activityBg: ui.marketLightBg,
  activityBorder: ui.border,
  divider: ui.border,
  chevron: '#94A3B8',
  danger: '#DC2626',
  iconSavedBg: 'rgba(59, 130, 246, 0.1)',
  iconSaved: '#2563EB',
} as const;

/** Same hero band as marketplace header (`marketplace/index.tsx`). */
const PROFILE_HERO_GRADIENT = [ui.marketHeroFrom, ui.marketHeroTo] as const;
/** Screen + scroll — same surface as shortcuts / activity card (`marketLightBg`). */
const PROFILE_PAGE_BG = ui.marketLightBg;
/** Full-bleed behind scroll: cream at top (status bar / overscroll) → white at bottom (matches shortcuts). */
const PROFILE_SHELL_GRADIENT = [ui.marketHeroFrom, ui.marketLightBg] as const;

function ProfileShell({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.profileShell}>
      <LinearGradient
        colors={PROFILE_SHELL_GRADIENT}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={StyleSheet.absoluteFillObject}
        pointerEvents="none"
      />
      {children}
    </View>
  );
}

function avatarInitials(email: string | undefined, displayName: string | null): string {
  const n = displayName?.trim();
  if (n) {
    const parts = n.split(/\s+/);
    const first = parts[0]?.[0] ?? '';
    const second = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : (parts[0]?.[1] ?? '');
    return (first + second).toUpperCase().slice(0, 2) || '?';
  }
  if (email) return email.slice(0, 2).toUpperCase();
  return '?';
}

export default function ProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, configured, signOut, signIn, signUp, signInWithGoogle, signInWithApple } = useAuth();
  const [profileDisplayName, setProfileDisplayName] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [pastOrderCount, setPastOrderCount] = useState<number | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [appleBusy, setAppleBusy] = useState(false);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authFormBusy, setAuthFormBusy] = useState(false);

  const refreshProfile = useCallback(async () => {
    if (!configured || !user) return;
    try {
      const prof = await fetchMyProfile(user.id);
      setProfileDisplayName(prof.display_name);
      setAvatarUrl(prof.avatar_url);
    } catch {
      // ignore
    }
  }, [configured, user]);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  const refreshPastOrderCount = useCallback(async () => {
    if (!configured || !user?.id) {
      setPastOrderCount(null);
      return;
    }
    try {
      const n = await fetchBuyerPastOrdersCount(user.id);
      setPastOrderCount(n);
    } catch {
      setPastOrderCount(null);
    }
  }, [configured, user?.id]);

  useFocusEffect(
    useCallback(() => {
      void refreshPastOrderCount();
    }, [refreshPastOrderCount])
  );

  const initials = useMemo(
    () => avatarInitials(user?.email, profileDisplayName),
    [user?.email, profileDisplayName]
  );

  const displayName = profileDisplayName?.trim() || user?.email?.split('@')[0] || 'You';

  async function handleAvatarPress() {
    if (!user || !configured) {
      Alert.alert('Sign in required', 'Sign in to set a profile photo.');
      return;
    }
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission needed', 'Allow access to your photos to set a profile picture.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (result.canceled || !result.assets?.[0]?.uri) return;
    const uri = result.assets[0].uri;
    try {
      setAvatarUploading(true);
      const base64 = await FileSystem.readAsStringAsync(uri, { encoding: 'base64' });
      const mime = uri.toLowerCase().includes('.png') ? 'image/png' : 'image/jpeg';
      const dataUri = `data:${mime};base64,${base64}`;
      const url = await uploadProfileAvatar(user.id, dataUri);
      setAvatarUrl(`${url}?v=${Date.now()}`);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Failed to upload photo.');
    } finally {
      setAvatarUploading(false);
    }
  }

  function goFamilyHub() {
    void Haptics.selectionAsync();
    router.push('/family');
  }

  async function handleGoogle() {
    setGoogleBusy(true);
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const { error } = await signInWithGoogle();
      if (error) {
        Alert.alert('Google sign-in failed', error.message);
      }
    } finally {
      setGoogleBusy(false);
    }
  }

  async function handleApple() {
    setAppleBusy(true);
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const { error } = await signInWithApple();
      if (error) {
        Alert.alert('Apple sign-in failed', error.message);
      }
    } finally {
      setAppleBusy(false);
    }
  }

  async function onEmailAuthSubmit() {
    setAuthFormBusy(true);
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const { error } =
        authMode === 'signin'
          ? await signIn(authEmail.trim(), authPassword)
          : await signUp(authEmail.trim(), authPassword, authName.trim() || undefined);
      if (error) {
        Alert.alert('Could not continue', error.message);
      }
    } finally {
      setAuthFormBusy(false);
    }
  }

  const scrollBottomPad = tabScrollContentPaddingBottom(insets);
  const socialDisabled = googleBusy || appleBusy || authFormBusy;
  const formDisabled = authFormBusy || googleBusy || appleBusy;

  if (!configured) {
    return (
      <Screen variant="market" safeAreaEdges={[]} bg={PROFILE_PAGE_BG}>
        <ProfileShell>
          <Box flex={1} justifyContent="center" px="$5" paddingTop={Math.max(insets.top, 12)}>
            <ConfigBanner />
          </Box>
        </ProfileShell>
      </Screen>
    );
  }

  if (!user) {
    return (
      <Screen variant="market" safeAreaEdges={[]} bg={PROFILE_PAGE_BG}>
        <ProfileShell>
          <KeyboardAvoidingView
            style={styles.guestKeyboardAvoid}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView
              style={styles.guestScroll}
              contentContainerStyle={[
                styles.guestScrollContent,
                {
                  paddingTop: Math.max(insets.top, 16),
                  paddingBottom: tabScrollContentPaddingBottom(insets),
                },
              ]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}>
            <Text style={styles.guestBrandMark}>Ember</Text>
            <Text style={styles.guestTagline}>
              Turn your passion into a curated business
            </Text>

            <View style={styles.authCard}>
              <VStack space="md">
                <GSText fontSize="$2xl" fontWeight="$bold" color={ui.text}>
                  {authMode === 'signin' ? 'Welcome back' : 'Create account'}
                </GSText>
                {authMode === 'signup' ? (
                  <AppTextInput
                    label="Display name"
                    placeholder="Your name"
                    autoCapitalize="words"
                    value={authName}
                    onChangeText={setAuthName}
                    editable={!formDisabled}
                  />
                ) : null}
                <AppTextInput
                  label="Email"
                  placeholder="you@example.com"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  value={authEmail}
                  onChangeText={setAuthEmail}
                  editable={!formDisabled}
                />
                <AppTextInput
                  label="Password"
                  placeholder="••••••••"
                  secureTextEntry
                  value={authPassword}
                  onChangeText={setAuthPassword}
                  editable={!formDisabled}
                />
                <PrimaryButton
                  onPress={() => void onEmailAuthSubmit()}
                  loading={authFormBusy}
                  isDisabled={formDisabled}
                  borderRadius="$full"
                  size="md"
                  minHeight={52}
                  py="$3.5"
                  px="$6">
                  {authMode === 'signin' ? 'Sign in' : 'Sign up'}
                </PrimaryButton>
                <Pressable
                  onPress={() => setAuthMode((m) => (m === 'signin' ? 'signup' : 'signin'))}
                  disabled={formDisabled}
                  accessibilityRole="button"
                  hitSlop={10}
                  style={({ pressed }) => [styles.authModeLinkWrap, pressed && styles.authModeLinkPressed]}>
                  <Text style={styles.authModeLinkText}>
                    {authMode === 'signin' ? 'Need an account? Sign up' : 'Have an account? Sign in'}
                  </Text>
                </Pressable>
              </VStack>
            </View>

            <VStack space="md" marginTop="$4">
              <Pressable
                style={({ pressed }) => [styles.googleBtn, pressed && styles.googleBtnPressed]}
                onPress={() => void handleGoogle()}
                disabled={socialDisabled}
                accessibilityRole="button"
                accessibilityLabel="Continue with Google">
                {googleBusy ? (
                  <ActivityIndicator size="small" color={p.ink} />
                ) : (
                  <GoogleColorLogo size={22} />
                )}
                <Text style={styles.googleBtnText}>Continue with Google</Text>
              </Pressable>
              <Pressable
                style={({ pressed }) => [styles.appleBtn, pressed && styles.appleBtnPressed]}
                onPress={() => void handleApple()}
                disabled={socialDisabled}
                accessibilityRole="button"
                accessibilityLabel="Continue with Apple">
                {appleBusy ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Ionicons name="logo-apple" size={22} color="#FFFFFF" />
                )}
                <Text style={styles.appleBtnText}>Continue with Apple</Text>
              </Pressable>
            </VStack>
            </ScrollView>
          </KeyboardAvoidingView>
        </ProfileShell>
      </Screen>
    );
  }

  return (
    <Screen variant="market" safeAreaEdges={[]} bg={PROFILE_PAGE_BG}>
      <ProfileShell>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[
          styles.scrollContent,
          { paddingHorizontal: 24, paddingBottom: scrollBottomPad, flexGrow: 1 },
        ]}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior={Platform.OS === 'ios' ? 'never' : undefined}
        showsVerticalScrollIndicator={false}>
        <LinearGradient
          colors={PROFILE_HERO_GRADIENT}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={[styles.heroGradient, { paddingTop: insets.top + 6 }]}>
          <View style={styles.heroBlock}>
            <Text style={styles.heroBrandMark}>Ember</Text>
            <Text style={styles.heroSubtitle}>
              Your hub for saved dishes, meal planning, and order history.
            </Text>
          </View>
        </LinearGradient>

        <View style={styles.bodyBelowHero}>
          <View style={styles.profileIdentityRow}>
            <View style={styles.avatarWrap}>
              <Pressable onPress={() => void handleAvatarPress()} accessibilityRole="button" accessibilityLabel="Profile photo">
                <View style={styles.avatarRing}>
                  {avatarUrl ? (
                    <Image source={{ uri: avatarUrl }} style={styles.avatarImg} contentFit="cover" />
                  ) : (
                    <View style={styles.avatarPlaceholder}>
                      <Text style={styles.avatarInitials}>{initials}</Text>
                    </View>
                  )}
                  {avatarUploading ? (
                    <View style={styles.avatarLoading}>
                      <ActivityIndicator color="#fff" />
                    </View>
                  ) : null}
                </View>
              </Pressable>
              <View style={styles.editBadge} pointerEvents="none">
                <Ionicons name="pencil" size={12} color="#FFFFFF" />
              </View>
            </View>
            <View style={styles.profileTitleBlock}>
              <Text style={styles.profileName} numberOfLines={2}>
                {displayName}
              </Text>
              {user?.email ? (
                <Text style={styles.profileEmail} numberOfLines={1}>
                  {user.email}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={styles.activitySection}>
            <Text style={styles.activityHeading}>Shortcuts</Text>
            <View style={styles.activityCard}>
              <ActivityRow
                iconBg="rgba(242, 107, 56, 0.1)"
                iconColor={p.orange}
                icon="calendar-outline"
                title="Meal Planner"
                subtitle="Family hub, menus, and who's at the table"
                onPress={goFamilyHub}
              />
              <ActivityRow
                iconBg="rgba(242, 107, 56, 0.1)"
                iconColor={p.orange}
                icon="receipt-outline"
                title="Order History"
                subtitle={
                  pastOrderCount === null
                    ? 'Past purchases'
                    : pastOrderCount === 0
                      ? 'No past orders yet'
                      : `${pastOrderCount} past order${pastOrderCount === 1 ? '' : 's'}`
                }
                onPress={() => {
                  void Haptics.selectionAsync();
                  router.push('/order-history');
                }}
              />
              <ActivityRow
                iconBg={p.iconSavedBg}
                iconColor={p.iconSaved}
                icon="heart-outline"
                title="Saved listings"
                subtitle="Dishes you saved from the marketplace"
                onPress={() => {
                  void Haptics.selectionAsync();
                  router.push('/saved-listings');
                }}
              />
              <View style={styles.activityDivider} />
              <Pressable
                style={styles.signOutRow}
                onPress={() => {
                  void signOut();
                  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                }}
                accessibilityRole="button"
                accessibilityLabel="Sign out">
                <View style={[styles.activityIconWrap, { backgroundColor: 'rgba(220, 38, 38, 0.1)' }]}>
                  <Ionicons name="log-out-outline" size={18} color={p.danger} />
                </View>
                <Text style={styles.signOutText}>Sign Out</Text>
                <Ionicons name="chevron-forward" size={14} color={p.chevron} style={styles.rowChevron} />
              </Pressable>
            </View>
          </View>
        </View>
      </ScrollView>
      </ProfileShell>
    </Screen>
  );
}

function ActivityRow({
  iconBg,
  iconColor,
  icon,
  title,
  subtitle,
  onPress,
}: {
  iconBg: string;
  iconColor: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.activityRow} onPress={onPress} accessibilityRole="button">
      <View style={[styles.activityIconWrap, { backgroundColor: iconBg }]}>
        <Ionicons name={icon} size={20} color={iconColor} />
      </View>
      <View style={styles.activityTextCol}>
        <Text style={styles.activityTitle}>{title}</Text>
        <Text style={styles.activitySubtitle}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={14} color={p.chevron} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  profileShell: {
    flex: 1,
  },
  scroll: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  scrollContent: {
    maxWidth: 672,
    width: '100%',
    alignSelf: 'center',
  },
  bodyBelowHero: {
    backgroundColor: ui.marketLightBg,
    marginHorizontal: -24,
    paddingHorizontal: 24,
    paddingTop: 32,
    gap: 32,
    flexGrow: 1,
  },
  heroGradient: {
    marginHorizontal: -24,
    paddingHorizontal: 24,
    paddingBottom: 20,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  heroBlock: { gap: 10, width: '100%', marginTop: 4 },
  heroBrandMark: {
    fontSize: 36,
    lineHeight: 40,
    fontWeight: '800',
    letterSpacing: -1,
    color: p.orange,
  },
  heroSubtitle: {
    fontSize: 16,
    lineHeight: 26,
    fontWeight: '400',
    color: p.body,
    maxWidth: 512,
    opacity: 0.95,
  },
  guestBrandMark: {
    fontSize: 42,
    lineHeight: 46,
    fontWeight: '800',
    letterSpacing: -1.2,
    color: p.orange,
  },
  guestTagline: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '400',
    color: p.body,
    marginTop: 12,
    marginBottom: 8,
    maxWidth: 360,
  },
  profileIdentityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
    width: '100%',
  },
  avatarWrap: {
    width: 96,
    height: 96,
    position: 'relative',
  },
  avatarRing: {
    width: 96,
    height: 96,
    borderRadius: 48,
    borderWidth: 4,
    borderColor: p.sand,
    backgroundColor: 'rgba(255,255,255,0.02)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 4,
    overflow: 'hidden',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
    borderRadius: 44,
  },
  avatarPlaceholder: {
    flex: 1,
    borderRadius: 44,
    backgroundColor: p.sand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitials: {
    fontSize: 28,
    fontWeight: '700',
    color: p.body,
  },
  avatarLoading: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editBadge: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 27,
    height: 27,
    borderRadius: 14,
    backgroundColor: p.editBadge,
    borderWidth: 2,
    borderColor: p.sandDark,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  profileTitleBlock: {
    flex: 1,
    minWidth: 0,
    gap: 6,
    justifyContent: 'center',
  },
  profileName: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    color: p.ink,
  },
  profileEmail: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: p.body,
    opacity: 0.85,
  },
  activitySection: {
    gap: 16,
    width: '100%',
  },
  activityHeading: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    color: p.body,
    opacity: 0.85,
    paddingHorizontal: 4,
  },
  activityCard: {
    backgroundColor: p.activityBg,
    borderWidth: 1,
    borderColor: p.activityBorder,
    borderRadius: 20,
    padding: 8,
    gap: 0,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 10,
      },
      android: { elevation: 2 },
      default: {},
    }),
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 16,
    borderRadius: 16,
  },
  activityIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activityTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  activityTitle: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: p.ink,
  },
  activitySubtitle: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: p.body,
  },
  activityDivider: {
    height: 1,
    backgroundColor: p.divider,
    marginHorizontal: 8,
    marginVertical: 4,
  },
  signOutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 20,
    gap: 16,
    borderRadius: 16,
  },
  signOutText: {
    flex: 1,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: p.danger,
  },
  rowChevron: {
    marginLeft: 'auto',
  },
  guestKeyboardAvoid: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  guestScroll: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  guestScrollContent: {
    paddingHorizontal: 24,
  },
  authCard: {
    backgroundColor: ui.surface,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: ui.border,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.06,
        shadowRadius: 4,
      },
      android: { elevation: 2 },
      default: {},
    }),
  },
  authModeLinkWrap: {
    alignSelf: 'center',
    paddingVertical: 6,
    marginTop: 2,
  },
  authModeLinkPressed: {
    opacity: 0.65,
  },
  authModeLinkText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    color: ui.accent,
    textAlign: 'center',
  },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 9999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: p.sand,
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
  googleBtnPressed: {
    opacity: 0.92,
  },
  googleBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: p.ink,
  },
  appleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 9999,
    backgroundColor: '#000000',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.12,
        shadowRadius: 2,
      },
      android: { elevation: 2 },
      default: {},
    }),
  },
  appleBtnPressed: {
    opacity: 0.88,
  },
  appleBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
});
