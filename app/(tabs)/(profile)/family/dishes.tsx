import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import {
  Box,
  Button,
  ButtonText,
  HStack,
  ScrollView,
  Spinner,
  Text,
  VStack,
} from '@gluestack-ui/themed';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

import { screenEdgesForTabs } from '@/constants/Navigation';

import { PencilIcon, TrashIcon } from '@/components/icons/DishCardIcons';
import { BackLink, OutlineButton, PrimaryButton, Screen, MutedText } from '@/components/ui';
import { AppTextArea, AppTextInput } from '@/components/ui/Fields';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import {
  addFamilyDish,
  createFamily,
  deleteFamilyDish,
  deleteReaction,
  ensureUserProfile,
  fetchDishes,
  fetchMembers,
  fetchMyFamilies,
  fetchReactions,
  requireAuthedUserId,
  updateFamilyDish,
  uploadFamilyDishImage,
  upsertReaction,
} from '@/lib/api';
import { familyDishFields } from '@/lib/prestoStyle';
import type { DishReaction, FamilyDish, FamilyMember } from '@/lib/types';

type Reaction = DishReaction['reaction'];

const DISH_IMAGE_SIZE = 96;
const PLACEHOLDER_BG = ui.surface2;

const modalStyles = StyleSheet.create({
  modalRoot: { flex: 1 },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
});

