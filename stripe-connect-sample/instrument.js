// MUST be loaded before any other module so Sentry can patch http, express, etc.
// `node --import` (or a top-of-file require in server.js) is the only safe way.
require('dotenv').config();

const Sentry = require('@sentry/node');
const { scrubEvent } = require('./lib/pii-scrub');

const dsn = process.env.SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV || 'development',
    release: process.env.SENTRY_RELEASE,
    tracesSampleRate: process.env.NODE_ENV === 'production' ? 0.1 : 1.0,
    sendDefaultPii: false,
    debug: process.env.SENTRY_DEBUG === 'true',
    beforeSend: scrubEvent,
  });
}

if (dsn) {
  const host = dsn.split('@')[1]?.split('/')[0] ?? '(unknown)';
  console.log(`[sentry] initialised — sending events to ${host}`);
} else {
  console.warn('[sentry] SENTRY_DSN not set — error monitoring disabled');
}

module.exports = Sentry;
