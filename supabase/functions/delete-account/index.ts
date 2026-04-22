// Supabase Edge Function: delete-account
//
// Accepts an authenticated POST from a signed-in user and permanently deletes
// their account:
//   1. Calls public.delete_account_data(uid) RPC (anonymizes profile,
//      soft-deletes listings/stores, hard-deletes private rows).
//   2. Purges their avatar files in the `profile` Storage bucket.
//   3. Calls auth.admin.deleteUser(uid) to revoke sign-in.
//
// Orders, order_items, reviews, conversations and messages are intentionally
// left untouched for bookkeeping (they still resolve to the anonymized
// profile row).
//
// Deploy (custom secrets cannot use the SUPABASE_ prefix on hosted projects):
//   supabase secrets set SERVICE_ROLE_KEY=<service_role_key>
//   supabase functions deploy delete-account

// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "content-type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return json(405, { error: "method_not_allowed" });
  }

  const auth = req.headers.get("Authorization") ?? "";
  const jwt = auth.replace(/^Bearer\s+/i, "").trim();
  if (!jwt) return json(401, { error: "missing_authorization" });

  const url = Deno.env.get("SUPABASE_URL");
  // Hosted Supabase rejects secret names starting with SUPABASE_; use SERVICE_ROLE_KEY.
  const serviceKey =
    Deno.env.get("SERVICE_ROLE_KEY") ??
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !serviceKey || !anonKey) {
    return json(500, { error: "edge_function_misconfigured" });
  }

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: userData, error: userErr } = await admin.auth.getUser(jwt);
  if (userErr || !userData?.user) {
    return json(401, { error: "unauthorized" });
  }
  const uid = userData.user.id;

  // Run the SQL cleanup using the caller's JWT so SECURITY DEFINER can check
  // auth.uid() matches `target` and refuse if someone forged `target`.
  const asUser = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });

  const { error: rpcErr } = await asUser.rpc("delete_account_data", {
    target: uid,
  });
  if (rpcErr) {
    return json(500, { error: "cleanup_failed", detail: rpcErr.message });
  }

  // Best-effort storage cleanup for this user's avatar. Listings' images are
  // kept because listings rows are soft-deleted (order history may link to
  // them).
  try {
    const { data: avatarFiles } = await admin.storage
      .from("profile")
      .list(uid);
    if (avatarFiles?.length) {
      await admin.storage
        .from("profile")
        .remove(avatarFiles.map((f: any) => `${uid}/${f.name}`));
    }
  } catch {
    // ignore storage errors; the row-level data is already gone.
  }

  const { error: delErr } = await admin.auth.admin.deleteUser(uid);
  if (delErr) {
    return json(500, { error: "auth_delete_failed", detail: delErr.message });
  }

  return json(200, { ok: true });
});
