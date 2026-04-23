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
  const [editingField, setEditingField] = useState<null | 'displayName' | 'username'>(null);
  const [draftDisplayName, setDraftDisplayName] = useState('');
  const [draftUsername, setDraftUsername] = useState('');
  const [profileFieldError, setProfileFieldError] = useState<string | null>(null);
  const [savingProfileField, setSavingProfileField] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [pastOrderCount, setPastOrderCount] = useState<number | null>(null);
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

  function beginEditDisplayName() {
    void Haptics.selectionAsync();
    setProfileFieldError(null);
    setDraftDisplayName(profileDisplayName?.trim() ?? '');
    setEditingField('displayName');
  }

  function beginEditUsername() {
    void Haptics.selectionAsync();
    setProfileFieldError(null);
    setDraftUsername(profileUsername?.trim() ?? '');
    setEditingField('username');
  }

  function cancelProfileEdit() {
    setEditingField(null);
    setProfileFieldError(null);
  }

  async function saveDisplayNameEdit() {
    if (!user || !configured) return;
    setSavingProfileField(true);
    setProfileFieldError(null);
    try {
      await updateMyDisplayName(user.id, draftDisplayName);
      await refreshProfile();
      setEditingField(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSavingProfileField(false);
    }
  }

  async function saveUsernameEdit() {
    if (!user || !configured) return;
    const normalized = normalizeUsername(draftUsername);
    const fmt = usernameFormatError(normalized);
    if (fmt) {
      setProfileFieldError(fmt);
      return;
    }
    setSavingProfileField(true);
    setProfileFieldError(null);
    try {
      await updateMyUsername(user.id, draftUsername);
      await refreshProfile();
      setEditingField(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSavingProfileField(false);
    }
  }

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

  async function performAccountDeletion() {
    if (deleteBusy) return;
    setDeleteBusy(true);
    try {
      const { error } = await deleteAccount();
      if (error) {
        Alert.alert('Could not delete account', error.message);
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
          style={[styles.heroGradient, { paddingTop: insets.top + 6 }]}>
          <View style={styles.heroBlock}>
            <Text style={styles.heroBrandMark}>Munchly</Text>
            <Text style={styles.heroSubtitle}>
              Your hub for saved dishes, meal planning, and order history.
            </Text>
          </View>
        </LinearGradient>

        <View style={styles.bodyBelowHero}>
          <View style={styles.profileAccountSection}>
            <View style={styles.profileAvatarSection}>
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
              <Text style={styles.profilePhotoHint}>Tap to update photo</Text>
            </View>

            <View style={styles.profileFieldsCard}>
              <View style={styles.profileCardHead}>
                <Text style={styles.profileCardHeadTitle}>Account</Text>
                <Text style={styles.profileCardHeadSubtitle}>Name, username, and email</Text>
              </View>

              <View style={styles.profileFieldRow}>
                <View style={styles.profileFieldIconPlain}>
                  <Ionicons name="person-outline" size={20} color={p.orange} />
                </View>
                <View style={styles.profileFieldMain}>
                  <View style={styles.profileFieldHeaderRow}>
                    <Text style={styles.profileFieldLabelTop}>Display name</Text>
                    {editingField !== 'displayName' ? (
                      <Pressable
                        onPress={beginEditDisplayName}
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel="Edit display name"
                        style={({ pressed }) => [styles.profileEditIconPlain, pressed && { opacity: 0.7 }]}>
                        <Ionicons name="create-outline" size={18} color={p.sellerFieldEdit} />
                      </Pressable>
                    ) : null}
                  </View>
                  {editingField === 'displayName' ? (
                    <View style={styles.profileEditBlock}>
                      <TextInput
                        value={draftDisplayName}
                        onChangeText={setDraftDisplayName}
                        placeholder="Your name"
                        placeholderTextColor={`${p.body}99`}
                        style={styles.profileInput}
                        editable={!savingProfileField}
                        autoCapitalize="words"
                        autoCorrect
                      />
                      <Text style={styles.profileFieldHint}>Shown to sellers and in the app.</Text>
                      <View style={styles.profileEditActions}>
                        <Pressable
                          onPress={cancelProfileEdit}
                          disabled={savingProfileField}
                          style={({ pressed }) => [styles.profileEditBtnSecondary, pressed && { opacity: 0.8 }]}>
                          <Text style={styles.profileEditBtnSecondaryText}>Cancel</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => void saveDisplayNameEdit()}
                          disabled={savingProfileField}
                          style={({ pressed }) => [styles.profileEditBtnPrimary, pressed && { opacity: 0.9 }]}>
                          {savingProfileField ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                          ) : (
                            <Text style={styles.profileEditBtnPrimaryText}>Save</Text>
                          )}
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <Text style={styles.profileFieldValueLarge} numberOfLines={2}>
                      {profileDisplayName?.trim() || 'Not set'}
                    </Text>
                  )}
                </View>
              </View>

              <View style={styles.profileFieldDividerFull} />

              <View style={styles.profileFieldRow}>
                <View style={styles.profileFieldIconPlain}>
                  <Ionicons name="at-outline" size={22} color={p.orange} />
                </View>
                <View style={styles.profileFieldMain}>
                  <View style={styles.profileFieldHeaderRow}>
                    <Text style={styles.profileFieldLabelTop}>Username</Text>
                    {editingField !== 'username' ? (
                      <Pressable
                        onPress={beginEditUsername}
                        hitSlop={10}
                        accessibilityRole="button"
                        accessibilityLabel="Edit username"
                        style={({ pressed }) => [styles.profileEditIconPlain, pressed && { opacity: 0.7 }]}>
                        <Ionicons name="create-outline" size={18} color={p.sellerFieldEdit} />
                      </Pressable>
                    ) : null}
                  </View>
                  {editingField === 'username' ? (
                    <View style={styles.profileEditBlock}>
                      <View style={styles.profileUsernameInputRow}>
                        <Text style={styles.profileUsernameAt}>@</Text>
                        <TextInput
                          value={draftUsername}
                          onChangeText={(t) => {
                            setDraftUsername(t);
                            setProfileFieldError(null);
                          }}
                          placeholder="your_handle"
                          placeholderTextColor={`${p.body}99`}
                          style={[styles.profileInput, styles.profileUsernameInput]}
                          editable={!savingProfileField}
                          autoCapitalize="none"
                          autoCorrect={false}
                          autoComplete="off"
                        />
                      </View>
                      <Text style={styles.profileFieldHint}>
                        3–30 characters: lowercase letters, numbers, underscores. Leave empty to remove.
                      </Text>
                      {profileFieldError ? <Text style={styles.profileFieldErrorText}>{profileFieldError}</Text> : null}
                      <View style={styles.profileEditActions}>
                        <Pressable
                          onPress={cancelProfileEdit}
                          disabled={savingProfileField}
                          style={({ pressed }) => [styles.profileEditBtnSecondary, pressed && { opacity: 0.8 }]}>
                          <Text style={styles.profileEditBtnSecondaryText}>Cancel</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => void saveUsernameEdit()}
                          disabled={savingProfileField}
                          style={({ pressed }) => [styles.profileEditBtnPrimary, pressed && { opacity: 0.9 }]}>
                          {savingProfileField ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                          ) : (
                            <Text style={styles.profileEditBtnPrimaryText}>Save</Text>
                          )}
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <Text style={styles.profileFieldValueLarge} numberOfLines={1}>
                      {profileUsername?.trim() ? `@${profileUsername.trim()}` : 'Not set'}
                    </Text>
                  )}
                </View>
              </View>

              <View style={styles.profileFieldDividerFull} />

              <View style={[styles.profileFieldRow, styles.profileFieldRowLast]}>
                <View style={styles.profileFieldIconPlain}>
                  <Ionicons name="mail-outline" size={20} color={p.body} />
                </View>
                <View style={styles.profileFieldMain}>
                  <View style={styles.profileFieldHeaderRow}>
                    <Text style={styles.profileFieldLabelTop}>Email</Text>
                    <View style={styles.profileLockedPill}>
                      <Ionicons name="lock-closed-outline" size={12} color={p.body} />
                      <Text style={styles.profileLockedPillText}>Read only</Text>
                    </View>
                  </View>
                  <Text style={styles.profileFieldValueLarge} numberOfLines={2}>
                    {emailLine}
                  </Text>
                  <Text style={styles.profileFieldHint}>From your sign-in provider.</Text>
                </View>
              </View>
            </View>
          </View>

          <View style={styles.profileLinksSection}>
            <ActivityRow
              iconColor={p.orange}
              icon="calendar-outline"
              title="Meal Planner"
              subtitle="Family hub, menus, and who's at the table"
              onPress={goFamilyHub}
            />
            <ActivityRow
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
              iconColor={p.iconSaved}
              icon="heart-outline"
              title="Saved listings"
              subtitle="Dishes you saved from the marketplace"
              onPress={() => {
                void Haptics.selectionAsync();
                router.push('/saved-listings');
              }}
            />
            <ActivityRow
              iconColor={p.body}
              icon="document-text-outline"
              title="Legal & policies"
              subtitle="Terms, privacy, refunds, and more"
              onPress={() => {
                void Haptics.selectionAsync();
                void openLegalDocument('index');
              }}
            />
            <Pressable
              style={styles.signOutRow}
              onPress={() => {
                void signOut();
                void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              }}
              accessibilityRole="button"
              accessibilityLabel="Sign out">
              <View style={styles.activityIconPlain}>
                <Ionicons name="log-out-outline" size={18} color={p.danger} />
              </View>
              <Text style={styles.signOutText}>Sign Out</Text>
              <Ionicons name="chevron-forward" size={14} color={p.chevron} style={styles.rowChevron} />
            </Pressable>

            <Pressable
              style={styles.signOutRow}
              onPress={confirmDeleteAccount}
              disabled={deleteBusy}
              accessibilityRole="button"
              accessibilityLabel="Delete account">
              <View style={styles.activityIconPlain}>
                {deleteBusy ? (
                  <ActivityIndicator size="small" color={p.danger} />
                ) : (
                  <Ionicons name="trash-outline" size={18} color={p.danger} />
                )}
              </View>
              <Text style={styles.signOutText}>
                {deleteBusy ? 'Deleting...' : 'Delete Account'}
              </Text>
              <Ionicons name="chevron-forward" size={14} color={p.chevron} style={styles.rowChevron} />
            </Pressable>
          </View>
        </View>
      </ScrollView>
      </ProfileShell>
    </Screen>
  );
}

