"use client";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createClient } from "@/lib/supabase/client";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { SocialAuthSection } from "../social-auth-section";

function LoginErrorFromQuery({ onError }: { onError: (message: string) => void }) {
  const params = useSearchParams();
  const errCode = params.get("error");
  const errDesc = params.get("error_description");

  useEffect(() => {
    if (!errCode) return;
    const pretty =
      errCode === "exchange_failed"
        ? `Sign-in failed: ${errDesc ?? "could not complete OAuth."}`
        : errCode === "missing_code"
          ? "Sign-in was cancelled or the provider did not return a code."
          : errDesc
            ? `${errCode}: ${errDesc}`
            : errCode;
    onError(pretty);
  }, [errCode, errDesc, onError]);
  return null;
}

function ResetSuccessFromQuery({ onSuccess }: { onSuccess: (message: string) => void }) {
  const params = useSearchParams();
  const reset = params.get("reset");
  useEffect(() => {
    if (reset === "ok") {
      onSuccess("Password updated. Sign in with your new password.");
    }
  }, [reset, onSuccess]);
  return null;
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const supabase = createClient();
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (error) throw error;
      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-surface px-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <Link
            href="/"
            className="mx-auto mb-4 inline-flex outline-none ring-offset-background transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring rounded-lg"
            aria-label="Munchly — home"
          >
            <Image
              src="/munchly-mark.png"
              alt="Munchly"
              width={56}
              height={56}
              priority
              className="h-14 w-14"
            />
          </Link>
          <CardTitle className="text-2xl">Welcome back</CardTitle>
          <CardDescription>Sign in to your Munchly seller dashboard</CardDescription>
        </CardHeader>
        <CardContent>
          <Suspense fallback={null}>
            <LoginErrorFromQuery onError={setError} />
            <ResetSuccessFromQuery onSuccess={setSuccess} />
          </Suspense>
          {success ? (
            <p className="mb-4 rounded-md bg-primary/10 px-3 py-2 text-sm text-primary">
              {success}
            </p>
          ) : null}
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">Email</Label>
              <Input
                id="email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                <Link
                  href="/forgot-password"
                  className="text-xs text-primary hover:underline font-medium"
                >
                  Forgot password?
                </Link>
              </div>
              <Input
                id="password"
                type="password"
                placeholder="Your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? "Signing in..." : "Sign in"}
            </Button>
          </form>

          {error ? <p className="mt-4 text-sm text-destructive">{error}</p> : null}

          <SocialAuthSection onError={setError} />

          <p className="mt-6 text-center text-sm text-muted">
            Don&apos;t have an account?{" "}
            <Link href="/signup" className="text-primary hover:underline font-medium">
              Sign up
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
