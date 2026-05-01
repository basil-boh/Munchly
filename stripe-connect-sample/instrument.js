// MUST be loaded before any other module so Sentry can patch http, express, etc.
// `node --import` (or a top-of-file require in server.js) is the only safe way.
require('dotenv').config();

const Sentry = require('@sentry/node');

const dsn = process.env.SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV || 'development',
    release: process.env.SENTRY_RELEASE,
    tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
    sendDefaultPii: false,
    debug: process.env.SENTRY_DEBUG === 'true',
    beforeSend(event) {
      if (event.request) {
        if (event.request.headers) {
          event.request.headers = redactObject(event.request.headers);
        }
        if (event.request.cookies) event.request.cookies = '[redacted]';
        if (typeof event.request.url === 'string') {
          const i = event.request.url.indexOf('?');
          if (i >= 0) event.request.url = event.request.url.slice(0, i);
        }
        if (event.request.data) event.request.data = redactObject(event.request.data);
      }
      if (event.user) {
        delete event.user.email;
        delete event.user.ip_address;
        delete event.user.username;
      }
      if (event.extra) event.extra = redactObject(event.extra);
      return event;
    },
  });
}

const PII_KEYS = /(email|phone|password|token|authorization|cookie|secret|address|postcode|postal)/i;

function redactObject(value) {
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(redactObject);
  const out = {};
  for (const [key, v] of Object.entries(value)) {
    if (PII_KEYS.test(key)) {
      out[key] = '[redacted]';
    } else if (v && typeof v === 'object') {
      out[key] = redactObject(v);
    } else {
      out[key] = v;
    }
  }
  return out;
}

if (dsn) {
  const host = dsn.split('@')[1]?.split('/')[0] ?? '(unknown)';
  console.log(`[sentry] initialised — sending events to ${host}`);
} else {
  console.warn('[sentry] SENTRY_DSN not set — error monitoring disabled');
}

module.exports = Sentry;
