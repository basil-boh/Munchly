import Constants from 'expo-constants';
import * as Sentry from '@sentry/react-native';

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN ?? '';

export const isSentryConfigured = Boolean(dsn);

// `release` and `dist` let Sentry deduplicate issues across versions and
// pair stack traces with the right source maps once those are uploaded.
const releaseVersion =
  Constants.expoConfig?.version ?? Constants.manifest2?.runtimeVersion ?? '0.0.0';
const manifestMetadata =
  (Constants.manifest2?.metadata as Record<string, string> | undefined) ?? {};
const releaseChannel =
  (Constants.expoConfig as { releaseChannel?: string } | null)?.releaseChannel ??
  manifestMetadata['updates.channel'] ??
  (__DEV__ ? 'development' : 'production');

export function initSentry() {
  if (!isSentryConfigured) return;

  Sentry.init({
    dsn,
    environment: String(releaseChannel),
    release: `munchly@${releaseVersion}`,
    enableAutoSessionTracking: true,
    // PII off by default — set per-event via setUser({ id }) only. The
    // beforeSend hook below scrubs anything else that might leak.
    sendDefaultPii: false,
    attachStacktrace: true,
    // Sample 10% of transactions in production, 100% in dev. Scale down once
    // event volumes are understood.
    tracesSampleRate: __DEV__ ? 1.0 : 0.1,
    integrations: [
      Sentry.reactNativeTracingIntegration({
        // Tracks navigation as a transaction. Pair with reactNavigationIntegration
        // once a navigation ref is wired (optional, can be added later).
      }),
    ],
    beforeSend(event) {
      return scrubEvent(event) as Sentry.ErrorEvent;
    },
    beforeBreadcrumb(breadcrumb) {
      // Drop console.log breadcrumbs in production to avoid leaking PII through
      // log statements; keep warn/error which are usually intentional signal.
      if (
        !__DEV__ &&
        breadcrumb.category === 'console' &&
        breadcrumb.level !== 'warning' &&
        breadcrumb.level !== 'error'
      ) {
        return null;
      }
      return breadcrumb;
    },
  });
}

export function setSentryUser(user: { id: string } | null) {
  if (!isSentryConfigured) return;
  if (user) {
    // Only the Supabase UID — no email/phone/IP. Sufficient to correlate
    // an error to a user via the admin dashboard, no PII exposure if the
    // Sentry org is ever compromised.
    Sentry.setUser({ id: user.id });
  } else {
    Sentry.setUser(null);
  }
}

export function captureException(error: unknown, context?: Record<string, unknown>) {
  if (!isSentryConfigured) {
    if (__DEV__) console.error('[sentry:noop]', error, context);
    return;
  }
  Sentry.captureException(error, context ? { extra: context } : undefined);
}

export function addBreadcrumb(breadcrumb: Sentry.Breadcrumb) {
  if (!isSentryConfigured) return;
  Sentry.addBreadcrumb(breadcrumb);
}

export const wrapRoot: typeof Sentry.wrap = Sentry.wrap;

const PII_KEYS = /(email|phone|password|token|authorization|cookie|secret|address|postcode|postal)/i;

function scrubEvent(event: Sentry.Event): Sentry.Event {
  if (event.request) {
    if (event.request.headers) {
      event.request.headers = redactObject(event.request.headers);
    }
    // Cookies are typed as Record<string,string> in Sentry's schema. Redact
    // each value rather than replacing the whole object with a string.
    if (event.request.cookies) {
      for (const k of Object.keys(event.request.cookies)) {
        event.request.cookies[k] = '[redacted]';
      }
    }
    if (typeof event.request.url === 'string') {
      event.request.url = redactQueryString(event.request.url);
    }
  }
  if (event.user) {
    delete event.user.email;
    delete event.user.ip_address;
    delete event.user.username;
  }
  if (event.extra) event.extra = redactObject(event.extra);
  if (event.contexts) {
    for (const k of Object.keys(event.contexts)) {
      const ctx = event.contexts[k];
      if (ctx && typeof ctx === 'object') {
        // Sentry's Context union is wider than Record<string, unknown>; cast at
        // the call boundary, redact, then cast back. The runtime shape is plain
        // object-like in every concrete context type.
        event.contexts[k] = redactObject(ctx as unknown as Record<string, unknown>) as never;
      }
    }
  }
  return event;
}

function redactObject<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (PII_KEYS.test(key)) {
      out[key] = '[redacted]';
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      out[key] = redactObject(value as Record<string, unknown>);
    } else {
      out[key] = value;
    }
  }
  return out as T;
}

function redactQueryString(url: string): string {
  const i = url.indexOf('?');
  if (i < 0) return url;
  return url.slice(0, i);
}
