import { Stack } from 'expo-router';
import { Platform } from 'react-native';

import { useColorScheme } from '@/components/useColorScheme';
import { nativeStackScreenOptions } from '@/constants/Navigation';

export default function SellStackLayout() {
  const colorScheme = useColorScheme();

  if (Platform.OS === 'ios') {
    return (
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="active-listings" />
        <Stack.Screen name="edit-listing/[id]" />
        <Stack.Screen name="order-details/[id]" />
        <Stack.Screen name="seller-dashboard" />
        <Stack.Screen name="manage-orders" />
        <Stack.Screen name="reviews" />
        <Stack.Screen name="private-dining" />
      </Stack>
    );
  }

  const header = nativeStackScreenOptions(colorScheme);
  return (
    <Stack screenOptions={header}>
      <Stack.Screen name="index" options={{ title: 'Sell', headerLargeTitle: false }} />
      <Stack.Screen name="active-listings" options={{ headerShown: false }} />
      <Stack.Screen name="edit-listing/[id]" options={{ title: 'Edit listing' }} />
      <Stack.Screen name="order-details/[id]" options={{ title: 'Order details' }} />
      <Stack.Screen name="seller-dashboard" options={{ headerShown: false }} />
      <Stack.Screen name="manage-orders" options={{ headerShown: false }} />
      <Stack.Screen name="reviews" options={{ headerShown: false }} />
      <Stack.Screen name="private-dining" options={{ headerShown: false }} />
    </Stack>
  );
}
