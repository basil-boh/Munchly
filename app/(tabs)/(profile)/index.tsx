import { Ionicons } from '@expo/vector-icons';
import { Box, Text as GSText, VStack } from '@gluestack-ui/themed';
import * as FileSystem from 'expo-file-system/legacy';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import * as Notifications from 'expo-notifications';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    Modal,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConfigBanner } from '@/components/ConfigBanner';
import { GoogleColorLogo } from '@/components/icons/GoogleColorLogo';
import { AppTextInput, PrimaryButton, Screen } from '@/components/ui';
import { ui } from '@/components/ui/theme';
import { tabScrollContentPaddingBottom } from '@/constants/Navigation';
import { useAuth } from '@/contexts/AuthContext';
import {
    fetchBuyerPastOrdersCount,
    fetchMyProfile,
    normalizeUsername,
    updateMyDisplayName,
    updateMyUsername,
    uploadProfileAvatar,
    usernameFormatError,
} from '@/lib/api';
import { openLegalDocument } from '@/lib/openLegalDocument';
import { toast } from '@/lib/toast';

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
  /** Avatar photo edit badge — Munchly orange (matches `ui.accent` / brand) */
  editBadge: ui.accent,
  orange: '#F26B38',
  /** Activity card — white / neutral border (matches marketplace surfaces) */
  activityBg: ui.marketLightBg,
  activityBorder: ui.border,
  divider: ui.border,
  chevron: '#94A3B8',
  danger: '#DC2626',
  /** Same as `seller-dashboard` `ACCENT` — deep red for inline field edit icons */
  sellerFieldEdit: '#C62828',
  iconSaved: '#2563EB',
} as const;

/** Same hero band as marketplace header (`marketplace/index.tsx`). */
const PROFILE_HERO_GRADIENT = [ui.marketHeroFrom, ui.marketHeroTo] as const;
/** Screen + scroll — same surface as shortcuts / activity card (`marketLightBg`). */
const PROFILE_PAGE_BG = ui.marketLightBg;
/** Full-bleed behind scroll: cream at top → solid white for lower half (tab bar / home indicator strip). */
const PROFILE_SHELL_GRADIENT = [ui.marketHeroFrom, ui.marketLightBg, ui.marketLightBg] as const;

