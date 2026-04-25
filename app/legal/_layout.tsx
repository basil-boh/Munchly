import { Stack } from 'expo-router';

export default function LegalStackLayout() {
  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="[key]" />
    </Stack>
  );
}
