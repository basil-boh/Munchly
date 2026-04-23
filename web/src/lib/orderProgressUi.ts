import type { Order, OrderStatus } from "@/lib/types";

/** In-order flow for buyer progress UI (matches active pipeline before terminal states). */
export const TIMELINE_FLOW = [
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "picked_up",
] as const;

export type TimelineFlowStep = (typeof TIMELINE_FLOW)[number];

export type StageMeta = { title: string; description: string };

export const STAGE_META: Record<OrderStatus, StageMeta> = {
  pending: {
    title: "Order placed",
    description: "We’re waiting for the seller to confirm your order.",
  },
  confirmed: {
    title: "Order confirmed",
    description: "The seller has accepted your order.",
  },
  preparing: {
    title: "Preparing",
    description: "Your order is being freshly prepared.",
  },
  ready: {
    title: "Ready for pickup",
    description: "Head over to collect your order.",
  },
  picked_up: {
    title: "Picked up",
    description: "On its way or collected — thank you!",
  },
  completed: {
    title: "Completed",
    description: "Order picked up — enjoy!",
  },
  cancelled: {
    title: "Cancelled",
    description: "This order was cancelled.",
  },
};

/** Vertical row copy (can differ slightly from hero for clarity). */
export const VERTICAL_STEP_COPY: Record<
  TimelineFlowStep,
  { title: string; description: string }
> = {
  pending: {
    title: "Order placed",
    description: "Your order has been received.",
  },
  confirmed: {
    title: "Order confirmed",
    description: "Seller has accepted your order.",
  },
  preparing: {
    title: "Preparing",
    description: "Your order is being freshly prepared.",
  },
  ready: {
    title: "Ready for pickup",
    description: "Head over to collect your order.",
  },
  picked_up: {
    title: "Picked up",
    description: "Thank you — enjoy your meal!",
  },
};

export function statusToFlowIndex(status: OrderStatus): number {
  if (status === "completed") return TIMELINE_FLOW.length;
  if (status === "cancelled") return -1;
  const i = (TIMELINE_FLOW as readonly OrderStatus[]).indexOf(status);
  return i >= 0 ? i : 0;
}

/** Progress fill 0–100 for the horizontal bar in the hero. */
export function heroProgressPercent(status: OrderStatus): number {
  if (status === "completed") return 100;
  if (status === "cancelled") return 0;
  const flow = TIMELINE_FLOW as readonly OrderStatus[];
  const idx = flow.indexOf(status);
  const currentIdx = idx >= 0 ? idx : 0;
  const n = flow.length - 1;
  return n <= 0 ? 100 : (currentIdx / n) * 100;
}

/** 1-based step for display: Step k of n */
export function stepNumbers(status: OrderStatus): { step: number; of: number } {
  const flow = TIMELINE_FLOW as readonly OrderStatus[];
  const of = flow.length;
  if (status === "completed") return { step: of, of };
  if (status === "cancelled") return { step: 1, of };
  const idx = flow.indexOf(status);
  const step = (idx >= 0 ? idx : 0) + 1;
  return { step: Math.min(step, of), of };
}

/** Hero headline uses live status, except completed/cancelled. */
export function heroStageMeta(status: OrderStatus): StageMeta {
  if (status === "completed" || status === "cancelled")
    return STAGE_META[status];
  return STAGE_META[status] ?? STAGE_META.pending;
}

export function formatPlacedFriendly(iso: string): string {
  try {
    const d = new Date(iso);
    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    );
    const startOfThat = new Date(
      d.getFullYear(),
      d.getMonth(),
      d.getDate()
    );
    const diffDays = Math.round(
      (startOfToday.getTime() - startOfThat.getTime()) /
        (24 * 60 * 60 * 1000)
    );
    const timeStr = d.toLocaleTimeString("en-SG", {
      hour: "numeric",
      minute: "2-digit",
    });
    if (diffDays === 0) return `Today, ${timeStr}`;
    if (diffDays === 1) return `Yesterday, ${timeStr}`;
    return d.toLocaleString("en-SG", { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return iso;
  }
}

/** Pickup window line for hero; null if unknown. */
export function formatPickupWindow(order: Order): string | null {
  if (order.delivery_method !== "pickup") return null;
  const datePart = order.pickup_date
    ? new Date(order.pickup_date + "T00:00:00").toLocaleDateString("en-SG", {
        weekday: "short",
        day: "numeric",
        month: "short",
      })
    : null;
  const start = order.pickup_start_time?.slice(0, 5);
  const end = order.pickup_end_time?.slice(0, 5);
  if (datePart && start && end) return `${datePart}, ${start}–${end}`;
  if (datePart && start) return `${datePart}, ${start}`;
  if (datePart) return datePart;
  return null;
}

export function storeDisplayName(order: Order): string {
  const s = order.seller?.store?.name?.trim();
  if (s) return s;
  return order.seller?.display_name?.trim() || "Seller";
}

export function storeAddressLine(order: Order): string {
  if (order.delivery_method === "standard" && order.delivery_address?.trim()) {
    return order.delivery_address.trim();
  }
  const loc = order.seller?.store?.location?.trim();
  if (loc) return loc;
  if (order.delivery_address?.trim()) return order.delivery_address.trim();
  return "Address not set";
}

export function mapsQueryUrl(address: string): string {
  const q = encodeURIComponent(address);
  return `https://www.google.com/maps/search/?api=1&query=${q}`;
}

export function feesCents(order: Order): number {
  return (order.shipping_cents ?? 0) + (order.tax_cents ?? 0);
}
