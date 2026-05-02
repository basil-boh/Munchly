import { Stack } from 'expo-router';

export default function AuthLayout() {
  return (
    <Stack screenOptions={{ headerShown: false, gestureEnabled: false }}>
      <Stack.Screen name="confirmed" />
      <Stack.Screen name="confirm-error" />
      <Stack.Screen name="forgot-password" options={{ gestureEnabled: true }} />
      <Stack.Screen name="reset-password" />
    </Stack>
  );
}
