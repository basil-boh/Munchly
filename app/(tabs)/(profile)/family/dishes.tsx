import { Ionicons } from '@expo/vector-icons';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState, type ReactNode } from 'react';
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
    type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PencilIcon, TrashIcon } from '@/components/icons/DishCardIcons';
import { MutedText, OutlineButton, PrimaryButton, Screen } from '@/components/ui';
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
import { toast } from '@/lib/toast';
import type { DishReaction, FamilyDish, FamilyMember } from '@/lib/types';

type Reaction = DishReaction['reaction'];

const DISH_THUMB = 92;
const PHOTO_PREVIEW_H = 152;
const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;

/** Match Meal Planner (family/index.tsx) — slate text, cool surfaces, rust accent */
const c = {
  ink: '#0F172A',
  body: '#475569',
  rust: '#F26B38',
  card: ui.marketLightBg,
  cardSoft: '#F1F5F9',
  border: 'rgba(100, 116, 139, 0.28)',
  dashed: 'rgba(242, 107, 56, 0.22)',
  mutedLine: 'rgba(148, 163, 184, 0.45)',
  like: '#16A34A',
  dislike: '#DC2626',
  neutral: '#64748B',
} as const;

const DISHES_HERO_GRADIENT = [ui.marketHeroFrom, ui.marketHeroTo] as const;
/** Screen + scroll + sticky header — hero top tint so overscroll is not white (cf. order-history PAGE_BG). */
const DISHES_PAGE_BG = ui.marketHeroFrom;

const modalStyles = StyleSheet.create({
  modalRoot: { flex: 1 },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(15, 23, 42, 0.48)',
  },
});

function hasImageUrl(url: string | null | undefined): boolean {
  return typeof url === 'string' && url.trim().length > 0;
}

function DishBackButtonChrome({ children, style }: { children: ReactNode; style?: ViewStyle | ViewStyle[] }) {
  const native = Platform.OS === 'ios' && isGlassEffectAPIAvailable();
  if (native) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive style={style}>
        {children}
      </GlassView>
    );
  }
  return <View style={[style, styles.backGlassFallback]}>{children}</View>;
}

