import type { NativeStackNavigationOptions } from '@react-navigation/native-stack';
import { Platform } from 'react-native';
import type { Edge } from 'react-native-safe-area-context';

import { ui } from '@/components/ui/theme';

/**
 * Extra vertical padding so ScrollView/FlatList content clears the floating native tab bar
 * (~80–100pt). Pair with `safeAreaEdgesTabScreen()` (no bottom inset on `Screen`).
 */
export const TAB_BAR_SCROLL_END_PADDING = 96;

export function tabScrollContentPaddingBottom(insets: { bottom: number }): number {
  return TAB_BAR_SCROLL_END_PADDING + insets.bottom;
}

/**
 * Screens under the native tab navigator: top safe area only. Omit bottom inset on `Screen` so
 * content can extend edge-to-edge; use `tabScrollContentPaddingBottom` on scroll content instead.
 */
export function safeAreaEdgesTabScreen(): Edge[] {
  if (Platform.OS === 'web') return ['top', 'bottom'];
  return ['top'];
}

/** @deprecated Renamed — use `safeAreaEdgesTabScreen` */
export function screenEdgesForTabs(): Edge[] {
  return safeAreaEdgesTabScreen();
}

/** Tab roots without stack header — top inset only (see `safeAreaEdgesTabScreen`). */
export function screenEdgesForIosHeaderlessTabRoot(): Edge[] {
  return safeAreaEdgesTabScreen();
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
