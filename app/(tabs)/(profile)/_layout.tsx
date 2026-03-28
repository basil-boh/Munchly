import { Stack } from 'expo-router';
import { Platform } from 'react-native';

import { useColorScheme } from '@/components/useColorScheme';
import { nativeStackScreenOptions } from '@/constants/Navigation';

export default function ProfileStackLayout() {
  const colorScheme = useColorScheme();

  if (Platform.OS === 'ios') {
    return (
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="order-history" />
        <Stack.Screen name="saved-artisans" />
        <Stack.Screen name="payment-methods" />
        <Stack.Screen name="family" options={{ headerShown: false }} />
      </Stack>
    );
  }

  const header = nativeStackScreenOptions(colorScheme);
  return (
    <Stack screenOptions={header}>
      <Stack.Screen name="index" options={{ title: 'Profile', headerLargeTitle: false }} />
      <Stack.Screen name="order-history" options={{ headerShown: false }} />
      <Stack.Screen name="saved-artisans" options={{ headerShown: false }} />
      <Stack.Screen name="payment-methods" options={{ headerShown: false }} />
      <Stack.Screen name="family" options={{ headerShown: false }} />
    </Stack>
  );
}
