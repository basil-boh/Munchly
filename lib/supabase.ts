import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { isSupabaseConfigured, supabaseAnonKey, supabaseUrl } from '@/lib/env';

const fallbackUrl = 'https://placeholder.supabase.co';
const fallbackKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.e30.placeholder';

// SecureStore is native-only (iOS Keychain / Android Keystore). On web it is a
// no-op, so fall through to AsyncStorage (browser localStorage) there.
const isWeb = Platform.OS === 'web';

const secureStorageAdapter = {
  getItem: async (key: string): Promise<string | null> => {
    if (isWeb) return AsyncStorage.getItem(key);
    const stored = await SecureStore.getItemAsync(key);
    if (stored !== null) return stored;
    // One-time migration: prior builds persisted the session in AsyncStorage.
    // Move it into SecureStore on first read, then forget the legacy copy.
    const legacy = await AsyncStorage.getItem(key);
    if (legacy !== null) {
      await SecureStore.setItemAsync(key, legacy);
      await AsyncStorage.removeItem(key);
    }
    return legacy;
  },
  setItem: async (key: string, value: string): Promise<void> => {
    if (isWeb) {
      await AsyncStorage.setItem(key, value);
      return;
    }
    await SecureStore.setItemAsync(key, value);
  },
  removeItem: async (key: string): Promise<void> => {
    if (isWeb) {
      await AsyncStorage.removeItem(key);
      return;
    }
    await SecureStore.deleteItemAsync(key);
  },
};

export const supabase = createClient(
  isSupabaseConfigured ? supabaseUrl : fallbackUrl,
  isSupabaseConfigured ? supabaseAnonKey : fallbackKey,
  {
    auth: {
      storage: secureStorageAdapter,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  }
);
