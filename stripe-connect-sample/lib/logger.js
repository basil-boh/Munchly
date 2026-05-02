/**
 * Structured logger for the Stripe Connect server.
 *
 * Emits one JSON line per call (parseable by any log aggregator: Datadog,
 * Better Stack, Loki, Railway native logs). Context lives on the logger
 * instance (per-request via `req.log`), so a single line carries request_id,
 * user_id, route, etc. without the call site needing to repeat them.
 *
 * Levels: debug, info, warn, error. `LOG_LEVEL` env var controls the floor.
 * In production, debug/info are dropped by default to keep cost down.
 */

const { redactObject } = require('./pii-scrub');

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };

const minLevel =
  (process.env.LOG_LEVEL || (process.env.NODE_ENV === 'production' ? 'info' : 'debug')).toLowerCase();
const minLevelValue = LEVELS[minLevel] ?? LEVELS.info;

function emit(level, baseContext, message, extra) {
  if (LEVELS[level] < minLevelValue) return;
  const entry = {
    ts: new Date().toISOString(),
    level,
    msg: typeof message === 'string' ? message : String(message),
    ...baseContext,
    ...(extra ? redactObject(extra) : null),
  };
  // Deliberately use stdout (info/debug) vs stderr (warn/error) so platforms
  // like Railway and Vercel route them correctly without extra config.
  const stream = level === 'warn' || level === 'error' ? 'stderr' : 'stdout';
  process[stream].write(JSON.stringify(entry) + '\n');
}

function makeLogger(baseContext = {}) {
  return {
    debug: (msg, extra) => emit('debug', baseContext, msg, extra),
    info: (msg, extra) => emit('info', baseContext, msg, extra),
    warn: (msg, extra) => emit('warn', baseContext, msg, extra),
    error: (msg, extra) => emit('error', baseContext, msg, extra),
    /** Returns a child logger with merged context — useful for per-request loggers. */
    child: (extraContext) => makeLogger({ ...baseContext, ...extraContext }),
  };
}

const rootLogger = makeLogger({ service: 'munchly-server' });

module.exports = { logger: rootLogger, makeLogger };
