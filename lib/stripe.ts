/**
 * Client-side helpers that call the Stripe Connect Express backend.
 *
 * Every function talks to the server at EXPO_PUBLIC_STRIPE_API_URL
 * (see lib/env.ts). The server handles all Stripe SDK usage — the
 * mobile app never touches secret keys directly.
 */

import { stripeApiUrl, isStripeConfigured } from '@/lib/env';
import { supabase } from '@/lib/supabase';

async function stripeApi<T = any>(
  path: string,
  opts: RequestInit = {},
): Promise<T> {
  if (!isStripeConfigured) {
    throw new Error(
      'EXPO_PUBLIC_STRIPE_API_URL is not set. ' +
        'Add it to your .env and restart the dev server.',
    );
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error('Sign in required for payments.');
  }

  const url = `${stripeApiUrl}${path}`;
  const extraHeaders =
    opts.headers && typeof opts.headers === 'object' && !Array.isArray(opts.headers)
      ? (opts.headers as Record<string, string>)
      : {};
  const { headers: _omit, ...rest } = opts;

  // Surface unreachable-server hangs as a clear timeout error instead of
  // silently waiting forever (common when the dev machine's LAN IP changes).
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10_000);
  let res: Response;
  try {
    res = await fetch(url, {
      ...rest,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
        ...extraHeaders,
      },
    });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      throw new Error(
        `Stripe API at ${stripeApiUrl} did not respond within 10s — ` +
          'check that EXPO_PUBLIC_STRIPE_API_URL points to your dev machine\'s ' +
          'current LAN IP and the server is running.',
      );
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
  }

  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `Stripe API error (${res.status})`);
  return data as T;
}

// ── Connected Accounts ──────────────────────────────────────

export type StripeAccountStatus = {
  id: string;
  displayName: string;
  email: string;
  readyToReceivePayments: boolean;
  onboardingComplete: boolean;
  requirementsStatus: string;
  transferStatus: string;
};

/** Create a V2 connected account and return its details. */
export async function createStripeAccount(
  displayName: string,
  email: string,
): Promise<{ account: { id: string } }> {
  return stripeApi('/api/accounts', {
    method: 'POST',
    body: JSON.stringify({ displayName, email }),
  });
}

/** Fetch the live onboarding + capability status of a connected account. */
export async function getStripeAccountStatus(
  accountId: string,
): Promise<StripeAccountStatus> {
  return stripeApi(`/api/accounts/${accountId}`);
}

/** Generate an Account Link URL for Express onboarding. */
export async function createStripeAccountLink(
  accountId: string,
): Promise<{ url: string }> {
  return stripeApi(`/api/accounts/${accountId}/account-link`, {
    method: 'POST',
  });
}

// ── Checkout ────────────────────────────────────────────────

export type CheckoutSessionResult = {
  url: string;
  sessionId: string;
};

/**
 * Create a Stripe Checkout Session for a purchase.
 *
 * The client only sends listing IDs + quantities. Prices, GST, seller
 * connected-account routing, and the per-seller allocation that drives
 * post-payment transfers are all computed server-side from Supabase.
 * That keeps amounts and destinations out of attacker control.
 */
export async function createCheckoutSession(params: {
  items: { listing_id: string; quantity: number }[];
  currency: string;
  /** Optional client-generated key — if the request retries, Stripe returns the same session. */
  idempotencyKey?: string;
}): Promise<CheckoutSessionResult> {
  return stripeApi('/api/checkout', {
    method: 'POST',
    body: JSON.stringify({ ...params, mobile: true }),
  });
}

/**
 * After a platform-charge checkout session is paid, ask the server to
 * distribute funds to each seller. The server reads the allocation it
 * stored on `session.metadata` at session creation time and verifies the
 * caller is the original buyer; the client supplies nothing else.
 */
export async function createPostPaymentTransfers(params: {
  sessionId: string;
}): Promise<{ transfers: { id: string; destination: string; amount: number }[] }> {
  return stripeApi('/api/checkout/transfers', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

/**
 * After payment, ask the server to create the buyer's order rows.
 *
 * Per-seller subtotals/totals come from `session.metadata.allocations`
 * (server-written) and `session.line_items` (Stripe-stored). The client
 * only supplies pickup-slot info per seller, which is date/time strings —
 * no money. The endpoint is idempotent on `stripe_session_id`, so
 * retrying after a network blip returns the same orders rather than
 * creating duplicates.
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
  return stripeApi('/api/checkout/finalize', {
    method: 'POST',
    body: JSON.stringify(params),
  });
}

/** Retrieve a completed checkout session to verify payment. */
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
