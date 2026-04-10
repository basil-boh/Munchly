import { Stack } from 'expo-router';

export default function MarketplaceStackLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, animation: 'slide_from_right' }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="listing/[id]" />
      <Stack.Screen name="store/[id]" />
      <Stack.Screen name="cart" />
      <Stack.Screen name="checkout" />
      <Stack.Screen name="order-progress" />
    </Stack>
  );
}
