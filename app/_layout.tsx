import { DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { enableFreeze } from 'react-native-screens';

enableFreeze(false);

import { FlyToCartHost } from '@/components/FlyToCart';
import { ui } from '@/components/ui/theme';
import { GluestackAppProvider } from '@/components/ui/GluestackAppProvider';
import { ToastHost } from '@/components/ui/Toast';
import { AuthProvider } from '@/contexts/AuthContext';
import { CartProvider } from '@/contexts/CartContext';

export { ErrorBoundary } from 'expo-router';

export const unstable_settings = {
  initialRouteName: '(tabs)',
};

// SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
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
        <GluestackAppProvider>
          <AuthProvider>
            <CartProvider>
              <RootLayoutNav />
              <FlyToCartHost />
              <ToastHost />
            </CartProvider>
          </AuthProvider>
        </GluestackAppProvider>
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
  return (
    <ThemeProvider value={navigationTheme}>
      <Stack screenOptions={{ detachInactiveScreens: false, freezeOnBlur: false } as any}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="login" options={{ headerShown: false, presentation: 'modal' }} />
        <Stack.Screen name="checkout-complete" options={{ headerShown: false }} />
        <Stack.Screen name="checkout-cancel" options={{ headerShown: false }} />
        <Stack.Screen name="chat/[orderId]" options={{ headerShown: false }} />
        <Stack.Screen name="legal" options={{ headerShown: false }} />
        <Stack.Screen name="support" options={{ headerShown: false }} />
      </Stack>
    </ThemeProvider>
  );
}
