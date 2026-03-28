import * as Haptics from 'expo-haptics';
import { Box, Button, ButtonText, HStack, Pressable, ScrollView, Spinner, Text, VStack } from '@gluestack-ui/themed';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Alert } from 'react-native';

import { ConfigBanner } from '@/components/ConfigBanner';
import { screenEdgesForIosHeaderlessTabRoot } from '@/constants/Navigation';
import {
  MutedText,
  OutlineButton,
  PrimaryButton,
  Screen,
  ScreenSubtitle,
  ScreenTitle,
  SectionLabel,
} from '@/components/ui';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import {
  createFamily,
  ensureUserProfile,
  fetchAttendees,
  fetchDishes,
  fetchMembers,
  fetchMyFamilies,
  fetchReactions,
  getOrCreateMenuNight,
  requireAuthedUserId,
  setAttendees,
} from '@/lib/api';
import { recommendedDishesForAttendees } from '@/lib/recommendations';
import type { DishReaction, Family, FamilyDish, FamilyMember } from '@/lib/types';

function localDateString(d: Date) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function loadErrorMessage(e: unknown): string {
  if (e instanceof Error && e.message) return e.message;
  if (typeof e === 'object' && e !== null && 'message' in e) {
    const m = (e as { message: unknown }).message;
    if (typeof m === 'string' && m.trim()) return m;
  }
  try {
    const s = JSON.stringify(e);
    if (s && s !== '{}') return s;
  } catch {
    /* ignore */
  }
  return 'Try again';
}