function ActivityRow({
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
    <Pressable style={styles.activityRow} onPress={onPress} accessibilityRole="button">
      <View style={styles.activityIconPlain}>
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
  profileAccountSection: {
    width: '100%',
    gap: 20,
  },
  profileAvatarSection: {
    alignItems: 'center',
    width: '100%',
  },
  profilePhotoHint: {
    fontSize: 12,
    fontWeight: '500',
    color: p.body,
    opacity: 0.65,
    marginTop: 10,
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
  profileFieldsCard: {
    width: '100%',
    backgroundColor: p.activityBg,
    borderWidth: 1,
    borderColor: p.activityBorder,
    borderRadius: 20,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 3 },
        shadowOpacity: 0.07,
        shadowRadius: 12,
      },
      android: { elevation: 3 },
      default: {},
    }),
  },
  profileCardHead: {
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: p.divider,
  },
  profileCardHeadTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '800',
    letterSpacing: -0.3,
    color: p.ink,
  },
  profileCardHeadSubtitle: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: p.body,
    opacity: 0.8,
    marginTop: 4,
  },
  profileFieldRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  profileFieldRowLast: {
    paddingBottom: 18,
  },
  /** Leading field icons — no tinted badge (align with 42px column / dividers) */
  profileFieldIconPlain: {
    width: 42,
    alignItems: 'center',
    justifyContent: 'flex-start',
    marginTop: 2,
    paddingTop: 2,
  },
  profileFieldMain: {
    flex: 1,
    minWidth: 0,
  },
  profileFieldDividerFull: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: p.divider,
    marginLeft: 72,
  },
  profileFieldHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  /** Display name / username edit — icon only (no tinted badge); matches seller dashboard red */
  profileEditIconPlain: {
    padding: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileLockedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: 'rgba(15, 23, 42, 0.05)',
  },
  profileLockedPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: p.body,
    opacity: 0.65,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  profileFieldLabelTop: {
    fontSize: 11,
    fontWeight: '700',
    color: p.body,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    opacity: 0.75,
  },
  profileFieldValueLarge: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
    color: p.ink,
  },
  profileFieldHint: {
    fontSize: 12,
    lineHeight: 17,
    color: p.body,
    opacity: 0.75,
    marginTop: 8,
  },
  profileFieldErrorText: {
    fontSize: 12,
    lineHeight: 17,
    color: p.danger,
    marginTop: 6,
    fontWeight: '600',
  },
  profileEditBlock: {
    gap: 0,
  },
  profileInput: {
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
  profileUsernameInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  profileUsernameAt: {
    fontSize: 18,
    fontWeight: '700',
    color: p.body,
    marginRight: 2,
    paddingBottom: 2,
  },
  profileUsernameInput: {
    flex: 1,
    minWidth: 0,
  },
  profileEditActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 14,
  },
  profileEditBtnSecondary: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: p.activityBorder,
    backgroundColor: p.activityBg,
  },
  profileEditBtnSecondaryText: {
    fontSize: 15,
    fontWeight: '600',
    color: p.body,
  },
  profileEditBtnPrimary: {
    minWidth: 88,
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 12,
    backgroundColor: p.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileEditBtnPrimaryText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  profileLinksSection: {
    width: '100%',
    gap: 4,
  },
  activityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 16,
    borderRadius: 16,
  },
  /** Link row leading icon — no tinted badge */
  activityIconPlain: {
    width: 28,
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
  signOutRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 16,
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
