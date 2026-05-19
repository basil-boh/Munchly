"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Order, OrderStatus } from "@/lib/types";
import { fetchBuyerOrders, isChatOpenForOrder } from "@/lib/api";
import {
  cancelOrderWithRefund,
  requestOrderRefund,
  CancelWindowClosedError,
} from "@/lib/stripe";
import { createClient } from "@/lib/supabase/client";
import { formatCents } from "@/lib/utils";
import { formatTransactionId } from "@/lib/orderFormat";
import {
  TIMELINE_FLOW,
  VERTICAL_STEP_COPY,
  feesCents,
  formatPickupWindow,
  formatPlacedFriendly,
  heroProgressPercent,
  heroStageMeta,
  mapsQueryUrl,
  statusToFlowIndex,
  stepNumbers,
  storeAddressLine,
  storeDisplayName,
} from "@/lib/orderProgressUi";
import { OrderProgressEmptyIllustration } from "@/components/marketplace/OrderProgressEmptyIllustration";
import { cn } from "@/lib/utils";
import {
  Ban,
  Check,
  CheckCircle2,
  ChevronLeft,
  Flame,
  Hourglass,
  Clock,
  Loader2,
  MapPin,
  MessageCircle,
  Navigation,
  Package,
  Phone,
  Receipt,
  ShoppingBag,
  Star,
  Store,
  XCircle,
  type LucideIcon,
} from "lucide-react";

const TITLE = "#201A18";
const BODY = "#58423A";
const ACCENT = "#A93702";
const PRIMARY_CTA = "#F26B38";
const MUTED = "#78716C";

const RECENT_FETCH_LIMIT = 20;

const RECENT_ORDER_STATUSES: OrderStatus[] = [
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "picked_up",
  "completed",
];

const STATUS_TEXT: Record<
  OrderStatus,
  { label: string; text: string; bg: string }
> = {
  pending: {
    label: "Pending",
    text: "#B45309",
    bg: "rgba(245, 158, 11, 0.22)",
  },
  confirmed: {
    label: "Confirmed",
    text: "#1D4ED8",
    bg: "rgba(59, 130, 246, 0.16)",
  },
  preparing: {
    label: "Preparing",
    text: "#C2410C",
    bg: "rgba(249, 115, 22, 0.18)",
  },
  ready: {
    label: "Ready",
    text: "#15803D",
    bg: "rgba(34, 197, 94, 0.16)",
  },
  picked_up: {
    label: "Picked up",
    text: "#0F766E",
    bg: "rgba(45, 212, 191, 0.2)",
  },
  completed: {
    label: "Completed",
    text: BODY,
    bg: "rgba(88, 66, 58, 0.12)",
  },
  cancelled: {
    label: "Cancelled",
    text: "#B91C1C",
    bg: "rgba(248, 113, 113, 0.18)",
  },
};

function stepIconFor(step: (typeof TIMELINE_FLOW)[number]): LucideIcon {
  switch (step) {
    case "pending":
      return Hourglass;
    case "confirmed":
      return Receipt;
    case "preparing":
      return Flame;
    case "ready":
      return Package;
    case "picked_up":
      return ShoppingBag;
    default:
      return Package;
  }
}

function timelineRowState(status: OrderStatus, stepIndex: number) {
  if (status === "cancelled") {
    return { done: false, active: false, upcoming: true };
  }
  const cur =
    status === "completed" ? TIMELINE_FLOW.length : statusToFlowIndex(status);
  const done = stepIndex < cur;
  const active = status !== "completed" && stepIndex === cur;
  const upcoming = stepIndex > cur;
  return { done, active, upcoming };
}

