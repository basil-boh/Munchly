import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useAuth } from '@/contexts/AuthContext';
import { fetchUnreadCountsByOrder, subscribeToUserInboxEvents } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';

type UnreadCounts = Record<string, number>;

type UseUnreadOrderCountsResult = {
  counts: UnreadCounts;
  total: number;
  refresh: () => Promise<void>;
};

// Module-level event bus so screens can announce "I just marked X as read"
// and every mounted useUnreadOrderCounts instance can reconcile immediately.
type Listener = (orderId: string | null) => void;
const listeners = new Set<Listener>();

/** Called by the chat screen right after markConversationRead succeeds. */
export function notifyConversationRead(orderId: string): void {
  for (const l of listeners) l(orderId);
}

/**
 * Live per-order unread message counts for the current user.
 * Subscribes to message inserts/updates (RLS-scoped) and refetches on any change.
 * Also listens to an in-app event bus so optimistic read-clears propagate instantly,
 * and refetches on screen focus to stay fresh when realtime drops events.
 */
export function useUnreadOrderCounts(): UseUnreadOrderCountsResult {
  const { user } = useAuth();
  const [counts, setCounts] = useState<UnreadCounts>({});
  const pendingRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const userId = user?.id ?? null;

  const refresh = useCallback(async () => {
    if (!userId || !isSupabaseConfigured) {
      setCounts({});
      return;
    }
    try {
      const next = await fetchUnreadCountsByOrder(userId);
      setCounts(next);
    } catch {
      // Leave previous state on transient failures.
    }
  }, [userId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Refetch whenever the host screen regains focus (e.g. on return from chat).
  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh]),
  );

  useEffect(() => {
    if (!userId || !isSupabaseConfigured) return;
    const unsubscribe = subscribeToUserInboxEvents(() => {
      if (pendingRef.current) clearTimeout(pendingRef.current);
      pendingRef.current = setTimeout(() => {
        void refresh();
      }, 150);
    });
    return () => {
      if (pendingRef.current) clearTimeout(pendingRef.current);
      unsubscribe();
    };
  }, [userId, refresh]);

  // In-app bus: when someone marks an order as read, clear it locally now
  // and also refetch (cheap) to stay authoritative.
  useEffect(() => {
    const listener: Listener = (orderId) => {
      if (orderId) {
        setCounts((prev) => {
          if (!prev[orderId]) return prev;
          const { [orderId]: _drop, ...rest } = prev;
          return rest;
        });
      }
      void refresh();
    };
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, [refresh]);

  const total = Object.values(counts).reduce((s, n) => s + n, 0);
  return { counts, total, refresh };
}