export default function FamilyHomeScreen() {
  const router = useRouter();
  const { user, configured } = useAuth();
  const [family, setFamily] = useState<Family | null>(null);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [dishes, setDishes] = useState<FamilyDish[]>([]);
  const [reactions, setReactions] = useState<DishReaction[]>([]);
  const [nightId, setNightId] = useState<string | null>(null);
  const [attendeeIds, setAttendeeIds] = useState<string[]>([]);
  const [nightDate, setNightDate] = useState(() => localDateString(new Date()));
  const [loading, setLoading] = useState(true);
  const loadGenerationRef = useRef(0);
  /** One successful fetch per `${familyId}-${nightDate}`; skips refetch when tab refocuses without changes. */
  const lastLoadedKeyRef = useRef<string | null>(null);
  const familyRef = useRef<Family | null>(null);
  familyRef.current = family;

  const load = useCallback(
    async (date: string) => {
      if (!configured || !user) {
        setLoading(false);
        return;
      }
      const gen = ++loadGenerationRef.current;
      const showFullScreenLoader = !familyRef.current;
      if (showFullScreenLoader) {
        setLoading(true);
      }
      try {
        const { id: uid, email } = await requireAuthedUserId();
        await ensureUserProfile(uid, email?.split('@')[0] ?? user?.email?.split('@')[0] ?? 'You');

        let families = await fetchMyFamilies();
        if (families.length === 0) {
          const f = await createFamily('My family', uid);
          families = [f];
        }
        const f0 = families[0];
        const [m, d, r] = await Promise.all([fetchMembers(f0.id), fetchDishes(f0.id), fetchReactions(f0.id)]);
        const night = await getOrCreateMenuNight(f0.id, date, uid);
        const att = await fetchAttendees(night.id);
        if (gen !== loadGenerationRef.current) return;

        setFamily(f0);
        setMembers(m);
        setDishes(d);
        setReactions(r);
        setNightId(night.id);
        const safeAtt = Array.isArray(att) ? att : [];
        setAttendeeIds(safeAtt.length ? safeAtt : m.map((x) => x.id));
        lastLoadedKeyRef.current = `${f0.id}-${date}`;
      } catch (e) {
        if (gen !== loadGenerationRef.current) return;
        console.error('Family load failed', e);
        Alert.alert('Could not load family', loadErrorMessage(e));
      } finally {
        if (gen === loadGenerationRef.current) {
          setLoading(false);
        }
      }
    },
    [configured, user]
  );

  useFocusEffect(
    useCallback(() => {
      if (!configured || !user) {
        lastLoadedKeyRef.current = null;
        return;
      }
      const fid = familyRef.current?.id ?? '';
      const key = `${fid}-${nightDate}`;
      if (lastLoadedKeyRef.current === key && fid) {
        return;
      }
      void load(nightDate);
    }, [configured, user, load, nightDate])
  );

  const recommendedIds = useMemo(() => {
    const dishIds = dishes.map((d) => d.id);
    return recommendedDishesForAttendees(dishIds, reactions, attendeeIds);
  }, [dishes, reactions, attendeeIds]);

  const recommended = useMemo(
    () => dishes.filter((d) => recommendedIds.includes(d.id)),
    [dishes, recommendedIds]
  );

  async function persistAttendees(next: string[]) {
    if (!nightId) return;
    setAttendeeIds(next);
    try {
      await setAttendees(nightId, next);
      void Haptics.selectionAsync();
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Try again');
    }
  }

  function toggleMember(id: string) {
    const on = attendeeIds.includes(id);
    const next = on ? attendeeIds.filter((x) => x !== id) : [...attendeeIds, id];
    void persistAttendees(next);
  }

  function shiftDay(delta: number) {
    const [y, m, d] = nightDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + delta);
    setNightDate(localDateString(dt));
  }

  if (!configured) {
    return (
      <Screen safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()}>
        <Box px="$5" pt="$3">
          <ConfigBanner />
        </Box>
      </Screen>
    );
  }

  if (!user) {
    return (
      <Screen safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()}>
        <VStack flex={1} justifyContent="center" px="$5" space="md">
          <MutedText textAlign="center" fontSize="$md">
            Sign in to plan meals and sync tastes for your household.
          </MutedText>
          <PrimaryButton onPress={() => router.push('/login')}>Sign in</PrimaryButton>
        </VStack>
      </Screen>
    );
  }

  if (loading) {
    return (
      <Screen safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()}>
        <Spinner size="large" color={ui.accent} mt="$20" alignSelf="center" />
      </Screen>
    );
  }

  return (
    <Screen safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()}>
      <ScrollView flex={1} contentContainerStyle={{ padding: 20, paddingBottom: 40 }}>
        <ScreenTitle>Who is home tonight?</ScreenTitle>
        <ScreenSubtitle>
          We only suggest dishes that every selected person is okay eating — anyone&apos;s &quot;dislike&quot; removes a
          dish for that night.
        </ScreenSubtitle>
        <HStack justifyContent="center" alignItems="center" space="lg" my="$3">
          <Button size="sm" variant="outline" borderColor={ui.accent} onPress={() => shiftDay(-1)}>
            <ButtonText color={ui.accent}>◀</ButtonText>
          </Button>
          <Text color={ui.text} fontWeight="$bold" fontSize="$md">
            {nightDate}
          </Text>
          <Button size="sm" variant="outline" borderColor={ui.accent} onPress={() => shiftDay(1)}>
            <ButtonText color={ui.accent}>▶</ButtonText>
          </Button>
        </HStack>
        <HStack flexWrap="wrap" gap="$2" mb="$3">
          {members.map((m) => {
            const on = attendeeIds.includes(m.id);
            return (
              <Pressable
                key={m.id}
                onPress={() => toggleMember(m.id)}
                px="$3"
                py="$2"
                rounded="$full"
                borderWidth={1}
                borderColor={on ? ui.accent : ui.border}
                bg={on ? ui.accent : ui.surface2}>
                <Text color={on ? ui.accentText : ui.label} fontWeight={on ? '$bold' : '$normal'} fontSize="$sm">
                  {m.display_name}
                </Text>
              </Pressable>
            );
          })}
        </HStack>
        {members.length === 0 ? (
          <Text color={ui.warning} fontSize="$sm" mb="$2">
            Add family members first.
          </Text>
        ) : null}
        <SectionLabel>Recommended tonight</SectionLabel>
        {attendeeIds.length === 0 ? (
          <MutedText>Select who is home to see safe ideas.</MutedText>
        ) : recommended.length === 0 ? (
          <MutedText>No dishes fit everyone. Add more home dishes or adjust tastes in Tastes.</MutedText>
        ) : (
          <VStack space="sm" mb="$3">
            {recommended.map((d) => (
              <Box key={d.id} py="$2.5" borderBottomWidth={1} borderColor={ui.border}>
                <Text color={ui.text} fontWeight="$bold" fontSize="$md">
                  {d.name}
                </Text>
                {d.notes ? (
                  <MutedText mt="$1" fontSize="$sm">
                    {d.notes}
                  </MutedText>
                ) : null}
              </Box>
            ))}
          </VStack>
        )}
        <VStack space="sm" mt="$4">
          <OutlineButton onPress={() => router.push('/family/members')}>Manage members</OutlineButton>
          <OutlineButton onPress={() => router.push('/family/dishes')}>Manage dishes</OutlineButton>
          <OutlineButton onPress={() => router.push('/family/preferences')}>Tastes (likes / dislikes)</OutlineButton>
        </VStack>
        {family ? (
          <MutedText mt="$6" fontSize="$xs">
            Household: {family.name}
          </MutedText>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
