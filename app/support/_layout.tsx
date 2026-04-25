import { Stack } from 'expo-router';

export default function SupportStackLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="feedback" />
    </Stack>
  );
}
