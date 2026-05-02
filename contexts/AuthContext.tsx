import type { Session, User } from '@supabase/supabase-js';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Platform } from 'react-native';

import { isSupabaseConfigured } from '@/lib/env';
import { setSentryUser } from '@/lib/sentry';
import { supabase } from '@/lib/supabase';

type AuthContextValue = {
  session: Session | null;
  user: User | null;
  loading: boolean;
  configured: boolean;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUp: (email: string, password: string, displayName?: string) => Promise<{ error: Error | null }>;
  signInWithGoogle: () => Promise<{ error: Error | null }>;
  signInWithApple: () => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<{ error: Error | null }>;
  /** Sends a password reset email; the link deep-links into /auth/reset-password. */
  resetPassword: (email: string) => Promise<{ error: Error | null }>;
  /** Updates the current user's password (requires an active recovery session). */
  updatePassword: (newPassword: string) => Promise<{ error: Error | null }>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!cancelled) {
          setSession(data.session ?? null);
          setSentryUser(data.session?.user ? { id: data.session.user.id } : null);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSession(null);
          setSentryUser(null);
          setLoading(false);
        }
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setSentryUser(next?.user ? { id: next.user.id } : null);
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error ? new Error(error.message) : null };
  }, []);

  const signUp = useCallback(async (email: string, password: string, displayName?: string) => {
    /** Sends users back into the app via the `munchly://` scheme after they tap the confirmation link. */
    const emailRedirectTo = Linking.createURL('auth/confirmed');
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { display_name: displayName }, emailRedirectTo },
    });
    return { error: error ? new Error(error.message) : null };
  }, []);

  const completeOAuthRedirect = useCallback(async (provider: 'google' | 'apple') => {
    const redirectUrl = Linking.createURL('auth/callback');

    const { data, error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: redirectUrl, skipBrowserRedirect: true },
    });

    if (error || !data.url) return { error: error ? new Error(error.message) : new Error('No OAuth URL returned') };

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectUrl);

    if (result.type !== 'success') return { error: null };

    const returnUrl = result.url;
    const hashIdx = returnUrl.indexOf('#');
    const baseUrl = hashIdx >= 0 ? returnUrl.slice(0, hashIdx) : returnUrl;
    const fragment = hashIdx >= 0 ? returnUrl.slice(hashIdx + 1) : '';

    let code: string | null = null;
    try {
      code = new URL(baseUrl).searchParams.get('code');
    } catch {
      /* non-standard URL; fall through to fragment parsing */
    }

    if (code) {
      const { error: exchangeErr } = await supabase.auth.exchangeCodeForSession(code);
      return { error: exchangeErr ? new Error(exchangeErr.message) : null };
    }

    if (!fragment) return { error: new Error('No auth tokens in response') };

    const params = new URLSearchParams(fragment);
    const accessToken = params.get('access_token');
    const refreshToken = params.get('refresh_token');

    if (!accessToken || !refreshToken) return { error: new Error('Missing tokens in response') };

    const { error: sessionErr } = await supabase.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });

    return { error: sessionErr ? new Error(sessionErr.message) : null };
  }, []);

  const signInWithGoogle = useCallback(async () => {
    try {
      return await completeOAuthRedirect('google');
    } catch (e) {
      return { error: e instanceof Error ? e : new Error('Google sign-in failed') };
    }
  }, [completeOAuthRedirect]);

  const signInWithApple = useCallback(async () => {
    try {
      if (Platform.OS !== 'ios') {
        return await completeOAuthRedirect('apple');
      }

      const available = await AppleAuthentication.isAvailableAsync();
      if (!available) {
        return { error: new Error('Sign in with Apple is not available on this device') };
      }

      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });

      const idToken = credential.identityToken;
      if (!idToken) {
        return { error: new Error('Apple did not return an identity token') };
      }

      const { error } = await supabase.auth.signInWithIdToken({
        provider: 'apple',
        token: idToken,
      });

      if (error) {
        return { error: new Error(error.message) };
      }

      if (credential.fullName) {
        const { givenName, familyName, middleName } = credential.fullName;
        const nameParts = [givenName, middleName, familyName].filter(Boolean) as string[];
        const fullName = nameParts.join(' ');
        if (fullName) {
          await supabase.auth.updateUser({
            data: {
              full_name: fullName,
              given_name: givenName ?? undefined,
              family_name: familyName ?? undefined,
            },
          });
        }
      }

      return { error: null };
    } catch (e) {
      if (typeof e === 'object' && e !== null && 'code' in e) {
        const code = (e as { code?: string }).code;
        if (code === 'ERR_REQUEST_CANCELED') {
          return { error: null };
        }
      }
      return { error: e instanceof Error ? e : new Error('Apple sign-in failed') };
    }
  }, [completeOAuthRedirect]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
  }, []);

  const deleteAccount = useCallback(async () => {
    try {
      const { error } = await supabase.functions.invoke('delete-account', {
        method: 'POST',
      });
      if (error) {
        return { error: new Error(error.message) };
      }
      await supabase.auth.signOut();
      return { error: null };
    } catch (e) {
      return { error: e instanceof Error ? e : new Error('Failed to delete account') };
    }
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    const redirectTo = Linking.createURL('auth/reset-password');
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo });
    return { error: error ? new Error(error.message) : null };
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    return { error: error ? new Error(error.message) : null };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      user: session?.user ?? null,
      loading,
      configured: isSupabaseConfigured,
      signIn,
      signUp,
      signInWithGoogle,
      signInWithApple,
      signOut,
      deleteAccount,
      resetPassword,
      updatePassword,
    }),
    [
      session,
      loading,
      signIn,
      signUp,
      signInWithGoogle,
      signInWithApple,
      signOut,
      deleteAccount,
      resetPassword,
      updatePassword,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
