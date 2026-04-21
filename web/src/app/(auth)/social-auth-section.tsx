"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Separator } from "@/components/ui/separator";

function GoogleLogo({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden
    >
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

function AppleLogo({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden
    >
      <path
        fill="currentColor"
        d="M17.05 20.28c-.98.95-2.05.8-3.08.35-1.09-.46-2.09-.48-3.24 0-1.44.62-2.2.44-3.06-.35C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09l.01-.01zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"
      />
    </svg>
  );
}

type SocialAuthSectionProps = {
  onError: (message: string | null) => void;
};

export function SocialAuthSection({ onError }: SocialAuthSectionProps) {
  const [busy, setBusy] = useState<"google" | "apple" | null>(null);

  async function handleOAuth(provider: "google" | "apple") {
    onError(null);
    setBusy(provider);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) {
        onError(error.message);
        return;
      }
      if (data?.url) {
        window.location.assign(data.url);
        return;
      }
      onError("Could not start sign-in. Try again.");
    } catch (e) {
      onError(e instanceof Error ? e.message : "Sign-in failed");
    } finally {
      setBusy(null);
    }
  }

  const disabled = busy !== null;

  return (
    <>
      <div className="my-6 flex items-center gap-3">
        <Separator className="flex-1" />
        <span className="text-xs text-muted">or continue with</span>
        <Separator className="flex-1" />
      </div>

      <div className="flex flex-col gap-3">
        <button
          type="button"
          onClick={() => void handleOAuth("google")}
          disabled={disabled}
          className="flex h-11 w-full items-center justify-center rounded-md border border-[#dadce0] bg-white px-4 text-sm font-medium text-[#3c4043] shadow-[0_1px_2px_rgba(60,64,67,0.08)] transition-colors hover:bg-[#f8f9fa] hover:shadow-[0_1px_3px_rgba(60,64,67,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4285F4] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
        >
          <span className="inline-flex items-center gap-3">
            <span className="inline-flex h-5 w-10 shrink-0 items-center justify-center" aria-hidden>
              {busy === "google" ? (
                <span className="h-5 w-5 animate-pulse rounded-full bg-[#dadce0]" />
              ) : (
                <GoogleLogo className="h-5 w-5" />
              )}
            </span>
            <span>{busy === "google" ? "Redirecting…" : "Continue with Google"}</span>
          </span>
        </button>
        <button
          type="button"
          onClick={() => void handleOAuth("apple")}
          disabled={disabled}
          className="flex h-11 w-full items-center justify-center rounded-md bg-black px-4 text-sm font-medium text-white transition-colors hover:bg-[#1a1a1a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50"
        >
          <span className="inline-flex -translate-x-1 items-center gap-3 sm:-translate-x-1">
            <span className="inline-flex h-7 w-10 shrink-0 items-center justify-center" aria-hidden>
              {busy === "apple" ? (
                <span className="h-6 w-6 animate-pulse rounded-full bg-neutral-600" />
              ) : (
                <AppleLogo className="h-7 w-7 text-white" />
              )}
            </span>
            <span>{busy === "apple" ? "Redirecting…" : "Continue with Apple"}</span>
          </span>
        </button>
      </div>
    </>
  );
}