function ReactionChips({
  value,
  onChange,
}: {
  value: Reaction;
  onChange: (r: Reaction) => void;
}) {
  const items = [
    { key: 'like' as const, label: 'Like', icon: 'heart' as const },
    { key: 'neutral' as const, label: 'Okay', icon: 'remove-circle-outline' as const },
    { key: 'dislike' as const, label: 'Dislike', icon: 'thumbs-down-outline' as const },
  ];
  return (
    <View style={styles.reactionChipsRow}>
      {items.map(({ key, label, icon }) => {
        const selected = value === key;
        const tone =
          key === 'like'
            ? { sel: styles.chipLikeOn, icon: c.like }
            : key === 'dislike'
              ? { sel: styles.chipDislikeOn, icon: c.dislike }
              : { sel: styles.chipNeutralOn, icon: c.neutral };
        return (
          <Pressable
            key={key}
            onPress={() => {
              void Haptics.selectionAsync();
              onChange(key);
            }}
            style={({ pressed }) => [
              styles.reactionChip,
              selected ? tone.sel : styles.chipOff,
              pressed && { opacity: 0.88 },
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={label}>
            <Ionicons
              name={icon}
              size={16}
              color={selected ? tone.icon : c.body}
              style={{ opacity: selected ? 1 : 0.65 }}
            />
            <Text style={[styles.reactionChipLabel, selected && { color: tone.icon, fontWeight: '700' }]}>
              {label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function FamilyDishesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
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
  const [dishSearchQuery, setDishSearchQuery] = useState('');

  const sortedDishes = useMemo(() => {
    return [...dishes].sort((a, b) => {
      const ai = hasImageUrl(a.image_url);
      const bi = hasImageUrl(b.image_url);
      if (ai === bi) return 0;
      return ai ? -1 : 1;
    });
  }, [dishes]);

  const filteredSortedDishes = useMemo(() => {
    const q = dishSearchQuery.trim().toLowerCase();
    if (!q) return sortedDishes;
    return sortedDishes.filter(
      (d) =>
        d.name.toLowerCase().includes(q) || (d.notes ? d.notes.toLowerCase().includes(q) : false)
    );
  }, [sortedDishes, dishSearchQuery]);

  const goBack = useCallback(() => {
    void Haptics.selectionAsync();
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/(profile)/family' as const);
  }, [router]);

  const goMealPlanner = useCallback(() => {
    void Haptics.selectionAsync();
    router.replace('/(tabs)/(profile)/family' as const);
  }, [router]);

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
      toast.error({ title: 'Could not load family', message: e instanceof Error ? e.message : 'Try again' });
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
      toast.error({ title: 'Could not save preference', message: e instanceof Error ? e.message : 'Try again' });
    }
  }

  async function pickNewImage() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      toast.error({ title: 'Permission needed', message: 'Allow photo library access.' });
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
      toast.error({ title: 'Name required', message: 'Enter a dish name.' });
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
      toast.error({ title: 'Could not save dish', message: e instanceof Error ? e.message : 'Try again' });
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
      toast.error({ title: 'Permission needed', message: 'Allow photo library access.' });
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
      toast.error({ title: 'Name required', message: 'Enter a dish name.' });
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
      toast.error({ title: 'Could not save dish', message: e instanceof Error ? e.message : 'Try again' });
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
      toast.error({ title: 'Could not delete', message: e instanceof Error ? e.message : 'Try again' });
    }
  }

  const scrollBottomPad = Math.max(insets.bottom, 16) + 32;

  if (!configured || !user) {
    return (
      <Screen variant="market" bg={DISHES_PAGE_BG} safeAreaEdges={['bottom']}>
        <DishesStackHeader insets={insets} onBack={goBack} />
        <View style={styles.guestWrap}>
          <MutedText textAlign="center">Sign in to add dishes and record who likes what.</MutedText>
          <PrimaryButton onPress={() => router.push('/login')}>Sign in</PrimaryButton>
        </View>
      </Screen>
    );
  }

  if (loading) {
    return (
      <Screen variant="market" bg={DISHES_PAGE_BG} safeAreaEdges={['bottom']}>
        <DishesStackHeader insets={insets} onBack={goBack} />
        <View style={styles.loaderWrap}>
          <ActivityIndicator size="large" color={c.rust} />
        </View>
      </Screen>
    );
  }

  return (
    <Screen variant="market" bg={DISHES_PAGE_BG} safeAreaEdges={['bottom']}>
      <DishesStackHeader insets={insets} onBack={goBack} />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.scrollContent, { paddingBottom: scrollBottomPad }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <LinearGradient
          colors={DISHES_HERO_GRADIENT}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.heroGradient}>
          <View style={styles.topSection}>
            <View style={styles.breadcrumbRow}>
              <Pressable onPress={goMealPlanner} accessibilityRole="link" accessibilityLabel="Open Meal planner">
                <Text style={styles.crumbMuted}>Meal planner</Text>
              </Pressable>
              <Ionicons name="chevron-forward" size={12} color={c.body} style={styles.crumbChevron} />
              <Text style={styles.crumbActive}>Dishes</Text>
            </View>
            <View style={styles.pageHeadingBlock}>
              <Text style={styles.heroSubtitle}>
                Add recipes with a photo and notes, set how each person feels, then save. Dislikes hide a dish when that
                person is dining tonight; likes and okay keep it on the menu.
              </Text>
            </View>
          </View>
        </LinearGradient>

        <View style={styles.tipCard}>
          <View style={styles.tipIcon}>
            <Ionicons name="information-circle" size={22} color={c.rust} />
          </View>
          <Text style={styles.tipText}>
            Tip: photos show first on the Meal Planner — add a picture so favourites stand out.
          </Text>
        </View>

        <View style={styles.formCard}>
          <View style={styles.formCardHeader}>
            <Ionicons name="add-circle-outline" size={22} color={c.rust} />
            <Text style={styles.formCardTitle}>New dish</Text>
          </View>
          <AppTextInput
            label={familyDishFields.name.label}
            placeholder="e.g. Lentil soup"
            value={newName}
            onChangeText={setNewName}
            maxLength={familyDishFields.name.maxLength}
          />
          <AppTextArea
            label={familyDishFields.notes.label}
            placeholder="Ingredients, prep tips, or where the recipe lives…"
            value={newNotes}
            onChangeText={setNewNotes}
            minH={80}
            maxLength={familyDishFields.notes.maxLength}
          />

          <Pressable
            onPress={() => void pickNewImage()}
            style={({ pressed }) => [styles.photoPicker, pressed && { opacity: 0.92 }]}
            accessibilityRole="button"
            accessibilityLabel={newImageUri ? 'Change photo' : 'Add optional photo'}>
            <Ionicons name="image-outline" size={22} color={c.rust} />
            <Text style={styles.photoPickerText}>{newImageUri ? 'Change photo' : 'Add photo (optional)'}</Text>
          </Pressable>
          {newImageUri ? (
            <Image
              source={{ uri: newImageUri }}
              style={styles.photoPreview}
              contentFit="cover"
            />
          ) : null}

          <Text style={styles.sectionLabel}>Before saving — how does everyone feel?</Text>
          <View style={styles.memberReactionsBlock}>
            {members.length === 0 ? (
              <Text style={styles.hintMuted}>
                Add family members from Meal Planner → Who&apos;s dining → Manage to record preferences.
              </Text>
            ) : (
              members.map((m) => (
                <View key={m.id} style={styles.memberReactionRow}>
                  <Text style={styles.memberName}>{m.display_name}</Text>
                  <ReactionChips value={newFormReaction(m.id)} onChange={(r) => setNewFormReaction(m.id, r)} />
                </View>
              ))
            )}
          </View>

          <PrimaryButton onPress={() => void addDishWithReactions()} loading={addSaving}>
            Add dish
          </PrimaryButton>
        </View>

        <View style={styles.dishListHeaderBlock}>
          <View style={styles.listHeader}>
            <Text style={styles.listTitle}>Your dishes</Text>
            {sortedDishes.length > 0 ? (
              <Text style={styles.listCount}>
                {dishSearchQuery.trim()
                  ? `${filteredSortedDishes.length} of ${sortedDishes.length} recipes`
                  : `${sortedDishes.length} ${sortedDishes.length === 1 ? 'recipe' : 'recipes'}`}
              </Text>
            ) : null}
          </View>
          {sortedDishes.length > 0 ? (
            <View style={styles.searchBarOuter}>
              <View style={styles.searchIconWrap} pointerEvents="none">
                <Ionicons name="search" size={18} color={ui.marketSearchIcon} />
              </View>
              <TextInput
                value={dishSearchQuery}
                onChangeText={setDishSearchQuery}
                placeholder="Search your dishes…"
                placeholderTextColor={ui.marketSearchPlaceholder}
                accessibilityLabel="Search your dishes by name or notes"
                style={[
                  styles.dishSearchInput,
                  dishSearchQuery.length > 0 ? styles.dishSearchInputWithClear : null,
                ]}
              />
              {dishSearchQuery.length > 0 ? (
                <Pressable
                  style={styles.searchClearBtn}
                  onPress={() => setDishSearchQuery('')}
                  accessibilityRole="button"
                  accessibilityLabel="Clear search"
                  hitSlop={8}>
                  <Ionicons name="close" size={22} color={ui.marketSearchIcon} />
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>

        {sortedDishes.length === 0 ? (
          <View style={styles.emptyCard}>
            <View style={styles.emptyIconCircle}>
              <Ionicons name="restaurant-outline" size={36} color={c.dashed} />
            </View>
            <Text style={styles.emptyTitle}>No dishes yet</Text>
            <Text style={styles.emptyBody}>Use the form above to add your first family recipe.</Text>
          </View>
        ) : filteredSortedDishes.length === 0 ? (
          <Text style={styles.searchEmptyHint}>No dishes match your search. Try a different name or note.</Text>
        ) : (
          <View style={styles.dishList}>
            {filteredSortedDishes.map((d) => (
              <View key={d.id} style={styles.dishCard}>
                <View style={styles.dishCardTop}>
                  {hasImageUrl(d.image_url) ? (
                    <Image
                      source={{ uri: d.image_url! }}
                      style={styles.dishThumb}
                      contentFit="cover"
                    />
                  ) : (
                    <View style={styles.dishThumbPlaceholder}>
                      <Ionicons name="image-outline" size={28} color={c.dashed} />
                    </View>
                  )}
                  <View style={styles.dishCardMain}>
                    <Text style={styles.dishName} numberOfLines={2}>
                      {d.name}
                    </Text>
                    {d.notes ? (
                      <Text style={styles.dishNotes} numberOfLines={3}>
                        {d.notes}
                      </Text>
                    ) : (
                      <Text style={styles.dishNotesMuted}>No notes</Text>
                    )}
                  </View>
                  <View style={styles.dishActions}>
                    <Pressable
                      onPress={() => openEdit(d)}
                      style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.85 }]}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Edit ${d.name}`}>
                      <PencilIcon color={c.body} size={20} />
                    </Pressable>
                    <Pressable
                      onPress={() => confirmDelete(d)}
                      style={({ pressed }) => [styles.iconBtn, pressed && { opacity: 0.85 }]}
                      hitSlop={8}
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${d.name}`}>
                      <TrashIcon color={ui.danger} size={20} />
                    </Pressable>
                  </View>
                </View>

                <View style={styles.prefsSection}>
                  <Text style={styles.prefsTitle}>Tastes</Text>
                  {members.length === 0 ? (
                    <Text style={styles.hintMuted}>
                      Add family members under Manage to record how they feel about this dish.
                    </Text>
                  ) : (
                    members.map((m) => (
                      <View key={m.id} style={styles.memberReactionRow}>
                        <Text style={styles.memberName}>{m.display_name}</Text>
                        <ReactionChips
                          value={reactionFor(d.id, m.id)}
                          onChange={(r) => void setMemberReaction(d.id, m.id, r)}
                        />
                      </View>
                    ))
                  )}
                </View>
              </View>
            ))}
          </View>
        )}
      </ScrollView>

      <Modal visible={!!editingDish} animationType="slide" transparent onRequestClose={closeEdit}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={modalStyles.modalRoot}>
          <View style={modalStyles.modalBackdrop}>
            <Pressable style={StyleSheet.absoluteFill} onPress={closeEdit} accessibilityLabel="Close" />
            <View style={styles.sheet}>
              <View style={styles.sheetHandle} />
              <Text style={styles.sheetTitle}>Edit dish</Text>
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
                  minH={80}
                  maxLength={familyDishFields.notes.maxLength}
                />
                <OutlineButton onPress={() => void pickEditImage()} size="md" mb="$3">
                  {editImageUri ? 'Change photo' : 'Replace photo (optional)'}
                </OutlineButton>
                {editImageUri ?? editingDish?.image_url ? (
                  <Image
                    source={{ uri: editImageUri ?? editingDish!.image_url! }}
                    style={styles.photoPreview}
                    contentFit="cover"
                  />
                ) : null}
                <PrimaryButton onPress={() => void saveEdit()} loading={editSaving}>
                  Save changes
                </PrimaryButton>
                <View style={{ marginTop: 12 }}>
                  <OutlineButton onPress={closeEdit} isDisabled={editSaving}>
                    Cancel
                  </OutlineButton>
                </View>
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: DISHES_PAGE_BG },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 0,
    maxWidth: 720,
    width: '100%',
    alignSelf: 'center',
  },
  heroGradient: {
    marginHorizontal: -24,
    paddingHorizontal: 24,
    paddingTop: 0,
    paddingBottom: 20,
    marginBottom: 8,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  /** Same idea as order-history `header`: hero tint behind nav (marketplace hero top). */
  pageHeader: {
    backgroundColor: DISHES_PAGE_BG,
    paddingBottom: 8,
    zIndex: 1,
  },
  pageHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
  },
  pageHeaderSide: {
    width: GLASS_BACK_SIZE,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  pageHeaderTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 18,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.36,
    color: c.ink,
  },
  glassBackButton: {
    width: GLASS_BACK_SIZE,
    height: GLASS_BACK_SIZE,
    borderRadius: GLASS_BACK_RADIUS,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  backGlassFallback: {
    backgroundColor: 'rgba(255, 255, 255, 0.82)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.06)',
  },
  backHit: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  guestWrap: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    gap: 16,
  },
  loaderWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 24,
  },
  topSection: {
    paddingTop: 8,
    gap: 16,
  },
  breadcrumbRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  crumbMuted: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: c.body,
  },
  crumbChevron: {
    marginTop: 1,
  },
  crumbActive: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: c.rust,
  },
  pageHeadingBlock: {
    gap: 8,
  },
  heroSubtitle: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '400',
    color: c.body,
    maxWidth: 512,
  },
  tipCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: c.cardSoft,
    borderWidth: 1,
    borderColor: c.border,
    marginBottom: 24,
  },
  tipIcon: {
    marginTop: 1,
  },
  tipText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 21,
    color: c.body,
    fontWeight: '500',
  },
  formCard: {
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: c.dashed,
    borderRadius: 16,
    backgroundColor: c.cardSoft,
    padding: 18,
    marginBottom: 32,
    gap: 4,
  },
  formCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  formCardTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: c.ink,
  },
  photoPicker: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.card,
    marginTop: 8,
    marginBottom: 4,
  },
  photoPickerText: {
    fontSize: 15,
    fontWeight: '600',
    color: c.rust,
  },
  photoPreview: {
    width: '100%',
    height: PHOTO_PREVIEW_H,
    borderRadius: 12,
    marginTop: 12,
    marginBottom: 8,
    backgroundColor: ui.surface2,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: c.body,
    marginTop: 16,
    marginBottom: 12,
  },
  memberReactionsBlock: {
    gap: 16,
    marginBottom: 16,
  },
  memberReactionRow: {
    gap: 8,
  },
  memberName: {
    fontSize: 14,
    fontWeight: '600',
    color: c.ink,
  },
  hintMuted: {
    fontSize: 14,
    lineHeight: 21,
    color: c.body,
    opacity: 0.85,
  },
  reactionChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  reactionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  chipOff: {
    backgroundColor: c.card,
    borderColor: c.mutedLine,
  },
  chipLikeOn: {
    backgroundColor: 'rgba(22, 163, 74, 0.12)',
    borderColor: c.like,
  },
  chipNeutralOn: {
    backgroundColor: 'rgba(100, 116, 139, 0.12)',
    borderColor: 'rgba(100, 116, 139, 0.45)',
  },
  chipDislikeOn: {
    backgroundColor: 'rgba(220, 38, 38, 0.1)',
    borderColor: c.dislike,
  },
  reactionChipLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: c.body,
  },
  dishListHeaderBlock: {
    gap: 12,
    width: '100%',
    marginBottom: 14,
  },
  listHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 12,
  },
  listTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: c.ink,
  },
  listCount: {
    fontSize: 13,
    fontWeight: '600',
    color: c.body,
    opacity: 0.85,
  },
  searchBarOuter: {
    height: 56,
    alignSelf: 'stretch',
    borderRadius: 12,
    backgroundColor: ui.marketSearchBg,
    position: 'relative',
  },
  searchIconWrap: {
    position: 'absolute',
    left: 16,
    top: 0,
    bottom: 0,
    width: 18,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1,
  },
  searchClearBtn: {
    position: 'absolute',
    right: 10,
    top: 0,
    bottom: 0,
    width: 40,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 2,
  },
  dishSearchInput: {
    width: '100%',
    height: 56,
    paddingLeft: 48,
    paddingRight: 16,
    paddingTop: 17,
    paddingBottom: 17,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '500',
    color: ui.marketCardTitle,
    ...Platform.select({ android: { textAlignVertical: 'center' as const } }),
  },
  dishSearchInputWithClear: {
    paddingRight: 48,
  },
  searchEmptyHint: {
    fontSize: 15,
    lineHeight: 22,
    color: c.body,
    opacity: 0.85,
    marginBottom: 8,
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 24,
    borderRadius: 16,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    marginBottom: 24,
  },
  emptyIconCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: c.cardSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: c.ink,
    marginBottom: 6,
  },
  emptyBody: {
    fontSize: 15,
    lineHeight: 22,
    color: c.body,
    textAlign: 'center',
    maxWidth: 280,
  },
  dishList: {
    gap: 20,
    paddingBottom: 8,
  },
  dishCard: {
    borderRadius: 16,
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.border,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.06,
        shadowRadius: 10,
      },
      android: { elevation: 2 },
      default: {},
    }),
  },
  dishCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 14,
    gap: 12,
  },
  dishThumb: {
    width: DISH_THUMB,
    height: DISH_THUMB,
    borderRadius: 12,
    backgroundColor: ui.surface2,
  },
  dishThumbPlaceholder: {
    width: DISH_THUMB,
    height: DISH_THUMB,
    borderRadius: 12,
    backgroundColor: c.cardSoft,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: c.dashed,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dishCardMain: {
    flex: 1,
    minWidth: 0,
    gap: 4,
    paddingTop: 2,
  },
  dishName: {
    fontSize: 17,
    fontWeight: '700',
    color: c.ink,
    lineHeight: 22,
  },
  dishNotes: {
    fontSize: 14,
    lineHeight: 20,
    color: c.body,
  },
  dishNotesMuted: {
    fontSize: 14,
    lineHeight: 20,
    color: c.body,
    opacity: 0.55,
    fontStyle: 'italic',
  },
  dishActions: {
    gap: 4,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: c.cardSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  prefsSection: {
    borderTopWidth: 1,
    borderTopColor: c.mutedLine,
    backgroundColor: ui.surface2,
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 14,
  },
  prefsTitle: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: c.body,
    opacity: 0.9,
  },
  sheet: {
    backgroundColor: ui.marketLightBg,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1,
    borderColor: c.border,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
    maxHeight: '90%',
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(100, 116, 139, 0.35)',
    marginBottom: 16,
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: c.ink,
    marginBottom: 16,
    letterSpacing: -0.4,
  },
});

function DishesStackHeader({
  insets,
  onBack,
}: {
  insets: { top: number; left: number; right: number; bottom: number };
  onBack: () => void;
}) {
  return (
    <View
      style={[
        styles.pageHeader,
        {
          paddingTop: insets.top,
          paddingLeft: Math.max(insets.left, 16),
          paddingRight: Math.max(insets.right, 16),
        },
      ]}>
      <View style={styles.pageHeaderRow}>
        <View style={styles.pageHeaderSide}>
          <DishBackButtonChrome style={styles.glassBackButton}>
            <Pressable
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Go back"
              hitSlop={12}
              style={styles.backHit}>
              <Ionicons name="chevron-back" size={26} color={c.rust} />
            </Pressable>
          </DishBackButtonChrome>
        </View>
        <Text style={styles.pageHeaderTitle} numberOfLines={1}>
          Dishes
        </Text>
        <View style={styles.pageHeaderSide} />
      </View>
    </View>
  );
}
