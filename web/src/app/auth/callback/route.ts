import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

function safeNextPath(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//")) {
    return "/dashboard";
  }
  return next;
}

function buildLoginRedirect(origin: string, reason: string, description?: string | null) {
  const url = new URL(`${origin}/login`);
  url.searchParams.set("error", reason);
  if (description) url.searchParams.set("error_description", description);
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
    return buildLoginRedirect(origin, providerError, providerErrorDesc);
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      return NextResponse.redirect(`${origin}${next}`);
    }
    return buildLoginRedirect(origin, "exchange_failed", error.message);
  }

  return buildLoginRedirect(origin, "missing_code");
}
