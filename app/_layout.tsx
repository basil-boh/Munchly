import { DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { Stack, useRouter } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { enableFreeze } from 'react-native-screens';

enableFreeze(false);

import { FlyToCartHost } from '@/components/FlyToCart';
import { RootErrorBoundary } from '@/components/RootErrorBoundary';
import { ui } from '@/components/ui/theme';
import { GluestackAppProvider } from '@/components/ui/GluestackAppProvider';
import { ToastHost } from '@/components/ui/Toast';
import { AuthProvider } from '@/contexts/AuthContext';
import { CartProvider } from '@/contexts/CartContext';
import { hasSeenOnboarding } from '@/lib/onboarding';
import { initSentry, wrapRoot } from '@/lib/sentry';

initSentry();

export { ErrorBoundary } from 'expo-router';

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

// SplashScreen.preventAutoHideAsync();

function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require('../assets/fonts/SpaceMono-Regular.ttf'),
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  /*
  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);
  */

  if (!loaded) {
    return null;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <RootErrorBoundary>
          <GluestackAppProvider>
            <AuthProvider>
              <CartProvider>
                <RootLayoutNav />
                <FlyToCartHost />
                <ToastHost />
              </CartProvider>
            </AuthProvider>
          </GluestackAppProvider>
        </RootErrorBoundary>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const navigationTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: ui.screenBg,
    card: ui.screenBg,
    text: ui.text,
    border: ui.border,
    primary: ui.accent,
  },
};

function RootLayoutNav() {
  const router = useRouter();

  // First-launch onboarding redirect — runs once after mount. Doesn't block
  // initial paint; brief frame of marketplace might appear, then we replace.
  useEffect(() => {
    let cancelled = false;
    void hasSeenOnboarding().then((seen) => {
      if (cancelled) return;
      if (!seen) router.replace('/onboarding' as never);
    });
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <ThemeProvider value={navigationTheme}>
      <Stack screenOptions={{ detachInactiveScreens: false, freezeOnBlur: false } as any}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="onboarding"
          options={{ headerShown: false, gestureEnabled: false, animation: 'fade' }}
        />
        <Stack.Screen name="login" options={{ headerShown: false, presentation: 'modal' }} />
        <Stack.Screen name="checkout-complete" options={{ headerShown: false }} />
        <Stack.Screen name="checkout-cancel" options={{ headerShown: false }} />
        <Stack.Screen name="chat/[orderId]" options={{ headerShown: false }} />
        <Stack.Screen name="legal" options={{ headerShown: false }} />
        <Stack.Screen name="support" options={{ headerShown: false }} />
        <Stack.Screen name="report" options={{ headerShown: false, presentation: 'modal' }} />
        <Stack.Screen name="auth" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="reserve/[storeId]" options={{ headerShown: false }} />
        <Stack.Screen name="reservations" options={{ headerShown: false }} />
      </Stack>
    </ThemeProvider>
  );
}

export default wrapRoot(RootLayout);
