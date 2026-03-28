import { Stack } from 'expo-router';
import { Platform } from 'react-native';

import { useColorScheme } from '@/components/useColorScheme';
import { nativeStackScreenOptions } from '@/constants/Navigation';

export default function LocationStackLayout() {
  const colorScheme = useColorScheme();

  if (Platform.OS === 'ios') {
    return (
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
      </Stack>
    );
  }

  const header = nativeStackScreenOptions(colorScheme);
  return (
    <Stack screenOptions={header}>
      <Stack.Screen name="index" options={{ title: 'Location', headerLargeTitle: false }} />
    </Stack>
  );
}
