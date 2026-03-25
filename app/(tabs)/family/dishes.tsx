import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { Box, HStack, Spinner, Text, VStack } from '@gluestack-ui/themed';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Platform } from 'react-native';

import { screenEdgesForTabs } from '@/constants/Navigation';

import { BackLink, GhostDangerButton, OutlineButton, PrimaryButton, Screen, MutedText } from '@/components/ui';
import { AppTextArea, AppTextInput } from '@/components/ui/Fields';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import {
  addFamilyDish,
  createFamily,
  deleteFamilyDish,
  ensureUserProfile,
  fetchDishes,
  fetchMyFamilies,
  requireAuthedUserId,
  uploadFamilyDishImage,
} from '@/lib/api';
import { familyDishFields } from '@/lib/prestoStyle';
import type { FamilyDish } from '@/lib/types';

export default function FamilyDishesScreen() {
  const router = useRouter();
  const { user, configured } = useAuth();
  const [familyId, setFamilyId] = useState<string | null>(null);
  const [dishes, setDishes] = useState<FamilyDish[]>([]);
  const [name, setName] = useState('');
  const [notes, setNotes] = useState('');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [mime, setMime] = useState('image/jpeg');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!configured || !user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const { id: uid, email } = await requireAuthedUserId();
      await ensureUserProfile(uid, email?.split('@')[0] ?? user?.email?.split('@')[0] ?? 'You');

      let families = await fetchMyFamilies();
      if (families.length === 0) {
        const f = await createFamily('My family', uid);
        families = [f];
      }
      const id = families[0].id;
      setFamilyId(id);
      setDishes(await fetchDishes(id));
    } catch (e) {
      Alert.alert('Error', e instanceof Error ? e.message : 'Try again');
    } finally {
      setLoading(false);
    }
  }, [configured, user]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  async function pickImage() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo library access.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    });
    if (result.canceled || !result.assets[0]) return;
    const a = result.assets[0];
    setImageUri(a.uri);
    setMime(a.mimeType ?? 'image/jpeg');
  }

  async function addDish() {
    if (!familyId || !user || !name.trim()) return;
    try {
      let imageUrl: string | null = null;
      if (imageUri) {
        imageUrl = await uploadFamilyDishImage(user.id, imageUri, mime);
      }
      await addFamilyDish(familyId, name.trim(), notes.trim(), imageUrl);
      setName('');
      setNotes('');
      setImageUri(null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setDishes(await fetchDishes(familyId));
    } catch (e) {
      Alert.alert('Could not save dish', e instanceof Error ? e.message : 'Try again');
    }
  }

  async function removeDish(id: string) {
    try {
      await deleteFamilyDish(id);
      void Haptics.selectionAsync();
      if (familyId) setDishes(await fetchDishes(familyId));
    } catch (e) {
      Alert.alert('Could not delete', e instanceof Error ? e.message : 'Try again');
    }
  }

  if (!configured || !user) {
    return (
      <Screen safeAreaEdges={screenEdgesForTabs()}>
        <VStack flex={1} justifyContent="center" px="$5" space="md">
          <MutedText textAlign="center">Sign in to add dishes you cook at home.</MutedText>
          <PrimaryButton onPress={() => router.push('/login')}>Sign in</PrimaryButton>
        </VStack>
      </Screen>
    );
  }

  if (loading) {
    return (
      <Screen safeAreaEdges={screenEdgesForTabs()}>
        <Spinner size="large" color={ui.accent} mt="$20" alignSelf="center" />
      </Screen>
    );
  }

  return (
    <Screen safeAreaEdges={screenEdgesForTabs()}>
      {Platform.OS === 'web' ? <BackLink onPress={() => router.back()} /> : null}
      <VStack flex={1} px="$4" pt="$1">
        <AppTextInput
          label={familyDishFields.name.label}
          placeholder="e.g. Lentil soup"
          value={name}
          onChangeText={setName}
          maxLength={familyDishFields.name.maxLength}
        />
        <AppTextArea
          label={familyDishFields.notes.label}
          placeholder="Optional notes"
          value={notes}
          onChangeText={setNotes}
          minH={72}
          maxLength={familyDishFields.notes.maxLength}
        />
        <OutlineButton onPress={() => void pickImage()} size="md">
          {imageUri ? 'Change photo' : 'Add photo (optional)'}
        </OutlineButton>
        {imageUri ? (
          <Image source={{ uri: imageUri }} style={{ width: '100%', height: 140, borderRadius: 12, marginBottom: 12 }} contentFit="cover" />
        ) : null}
        <PrimaryButton onPress={() => void addDish()}>Save dish</PrimaryButton>
        <Text color={ui.text} fontWeight="$bold" fontSize="$md" mt="$5" mb="$2">
          Your dishes
        </Text>
        <FlatList<FamilyDish>
          style={{ flex: 1 }}
          data={dishes}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={<MutedText>No dishes yet.</MutedText>}
          renderItem={({ item }) => (
            <HStack alignItems="center" space="sm" py="$2.5" borderBottomWidth={1} borderColor={ui.border}>
              {item.image_url ? (
                <Image source={{ uri: item.image_url }} style={{ width: 56, height: 56, borderRadius: 8 }} contentFit="cover" />
              ) : null}
              <VStack flex={1}>
                <Text color={ui.text} fontWeight="$bold">
                  {item.name}
                </Text>
                {item.notes ? (
                  <MutedText fontSize="$xs" mt="$1">
                    {item.notes}
                  </MutedText>
                ) : null}
              </VStack>
              <GhostDangerButton onPress={() => removeDish(item.id)}>Delete</GhostDangerButton>
            </HStack>
          )}
        />
      </VStack>
    </Screen>
  );
}
