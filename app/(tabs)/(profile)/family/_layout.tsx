import { Stack } from 'expo-router';
import { Platform } from 'react-native';

import { useColorScheme } from '@/components/useColorScheme';
import { nativeStackScreenOptions } from '@/constants/Navigation';

export default function FamilyStackLayout() {
  const colorScheme = useColorScheme();
  const nativeHeader = nativeStackScreenOptions(colorScheme);

  return (
    <Stack screenOptions={nativeHeader}>
      <Stack.Screen
        name="index"
        options={{
          title: 'Family',
          ...(Platform.OS === 'ios' ? { headerShown: false } : {}),
        }}
      />
      <Stack.Screen name="members" options={{ title: 'Members' }} />
      <Stack.Screen name="dishes" options={{ title: 'Dishes' }} />
      <Stack.Screen name="preferences" options={{ title: 'Tastes' }} />
    </Stack>
  );
}
