import type { NativeStackNavigationOptions } from '@react-navigation/native-stack';
import { Platform } from 'react-native';
import type { Edge } from 'react-native-safe-area-context';

import { ui } from '@/components/ui/theme';

/** Stack shows a top bar — only bottom inset for home indicator / safe gesture area. */
export function screenEdgesForTabs(): Edge[] {
  if (Platform.OS === 'web') return ['top', 'bottom'];
  return ['bottom'];
}

/** Tab roots without stack header — status bar + bottom safe area. */
export function screenEdgesForIosHeaderlessTabRoot(): Edge[] {
  return ['top', 'bottom'];
}

export function nativeStackScreenOptions(
  _colorScheme: 'light' | 'dark' | null | undefined
): NativeStackNavigationOptions {
  return {
    headerShown: true,
    headerShadowVisible: Platform.OS === 'android',
    headerTintColor: ui.accent,
    headerTitleStyle: { color: ui.text, fontWeight: '600', fontSize: 17 },
    headerStyle: { backgroundColor: ui.screenBg },
  };
}