function ProfileShell({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.profileShell}>
      <LinearGradient
        colors={PROFILE_SHELL_GRADIENT}
        locations={[0, 0.38, 1]}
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
  const { user, configured, signOut, signIn, signUp, signInWithGoogle, signInWithApple, deleteAccount } = useAuth();
  const [profileDisplayName, setProfileDisplayName] = useState<string | null>(null);
  const [profileUsername, setProfileUsername] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [draftDisplayName, setDraftDisplayName] = useState('');
  const [draftUsername, setDraftUsername] = useState('');
  const [profileFieldError, setProfileFieldError] = useState<string | null>(null);
  const [savingProfileField, setSavingProfileField] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [pastOrderCount, setPastOrderCount] = useState<number | null>(null);
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [appleBusy, setAppleBusy] = useState(false);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authFormBusy, setAuthFormBusy] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const refreshProfile = useCallback(async () => {
    if (!configured || !user) return;
    try {
      const prof = await fetchMyProfile(user.id);
      setProfileDisplayName(prof.display_name);
      setProfileUsername(prof.username);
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

  const emailLine = user?.email?.trim() || '—';

  function openProfileEdit() {
    void Haptics.selectionAsync();
    setProfileFieldError(null);
    setDraftDisplayName(profileDisplayName?.trim() ?? '');
    setDraftUsername(profileUsername?.trim() ?? '');
    setEditProfileOpen(true);
  }

  function dismissProfileEdit() {
    if (savingProfileField) return;
    setEditProfileOpen(false);
    setProfileFieldError(null);
  }

  /** Save both name + username together; only call APIs that actually changed. */
  async function saveProfileEdit() {
    if (!user || !configured) return;
    const nameChanged = (draftDisplayName ?? '').trim() !== (profileDisplayName ?? '').trim();
    const normalizedNew = normalizeUsername(draftUsername);
    const normalizedCurr = normalizeUsername(profileUsername ?? '');
    const usernameChanged = normalizedNew !== normalizedCurr;
    if (usernameChanged) {
      const fmt = usernameFormatError(normalizedNew);
      if (fmt) {
        setProfileFieldError(fmt);
        return;
      }
    }
    if (!nameChanged && !usernameChanged) {
      setEditProfileOpen(false);
      return;
    }
    setSavingProfileField(true);
    setProfileFieldError(null);
    try {
      if (nameChanged) await updateMyDisplayName(user.id, draftDisplayName);
      if (usernameChanged) await updateMyUsername(user.id, draftUsername);
      await refreshProfile();
      setEditProfileOpen(false);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      setProfileFieldError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setSavingProfileField(false);
    }
  }

  async function handleAvatarPress() {
    if (!user || !configured) {
      toast.info({ title: 'Sign in required', message: 'Sign in to set a profile photo.' });
      return;
    }
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      toast.error({ title: 'Permission needed', message: 'Allow access to your photos to set a profile picture.' });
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
      toast.error({ title: 'Could not upload photo', message: e instanceof Error ? e.message : 'Try again.' });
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
        toast.error({ title: 'Google sign-in failed', message: error.message });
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
        toast.error({ title: 'Apple sign-in failed', message: error.message });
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
        toast.error({ title: 'Could not continue', message: error.message });
      }
    } finally {
      setAuthFormBusy(false);
    }
  }

  async function performAccountDeletion() {
    if (deleteBusy) return;
    setDeleteBusy(true);
    try {
      const { error } = await deleteAccount();
      if (error) {
        toast.error({ title: 'Could not delete account', message: error.message });
        return;
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } finally {
      setDeleteBusy(false);
    }
  }

  function confirmDeleteAccount() {
    if (deleteBusy) return;
    Alert.alert(
      'Delete account?',
      'This permanently removes your profile, listings, and storefront. Your order history is preserved for bookkeeping. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            Alert.alert(
              'Are you sure?',
              'This is your last chance. Deleting your account is permanent.',
              [
                { text: 'Cancel', style: 'cancel' },
                {
                  text: 'Delete account',
                  style: 'destructive',
                  onPress: () => void performAccountDeletion(),
                },
              ]
            );
          },
        },
      ]
    );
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
            <Text style={styles.guestBrandMark}>Munchly</Text>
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
          style={[styles.heroGradient, { paddingTop: insets.top + 12 }]}>
          <Text style={styles.heroKicker}>YOUR PROFILE</Text>
        </LinearGradient>

        <View style={styles.bodyBelowHero}>
          {/* === Identity card === */}
          <View style={styles.identityCard}>
            <Pressable
              onPress={() => void handleAvatarPress()}
              accessibilityRole="button"
              accessibilityLabel="Update profile photo"
              hitSlop={6}
              style={styles.identityAvatarWrap}>
              <View style={styles.identityAvatarRing}>
                {avatarUrl ? (
                  <Image source={{ uri: avatarUrl }} style={styles.identityAvatarImg} contentFit="cover" />
                ) : (
                  <View style={styles.identityAvatarPlaceholder}>
                    <Text style={styles.identityAvatarInitials}>{initials}</Text>
                  </View>
                )}
                {avatarUploading ? (
                  <View style={styles.avatarLoading}>
                    <ActivityIndicator color="#fff" />
                  </View>
                ) : null}
              </View>
              <View style={styles.identityCameraBadge} pointerEvents="none">
                <Ionicons name="camera" size={12} color="#FFFFFF" />
              </View>
            </Pressable>

            <View style={styles.identityTextCol}>
              <Text style={styles.identityName} numberOfLines={1}>
                {profileDisplayName?.trim() || 'Add your name'}
              </Text>
              <Text style={styles.identityHandle} numberOfLines={1}>
                {profileUsername?.trim() ? `@${profileUsername.trim()}` : 'No username yet'}
              </Text>
              <Text style={styles.identityEmail} numberOfLines={1}>
                {emailLine}
              </Text>
            </View>

            <Pressable
              onPress={openProfileEdit}
              accessibilityRole="button"
              accessibilityLabel="Edit profile"
              hitSlop={6}
              style={({ pressed }) => [styles.editPill, pressed && { opacity: 0.85 }]}>
              <Ionicons name="create-outline" size={14} color={p.orange} />
              <Text style={styles.editPillText}>Edit</Text>
            </Pressable>
          </View>

          {/* === Activity === */}
          <View style={styles.group}>
            <Text style={styles.groupKicker}>YOUR ACTIVITY</Text>
            <View style={styles.groupCard}>
              <NavRow
                icon="receipt-outline"
                iconColor={p.orange}
                title="Order history"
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
              <View style={styles.groupRowDivider} />
              <NavRow
                icon="heart-outline"
                iconColor={p.iconSaved}
                title="Saved listings"
                subtitle="Dishes you bookmarked from the marketplace"
                onPress={() => {
                  void Haptics.selectionAsync();
                  router.push('/saved-listings');
                }}
              />
              <View style={styles.groupRowDivider} />
              <NavRow
                icon="calendar-outline"
                iconColor={p.orange}
                title="Meal planner"
                subtitle="Family hub, menus, and who's at the table"
                onPress={goFamilyHub}
              />
            </View>
          </View>

          {/* === Help === */}
          <View style={styles.group}>
            <Text style={styles.groupKicker}>HELP & LEGAL</Text>
            <View style={styles.groupCard}>
              <NavRow
                icon="help-circle-outline"
                iconColor={p.orange}
                title="Help & support"
                subtitle="FAQs, send feedback, or email us"
                onPress={() => {
                  void Haptics.selectionAsync();
                  router.push('/support');
                }}
              />
              <View style={styles.groupRowDivider} />
              <NavRow
                icon="document-text-outline"
                iconColor={p.body}
                title="Legal & policies"
                subtitle="Terms, privacy, refunds, and more"
                onPress={() => {
                  void Haptics.selectionAsync();
                  void openLegalDocument('index');
                }}
              />
            </View>
          </View>

          {/* === Account / destructive === */}
          <View style={styles.group}>
            <Text style={styles.groupKicker}>ACCOUNT</Text>
            <View style={styles.groupCardMuted}>
              <Pressable
                style={({ pressed }) => [styles.destructiveRow, pressed && { opacity: 0.7 }]}
                onPress={() => {
                  void signOut();
                  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                }}
                accessibilityRole="button"
                accessibilityLabel="Sign out">
                <Ionicons name="log-out-outline" size={18} color={p.body} />
                <Text style={styles.destructiveTextMuted}>Sign out</Text>
              </Pressable>
              <View style={styles.groupRowDivider} />
              <Pressable
                style={({ pressed }) => [styles.destructiveRow, pressed && { opacity: 0.7 }]}
                onPress={confirmDeleteAccount}
                disabled={deleteBusy}
                accessibilityRole="button"
                accessibilityLabel="Delete account">
                {deleteBusy ? (
                  <ActivityIndicator size="small" color={p.danger} />
                ) : (
                  <Ionicons name="trash-outline" size={18} color={p.danger} />
                )}
                <Text style={styles.destructiveText}>
                  {deleteBusy ? 'Deleting…' : 'Delete account'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </ScrollView>
      </ProfileShell>

      {/* === Edit profile modal === */}
      <Modal
        visible={editProfileOpen}
        transparent
        animationType="fade"
        onRequestClose={dismissProfileEdit}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.editModalRoot}>
          <Pressable
            style={StyleSheet.absoluteFillObject}
            onPress={dismissProfileEdit}
            accessibilityLabel="Dismiss"
          />
          <View style={styles.editModalCard}>
            <View style={styles.editModalHeader}>
              <Text style={styles.editModalTitle}>Edit profile</Text>
              <Pressable
                onPress={dismissProfileEdit}
                hitSlop={10}
                disabled={savingProfileField}
                accessibilityRole="button"
                accessibilityLabel="Close"
                style={({ pressed }) => [styles.editModalClose, pressed && { opacity: 0.6 }]}>
                <Ionicons name="close" size={20} color={p.body} />
              </Pressable>
            </View>

            <View style={styles.editFieldBlock}>
              <Text style={styles.editFieldLabel}>Display name</Text>
              <TextInput
                value={draftDisplayName}
                onChangeText={setDraftDisplayName}
                placeholder="Your name"
                placeholderTextColor={`${p.body}99`}
                style={styles.editFieldInput}
                editable={!savingProfileField}
                autoCapitalize="words"
                autoCorrect
              />
              <Text style={styles.editFieldHint}>Shown to sellers and in the app.</Text>
            </View>

            <View style={styles.editFieldBlock}>
              <Text style={styles.editFieldLabel}>Username</Text>
              <View style={styles.editUsernameInputRow}>
                <Text style={styles.editUsernameAt}>@</Text>
                <TextInput
                  value={draftUsername}
                  onChangeText={(t) => {
                    setDraftUsername(t);
                    setProfileFieldError(null);
                  }}
                  placeholder="your_handle"
                  placeholderTextColor={`${p.body}99`}
                  style={[styles.editFieldInput, styles.editUsernameInput]}
                  editable={!savingProfileField}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="off"
                />
              </View>
              <Text style={styles.editFieldHint}>
                3–30 characters: lowercase letters, numbers, underscores. Leave empty to remove.
              </Text>
              {profileFieldError ? (
                <Text style={styles.editFieldError}>{profileFieldError}</Text>
              ) : null}
            </View>

            <View style={styles.editModalActions}>
              <Pressable
                onPress={dismissProfileEdit}
                disabled={savingProfileField}
                style={({ pressed }) => [styles.editBtnSecondary, pressed && { opacity: 0.8 }]}>
                <Text style={styles.editBtnSecondaryText}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void saveProfileEdit()}
                disabled={savingProfileField}
                style={({ pressed }) => [styles.editBtnPrimary, pressed && { opacity: 0.9 }]}>
                {savingProfileField ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.editBtnPrimaryText}>Save changes</Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

