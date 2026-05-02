/**
 * PII redaction for Sentry events on the Stripe server.
 *
 * Pulled into its own module so the regex + recursion logic is unit-testable
 * without booting the full server. Update `PII_KEYS` whenever a new sensitive
 * field name shows up in the codebase (e.g. tax IDs, government IDs, etc.).
 */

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

function stripQueryString(url) {
  if (typeof url !== 'string') return url;
  const i = url.indexOf('?');
  return i < 0 ? url : url.slice(0, i);
}

function scrubEvent(event) {
  if (!event) return event;
  if (event.request) {
    if (event.request.headers) {
      event.request.headers = redactObject(event.request.headers);
    }
    if (event.request.cookies) event.request.cookies = '[redacted]';
    if (typeof event.request.url === 'string') {
      event.request.url = stripQueryString(event.request.url);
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
}

module.exports = { redactObject, stripQueryString, scrubEvent, PII_KEYS };
