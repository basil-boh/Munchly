'use client';

import * as Sentry from '@sentry/nextjs';
import Link from 'next/link';
import { useEffect } from 'react';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <div className="min-h-[60vh] flex items-center justify-center px-6 py-16">
      <div className="max-w-md w-full text-center">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">
          Something burned
        </p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
          We dropped the dish.
        </h1>
        <p className="mt-4 text-base text-muted leading-relaxed">
          Something on our end went sideways. We&rsquo;ve been notified and
          we&rsquo;re looking into it. Try again, or head back home.
        </p>

        {error.digest ? (
          <p className="mt-6 text-xs text-muted/70 font-mono">
            ref: {error.digest}
          </p>
        ) : null}

        <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
          <button
            onClick={reset}
            className="inline-flex h-11 items-center justify-center rounded-full bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-sm shadow-orange-600/25 transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <Link
            href="/"
            className="inline-flex h-11 items-center justify-center rounded-full bg-card border border-border px-6 text-sm font-semibold text-foreground transition-colors hover:bg-accent/40"
          >
            Back home
          </Link>
        </div>
      </div>
    </div>
  );
}
