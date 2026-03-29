import * as Haptics from 'expo-haptics';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import * as Notifications from 'expo-notifications';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { Box, Text as GSText, VStack } from '@gluestack-ui/themed';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConfigBanner } from '@/components/ConfigBanner';
import { screenEdgesForIosHeaderlessTabRoot } from '@/constants/Navigation';
import { Screen } from '@/components/ui';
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

/** Profile / meal planner UI tokens (Figma). */
const p = {
  ink: '#201A18',
  body: '#53433F',
  sand: '#EDE4D8',
  sandDark: '#F9F6F1',
  editBadge: '#3B6664',
  mealCardBg: '#F5F0E8',
  mealBorder: 'rgba(216, 194, 187, 0.3)',
  orange: '#F26B38',
  pillBg: '#FFEDE6',
  pillBorder: 'rgba(242, 107, 56, 0.1)',
  activityBg: '#F1EAE0',
  activityBorder: 'rgba(216, 194, 187, 0.2)',
  divider: 'rgba(216, 194, 187, 0.1)',
  chevron: '#85736E',
  danger: '#BA1A1A',
  rowMuted: '#85736E',
} as const;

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
  const { user, configured, signOut } = useAuth();
  const [profileDisplayName, setProfileDisplayName] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [pastOrderCount, setPastOrderCount] = useState<number | null>(null);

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

  const displayName = profileDisplayName?.trim() || user?.email?.split('@')[0] || 'Profile';

  async function handleAvatarPress() {
    if (!user || !configured) {
      Alert.alert('Sign in required', 'Sign in to set a profile photo.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign in', onPress: () => router.push('/login') },
      ]);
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

  const contentPad = {
    paddingTop: Math.max(insets.top, 24) + 40,
    paddingBottom: Math.max(insets.bottom, 24) + 80,
    paddingHorizontal: 24,
  };

  if (!configured) {
    return (
      <Screen safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()}>
        <Box flex={1} justifyContent="center" px="$5">
          <ConfigBanner />
        </Box>
      </Screen>
    );
  }

  if (!user) {
    return (
      <Screen safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()}>
        <VStack flex={1} justifyContent="center" px="$6" space="md">
          <GSText fontSize="$xl" fontWeight="$bold" color={p.ink}>
            Profile
          </GSText>
          <GSText color={p.body} lineHeight="$md">
            Sign in to manage your account and family meal planner.
          </GSText>
          <Pressable style={styles.signInBtn} onPress={() => router.push('/login')}>
            <Text style={styles.signInBtnText}>Sign in</Text>
          </Pressable>
        </VStack>
      </Screen>
    );
  }

  return (
    <Screen variant="market" safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()}>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, contentPad]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        {/* Profile header */}
        <View style={styles.profileHeader}>
          <View style={styles.profileHeaderLeft}>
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
              <Text style={styles.profileName} numberOfLines={1}>
                {displayName}
              </Text>
              <Text style={styles.profileSubtitle} numberOfLines={2}>
                Your home cooking profile — menus, family, and orders in one place.
              </Text>
            </View>
          </View>
          <Pressable
            style={styles.settingsBtn}
            accessibilityRole="button"
            accessibilityLabel="Settings"
            onPress={() => {
              /* UI only — wire later */
            }}>
            <Ionicons name="settings-outline" size={20} color={p.body} />
          </Pressable>
        </View>

        {/* Meal planner — navigates to family hub */}
        <Pressable
          onPress={goFamilyHub}
          style={({ pressed }) => [styles.mealCard, pressed && { opacity: 0.96 }]}
          accessibilityRole="button"
          accessibilityLabel="Meal planner, open family hub">
          <View style={styles.mealCardTop}>
            <View style={styles.mealTitleRow}>
              <View style={styles.mealIconWrap}>
                <Ionicons name="calendar-outline" size={18} color={p.orange} />
              </View>
              <Text style={styles.mealTitle}>Meal Planner</Text>
            </View>
            <View style={styles.activePill}>
              <Text style={styles.activePillText}>Active</Text>
            </View>
          </View>

          <View style={styles.familyList}>
            <FamilyRow
              iconBg="#E2E7CC"
              iconColor="#1A1E0F"
              icon="people"
              name="Sarah"
              tag="Mom"
              tagBg="#5D624E"
              tagText="#E2E7CC"
              initialOn
            />
            <FamilyRow
              iconBg="#BEECE9"
              iconColor="#00201F"
              icon="alert-circle-outline"
              name="Tom"
              tag="Nuts"
              tagBg="#BA1A1A"
              tagText="#FFFFFF"
              initialOn
            />
            <FamilyRowInactive />
          </View>

          <View style={styles.mealFooter}>
            <Text style={styles.mealSummary}>3 family members planning</Text>
            <View style={styles.mealCta}>
              <Text style={styles.mealCtaText}>Open planner</Text>
              <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
            </View>
          </View>
        </Pressable>

        {/* Activity & settings */}
        <View style={styles.activitySection}>
          <Text style={styles.activityHeading}>Activity & Settings</Text>
          <View style={styles.activityCard}>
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
              iconBg="rgba(93, 98, 78, 0.1)"
              iconColor="#5D624E"
              icon="heart-outline"
              title="Saved listings"
              subtitle="Dishes you saved from the marketplace"
              onPress={() => {
                void Haptics.selectionAsync();
                router.push('/saved-listings');
              }}
            />
            <ActivityRow
              iconBg="rgba(59, 102, 100, 0.1)"
              iconColor="#3B6664"
              icon="card-outline"
              title="Payment Methods"
              subtitle="PayLah! • VISA • GrabPay"
              onPress={() => {
                void Haptics.selectionAsync();
                router.push('/payment-methods');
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
              <View style={[styles.activityIconWrap, { backgroundColor: 'rgba(186, 26, 26, 0.1)' }]}>
                <Ionicons name="log-out-outline" size={18} color={p.danger} />
              </View>
              <Text style={styles.signOutText}>Sign Out</Text>
              <Ionicons name="chevron-forward" size={14} color={p.chevron} style={styles.rowChevron} />
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </Screen>
  );
}

