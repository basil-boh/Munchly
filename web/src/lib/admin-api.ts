import { createClient } from "@/lib/supabase/client";

const stripeApiUrl = process.env.NEXT_PUBLIC_STRIPE_API_URL || "";

async function adminFetch<T = unknown>(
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
    throw new Error("Sign in required.");
  }

  const url = `${stripeApiUrl}${path}`;
  const res = await fetch(url, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${session.access_token}`,
      ...(opts.headers as Record<string, string> | undefined),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Admin API error (${res.status})`);
  return data as T;
}

export type StripeBalance = {
  available: { amount: number; currency: string }[];
  pending: { amount: number; currency: string }[];
  livemode: boolean;
};

export type StripeDispute = {
  id: string;
  amount: number;
  currency: string;
  reason: string;
  status: string;
  charge: string;
  evidence_due_by: number | null;
  created: number;
};

export async function adminRefundOrder(params: {
  orderId: string;
  amountCents?: number;
  reason: string;
}): Promise<{ refund: { id: string; amount: number; status: string } }> {
  return adminFetch("/api/admin/refund", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export async function adminFetchBalance(
  accountId: string
): Promise<StripeBalance> {
  return adminFetch(`/api/admin/balance/${accountId}`);
}

export async function adminListDisputes(
  limit = 25
): Promise<{ disputes: StripeDispute[] }> {
  return adminFetch(`/api/admin/disputes?limit=${limit}`);
}

export async function adminSuspendAccount(params: {
  userId: string;
  suspended: boolean;
  reason?: string;
}): Promise<{ ok: true }> {
  return adminFetch("/api/admin/suspend", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export async function adminRemoveListing(params: {
  listingId: string;
  reason: string;
}): Promise<{ ok: true }> {
  return adminFetch("/api/admin/listings/remove", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

export async function adminResolveReport(params: {
  reportId: string;
  resolution: "actioned" | "dismissed";
  notes?: string;
}): Promise<{ ok: true }> {
  return adminFetch("/api/admin/reports/resolve", {
    method: "POST",
    body: JSON.stringify(params),
  });
}

// ── Refund requests ─────────────────────────────────────────

export type AdminRefundRequest = {
  id: string;
  order_id: string;
  requested_by: string | null;
  requester_role: "buyer" | "seller" | "admin";
  reason: string | null;
  amount_cents: number;
  status: "pending" | "approved" | "rejected" | "auto_processed" | "failed";
  reviewed_by: string | null;
  reviewed_at: string | null;
  decision_note: string | null;
  stripe_refund_id: string | null;
  created_at: string;
  orders: {
    order_number: number;
    total_cents: number;
    status: string;
    buyer_id: string;
    seller_id: string;
  } | null;
};

export async function adminListRefundRequests(
  status?: string
): Promise<{ requests: AdminRefundRequest[] }> {
  const q = status ? `?status=${encodeURIComponent(status)}` : "";
  return adminFetch(`/api/admin/refund-requests${q}`);
}

export async function adminApproveRefundRequest(params: {
  requestId: string;
  note?: string;
}): Promise<{
  ok: true;
  refund: { id: string; amount: number; status: string };
}> {
  return adminFetch(`/api/admin/refund-requests/${params.requestId}/approve`, {
    method: "POST",
    body: JSON.stringify({ note: params.note ?? "" }),
  });
}

export async function adminRejectRefundRequest(params: {
  requestId: string;
  note?: string;
}): Promise<{ ok: true }> {
  return adminFetch(`/api/admin/refund-requests/${params.requestId}/reject`, {
    method: "POST",
    body: JSON.stringify({ note: params.note ?? "" }),
  });
}
