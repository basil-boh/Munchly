import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { AlertTriangle, Flame } from "lucide-react";
import Link from "next/link";

type Props = {
  searchParams: Promise<{ reason?: string; description?: string }>;
};

const REASON_COPY: Record<string, { title: string; body: string }> = {
  expired: {
    title: "This link has expired.",
    body: "Confirmation links are valid for 24 hours. Sign up again and we'll send a fresh one.",
  },
  used: {
    title: "This link has already been used.",
    body: "Looks like you've already confirmed this email. Sign in to continue.",
  },
  exchange_failed: {
    title: "We couldn't confirm your email.",
    body: "Something went wrong on our end while finalising your account. Try again, or contact support if it keeps happening.",
  },
  missing_code: {
    title: "This link is incomplete.",
    body: "The confirmation link is missing a required token. Try clicking it directly from your email instead of copy-pasting.",
  },
  default: {
    title: "We couldn't confirm your email.",
    body: "The link may be invalid or expired. Sign up again and we'll send a fresh confirmation email.",
  },
};

export default async function ConfirmErrorPage({ searchParams }: Props) {
  const { reason, description } = await searchParams;
  const copy = REASON_COPY[reason ?? ""] ?? REASON_COPY.default;

  return (
    <div className="min-h-screen flex items-center justify-center bg-surface px-4 py-12">
      <Card className="w-full max-w-md overflow-hidden">
        <div className="h-1.5 bg-destructive" aria-hidden />

        <CardContent className="p-8 text-center">
          <Link
            href="/"
            className="mx-auto mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-primary outline-none ring-offset-background transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Munchly — home"
          >
            <Flame className="h-6 w-6 text-white" />
          </Link>

          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-destructive/10">
            <AlertTriangle
              className="h-9 w-9 text-destructive"
              strokeWidth={2.25}
            />
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {copy.title}
          </h1>
          <p className="mt-2 text-base text-muted">{copy.body}</p>

          {description ? (
            <p className="mt-3 rounded-md bg-secondary px-3 py-2 text-xs text-muted font-mono break-all">
              {description}
            </p>
          ) : null}

          <div className="mt-7 flex flex-col gap-2.5">
            <Button asChild className="w-full" size="lg">
              <Link href="/signup">Sign up again</Link>
            </Button>
            <Button asChild variant="outline" className="w-full" size="lg">
              <Link href="/login">Sign in instead</Link>
            </Button>
          </div>

          <p className="mt-6 text-xs text-muted">
            Stuck? Email{" "}
            <a
              href="mailto:support@munchly.sg"
              className="text-primary hover:underline"
            >
              support@munchly.sg
            </a>{" "}
            and we&apos;ll sort it out.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