function HeaderIconButton({
  href,
  onClick,
  label,
  children,
}: {
  href?: string;
  onClick?: () => void;
  label: string;
  children: React.ReactNode;
}) {
  const className =
    "flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-black/[0.06] bg-white/80 shadow-sm backdrop-blur-sm transition-opacity hover:opacity-90";
  if (href) {
    return (
      <Link href={href} aria-label={label} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <button type="button" aria-label={label} onClick={onClick} className={className}>
      {children}
    </button>
  );
}

function StatusHeroCard({ order }: { order: Order }) {
  const meta = heroStageMeta(order.status);
  const methodLabel =
    order.delivery_method === "pickup" ? "Pickup" : "Standard delivery";
  const pct = heroProgressPercent(order.status);
  const { step, of } = stepNumbers(order.status);
  const pickupLine = formatPickupWindow(order);

  return (
    <div
      className="overflow-hidden rounded-2xl border border-[rgba(169,55,2,0.1)] shadow-[0_4px_12px_rgba(32,26,24,0.06)]"
      style={{ color: TITLE }}
    >
      <div
        className="bg-gradient-to-br from-[rgba(255,218,200,0.42)] via-[rgba(255,236,228,0.94)] to-[rgba(255,244,238,0.98)] px-[18px] py-[18px]"
        style={{ color: TITLE }}
      >
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <p
              className="mb-1.5 font-mono text-[11px]"
              style={{ color: MUTED }}
            >
              {formatTransactionId(order.order_number)}
            </p>
            <h2 className="text-2xl font-extrabold leading-tight tracking-tight">
              {meta.title}
            </h2>
            <p
              className="mt-1.5 text-sm leading-relaxed opacity-[0.88]"
              style={{ color: BODY }}
            >
              {meta.description}
            </p>
          </div>
          <span
            className="shrink-0 rounded-full px-3 py-1.5 text-xs font-extrabold tracking-wide text-white"
            style={{ backgroundColor: PRIMARY_CTA }}
          >
            {methodLabel}
          </span>
        </div>

        <div className="mb-2 flex items-center justify-between">
          <span className="text-[13px] font-medium" style={{ color: MUTED }}>
            Progress
          </span>
          <span className="text-[13px] font-bold" style={{ color: TITLE }}>
            Step {step} of {of}
          </span>
        </div>
        <div
          className="h-2 overflow-hidden rounded"
          style={{ backgroundColor: "rgba(88, 66, 58, 0.12)" }}
        >
          <div
            className="h-full rounded transition-[width] duration-500 ease-out"
            style={{ width: `${pct}%`, backgroundColor: PRIMARY_CTA }}
          />
        </div>

        {pickupLine ? (
          <div
            className="mt-4 flex flex-wrap items-center gap-1.5 rounded-[10px] px-3 py-3"
            style={{ backgroundColor: "rgba(255, 255, 255, 0.65)" }}
          >
            <Clock className="h-[18px] w-[18px] shrink-0" style={{ color: PRIMARY_CTA }} />
            <span className="text-[13px]" style={{ color: MUTED }}>
              Pickup window:
            </span>
            <span className="min-w-[60%] flex-1 text-[13px] font-bold" style={{ color: TITLE }}>
              {pickupLine}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function OrderVerticalTimeline({ order }: { order: Order }) {
  const status = order.status;

  return (
    <div
      className="rounded-2xl border border-[rgba(169,55,2,0.1)] bg-[rgba(255,255,255,0.97)] p-[18px] pt-4 shadow-[0_4px_12px_rgba(32,26,24,0.06)]"
      style={{ color: TITLE }}
    >
      <h3 className="mb-3.5 text-[17px] font-bold tracking-tight">Timeline</h3>
      <div>
        {TIMELINE_FLOW.map((step, idx) => {
          const { done, active, upcoming } = timelineRowState(status, idx);
          const copy = VERTICAL_STEP_COPY[step];
          const Icon = stepIconFor(step);
          const showTime = idx === 0 && order.created_at;
          const timeLabel = showTime
            ? new Date(order.created_at).toLocaleTimeString("en-SG", {
                hour: "numeric",
                minute: "2-digit",
              })
            : null;

          return (
            <div key={step} className="flex items-stretch">
              <div className="flex w-11 flex-col items-center">
                <div
                  className={cn(
                    "flex h-10 w-10 items-center justify-center rounded-full border-2 bg-white",
                    done && "border-[#F26B38] bg-[#F26B38] text-white",
                    active &&
                      "border-[#F26B38] bg-[rgba(242,107,56,0.12)] text-[#F26B38]",
                    upcoming &&
                      "border-[rgba(120,113,108,0.2)] bg-[rgba(245,245,244,0.9)] text-[#78716C]"
                  )}
                >
                  {done ? (
                    <Check className="h-[18px] w-[18px] stroke-[3]" aria-hidden />
                  ) : (
                    <Icon
                      className="h-[18px] w-[18px]"
                      style={{ color: active ? PRIMARY_CTA : MUTED }}
                      aria-hidden
                    />
                  )}
                </div>
                {idx < TIMELINE_FLOW.length - 1 ? (
                  <div
                    className={cn(
                      "my-0.5 w-[3px] flex-1 min-h-[28px] rounded-sm",
                      done ? "bg-[#F26B38]" : "bg-[rgba(120,113,108,0.2)]"
                    )}
                  />
                ) : null}
              </div>
              <div className="min-w-0 flex-1 pb-5 pl-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p
                    className={cn(
                      "flex-1 text-[15px] font-bold",
                      upcoming && "font-semibold text-[#78716C]"
                    )}
                  >
                    {copy.title}
                  </p>
                  {timeLabel ? (
                    <span className="text-xs font-medium" style={{ color: MUTED }}>
                      {timeLabel}
                    </span>
                  ) : null}
                </div>
                <p
                  className="mt-1 text-[13px] leading-[19px] opacity-[0.85]"
                  style={{ color: BODY }}
                >
                  {copy.description}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function StoreCard({ order }: { order: Order }) {
  const name = storeDisplayName(order);
  const address = storeAddressLine(order);
  const rawPhone = order.seller?.store?.phone?.trim() ?? "";
  const phoneReady = rawPhone.length > 0;
  const chatOpen = isChatOpenForOrder(order);

  const onDirections = () => {
    window.open(mapsQueryUrl(address), "_blank", "noopener,noreferrer");
  };

  const onCall = () => {
    if (!phoneReady) return;
    const dialable = rawPhone.replace(/[^\d+]/g, "");
    if (!dialable) {
      window.alert("This store has not set a valid phone number.");
      return;
    }
    window.location.href = `tel:${dialable}`;
  };

  const outlineBtn =
    "inline-flex items-center gap-1.5 rounded-[10px] border border-[rgba(169,55,2,0.35)] bg-[rgba(255,255,255,0.8)] px-3 py-2 text-[13px] font-bold transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-75";

  return (
    <div
      className="rounded-2xl border border-[rgba(169,55,2,0.1)] bg-[rgba(255,255,255,0.97)] p-[18px] shadow-[0_4px_12px_rgba(32,26,24,0.06)]"
      style={{ color: TITLE }}
    >
      <div className="flex items-start gap-3">
        <div
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
          style={{ backgroundColor: "rgba(242, 107, 56, 0.12)" }}
        >
          <MapPin className="h-[22px] w-[22px]" style={{ color: PRIMARY_CTA }} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[17px] font-bold">{name}</p>
          <p
            className="mt-1 text-sm leading-5 opacity-[0.85]"
            style={{ color: BODY }}
          >
            {address}
          </p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={outlineBtn} style={{ color: ACCENT }} onClick={onDirections}>
          <Navigation className="h-4 w-4" />
          Directions
        </button>
        <button
          type="button"
          className={outlineBtn}
          style={{ color: phoneReady ? ACCENT : MUTED }}
          disabled={!phoneReady}
          onClick={onCall}
        >
          <Phone className="h-4 w-4" />
          Call
        </button>
        {chatOpen ? (
          <Link
            href={`/marketplace/chat/${order.id}`}
            className={cn(outlineBtn, "relative")}
            style={{ color: ACCENT }}
          >
            <MessageCircle className="h-4 w-4" />
            Message
          </Link>
        ) : (
          <button
            type="button"
            className={cn(outlineBtn, "relative")}
            style={{ color: MUTED }}
            disabled
          >
            <MessageCircle className="h-4 w-4" />
            Chat closed
          </button>
        )}
      </div>
    </div>
  );
}

function OrderSummaryCard({ order }: { order: Order }) {
  const items = order.items ?? [];
  const feeTotal = feesCents(order);

  return (
    <div
      className="rounded-2xl border border-[rgba(169,55,2,0.1)] bg-[rgba(255,255,255,0.97)] p-[18px] shadow-[0_4px_12px_rgba(32,26,24,0.06)]"
      style={{ color: TITLE }}
    >
      <h3 className="mb-3.5 text-[17px] font-bold tracking-tight">Order summary</h3>
      <div className="mb-3 space-y-3">
        {items.length === 0 ? (
          <p className="text-sm italic opacity-65" style={{ color: BODY }}>
            No line items loaded
          </p>
        ) : (
          items.map((line) => {
            const lineTotal = line.unit_price_cents * line.quantity;
            return (
              <div key={line.id} className="flex items-start justify-between gap-3">
                <p className="min-w-0 flex-1 text-sm font-medium leading-relaxed">
                  <span className="font-mono font-bold" style={{ color: ACCENT }}>
                    {line.quantity}×
                  </span>{" "}
                  {line.title}
                </p>
                <p className="shrink-0 text-sm font-bold">{formatCents(lineTotal)}</p>
              </div>
            );
          })
        )}
      </div>
      <div
        className="space-y-2 border-t border-[rgba(88,66,58,0.12)] pt-3 text-[13px]"
        style={{ color: BODY }}
      >
        <div className="flex justify-between">
          <span className="font-medium" style={{ color: MUTED }}>
            Subtotal
          </span>
          <span className="font-semibold">{formatCents(order.subtotal_cents)}</span>
        </div>
        {feeTotal > 0 ? (
          <div className="flex justify-between">
            <span className="font-medium" style={{ color: MUTED }}>
              Fees
            </span>
            <span className="font-semibold">{formatCents(feeTotal)}</span>
          </div>
        ) : null}
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-[rgba(88,66,58,0.15)] pt-3">
        <span className="text-base font-extrabold" style={{ color: TITLE }}>
          Total
        </span>
        <span
          className="text-xl font-extrabold tracking-tight"
          style={{ color: PRIMARY_CTA }}
        >
          {formatCents(order.total_cents)}
        </span>
      </div>
    </div>
  );
}

function ReviewPromptCard({
  order,
  onReview,
}: {
  order: Order;
  onReview: () => void;
}) {
  if (order.status !== "completed") return null;
  return (
    <div
      className="mb-2 rounded-2xl border border-[rgba(242,107,56,0.35)] p-[18px]"
      style={{ backgroundColor: "rgba(242, 107, 56, 0.06)", color: TITLE }}
    >
      <div className="mb-3.5 flex items-start gap-3">
        <Star className="h-7 w-7 shrink-0 fill-[#F26B38] text-[#F26B38]" />
        <div className="min-w-0 flex-1">
          <p className="text-base font-extrabold">How was your order?</p>
          <p
            className="mt-1 text-[13px] leading-relaxed opacity-[0.85]"
            style={{ color: BODY }}
          >
            Leave a review to help other customers.
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onReview}
        className="w-full rounded-xl py-3.5 text-[15px] font-extrabold text-white transition-opacity hover:opacity-92"
        style={{ backgroundColor: PRIMARY_CTA }}
      >
        Write review
      </button>
    </div>
  );
}

function RecentOrderChip({
  order,
  selected,
  onSelect,
}: {
  order: Order;
  selected: boolean;
  onSelect: () => void;
}) {
  const badge = STATUS_TEXT[order.status] ?? STATUS_TEXT.pending;
  const store = storeDisplayName(order);

  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "flex w-[268px] shrink-0 flex-col rounded-[14px] border border-black/[0.06] bg-[rgba(255,255,255,0.97)] p-3.5 text-left transition-shadow lg:w-full",
        selected &&
          "border-2 border-[#F26B38] shadow-[0_2px_8px_rgba(242,107,56,0.2)]"
      )}
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <span
          className="min-w-0 flex-1 truncate font-mono text-[11px]"
          style={{ color: MUTED }}
        >
          {formatTransactionId(order.order_number)}
        </span>
        <span
          className="max-w-[110px] shrink truncate rounded-full px-2 py-0.5 text-[11px] font-bold"
          style={{ backgroundColor: badge.bg, color: badge.text }}
        >
          {badge.label}
        </span>
      </div>
      <p className="mb-1 line-clamp-2 text-base font-bold" style={{ color: TITLE }}>
        {store}
      </p>
      <p className="mb-2 text-xs" style={{ color: MUTED }}>
        {formatPlacedFriendly(order.created_at)}
      </p>
      <p className="text-[15px] font-extrabold" style={{ color: PRIMARY_CTA }}>
        {formatCents(order.total_cents)}
      </p>
    </button>
  );
}

type RefundMode =
  | "can_cancel"
  | "can_request"
  | "pending"
  | "refunded"
  | "rejected"
  | null;

/** Has the order's pickup window already elapsed? Anchored to Singapore (UTC+8),
 *  mirroring the server's isWithinCancelWindow check. */
function pickupWindowPassed(order: Order): boolean {
  if (!order.pickup_date) return false;
  const end = order.pickup_end_time || "23:59:59";
  const t = new Date(`${order.pickup_date}T${end}+08:00`).getTime();
  return !Number.isNaN(t) && t < Date.now();
}

/** Which refund affordance (if any) the buyer should see for this order. */
function refundCardMode(order: Order): RefundMode {
  if (order.refunded_at || order.refund_status === "refunded") return "refunded";
  if (order.refund_status === "requested") return "pending";
  if (order.refund_status === "rejected") return "rejected";
  if (order.status === "cancelled") return null;
  if (
    (order.status === "pending" || order.status === "confirmed") &&
    !pickupWindowPassed(order)
  ) {
    return "can_cancel";
  }
  if (["preparing", "ready", "picked_up", "completed"].includes(order.status)) {
    return "can_request";
  }
  return null;
}

const REFUND_CARD_BASE =
  "rounded-2xl border border-[rgba(169,55,2,0.1)] bg-[rgba(255,255,255,0.97)] p-[18px] shadow-[0_4px_12px_rgba(32,26,24,0.06)]";

/** Buyer-facing refund actions: instant Cancel (in-window) or Request a refund
 *  (out-of-window), plus read-only states once a refund is in flight. */
function RefundActionCard({
  order,
  onDone,
}: {
  order: Order;
  onDone: () => void;
}) {
  const mode = refundCardMode(order);
  const [busy, setBusy] = useState(false);
  const [reasonOpen, setReasonOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!mode) return null;
  const total = formatCents(order.total_cents);

  if (mode === "refunded") {
    const amt =
      order.refund_amount_cents != null
        ? formatCents(order.refund_amount_cents)
        : total;
    return (
      <div className={REFUND_CARD_BASE} style={{ color: TITLE }}>
        <div className="flex items-start gap-3">
          <CheckCircle2 className="h-6 w-6 shrink-0 text-[#15803D]" />
          <div className="min-w-0 flex-1">
            <p className="text-base font-extrabold">Refunded</p>
            <p className="mt-1.5 text-[13px] leading-5 opacity-90" style={{ color: BODY }}>
              {amt} was refunded for this order.
            </p>
          </div>
        </div>
      </div>
    );
  }
  if (mode === "pending") {
    return (
      <div className={REFUND_CARD_BASE} style={{ color: TITLE }}>
        <div className="flex items-start gap-3">
          <Hourglass className="h-6 w-6 shrink-0 text-[#B45309]" />
          <div className="min-w-0 flex-1">
            <p className="text-base font-extrabold">Refund request under review</p>
            <p className="mt-1.5 text-[13px] leading-5 opacity-90" style={{ color: BODY }}>
              We&apos;re reviewing your refund request and will update you once a
              decision is made.
            </p>
          </div>
        </div>
      </div>
    );
  }
  if (mode === "rejected") {
    return (
      <div className={REFUND_CARD_BASE} style={{ color: TITLE }}>
        <div className="flex items-start gap-3">
          <XCircle className="h-6 w-6 shrink-0 text-[#B91C1C]" />
          <div className="min-w-0 flex-1">
            <p className="text-base font-extrabold">Refund request declined</p>
            <p className="mt-1.5 text-[13px] leading-5 opacity-90" style={{ color: BODY }}>
              Your refund request wasn&apos;t approved. Contact support if you have
              questions.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const doCancel = async () => {
    const ok = window.confirm(
      `Cancel this order? You'll be refunded ${total} in full. This can't be undone.`
    );
    if (!ok) return;
    setBusy(true);
    try {
      await cancelOrderWithRefund(order.id);
      onDone();
    } catch (err) {
      if (err instanceof CancelWindowClosedError) {
        window.alert(
          "The cook has started this order — please request a refund instead."
        );
        onDone();
      } else {
        window.alert(
          err instanceof Error ? err.message : "Could not cancel. Please try again."
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const submitRequest = async () => {
    const trimmed = reason.trim();
    if (trimmed.length < 1) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await requestOrderRefund(order.id, trimmed);
      setReasonOpen(false);
      setReason("");
      onDone();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not submit request."
      );
    } finally {
      setBusy(false);
    }
  };

  if (mode === "can_cancel") {
    return (
      <div className={REFUND_CARD_BASE} style={{ color: TITLE }}>
        <h3 className="text-[17px] font-bold tracking-tight">Need to cancel?</h3>
        <p className="mt-1.5 text-[13px] leading-5 opacity-90" style={{ color: BODY }}>
          You can cancel now for a full {total} refund. Once the cook starts
          preparing your order, you&apos;ll need to request a refund instead.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={doCancel}
          className="mt-3.5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[rgba(185,28,28,0.5)] bg-[rgba(185,28,28,0.06)] text-[15px] font-extrabold text-[#B91C1C] transition-opacity hover:opacity-80 disabled:opacity-50"
        >
          <Ban className="h-[18px] w-[18px]" />
          {busy ? "Cancelling…" : "Cancel order & refund"}
        </button>
      </div>
    );
  }

  // can_request
  return (
    <div className={REFUND_CARD_BASE} style={{ color: TITLE }}>
      <h3 className="text-[17px] font-bold tracking-tight">Something wrong?</h3>
      <p className="mt-1.5 text-[13px] leading-5 opacity-90" style={{ color: BODY }}>
        If there&apos;s an issue with this order, you can request a refund. Our
        team will review it.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => {
          setErrorMsg(null);
          setReasonOpen(true);
        }}
        className="mt-3.5 flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-[rgba(169,55,2,0.35)] bg-[rgba(255,255,255,0.8)] text-[15px] font-extrabold transition-opacity hover:opacity-80 disabled:opacity-50"
        style={{ color: ACCENT }}
      >
        <Receipt className="h-[18px] w-[18px]" />
        Request a refund
      </button>

      {reasonOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(32,26,24,0.45)] px-6">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h4
              className="text-lg font-extrabold tracking-tight"
              style={{ color: TITLE }}
            >
              Request a refund
            </h4>
            <p
              className="mt-1.5 text-[13px] leading-5 opacity-85"
              style={{ color: BODY }}
            >
              Tell us what went wrong. This goes to our team for review.
            </p>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Order was never ready for pickup"
              rows={3}
              disabled={busy}
              className="mt-3.5 w-full resize-none rounded-xl border border-[rgba(88,66,58,0.3)] bg-[rgba(255,244,238,0.6)] px-3.5 py-3 text-sm leading-5 outline-none focus:border-[#F26B38]"
              style={{ color: TITLE }}
            />
            {errorMsg ? (
              <p className="mt-2 text-[13px] font-medium text-[#B91C1C]">
                {errorMsg}
              </p>
            ) : null}
            <div className="mt-4 flex gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setReasonOpen(false);
                  setReason("");
                }}
                className="min-h-12 flex-1 rounded-xl border border-[rgba(88,66,58,0.3)] text-[15px] font-bold transition-opacity hover:opacity-80 disabled:opacity-50"
                style={{ color: BODY }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || reason.trim().length < 1}
                onClick={submitRequest}
                className="min-h-12 flex-1 rounded-xl text-[15px] font-extrabold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                style={{ backgroundColor: PRIMARY_CTA }}
              >
                {busy ? "Submitting…" : "Submit request"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function OrderDetailStack({
  order,
  onWriteReview,
  onRefundDone,
}: {
  order: Order;
  onWriteReview: () => void;
  onRefundDone: () => void;
}) {
  return (
    <div className="flex flex-col gap-4 pb-2">
      <StatusHeroCard order={order} />
      <OrderVerticalTimeline order={order} />
      <StoreCard order={order} />
      <OrderSummaryCard order={order} />
      <ReviewPromptCard order={order} onReview={onWriteReview} />
      <RefundActionCard order={order} onDone={onRefundDone} />
    </div>
  );
}

export function BuyerOrderProgress() {
  const router = useRouter();

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      router.push("/login");
      return;
    }

    setLoading(true);
    try {
      const rows = await fetchBuyerOrders(user.id, {
        status: RECENT_ORDER_STATUSES,
        limit: RECENT_FETCH_LIMIT,
      });
      setOrders(rows);
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (orders.length === 0) {
      setSelectedOrderId(null);
      return;
    }
    setSelectedOrderId((prev) => {
      if (prev && orders.some((o) => o.id === prev)) return prev;
      return orders[0]!.id;
    });
  }, [orders]);

  const selectedOrder = useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? null,
    [orders, selectedOrderId]
  );

  const onWriteReview = useCallback(() => {
    const firstListing = selectedOrder?.items?.[0]?.listing_id;
    if (firstListing) {
      router.push(`/marketplace/listing/${firstListing}`);
    } else {
      router.push("/marketplace/my-orders");
    }
  }, [router, selectedOrder]);

  const showLoading = loading;
  const showEmpty = !showLoading && orders.length === 0;

  const listHeading = `RECENT (${orders.length})`;

  return (
    <div className="min-h-screen bg-white">
      <div className="rounded-b-[20px] bg-white px-5 pb-3 pt-4 sm:px-8">
        <div className="mx-auto flex max-w-6xl items-start gap-2">
          <div className="w-11 shrink-0">
            <HeaderIconButton href="/marketplace" label="Back to marketplace">
              <ChevronLeft className="h-6 w-6" style={{ color: ACCENT }} />
            </HeaderIconButton>
          </div>
          <div className="min-w-0 flex-1 px-2 text-center">
            <h1
              className="text-lg font-bold leading-6 tracking-tight"
              style={{ color: TITLE }}
            >
              Your orders
            </h1>
            {!showLoading && orders.length > 0 ? (
              <p
                className="mt-1 text-xs font-medium leading-4 opacity-[0.72]"
                style={{ color: BODY }}
              >
                Track your active and recent orders from home cooks.
              </p>
            ) : null}
          </div>
          <div className="w-11 shrink-0" aria-hidden />
        </div>
      </div>

      <div className="mx-auto max-w-6xl px-5 pb-8 pt-3 sm:px-8">
        {showLoading ? (
          <div className="flex flex-col items-center gap-4 py-12">
            <Loader2
              className="h-10 w-10 animate-spin"
              style={{ color: PRIMARY_CTA }}
            />
            <p className="text-[15px] font-semibold opacity-85" style={{ color: BODY }}>
              Loading your orders…
            </p>
          </div>
        ) : showEmpty ? (
          <div className="flex flex-col items-center">
            <div className="flex w-full max-w-sm justify-center py-4 pb-6">
              <OrderProgressEmptyIllustration size={280} />
            </div>
            <div
              className="w-full max-w-[360px] rounded-[20px] border border-[rgba(169,55,2,0.1)] px-6 py-7 text-center shadow-[0_4px_16px_rgba(32,26,24,0.05)]"
              style={{ backgroundColor: "rgba(255, 255, 255, 0.78)" }}
            >
              <h2
                className="text-3xl font-bold leading-tight tracking-tight"
                style={{ color: TITLE }}
              >
                No orders yet
              </h2>
              <p
                className="mx-auto mt-3.5 max-w-[320px] text-base font-medium leading-relaxed opacity-80"
                style={{ color: BODY }}
              >
                When you order from a home cook, preparation and pickup updates show up here.
              </p>
              <div className="mt-6 w-full">
                <Link
                  href="/marketplace"
                  className="flex min-h-14 items-center justify-center gap-2.5 rounded-[14px] text-base font-bold text-white shadow-[0_4px_14px_rgba(169,55,2,0.18)] transition-opacity hover:opacity-92"
                  style={{ backgroundColor: PRIMARY_CTA }}
                >
                  <Store className="h-5 w-5" />
                  Browse marketplace
                </Link>
              </div>
            </div>
          </div>
        ) : (
          <div className="lg:grid lg:grid-cols-[minmax(260px,320px)_1fr] lg:items-start lg:gap-8">
            <aside className="mb-6 lg:mb-0 lg:sticky lg:top-6 lg:self-start">
              <p
                className="mb-2.5 text-[11px] font-bold tracking-[0.06em]"
                style={{ color: MUTED }}
              >
                {listHeading}
              </p>
              <div className="flex gap-3 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
                {orders.map((o) => (
                  <RecentOrderChip
                    key={o.id}
                    order={o}
                    selected={o.id === selectedOrderId}
                    onSelect={() => setSelectedOrderId(o.id)}
                  />
                ))}
              </div>
            </aside>
            <section className="min-w-0 max-w-3xl lg:max-w-none">
              {selectedOrder ? (
                <OrderDetailStack
                  order={selectedOrder}
                  onWriteReview={onWriteReview}
                  onRefundDone={load}
                />
              ) : null}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
