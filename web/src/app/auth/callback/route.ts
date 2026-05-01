import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

function safeNextPath(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//")) {
    return "/dashboard";
  }
  return next;
}

/** True when this callback is finalising an email-confirmation link. */
function isConfirmFlow(next: string): boolean {
  return next.startsWith("/auth/confirmed");
}

function buildErrorRedirect(
  origin: string,
  next: string,
  reason: string,
  description?: string | null,
) {
  const target = isConfirmFlow(next) ? "/auth/confirm-error" : "/login";
  const url = new URL(`${origin}${target}`);
  url.searchParams.set(isConfirmFlow(next) ? "reason" : "error", reason);
  if (description) url.searchParams.set("description", description);
  return NextResponse.redirect(url);
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = safeNextPath(searchParams.get("next"));

  const providerError = searchParams.get("error");
  const providerErrorDesc =
    searchParams.get("error_description") ?? searchParams.get("error_code");
  if (providerError) {
    return buildErrorRedirect(origin, next, providerError, providerErrorDesc);
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
    return buildErrorRedirect(origin, next, "exchange_failed", error.message);
  }

  return buildErrorRedirect(origin, next, "missing_code");
}
