import { Box, HStack, Spinner, Text, VStack } from '@gluestack-ui/themed';
import * as Haptics from 'expo-haptics';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Platform } from 'react-native';

import { screenEdgesForTabs } from '@/constants/Navigation';

import { BackLink, GhostDangerButton, MutedText, PrimaryButton, Screen } from '@/components/ui';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import {
    addFamilyMember,
    createFamily,
    deleteFamilyMember,
    ensureUserProfile,
    fetchMembers,
    fetchMyFamilies,
    requireAuthedUserId,
} from '@/lib/api';
import { familyMemberFields } from '@/lib/prestoStyle';
import { toast } from '@/lib/toast';
import type { FamilyMember } from '@/lib/types';
import { FormControl, FormControlLabel, FormControlLabelText, Input, InputField } from '@gluestack-ui/themed';

export default function FamilyMembersScreen() {
  const router = useRouter();
  const { user, configured } = useAuth();
  const [familyId, setFamilyId] = useState<string | null>(null);
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [name, setName] = useState('');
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
      setMembers(await fetchMembers(id));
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

  async function add() {
    if (!familyId || !name.trim()) return;
    try {
      await addFamilyMember(familyId, name.trim());
      setName('');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setMembers(await fetchMembers(familyId));
    } catch (e) {
      toast.error({ title: 'Could not add', message: e instanceof Error ? e.message : 'Try again' });
    }
  }

  async function removeMember(id: string) {
    try {
      await deleteFamilyMember(id);
      void Haptics.selectionAsync();
      if (familyId) setMembers(await fetchMembers(familyId));
    } catch (e) {
      toast.error({ title: 'Could not remove', message: e instanceof Error ? e.message : 'Try again' });
    }
  }

  if (!configured || !user) {
    return (
      <Screen safeAreaEdges={screenEdgesForTabs()}>
        <VStack flex={1} justifyContent="center" px="$5" space="md">
          <MutedText textAlign="center">Sign in to manage members.</MutedText>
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
        <HStack space="sm" alignItems="center" mb="$4">
          <Box flex={1}>
            <FormControl>
              <FormControlLabel mb="$1">
                <FormControlLabelText color={ui.label} fontWeight="$semibold">
                  {familyMemberFields.display_name.label}
                </FormControlLabelText>
              </FormControlLabel>
              <Input variant="outline" borderColor={ui.border} bg={ui.screenBg}>
                <InputField
                  placeholder="Name"
                  placeholderTextColor={ui.textMuted}
                  value={name}
                  onChangeText={setName}
                  maxLength={familyMemberFields.display_name.maxLength}
                  color={ui.text}
                />
              </Input>
            </FormControl>
          </Box>
          <Box flexShrink={0} minWidth={88}>
            <PrimaryButton size="md" onPress={() => void add()}>
              Add
            </PrimaryButton>
          </Box>
        </HStack>
        <FlatList<FamilyMember>
          style={{ flex: 1 }}
          data={members}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ paddingBottom: 40 }}
          ListEmptyComponent={<MutedText>No members yet.</MutedText>}
          renderItem={({ item }) => (
            <HStack justifyContent="space-between" alignItems="center" py="$3.5" borderBottomWidth={1} borderColor={ui.border}>
              <Text color={ui.text} fontWeight="$semibold" fontSize="$md">
                {item.display_name}
              </Text>
              <GhostDangerButton onPress={() => removeMember(item.id)}>Remove</GhostDangerButton>
            </HStack>
          )}
        />
      </VStack>
    </Screen>
  );
}
