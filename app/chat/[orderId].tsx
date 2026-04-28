import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen } from '@/components/ui/Screen';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import {
  fetchMessages,
  fetchOrderById,
  getOrCreateConversation,
  isChatOpenForOrder,
  markConversationRead,
  sendMessage,
  subscribeToConversation,
} from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import { formatTransactionId } from '@/lib/orderFormat';
import { toast } from '@/lib/toast';
import type { Conversation, Message, Order } from '@/lib/types';
import { notifyConversationRead } from '@/lib/useUnreadOrderCounts';

const INK = '#201A18';
const BODY = '#58423A';
const MUTED = '#78716C';
const ACCENT = '#A93702';
const PRIMARY = '#F26B38';
const BUBBLE_MINE_BG = '#F26B38';
const BUBBLE_MINE_FG = '#FFFFFF';
const BUBBLE_THEIRS_BG = '#F5F1EE';
const BUBBLE_THEIRS_FG = '#201A18';

function formatBubbleTime(iso: string): string {
  try {
    const d = new Date(iso);
    const now = new Date();
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    if (sameDay) {
      return d.toLocaleTimeString('en-SG', { hour: 'numeric', minute: '2-digit' });
    }
    return d.toLocaleString('en-SG', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  } catch {
    return iso;
  }
}

function counterpartyDisplay(order: Order, viewerIsBuyer: boolean): { name: string; avatarUrl: string | null } {
  if (viewerIsBuyer) {
    const storeName = order.seller?.store?.name?.trim();
    return {
      name: storeName || order.seller?.display_name?.trim() || 'Seller',
      avatarUrl: order.seller?.avatar_url ?? null,
    };
  }
  return {
    name: order.buyer?.display_name?.trim() || 'Customer',
    avatarUrl: order.buyer?.avatar_url ?? null,
  };
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function ChatScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { orderId } = useLocalSearchParams<{ orderId: string }>();
  const { user, loading: authLoading } = useAuth();

  const [order, setOrder] = useState<Order | null>(null);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const listRef = useRef<FlatList<Message>>(null);

  const viewerIsBuyer = !!(order && user?.id === order.buyer_id);
  const counterparty = useMemo(
    () => (order ? counterpartyDisplay(order, viewerIsBuyer) : null),
    [order, viewerIsBuyer],
  );

  const orderIsActive = order ? isChatOpenForOrder(order) : true;
  const locked = !!conversation?.locked || !orderIsActive;

  const load = useCallback(async () => {
    if (!orderId || !isSupabaseConfigured) {
      setLoadError('Messaging is not available right now.');
      setLoading(false);
      return;
    }
    if (authLoading) return;
    if (!user?.id) {
      setLoadError('Sign in to view this conversation.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const loadedOrder = await fetchOrderById(orderId);
      if (!loadedOrder) {
        setLoadError('Order not found or you do not have access.');
        setLoading(false);
        return;
      }
      if (loadedOrder.buyer_id !== user.id && loadedOrder.seller_id !== user.id) {
        setLoadError('You do not have access to this conversation.');
        setLoading(false);
        return;
      }
      setOrder(loadedOrder);
      const conv = await getOrCreateConversation(loadedOrder.id);
      setConversation(conv);
      const history = await fetchMessages(conv.id, { limit: 100 });
      setMessages(history);
      try {
        await markConversationRead(conv.id, user.id);
        notifyConversationRead(loadedOrder.id);
      } catch {
        // Non-fatal — badge will clear on next subscription update.
      }
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load conversation.');
    } finally {
      setLoading(false);
    }
  }, [orderId, user?.id, authLoading]);

  useEffect(() => {
    void load();
  }, [load]);

  // Realtime: incoming messages + lock flips.
  useEffect(() => {
    if (!conversation?.id) return;
    const convId = conversation.id;
    const unsubscribe = subscribeToConversation(convId, {
      onMessage: (m) => {
        setMessages((prev) => {
          if (prev.some((x) => x.id === m.id)) return prev;
          return [...prev, m];
        });
        if (user?.id && m.sender_id !== user.id) {
          void markConversationRead(convId, user.id)
            .then(() => {
              if (order?.id) notifyConversationRead(order.id);
            })
            .catch(() => {});
        }
      },
      onConversationUpdate: (c) => {
        setConversation(c);
      },
    });
    return unsubscribe;
  }, [conversation?.id]);

  // Keep newest visible (inverted list shows index 0 at bottom).
  const dataInverted = useMemo(() => messages.slice().reverse(), [messages]);

  const onSend = useCallback(async () => {
    const body = draft.trim();
    if (!body || !conversation?.id || !user?.id) return;
    if (locked) {
      toast.info({ title: 'Chat closed', message: 'Messaging is no longer available for this order.' });
      return;
    }
    setSending(true);
    const tempId = `temp-${Date.now()}`;
    const optimistic: Message = {
      id: tempId,
      conversation_id: conversation.id,
      sender_id: user.id,
      body,
      created_at: new Date().toISOString(),
      read_at: null,
    };
    setMessages((prev) => [...prev, optimistic]);
    setDraft('');
    try {
      const real = await sendMessage(conversation.id, user.id, body);
      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m.id !== tempId);
        if (withoutTemp.some((m) => m.id === real.id)) return withoutTemp;
        return [...withoutTemp, real];
      });
    } catch (e) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setDraft(body);
      toast.error({ title: 'Message not sent', message: e instanceof Error ? e.message : 'Please try again.' });
    } finally {
      setSending(false);
    }
  }, [draft, conversation?.id, user?.id, locked]);

  const renderItem = useCallback(
    ({ item }: { item: Message }) => {
      const mine = item.sender_id === user?.id;
      return (
        <View style={[styles.bubbleRow, mine ? styles.rowMine : styles.rowTheirs]}>
          <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
            <Text style={[styles.bubbleText, mine ? styles.bubbleTextMine : styles.bubbleTextTheirs]}>
              {item.body}
            </Text>
            <Text style={[styles.bubbleTime, mine ? styles.bubbleTimeMine : styles.bubbleTimeTheirs]}>
              {formatBubbleTime(item.created_at)}
            </Text>
          </View>
        </View>
      );
    },
    [user?.id],
  );

  const headerTitle = counterparty?.name ?? 'Chat';
  const headerSubtitle = order ? formatTransactionId(order.order_number) : '';

  return (
    <Screen variant="market" safeAreaEdges={['bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}>
        <LinearGradient
          colors={[ui.marketHeroFrom, ui.marketHeroTo]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={[
            styles.header,
            {
              paddingTop: insets.top + 6,
              paddingLeft: Math.max(insets.left, 16),
              paddingRight: Math.max(insets.right, 16),
            },
          ]}>
          <View style={styles.headerRow}>
            <Pressable
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/(marketplace)'))}
              hitSlop={12}
              accessibilityRole="button"
              accessibilityLabel="Back"
              style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.88 }]}>
              <Ionicons name="chevron-back" size={22} color={ACCENT} />
            </Pressable>
            <View style={styles.headerIdentity}>
              {counterparty?.avatarUrl ? (
                <Image source={{ uri: counterparty.avatarUrl }} style={styles.headerAvatar} contentFit="cover" />
              ) : (
                <View style={[styles.headerAvatar, styles.headerAvatarPlaceholder]}>
                  <Text style={styles.headerAvatarInitial}>{initialsOf(headerTitle)}</Text>
                </View>
              )}
              <View style={styles.headerTextCol}>
                <Text style={styles.headerTitle} numberOfLines={1}>
                  {headerTitle}
                </Text>
                {headerSubtitle ? (
                  <Text style={styles.headerSubtitle} numberOfLines={1}>
                    {headerSubtitle}
                  </Text>
                ) : null}
              </View>
            </View>
            <View style={styles.headerEnd} />
          </View>
        </LinearGradient>

        {loading ? (
          <View style={styles.centerFill}>
            <ActivityIndicator size="large" color={PRIMARY} />
            <Text style={styles.centerText}>Loading chat…</Text>
          </View>
        ) : loadError ? (
          <View style={styles.centerFill}>
            <Ionicons name="alert-circle-outline" size={36} color={MUTED} />
            <Text style={styles.errorTitle}>Can’t open chat</Text>
            <Text style={styles.errorBody}>{loadError}</Text>
          </View>
        ) : (
          <>
            <FlatList
              ref={listRef}
              data={dataInverted}
              inverted
              keyExtractor={(m) => m.id}
              renderItem={renderItem}
              contentContainerStyle={styles.listContent}
              keyboardShouldPersistTaps="handled"
              ListEmptyComponent={
                <View style={styles.emptyState}>
                  <Ionicons name="chatbubbles-outline" size={40} color={MUTED} />
                  <Text style={styles.emptyTitle}>No messages yet</Text>
                  <Text style={styles.emptyBody}>
                    {locked
                      ? 'Messaging is disabled for this order.'
                      : viewerIsBuyer
                        ? 'Say hi to the seller about your order.'
                        : 'Send a quick update to your customer.'}
                  </Text>
                </View>
              }
            />

            {locked ? (
              <View style={styles.lockedBanner}>
                <Ionicons name="lock-closed-outline" size={16} color={MUTED} />
                <Text style={styles.lockedText}>
                  {order?.status === 'cancelled'
                    ? 'This order was cancelled — messaging is disabled.'
                    : 'Order picked up — messaging is disabled.'}
                </Text>
              </View>
            ) : (
              <View style={[styles.composerWrap, { paddingBottom: Math.max(insets.bottom, 8) }]}>
                <View style={styles.composer}>
                  <TextInput
                    value={draft}
                    onChangeText={setDraft}
                    placeholder="Message…"
                    placeholderTextColor={MUTED}
                    style={styles.composerInput}
                    multiline
                    maxLength={2000}
                    editable={!sending}
                  />
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Send message"
                    disabled={sending || draft.trim().length === 0}
                    onPress={() => void onSend()}
                    style={({ pressed }) => [
                      styles.sendBtn,
                      (sending || draft.trim().length === 0) && styles.sendBtnDisabled,
                      pressed && { opacity: 0.88 },
                    ]}>
                    {sending ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Ionicons name="send" size={18} color="#FFFFFF" />
                    )}
                  </Pressable>
                </View>
              </View>
            )}
          </>
        )}
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: ui.marketLightBg },
  header: {
    paddingBottom: 12,
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.06)',
  },
  headerIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  headerAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: ui.surface2,
  },
  headerAvatarPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: ui.border,
  },
  headerAvatarInitial: { fontSize: 15, fontWeight: '700', color: MUTED },
  headerTextCol: { flex: 1, minWidth: 0 },
  headerTitle: { fontSize: 16, fontWeight: '800', color: INK, letterSpacing: -0.2 },
  headerSubtitle: {
    fontSize: 12,
    fontWeight: '600',
    color: MUTED,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginTop: 2,
  },
  headerEnd: { width: 40 },

  centerFill: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingHorizontal: 32,
  },
  centerText: { fontSize: 14, color: MUTED, fontWeight: '600' },
  errorTitle: { fontSize: 18, fontWeight: '800', color: INK, marginTop: 4 },
  errorBody: { fontSize: 14, color: BODY, textAlign: 'center', lineHeight: 21 },

  listContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 12,
    flexGrow: 1,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 10,
    transform: [{ scaleY: -1 }], // inverted list — keep readable
  },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: INK },
  emptyBody: { fontSize: 13, color: BODY, textAlign: 'center', lineHeight: 20 },

  bubbleRow: {
    flexDirection: 'row',
    marginVertical: 3,
  },
  rowMine: { justifyContent: 'flex-end' },
  rowTheirs: { justifyContent: 'flex-start' },
  bubble: {
    maxWidth: '82%',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 18,
  },
  bubbleMine: {
    backgroundColor: BUBBLE_MINE_BG,
    borderBottomRightRadius: 6,
  },
  bubbleTheirs: {
    backgroundColor: BUBBLE_THEIRS_BG,
    borderBottomLeftRadius: 6,
  },
  bubbleText: { fontSize: 15, lineHeight: 21 },
  bubbleTextMine: { color: BUBBLE_MINE_FG },
  bubbleTextTheirs: { color: BUBBLE_THEIRS_FG },
  bubbleTime: {
    fontSize: 10,
    marginTop: 4,
    fontWeight: '600',
  },
  bubbleTimeMine: { color: 'rgba(255,255,255,0.85)', textAlign: 'right' },
  bubbleTimeTheirs: { color: MUTED, textAlign: 'right' },

  lockedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(32,26,24,0.05)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(0,0,0,0.08)',
  },
  lockedText: { fontSize: 13, fontWeight: '600', color: BODY, flex: 1 },

  composerWrap: {
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(0,0,0,0.08)',
    backgroundColor: ui.marketLightBg,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  composerInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 140,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: ui.border,
    backgroundColor: ui.surface,
    fontSize: 15,
    lineHeight: 20,
    color: INK,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: PRIMARY,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: 'rgba(242,107,56,0.45)',
  },
});
