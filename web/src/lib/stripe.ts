import { createClient } from "@/lib/supabase/client";

const stripeApiUrl = process.env.NEXT_PUBLIC_STRIPE_API_URL || "";

async function stripeApi<T = unknown>(
  path: string,
  opts: RequestInit = {}
): Promise<T> {
  if (!stripeApiUrl) {
    throw new Error("NEXT_PUBLIC_STRIPE_API_URL is not set.");
  }

  const supabase = createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error("Sign in required for payments.");
  }

  const url = `${stripeApiUrl}${path}`;
  const extraHeaders =
    opts.headers && typeof opts.headers === "object" && !Array.isArray(opts.headers)
      ? (opts.headers as Record<string, string>)
      : {};
  const { headers: _omit, ...rest } = opts;
  const res = await fetch(url, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`,
      ...extraHeaders,
    },
  });

  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Stripe API error (${res.status})`);
  return data as T;
}

export type StripeAccountStatus = {
  id: string;
  displayName: string;
  email: string;
  readyToReceivePayments: boolean;
  onboardingComplete: boolean;
  requirementsStatus: string;
  transferStatus: string;
};

export async function createStripeAccount(
  displayName: string,
  email: string
): Promise<{ account: { id: string } }> {
  return stripeApi("/api/accounts", {
    method: "POST",
    body: JSON.stringify({ displayName, email }),
  });
}

export async function getStripeAccountStatus(
  accountId: string
): Promise<StripeAccountStatus> {
  return stripeApi(`/api/accounts/${accountId}`);
}

export async function createStripeAccountLink(
  accountId: string
): Promise<{ url: string }> {
  return stripeApi(`/api/accounts/${accountId}/account-link`, {
    method: "POST",
  });
}

// ── Buyer Checkout ──────────────────────────────────────────

export type CheckoutSessionResult = {
  url: string;
  sessionId: string;
};

/**
 * Send only listing IDs + quantities; the server pulls authoritative
 * prices and seller routing from Supabase.
 */
export async function createCheckoutSession(params: {
  items: { listing_id: string; quantity: number }[];
  currency: string;
}): Promise<CheckoutSessionResult> {
  return stripeApi("/api/checkout", {
    method: "POST",
    body: JSON.stringify({
      ...params,
      returnUrl: window.location.origin,
    }),
  });
}

/**
 * After payment, ask the server to fan out transfers from session.metadata.
 * No amounts or destinations are passed from the client — that is the point.
 */
export async function createPostPaymentTransfers(params: {
  sessionId: string;
}): Promise<{
  transfers: { id: string; destination: string; amount: number }[];
}> {
  return stripeApi("/api/checkout/transfers", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

/**
 * After payment, ask the server to create the buyer's order rows. Per-seller
 * amounts are read from session.metadata.allocations (server-written) and
 * the line items Stripe stored. The client only supplies pickup-slot info
 * per seller. Idempotent on stripe_session_id.
 */
export async function finalizeCheckout(params: {
  sessionId: string;
  deliveryInfo?: {
    bySellerId: Record<
      string,
      {
        pickup_date?: string | null;
        pickup_start_time?: string | null;
        pickup_end_time?: string | null;
      }
    >;
  };
}): Promise<{ orders: { id: string; seller_id: string }[] }> {
  return stripeApi("/api/checkout/finalize", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export async function getCheckoutSession(sessionId: string): Promise<{
  id: string;
  status: string;
  paymentStatus: string;
  amountTotal: number;
  currency: string;
  customerEmail: string | null;
  metadata: Record<string, string>;
}> {
  return stripeApi(`/api/checkout/session/${sessionId}`);
}

// ── Order cancellation & refunds ────────────────────────────

export type RefundResult = {
  ok: true;
  refund: { id: string; amount: number; status: string };
};

/** Thrown by cancelOrderWithRefund when the buyer is out of the instant-cancel
 *  window — callers should fall back to a refund request. */
export class CancelWindowClosedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CancelWindowClosedError";
  }
}

/**
 * Cancel an order, issuing an immediate full refund (reverses the seller's
 * transfer). Works for the buyer while the order is still in the cancel
 * window, and for the seller on any pre-pickup order.
 */
export async function cancelOrderWithRefund(
  orderId: string,
  reason?: string
): Promise<RefundResult> {
  try {
    return await stripeApi(`/api/orders/${orderId}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason: reason ?? "" }),
    });
  } catch (err) {
    if (err instanceof Error && /can no longer be cancelled/i.test(err.message)) {
      throw new CancelWindowClosedError(err.message);
    }
    throw err;
  }
}

/**
 * File a refund request for an out-of-window order. Creates a pending request
 * for admin review — no money moves until an admin approves it.
 */
export async function requestOrderRefund(
  orderId: string,
  reason: string
): Promise<{ ok: true; requestId: string }> {
  return stripeApi(`/api/orders/${orderId}/refund-request`, {
    method: "POST",
    body: JSON.stringify({ reason }),
  });
}

export const isStripeConfigured = !!stripeApiUrl;
