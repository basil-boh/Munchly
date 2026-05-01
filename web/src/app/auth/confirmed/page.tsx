import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { CheckCircle2, Flame } from "lucide-react";
import Link from "next/link";

export default function ConfirmedPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-surface px-4 py-12">
      <Card className="w-full max-w-md overflow-hidden">
        {/* Top accent stripe — same orange as the email */}
        <div className="h-1.5 bg-primary" aria-hidden />

        <CardContent className="p-8 text-center">
          <Link
            href="/"
            className="mx-auto mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-primary outline-none ring-offset-background transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-ring"
            aria-label="Munchly — home"
          >
            <Flame className="h-6 w-6 text-white" />
          </Link>

          <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
            <CheckCircle2 className="h-9 w-9 text-primary" strokeWidth={2.25} />
          </div>

          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            You&apos;re in.
          </h1>
          <p className="mt-2 text-base text-muted">
            Your email is confirmed. Welcome to Munchly &mdash; let&apos;s get
            you cooking.
          </p>

          <div className="mt-7 flex flex-col gap-2.5">
            <Button asChild className="w-full" size="lg">
              <Link href="/dashboard">Go to your dashboard</Link>
            </Button>
            <Button asChild variant="outline" className="w-full" size="lg">
              <Link href="/marketplace">Browse the marketplace</Link>
            </Button>
          </div>

          <p className="mt-6 text-xs text-muted">
            On mobile? Open the Munchly app &mdash; you&apos;re already signed
            in there too.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
