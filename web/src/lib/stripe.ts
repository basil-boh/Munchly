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
