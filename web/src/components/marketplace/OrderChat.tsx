"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  fetchMessages,
  fetchOrderById,
  getOrCreateConversation,
  isChatOpenForOrder,
  markConversationRead,
  sendMessage,
  subscribeToConversation,
} from "@/lib/api";
import { createClient } from "@/lib/supabase/client";
import { formatTransactionId } from "@/lib/orderFormat";
import type { Conversation, Message, Order } from "@/lib/types";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AlertCircle, ChevronLeft, Loader2, Lock, MessageCircle, Send } from "lucide-react";

const INK = "#201A18";
const BODY = "#58423A";
const MUTED = "#78716C";
const ACCENT = "#A93702";
const PRIMARY = "#F26B38";

function formatBubbleTime(iso: string): string {
  try {
    const d = new Date(iso);
    const now = new Date();
    const sameDay =
      d.getFullYear() === now.getFullYear() &&
      d.getMonth() === now.getMonth() &&
      d.getDate() === now.getDate();
    if (sameDay) {
      return d.toLocaleTimeString("en-SG", { hour: "numeric", minute: "2-digit" });
    }
    return d.toLocaleString("en-SG", {
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function counterpartyDisplay(
  order: Order,
  viewerIsBuyer: boolean
): { name: string; avatarUrl: string | null } {
  if (viewerIsBuyer) {
    const storeName = order.seller?.store?.name?.trim();
    return {
      name: storeName || order.seller?.display_name?.trim() || "Seller",
      avatarUrl: order.seller?.avatar_url ?? null,
    };
  }
  return {
    name: order.buyer?.display_name?.trim() || "Customer",
    avatarUrl: order.buyer?.avatar_url ?? null,
  };
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 1).toUpperCase();
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase();
}

type Props = { orderId: string };

export function OrderChat({ orderId }: Props) {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [order, setOrder] = useState<Order | null>(null);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);

  const listEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data: { user } }) => {
      setUserId(user?.id ?? null);
      setAuthLoading(false);
    });
  }, []);

  const viewerIsBuyer = !!(order && userId === order.buyer_id);
  const counterparty = useMemo(
    () => (order ? counterpartyDisplay(order, viewerIsBuyer) : null),
    [order, viewerIsBuyer]
  );

  const orderIsActive = order ? isChatOpenForOrder(order) : true;
  const locked = !!conversation?.locked || !orderIsActive;

  const load = useCallback(async () => {
    if (!orderId) {
      setLoadError("Missing order.");
      setLoading(false);
      return;
    }
    if (authLoading) return;
    if (!userId) {
      setLoadError("Sign in to view this conversation.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const loadedOrder = await fetchOrderById(orderId);
      if (!loadedOrder) {
        setLoadError("Order not found or you do not have access.");
        setLoading(false);
        return;
      }
      if (loadedOrder.buyer_id !== userId && loadedOrder.seller_id !== userId) {
        setLoadError("You do not have access to this conversation.");
        setLoading(false);
        return;
      }
      setOrder(loadedOrder);
      const conv = await getOrCreateConversation(loadedOrder.id);
      setConversation(conv);
      const history = await fetchMessages(conv.id, { limit: 100 });
      setMessages(history);
      try {
        await markConversationRead(conv.id, userId);
      } catch {
        /* non-fatal */
      }
    } catch (e) {
      setLoadError(
        e instanceof Error ? e.message : "Could not load conversation."
      );
    } finally {
      setLoading(false);
    }
  }, [orderId, userId, authLoading]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!conversation?.id || !userId) return;
    const convId = conversation.id;
    const unsubscribe = subscribeToConversation(convId, {
      onMessage: (m) => {
        setMessages((prev) => {
          if (prev.some((x) => x.id === m.id)) return prev;
          return [...prev, m];
        });
        if (m.sender_id !== userId) {
          void markConversationRead(convId, userId).catch(() => {});
        }
      },
      onConversationUpdate: (c) => {
        setConversation(c);
      },
    });
    return unsubscribe;
  }, [conversation?.id, userId]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const onSend = useCallback(async () => {
    const body = draft.trim();
    if (!body || !conversation?.id || !userId) return;
    if (locked) {
      window.alert("Messaging is no longer available for this order.");
      return;
    }
    setSending(true);
    const tempId = `temp-${Date.now()}`;
    const optimistic: Message = {
      id: tempId,
      conversation_id: conversation.id,
      sender_id: userId,
      body,
      created_at: new Date().toISOString(),
      read_at: null,
    };
    setMessages((prev) => [...prev, optimistic]);
    setDraft("");
    try {
      const real = await sendMessage(conversation.id, userId, body);
      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m.id !== tempId);
        if (withoutTemp.some((m) => m.id === real.id)) return withoutTemp;
        return [...withoutTemp, real];
      });
    } catch (e) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setDraft(body);
      window.alert(
        e instanceof Error ? e.message : "Message not sent. Please try again."
      );
    } finally {
      setSending(false);
    }
  }, [draft, conversation?.id, userId, locked]);

  const headerTitle = counterparty?.name ?? "Chat";
  const headerSubtitle = order ? formatTransactionId(order.order_number) : "";

  const backHref =
    order && userId === order.buyer_id
      ? "/marketplace/my-orders"
      : "/orders";

  return (
    <div
      className="flex flex-col bg-white"
      style={{ height: "calc(100dvh - 4rem)", maxHeight: "calc(100dvh - 4rem)" }}
    >
      <div
        className="shrink-0 rounded-b-[20px] border-b border-black/[0.06] bg-white px-4 pb-3 pt-3 sm:px-6"
      >
        <div className="mx-auto flex max-w-3xl items-center gap-3">
          <Link
            href={backHref}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-black/[0.06] bg-white/85 shadow-sm transition-opacity hover:opacity-90"
            aria-label="Back"
          >
            <ChevronLeft className="h-5 w-5" style={{ color: ACCENT }} />
          </Link>
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <Avatar className="h-9 w-9">
              {counterparty?.avatarUrl ? (
                <AvatarImage src={counterparty.avatarUrl} alt="" />
              ) : null}
              <AvatarFallback
                className="text-[13px] font-bold"
                style={{ color: MUTED, backgroundColor: "#f3f4f6" }}
              >
                {initialsOf(headerTitle)}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <h1
                className="truncate text-base font-extrabold tracking-tight"
                style={{ color: INK }}
              >
                {headerTitle}
              </h1>
              {headerSubtitle ? (
                <p
                  className="truncate font-mono text-xs font-semibold"
                  style={{ color: MUTED }}
                >
                  {headerSubtitle}
                </p>
              ) : null}
            </div>
          </div>
          <div className="w-10 shrink-0" aria-hidden />
        </div>
      </div>

      {loading ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3">
          <Loader2 className="h-10 w-10 animate-spin" style={{ color: PRIMARY }} />
          <p className="text-sm font-semibold" style={{ color: MUTED }}>
            Loading chat…
          </p>
        </div>
      ) : loadError ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
          <AlertCircle className="h-9 w-9" style={{ color: MUTED }} />
          <p className="text-lg font-extrabold" style={{ color: INK }}>
            Can’t open chat
          </p>
          <p className="max-w-sm text-sm leading-relaxed" style={{ color: BODY }}>
            {loadError}
          </p>
          {loadError.includes("Sign in") ? (
            <Button asChild>
              <Link href="/login">Sign in</Link>
            </Button>
          ) : (
            <Button variant="outline" onClick={() => router.push(backHref)}>
              Go back
            </Button>
          )}
        </div>
      ) : (
        <>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6">
            <div className="mx-auto flex max-w-3xl flex-col gap-2.5">
              {messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center gap-2 py-16 text-center">
                  <MessageCircle className="h-10 w-10" style={{ color: MUTED }} />
                  <p className="text-base font-extrabold" style={{ color: INK }}>
                    No messages yet
                  </p>
                  <p className="max-w-xs text-[13px] leading-5" style={{ color: BODY }}>
                    {locked
                      ? "Messaging is disabled for this order."
                      : viewerIsBuyer
                        ? "Say hi to the seller about your order."
                        : "Send a quick update to your customer."}
                  </p>
                </div>
              ) : (
                messages.map((item) => {
                  const mine = item.sender_id === userId;
                  return (
                    <div
                      key={item.id}
                      className={cn(
                        "flex w-full",
                        mine ? "justify-end" : "justify-start"
                      )}
                    >
                      <div
                        className={cn(
                          "max-w-[min(85%,30rem)] px-4 py-3",
                          // Rounded “speech” bubbles: strong corners + small tail corner
                          mine
                            ? "rounded-[1.35rem] rounded-br-lg bg-[#F26B38] text-white shadow-[0_4px_16px_-4px_rgba(242,107,56,0.55)]"
                            : "rounded-[1.35rem] rounded-bl-lg border border-[rgba(88,66,58,0.11)] bg-[#FAF8F6] shadow-[0_2px_12px_-4px_rgba(32,26,24,0.1)]"
                        )}
                      >
                        <p
                          className="whitespace-pre-wrap break-words text-[15px] leading-relaxed"
                          style={{ color: mine ? "#FFFFFF" : INK }}
                        >
                          {item.body}
                        </p>
                        <p
                          className={cn(
                            "mt-2 text-[10px] font-semibold tabular-nums tracking-wide",
                            mine ? "text-right text-white/80" : "text-right text-[#78716C]"
                          )}
                        >
                          {formatBubbleTime(item.created_at)}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={listEndRef} />
            </div>
          </div>

          {locked ? (
            <div
              className="flex shrink-0 items-center gap-2 border-t border-black/[0.08] px-4 py-3.5 sm:px-6"
              style={{ backgroundColor: "rgba(32,26,24,0.05)" }}
            >
              <Lock className="h-4 w-4 shrink-0" style={{ color: MUTED }} />
              <p className="flex-1 text-[13px] font-semibold" style={{ color: BODY }}>
                {order?.status === "cancelled"
                  ? "This order was cancelled — messaging is disabled."
                  : "Order picked up — messaging is disabled."}
              </p>
            </div>
          ) : (
            <div className="shrink-0 border-t border-[rgba(88,66,58,0.08)] bg-gradient-to-t from-[#FAFAF9] to-white px-3 pb-4 pt-3 sm:px-6">
              <div className="mx-auto max-w-3xl">
                <div className="flex min-h-[52px] items-end gap-1 rounded-[1.75rem] border border-[rgba(169,55,2,0.14)] bg-white px-2 py-2 pl-4 shadow-[0_4px_24px_-6px_rgba(32,26,24,0.12)] ring-1 ring-white/60">
                  <textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Message…"
                    rows={1}
                    maxLength={2000}
                    disabled={sending}
                    className={cn(
                      "min-h-[44px] max-h-36 flex-1 resize-none bg-transparent py-2.5 pr-2 text-[15px] leading-relaxed outline-none",
                      "placeholder:text-[#78716C]/55",
                      "focus-visible:ring-0 disabled:opacity-60"
                    )}
                    style={{ color: INK }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        void onSend();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    size="icon"
                    disabled={sending || draft.trim().length === 0}
                    className={cn(
                      "mb-0.5 h-10 w-10 shrink-0 rounded-full shadow-sm transition-transform",
                      "hover:scale-[1.02] active:scale-[0.98]",
                      "disabled:shadow-none disabled:hover:scale-100"
                    )}
                    style={{ backgroundColor: PRIMARY }}
                    onClick={() => void onSend()}
                    aria-label="Send message"
                  >
                    {sending ? (
                      <Loader2 className="h-4 w-4 animate-spin text-white" />
                    ) : (
                      <Send className="h-4 w-4 text-white" />
                    )}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
