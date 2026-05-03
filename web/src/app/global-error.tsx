'use client';

import * as Sentry from '@sentry/nextjs';
import Link from 'next/link';
import { useEffect } from 'react';

// global-error.tsx replaces the entire root layout when a render fails inside
// the layout itself — meaning <html> and <body> are NOT inherited from layout.tsx.
// We have to ship them ourselves here. Keep this file tiny: any dependency this
// component imports also has to survive whatever broke the layout.
export default function GlobalError({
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
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '24px',
          backgroundColor: '#FFF7F5',
          color: '#201A18',
          fontFamily:
            '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
        }}
      >
        <div style={{ maxWidth: 480, textAlign: 'center' }}>
          <p
            style={{
              margin: 0,
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: '0.2em',
              textTransform: 'uppercase',
              color: '#A93702',
            }}
          >
            Something burned
          </p>
          <h1
            style={{
              margin: '12px 0 0',
              fontSize: 32,
              fontWeight: 800,
              letterSpacing: '-0.02em',
              color: '#201A18',
            }}
          >
            Munchly is having a moment.
          </h1>
          <p
            style={{
              margin: '16px 0 0',
              fontSize: 16,
              lineHeight: 1.6,
              color: '#58423A',
            }}
          >
            Something deep in the app failed before we could even render the
            page. We&rsquo;ve been notified and we&rsquo;re on it.
          </p>

          {error.digest ? (
            <p
              style={{
                margin: '24px 0 0',
                fontSize: 12,
                color: '#A28A7E',
                fontFamily: 'ui-monospace, SFMono-Regular, monospace',
              }}
            >
              ref: {error.digest}
            </p>
          ) : null}

          <div
            style={{
              marginTop: 32,
              display: 'flex',
              gap: 12,
              justifyContent: 'center',
              flexWrap: 'wrap',
            }}
          >
            <button
              onClick={reset}
              style={{
                height: 44,
                padding: '0 24px',
                borderRadius: 9999,
                border: 'none',
                backgroundColor: '#F26B38',
                color: '#FFFFFF',
                fontSize: 14,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Try again
            </button>
            <Link
              href="/"
              style={{
                height: 44,
                padding: '0 24px',
                borderRadius: 9999,
                backgroundColor: '#FFFFFF',
                border: '1px solid #F8EBE7',
                color: '#201A18',
                fontSize: 14,
                fontWeight: 600,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              Back home
            </Link>
          </div>
        </div>
      </body>
    </html>
  );
}