export default function FamilyDishesScreen() {
  const router = useRouter();
  const { user, configured } = useAuth();
  const [familyId, setFamilyId] = useState<string | null>(null);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [dishes, setDishes] = useState<FamilyDish[]>([]);
  const [reactions, setReactions] = useState<DishReaction[]>([]);
  const [loading, setLoading] = useState(true);

  const [newName, setNewName] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [newImageUri, setNewImageUri] = useState<string | null>(null);
  const [newMime, setNewMime] = useState('image/jpeg');
  const [newMemberReactions, setNewMemberReactions] = useState<Partial<Record<string, Reaction>>>({});
  const [addSaving, setAddSaving] = useState(false);

  const [editingDish, setEditingDish] = useState<FamilyDish | null>(null);
  const [editName, setEditName] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editImageUri, setEditImageUri] = useState<string | null>(null);
  const [editMime, setEditMime] = useState('image/jpeg');
  const [editSaving, setEditSaving] = useState(false);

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
      const [m, d, r] = await Promise.all([fetchMembers(id), fetchDishes(id), fetchReactions(id)]);
      setMembers(m);
      setDishes(d);
      setReactions((r ?? []) as DishReaction[]);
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

  const reactionByDishMember = useMemo(() => {
    const map = new Map<string, Map<string, Reaction>>();
    for (const row of reactions) {
      let inner = map.get(row.dish_id);
      if (!inner) {
        inner = new Map();
        map.set(row.dish_id, inner);
      }
      inner.set(row.member_id, row.reaction);
    }
    return map;
  }, [reactions]);

  function reactionFor(dishId: string, memberId: string): Reaction {
    return reactionByDishMember.get(dishId)?.get(memberId) ?? 'neutral';
  }

  function newFormReaction(memberId: string): Reaction {
    return newMemberReactions[memberId] ?? 'neutral';
  }

  function setNewFormReaction(memberId: string, reaction: Reaction) {
    setNewMemberReactions((prev) => {
      const next = { ...prev };
      if (reaction === 'neutral') delete next[memberId];
      else next[memberId] = reaction;
      return next;
    });
  }

  async function setMemberReaction(dishId: string, memberId: string, reaction: Reaction) {
    if (!familyId) return;
    try {
      if (reaction === 'neutral') {
        await deleteReaction(memberId, dishId);
      } else {
        await upsertReaction(memberId, dishId, reaction);
      }
      void Haptics.selectionAsync();
      const next = await fetchReactions(familyId);
      setReactions((next ?? []) as DishReaction[]);
    } catch (e) {
      Alert.alert('Could not save preference', e instanceof Error ? e.message : 'Try again');
    }
  }

  async function pickNewImage() {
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
    setNewImageUri(a.uri);
    setNewMime(a.mimeType ?? 'image/jpeg');
  }

  async function addDishWithReactions() {
    if (!familyId || !user) return;
    const name = newName.trim();
    if (!name) {
      Alert.alert('Name required', 'Enter a dish name.');
      return;
    }
    setAddSaving(true);
    try {
      let imageUrl: string | null = null;
      if (newImageUri) {
        imageUrl = await uploadFamilyDishImage(user.id, newImageUri, newMime);
      }
      const dish = await addFamilyDish(familyId, name, newNotes.trim(), imageUrl);
      for (const m of members) {
        const r = newFormReaction(m.id);
        if (r === 'neutral') continue;
        await upsertReaction(m.id, dish.id, r);
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setNewName('');
      setNewNotes('');
      setNewImageUri(null);
      setNewMemberReactions({});
      const [d, react] = await Promise.all([fetchDishes(familyId), fetchReactions(familyId)]);
      setDishes(d);
      setReactions((react ?? []) as DishReaction[]);
    } catch (e) {
      Alert.alert('Could not save dish', e instanceof Error ? e.message : 'Try again');
    } finally {
      setAddSaving(false);
    }
  }

  function openEdit(d: FamilyDish) {
    setEditingDish(d);
    setEditName(d.name);
    setEditNotes(d.notes ?? '');
    setEditImageUri(null);
    setEditMime('image/jpeg');
  }

  function closeEdit() {
    if (editSaving) return;
    setEditingDish(null);
  }

  async function pickEditImage() {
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
    setEditImageUri(a.uri);
    setEditMime(a.mimeType ?? 'image/jpeg');
  }

  async function saveEdit() {
    if (!editingDish || !user || !familyId) return;
    const name = editName.trim();
    if (!name) {
      Alert.alert('Name required', 'Enter a dish name.');
      return;
    }
    setEditSaving(true);
    try {
      let imageUrl: string | null = editingDish.image_url;
      if (editImageUri) {
        imageUrl = await uploadFamilyDishImage(user.id, editImageUri, editMime);
      }
      const updated = await updateFamilyDish(editingDish.id, {
        name,
        notes: editNotes.trim(),
        image_url: imageUrl,
      });
      setDishes((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setEditingDish(null);
    } catch (e) {
      Alert.alert('Could not save dish', e instanceof Error ? e.message : 'Try again');
    } finally {
      setEditSaving(false);
    }
  }

  function confirmDelete(d: FamilyDish) {
    Alert.alert('Delete dish?', `Remove "${d.name}" and all preferences for it? This cannot be undone.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => void removeDish(d.id),
      },
    ]);
  }

  async function removeDish(dishId: string) {
    if (!familyId) return;
    try {
      await deleteFamilyDish(dishId);
      void Haptics.selectionAsync();
      const [d, r] = await Promise.all([fetchDishes(familyId), fetchReactions(familyId)]);
      setDishes(d);
      setReactions((r ?? []) as DishReaction[]);
      if (editingDish?.id === dishId) setEditingDish(null);
    } catch (e) {
      Alert.alert('Could not delete', e instanceof Error ? e.message : 'Try again');
    }
  }

  if (!configured || !user) {
    return (
      <Screen safeAreaEdges={screenEdgesForTabs()}>
        <VStack flex={1} justifyContent="center" px="$5" space="md">
          <MutedText textAlign="center">Sign in to add dishes and record who likes what.</MutedText>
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
      <ScrollView flex={1} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
        {Platform.OS === 'web' ? <BackLink onPress={() => router.back()} /> : null}
        <MutedText mb="$4" lineHeight="$md">
          Add a dish with a photo and notes, set how each person feels about it, then save. For existing dishes,
          adjust like, okay, or dislike per person — missing or &quot;okay&quot; counts as fine to serve; dislikes
          hide the dish when that person is home tonight.
        </MutedText>

        <Box
          bg={ui.surface2}
          borderWidth={1}
          borderColor={ui.border}
          borderRadius="$lg"
          p="$4"
          mb="$6">
          <Text color={ui.text} fontWeight="$bold" fontSize="$md" mb="$3">
            Add a dish
          </Text>
          <AppTextInput
            label={familyDishFields.name.label}
            placeholder="e.g. Lentil soup"
            value={newName}
            onChangeText={setNewName}
            maxLength={familyDishFields.name.maxLength}
          />
          <AppTextArea
            label={familyDishFields.notes.label}
            placeholder="Optional notes"
            value={newNotes}
            onChangeText={setNewNotes}
            minH={72}
            maxLength={familyDishFields.notes.maxLength}
          />
          <OutlineButton onPress={() => void pickNewImage()} size="md" mb="$3">
            {newImageUri ? 'Change photo' : 'Add photo (optional)'}
          </OutlineButton>
          {newImageUri ? (
            <Image
              source={{ uri: newImageUri }}
              style={{ width: '100%', height: 140, borderRadius: 12, marginBottom: 16 }}
              contentFit="cover"
            />
          ) : null}

          <Text color={ui.label} fontWeight="$bold" fontSize="$sm" mb="$3">
            Before saving — how does everyone feel about it?
          </Text>
          <VStack space="md" mb="$4">
            {members.length === 0 ? (
              <MutedText fontSize="$sm">
                Add family members from Meal Planner → Who&apos;s dining → Manage to record preferences.
              </MutedText>
            ) : (
              members.map((m) => {
                const current = newFormReaction(m.id);
                return (
                  <VStack key={m.id} space="sm">
                    <Text color={ui.text} fontSize="$sm" fontWeight="$semibold">
                      {m.display_name}
                    </Text>
                    <HStack flexWrap="wrap" gap="$2">
                      {(['like', 'neutral', 'dislike'] as const).map((r) => (
                        <Button
                          key={r}
                          size="sm"
                          variant={current === r ? 'solid' : 'outline'}
                          bg={current === r ? ui.accent : 'transparent'}
                          borderColor={current === r ? ui.accent : ui.border}
                          onPress={() => {
                            void Haptics.selectionAsync();
                            setNewFormReaction(m.id, r);
                          }}>
                          <ButtonText
                            color={current === r ? ui.accentText : ui.label}
                            fontWeight={current === r ? '$bold' : '$normal'}>
                            {r === 'like' ? 'Like' : r === 'neutral' ? 'Okay' : 'Dislike'}
                          </ButtonText>
                        </Button>
                      ))}
                    </HStack>
                  </VStack>
                );
              })
            )}
          </VStack>

          <PrimaryButton onPress={() => void addDishWithReactions()} loading={addSaving}>
            Add dish
          </PrimaryButton>
        </Box>

        <Text color={ui.text} fontWeight="$bold" fontSize="$md" mb="$3">
          Your dishes
        </Text>
        <VStack space="lg">
          {dishes.map((d) => (
            <Box
              key={d.id}
              bg={ui.surface}
              borderWidth={1}
              borderColor={ui.border}
              borderRadius="$lg"
              overflow="hidden">
              <HStack p="$3" alignItems="flex-start" space="md">
                {d.image_url ? (
                  <Image
                    source={{ uri: d.image_url }}
                    style={{
                      width: DISH_IMAGE_SIZE,
                      height: DISH_IMAGE_SIZE,
                      borderRadius: 12,
                      backgroundColor: PLACEHOLDER_BG,
                    }}
                    contentFit="cover"
                  />
                ) : (
                  <Box
                    width={DISH_IMAGE_SIZE}
                    height={DISH_IMAGE_SIZE}
                    borderRadius={12}
                    bg={PLACEHOLDER_BG}
                    alignItems="center"
                    justifyContent="center"
                    borderWidth={1}
                    borderColor={ui.border}>
                    <Text color={ui.textMuted} fontSize="$xs" textAlign="center" px="$1">
                      No photo
                    </Text>
                  </Box>
                )}
                <VStack flex={1} space="xs" pr="$1">
                  <Text color={ui.text} fontWeight="$bold" fontSize="$md">
                    {d.name}
                  </Text>
                  {d.notes ? (
                    <MutedText fontSize="$sm" lineHeight="$sm">
                      {d.notes}
                    </MutedText>
                  ) : null}
                </VStack>
                <HStack alignItems="flex-start" space="xs">
                  <Pressable
                    onPress={() => openEdit(d)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={`Edit ${d.name}`}
                    style={{ padding: 6 }}>
                    <PencilIcon color="#000000" size={22} />
                  </Pressable>
                  <Pressable
                    onPress={() => confirmDelete(d)}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={`Delete ${d.name}`}
                    style={{ padding: 6 }}>
                    <TrashIcon color={ui.danger} size={22} />
                  </Pressable>
                </HStack>
              </HStack>

              <Box borderTopWidth={1} borderColor={ui.border} bg={ui.surface2} px="$3" py="$3">
                <Text color={ui.label} fontWeight="$bold" fontSize="$sm" mb="$3">
                  Who &amp; how they feel about it
                </Text>
                <VStack space="md">
                  {members.length === 0 ? (
                    <MutedText fontSize="$sm">
                      Add family members under Manage to record how they feel about this dish.
                    </MutedText>
                  ) : (
                    members.map((m) => {
                      const current = reactionFor(d.id, m.id);
                      return (
                        <VStack key={m.id} space="sm">
                          <Text color={ui.text} fontSize="$sm" fontWeight="$semibold">
                            {m.display_name}
                          </Text>
                          <HStack flexWrap="wrap" gap="$2">
                            {(['like', 'neutral', 'dislike'] as const).map((r) => (
                              <Button
                                key={r}
                                size="sm"
                                variant={current === r ? 'solid' : 'outline'}
                                bg={current === r ? ui.accent : 'transparent'}
                                borderColor={current === r ? ui.accent : ui.border}
                                onPress={() => void setMemberReaction(d.id, m.id, r)}>
                                <ButtonText
                                  color={current === r ? ui.accentText : ui.label}
                                  fontWeight={current === r ? '$bold' : '$normal'}>
                                  {r === 'like' ? 'Like' : r === 'neutral' ? 'Okay' : 'Dislike'}
                                </ButtonText>
                              </Button>
                            ))}
                          </HStack>
                        </VStack>
                      );
                    })
                  )}
                </VStack>
              </Box>
            </Box>
          ))}
        </VStack>
        {dishes.length === 0 ? (
          <MutedText mt="$2">No dishes yet — use the form above to add your first one.</MutedText>
        ) : null}
      </ScrollView>

      <Modal visible={!!editingDish} animationType="slide" transparent onRequestClose={closeEdit}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={modalStyles.modalRoot}>
          <View style={modalStyles.modalBackdrop}>
            <Pressable style={StyleSheet.absoluteFill} onPress={closeEdit} accessibilityLabel="Close" />
            <Box
              bg={ui.screenBg}
              borderTopLeftRadius={16}
              borderTopRightRadius={16}
              borderTopWidth={1}
              borderColor={ui.border}
              p="$4"
              pb="$6"
              maxHeight="90%"
              alignSelf="stretch">
              <Text color={ui.text} fontWeight="$bold" fontSize="$lg" mb="$3">
                Edit dish
              </Text>
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <AppTextInput
                  label={familyDishFields.name.label}
                  placeholder="e.g. Lentil soup"
                  value={editName}
                  onChangeText={setEditName}
                  maxLength={familyDishFields.name.maxLength}
                />
                <AppTextArea
                  label={familyDishFields.notes.label}
                  placeholder="Optional notes"
                  value={editNotes}
                  onChangeText={setEditNotes}
                  minH={72}
                  maxLength={familyDishFields.notes.maxLength}
                />
                <OutlineButton onPress={() => void pickEditImage()} size="md" mb="$3">
                  {editImageUri ? 'Change photo' : 'Change photo (optional)'}
                </OutlineButton>
                {(editImageUri ?? editingDish?.image_url) ? (
                  <Image
                    source={{ uri: editImageUri ?? editingDish!.image_url! }}
                    style={{ width: '100%', height: 140, borderRadius: 12, marginBottom: 16 }}
                    contentFit="cover"
                  />
                ) : null}
                <PrimaryButton onPress={() => void saveEdit()} loading={editSaving}>
                  Save
                </PrimaryButton>
                <Box mt="$3">
                  <OutlineButton onPress={closeEdit} isDisabled={editSaving}>
                    Cancel
                  </OutlineButton>
                </Box>
              </ScrollView>
            </Box>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}
