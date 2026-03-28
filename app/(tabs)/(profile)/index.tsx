import * as Haptics from 'expo-haptics';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { Image } from 'expo-image';
import { Box, Pressable, Text, VStack } from '@gluestack-ui/themed';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Platform } from 'react-native';

import { ConfigBanner } from '@/components/ConfigBanner';
import { screenEdgesForIosHeaderlessTabRoot } from '@/constants/Navigation';
import { AppTextInput } from '@/components/ui/Fields';
import { ErrorText, GhostDangerButton, PrimaryButton, Screen, SectionLabel, MutedText } from '@/components/ui';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import { fetchMyProfile, updateMyUsername, uploadProfileAvatar } from '@/lib/api';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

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
  const { user, configured, signOut } = useAuth();
  const [locationLabel, setLocationLabel] = useState<string | null>(null);
  const [profileDisplayName, setProfileDisplayName] = useState<string | null>(null);
  const [usernameInput, setUsernameInput] = useState('');
  const [usernameFieldError, setUsernameFieldError] = useState(false);
  const [usernameMessage, setUsernameMessage] = useState<string | null>(null);
  const [usernameSaving, setUsernameSaving] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarUploading, setAvatarUploading] = useState(false);

  const refreshProfile = useCallback(async () => {
    if (!configured || !user) return;
    try {
      const p = await fetchMyProfile(user.id);
      setProfileDisplayName(p.display_name);
      setUsernameInput(p.username ?? '');
      setUsernameFieldError(false);
      setUsernameMessage(null);
      setAvatarUrl(p.avatar_url);
    } catch {
      // Row may not exist yet; ignore
    }
  }, [configured, user]);

  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);

  const initials = useMemo(
    () => avatarInitials(user?.email, profileDisplayName),
    [user?.email, profileDisplayName]
  );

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
      Alert.alert('Success', 'Profile picture updated');
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Failed to upload photo. Please try again.');
    } finally {
      setAvatarUploading(false);
    }
  }

  async function enableNotifications() {
    if (Platform.OS === 'web') {
      Alert.alert('Not available', 'Push notifications are limited on web.');
      return;
    }
    const { status } = await Notifications.requestPermissionsAsync();
    void Haptics.selectionAsync();
    Alert.alert('Notifications', status === 'granted' ? 'You are opted in.' : 'Permission not granted.');
  }

  async function saveUsername() {
    if (!user || !configured) return;
    setUsernameMessage(null);
    setUsernameFieldError(false);
    setUsernameSaving(true);
    try {
      await updateMyUsername(user.id, usernameInput);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await refreshProfile();
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setUsernameFieldError(true);
      setUsernameMessage(e instanceof Error ? e.message : 'Could not save username');
    } finally {
      setUsernameSaving(false);
    }
  }

  async function useLocation() {
    const { status } = await Location.requestForegroundPermissionsAsync();
    void Haptics.selectionAsync();
    if (status !== 'granted') {
      Alert.alert('Location', 'Permission not granted.');
      return;
    }
    const pos = await Location.getCurrentPositionAsync({});
    setLocationLabel(`${pos.coords.latitude.toFixed(3)}, ${pos.coords.longitude.toFixed(3)}`);
    Alert.alert('Location saved locally', 'Use this later for nearby seller features.');
  }

  return (
    <Screen safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()}>
      <VStack flex={1} px="$5" space="md" pb="$6">
        <Pressable
          onPress={() => void handleAvatarPress()}
          accessibilityRole="button"
          accessibilityLabel="Profile photo"
          mb="$2">
          <Box
            h={120}
            w={120}
            borderRadius={60}
            alignSelf="center"
            bg={ui.accentMuted}
            borderWidth={1}
            borderColor={ui.border}
            overflow="hidden"
            alignItems="center"
            justifyContent="center">
            {avatarUrl ? (
              <Image
                source={{ uri: avatarUrl }}
                style={{ width: '100%', height: '100%' }}
                contentFit="cover"
              />
            ) : (
              <Text fontSize="$3xl" fontWeight="$bold" color={ui.textMuted}>
                {initials}
              </Text>
            )}
            {avatarUploading ? (
              <Box
                position="absolute"
                top={0}
                left={0}
                right={0}
                bottom={0}
                bg="rgba(0,0,0,0.4)"
                alignItems="center"
                justifyContent="center">
                <ActivityIndicator color="#ffffff" />
              </Box>
            ) : null}
          </Box>
        </Pressable>
        <Text fontSize="$2xl" fontWeight="$extrabold" color={ui.text}>
          Account
        </Text>
        {!configured ? <ConfigBanner /> : null}
        {user ? (
          <Text color={ui.label} fontSize="$md">
            {user.email}
          </Text>
        ) : (
          <Text color={ui.textMuted} lineHeight="$md">
            You are browsing as a guest. Sign in to sell and use family menus.
          </Text>
        )}
        {user ? (
          <>
            <SectionLabel mt="$2">Username</SectionLabel>
            <MutedText fontSize="$sm" mb="$2">
              Lowercase letters, numbers, and underscores (3–30 characters). Saved handle must be unique.
            </MutedText>
            <AppTextInput
              label="Public username"
              placeholder="e.g. homecook_sam"
              value={usernameInput}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="username"
              hasError={usernameFieldError}
              onChangeText={(t) => {
                setUsernameInput(t);
                setUsernameFieldError(false);
                setUsernameMessage(null);
              }}
            />
            {usernameMessage ? (
              <ErrorText mb="$2" accessibilityLiveRegion="polite">
                {usernameMessage}
              </ErrorText>
            ) : null}
            <PrimaryButton
              onPress={() => void saveUsername()}
              loading={usernameSaving}
              isDisabled={usernameSaving}>
              Save username
            </PrimaryButton>
          </>
        ) : null}
        {!user ? (
          <PrimaryButton onPress={() => router.push('/login')}>Sign in</PrimaryButton>
        ) : (
          <GhostDangerButton
            onPress={() => {
              void signOut();
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
            }}>
            Sign out
          </GhostDangerButton>
        )}
        <SectionLabel mt="$2">Family</SectionLabel>
        <SettingsRow
          title="Family hub"
          hint="Menu nights, members, dishes, tastes"
          onPress={() => router.push('/family')}
        />
        <SectionLabel mt="$2">Device features</SectionLabel>
        <VStack space="xs">
          <SettingsRow title="Notification permissions" hint="Expo Notifications" onPress={() => void enableNotifications()} />
          <SettingsRow title="Location (demo)" hint="Expo Location" onPress={() => void useLocation()} />
        </VStack>
        {locationLabel ? (
          <MutedText fontSize="$xs" mt="$1">
            Last fix: {locationLabel}
          </MutedText>
        ) : null}
      </VStack>
    </Screen>
  );
}

function SettingsRow({ title, hint, onPress }: { title: string; hint: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} py="$3.5" borderBottomWidth={1} borderColor={ui.border}>
      <Text color={ui.text} fontWeight="$semibold">
        {title}
      </Text>
      <MutedText fontSize="$xs" mt="$1">
        {hint}
      </MutedText>
    </Pressable>
  );
}