function NavRow({
  iconColor,
  icon,
  title,
  subtitle,
  onPress,
}: {
  iconColor: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.navRow, pressed && { opacity: 0.6 }]}
      onPress={onPress}
      accessibilityRole="button">
      <View style={styles.navRowIcon}>
        <Ionicons name={icon} size={20} color={iconColor} />
      </View>
      <View style={styles.navRowTextCol}>
        <Text style={styles.navRowTitle}>{title}</Text>
        <Text style={styles.navRowSubtitle}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={p.chevron} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  profileShell: {
    flex: 1,
    backgroundColor: ui.marketLightBg,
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
    paddingTop: 22,
    gap: 26,
    flexGrow: 1,
  },
  heroGradient: {
    marginHorizontal: -24,
    paddingHorizontal: 24,
    paddingBottom: 14,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  heroKicker: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.4,
    color: p.body,
    opacity: 0.7,
    textTransform: 'uppercase',
  },
  /* === Identity card === */
  identityCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: p.activityBorder,
    borderRadius: 18,
    paddingVertical: 16,
    paddingHorizontal: 16,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
      },
      android: { elevation: 2 },
      default: {},
    }),
  },
  identityAvatarWrap: {
    width: 60,
    height: 60,
    position: 'relative',
  },
  identityAvatarRing: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: p.sand,
    overflow: 'hidden',
  },
  identityAvatarImg: {
    width: '100%',
    height: '100%',
  },
  identityAvatarPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityAvatarInitials: {
    fontSize: 20,
    fontWeight: '800',
    color: p.body,
    letterSpacing: 0.5,
  },
  identityCameraBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: p.editBadge,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  identityTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  identityName: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '800',
    color: p.ink,
    letterSpacing: -0.2,
  },
  identityHandle: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    color: p.orange,
  },
  identityEmail: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: p.body,
    opacity: 0.85,
  },
  editPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(242, 107, 56, 0.35)',
    backgroundColor: 'rgba(242, 107, 56, 0.08)',
  },
  editPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: p.orange,
  },
  /* === Sectioned groups === */
  group: {
    width: '100%',
    gap: 8,
  },
  groupKicker: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: p.body,
    opacity: 0.75,
    paddingHorizontal: 4,
  },
  groupCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: p.activityBorder,
    borderRadius: 16,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.05,
        shadowRadius: 6,
      },
      android: { elevation: 1 },
      default: {},
    }),
  },
  groupCardMuted: {
    backgroundColor: ui.surface,
    borderWidth: 1,
    borderColor: p.activityBorder,
    borderRadius: 16,
    overflow: 'hidden',
  },
  groupRowDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: p.divider,
    marginLeft: 56,
  },
  /* === Nav rows (replacement for ActivityRow) === */
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 14,
  },
  navRowIcon: {
    width: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navRowTextCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  navRowTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    color: p.ink,
    letterSpacing: -0.1,
  },
  navRowSubtitle: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: p.body,
    opacity: 0.85,
  },
  /* === Destructive rows === */
  destructiveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
    gap: 14,
  },
  destructiveTextMuted: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: p.body,
  },
  destructiveText: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: p.danger,
  },
  /* === Edit profile modal === */
  editModalRoot: {
    flex: 1,
    backgroundColor: 'rgba(15, 12, 11, 0.5)',
    justifyContent: 'flex-end',
  },
  editModalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 28,
    gap: 18,
  },
  editModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  editModalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: p.ink,
    letterSpacing: -0.2,
  },
  editModalClose: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(15, 23, 42, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editFieldBlock: {
    gap: 6,
  },
  editFieldLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    color: p.body,
    textTransform: 'uppercase',
    opacity: 0.8,
  },
  editFieldInput: {
    borderWidth: 1,
    borderColor: p.sand,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontSize: 16,
    lineHeight: 22,
    color: p.ink,
    backgroundColor: p.sandDark,
  },
  editFieldHint: {
    fontSize: 12,
    lineHeight: 17,
    color: p.body,
    opacity: 0.75,
  },
  editFieldError: {
    fontSize: 12,
    lineHeight: 17,
    color: p.danger,
    fontWeight: '700',
  },
  editUsernameInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  editUsernameAt: {
    fontSize: 18,
    fontWeight: '700',
    color: p.body,
    marginRight: 4,
  },
  editUsernameInput: {
    flex: 1,
    minWidth: 0,
  },
  editModalActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 4,
  },
  editBtnSecondary: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: p.activityBorder,
    backgroundColor: '#FFFFFF',
  },
  editBtnSecondaryText: {
    fontSize: 14,
    fontWeight: '700',
    color: p.body,
  },
  editBtnPrimary: {
    minWidth: 130,
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: p.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editBtnPrimaryText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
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
  avatarLoading: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.35)',
    alignItems: 'center',
    justifyContent: 'center',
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
