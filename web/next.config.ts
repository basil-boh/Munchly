import { withSentryConfig } from '@sentry/nextjs';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  turbopack: {
    root: process.cwd(),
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
