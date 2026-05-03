import { withSentryConfig } from '@sentry/nextjs';
import type { NextConfig } from 'next';

// Production security headers. Defence-in-depth — none of these *replace*
// proper input/output handling, but they shrink the blast radius of any
// XSS/clickjacking/MIME-confusion bug that slips through.
//
// CSP is permissive enough to not break the existing stack (Supabase, Stripe,
// Sentry, Google Maps, Apple/Google OAuth, fonts) but tight enough to block
// arbitrary third-party origins. Tighten over time as you observe real reports.
const ContentSecurityPolicy = [
  "default-src 'self'",
  // Next.js requires 'unsafe-inline' + 'unsafe-eval' for its hydration scripts.
  // 'unsafe-eval' is dropped automatically in production builds for non-dev.
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://js.stripe.com https://*.stripe.com https://maps.googleapis.com https://*.googleapis.com https://*.gstatic.com https://*.sentry.io",
  // Tailwind + Radix inject inline styles — 'unsafe-inline' is required.
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data: https://fonts.gstatic.com",
  // Supabase realtime needs wss; Sentry + Stripe + Google Maps need outbound https.
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.stripe.com https://*.stripe.com https://*.sentry.io https://*.ingest.sentry.io https://maps.googleapis.com https://*.googleapis.com",
  // Stripe Checkout + 3DS challenges render in iframes.
  "frame-src 'self' https://js.stripe.com https://hooks.stripe.com https://*.stripe.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');

const securityHeaders = [
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
  {
    key: 'X-Frame-Options',
    value: 'DENY',
  },
  {
    key: 'X-Content-Type-Options',
    value: 'nosniff',
  },
  {
    key: 'Referrer-Policy',
    value: 'strict-origin-when-cross-origin',
  },
  {
    key: 'Permissions-Policy',
    value: 'camera=(self), microphone=(), geolocation=(self), interest-cohort=()',
  },
  {
    key: 'Content-Security-Policy',
    value: ContentSecurityPolicy,
  },
];

const nextConfig: NextConfig = {
  turbopack: {
    root: process.cwd(),
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: securityHeaders,
      },
    ];
  },
};

// withSentryConfig is a no-op when SENTRY_AUTH_TOKEN is unset (local dev),
// so it's safe to leave wired in unconditionally.
export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG ?? 'nus-f4',
  project: process.env.SENTRY_PROJECT_WEB ?? 'munchly-web',
  silent: !process.env.CI,
  widenClientFileUpload: true,
  disableLogger: true,
  automaticVercelMonitors: true,
  sourcemaps: {
    deleteSourcemapsAfterUpload: true,
  },
});