/** Profile meal card — orange when on (app primary CTA orange). */
const TOGGLE_TRACK_OFF = 'rgba(216, 194, 187, 0.6)';
const TOGGLE_TRACK_ON = p.orange;
const TOGGLE_IOS_BG = 'rgba(216, 194, 187, 0.5)';

function FamilyRow({
  iconBg,
  iconColor,
  icon,
  name,
  tag,
  tagBg,
  tagText,
  initialOn,
}: {
  iconBg: string;
  iconColor: string;
  icon: keyof typeof Ionicons.glyphMap;
  name: string;
  tag: string;
  tagBg: string;
  tagText: string;
  initialOn?: boolean;
}) {
  const [on, setOn] = useState(initialOn ?? false);

  return (
    <View style={styles.familyRow}>
      <View style={styles.familyRowLeft}>
        <View style={[styles.familyAvatar, { backgroundColor: iconBg }]}>
          <Ionicons name={icon} size={16} color={iconColor} />
        </View>
        <View>
          <Text style={styles.familyName}>{name}</Text>
          <View style={[styles.familyTag, { backgroundColor: tagBg }]}>
            <Text style={[styles.familyTagText, { color: tagText }]}>{tag}</Text>
          </View>
        </View>
      </View>
      <Switch
        value={on}
        onValueChange={(v) => {
          void Haptics.selectionAsync();
          setOn(v);
        }}
        trackColor={{ false: TOGGLE_TRACK_OFF, true: TOGGLE_TRACK_ON }}
        thumbColor="#FFFFFF"
        ios_backgroundColor={TOGGLE_IOS_BG}
        accessibilityLabel={`${name}, ${on ? 'on' : 'off'}`}
      />
    </View>
  );
}

function FamilyRowInactive() {
  return (
    <View style={styles.familyRowInactive}>
      <View style={styles.familyRowLeft}>
        <View style={[styles.familyAvatar, { backgroundColor: '#E9DFD0' }]}>
          <Ionicons name="person-outline" size={16} color="#53433F" />
        </View>
        <View>
          <Text style={styles.familyName}>Guest</Text>
          <View style={[styles.familyTag, { backgroundColor: '#F1EAE0' }]}>
            <Text style={[styles.familyTagText, { color: p.rowMuted }]}>Pending</Text>
          </View>
        </View>
      </View>
      <Switch
        value={false}
        disabled
        trackColor={{ false: 'rgba(216, 194, 187, 0.45)', true: TOGGLE_TRACK_ON }}
        thumbColor="#FFFFFF"
        ios_backgroundColor="rgba(216, 194, 187, 0.45)"
      />
    </View>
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
  scroll: {
    flex: 1,
  },
  scrollContent: {
    gap: 32,
    maxWidth: 672,
    width: '100%',
    alignSelf: 'center',
  },
  profileHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
  },
  profileHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 20,
    flex: 1,
    minWidth: 0,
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
    gap: 4,
  },
  profileName: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '700',
    color: p.ink,
  },
  profileSubtitle: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: p.body,
  },
  settingsBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: p.sand,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mealCard: {
    width: '100%',
    backgroundColor: p.mealCardBg,
    borderWidth: 1,
    borderColor: p.mealBorder,
    borderRadius: 40,
    padding: 28,
    gap: 28,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  mealCardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  mealTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  mealIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(242, 107, 56, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mealTitle: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '700',
    color: p.ink,
  },
  activePill: {
    paddingHorizontal: 16,
    paddingVertical: 6,
    backgroundColor: p.pillBg,
    borderWidth: 1,
    borderColor: p.pillBorder,
    borderRadius: 9999,
  },
  activePillText: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: p.orange,
  },
  familyList: {
    gap: 14,
  },
  familyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(216, 194, 187, 0.2)',
    borderRadius: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  familyRowInactive: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.6)',
    opacity: 0.85,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(216, 194, 187, 0.4)',
    borderRadius: 24,
  },
  familyRowLeft: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 16,
  },
  familyAvatar: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  familyName: {
    fontSize: 18,
    lineHeight: 28,
    fontWeight: '700',
    color: p.ink,
    marginBottom: 2,
  },
  familyTag: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 3.5,
    borderRadius: 8,
  },
  familyTagText: {
    fontSize: 10,
    lineHeight: 15,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  mealFooter: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(242, 107, 56, 0.1)',
    paddingTop: 20,
    gap: 16,
    alignItems: 'center',
  },
  mealSummary: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '800',
    color: p.orange,
  },
  mealCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: p.orange,
    borderRadius: 16,
    paddingVertical: 16,
    width: '100%',
    shadowColor: p.orange,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 15,
    elevation: 6,
  },
  mealCtaText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  activitySection: {
    gap: 16,
    width: '100%',
  },
  activityHeading: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
    color: p.ink,
    paddingHorizontal: 4,
  },
  activityCard: {
    backgroundColor: p.activityBg,
    borderWidth: 1,
    borderColor: p.activityBorder,
    borderRadius: 32,
    padding: 8,
    gap: 0,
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
  signInBtn: {
    backgroundColor: p.orange,
    borderRadius: 9999,
    paddingVertical: 16,
    alignItems: 'center',
  },
  signInBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
