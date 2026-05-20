// ════════════════════════════════════════════════════════════
// Stripe Connect Sample Integration — Express Server
// ════════════════════════════════════════════════════════════
//
// QUICK START
// ──────────
//   1. cp .env.example .env          (then fill in your keys)
//   2. npm install
//   3. npm start
//   4. Open http://localhost:4242
//
// For webhooks, run the Stripe CLI in a separate terminal:
//   stripe listen \
//     --thin-events 'v2.core.account[requirements].updated,v2.core.account[.recipient].capability_status_updated,v2.core.account[.merchant].capability_status_updated' \
//     --forward-thin-to http://localhost:4242/api/webhooks
//
// FLOWS COVERED
// ─────────────
//   • Create connected accounts       (V2 Accounts API)
//   • Onboard via Account Links       (V2 Account Links API)
//   • Check onboarding status         (V2 Accounts API)
//   • Create products                 (V1 Products API, platform-level)
//   • Display a storefront            (static HTML + API)
//   • Process destination charges     (V1 Checkout Sessions API)
//   • Handle thin webhook events      (V2 Events)
// ════════════════════════════════════════════════════════════

// instrument.js loads dotenv and initialises Sentry. Must come before any
// module Sentry needs to auto-patch (express, http, etc.) — do not move.
const Sentry = require('./instrument');
const crypto = require('node:crypto');
const express = require('express');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const Stripe = require('stripe');
const { createClient } = require('@supabase/supabase-js');
const { logger } = require('./lib/logger');

// ────────────────────────────────────────────────────────────
// 1. CONFIGURATION & VALIDATION
// ────────────────────────────────────────────────────────────

// PLACEHOLDER — Your Stripe *secret* key.
// Obtain it from https://dashboard.stripe.com/apikeys
// and set it in your .env file as STRIPE_SECRET_KEY.
const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY;
if (!STRIPE_SECRET_KEY) {
  console.error(
    '\n' +
      '┌──────────────────────────────────────────────────────┐\n' +
      '│  STRIPE_SECRET_KEY is missing!                       │\n' +
      '│                                                      │\n' +
      '│  1. Copy .env.example → .env                        │\n' +
      '│  2. Paste your secret key (sk_test_…)               │\n' +
      '│  3. Restart the server                              │\n' +
      '│                                                      │\n' +
      '│  Get your key: https://dashboard.stripe.com/apikeys │\n' +
      '└──────────────────────────────────────────────────────┘\n'
  );
  process.exit(1);
}

// Your Stripe webhook signing secret(s).
// Accepts ONE secret or a COMMA-SEPARATED LIST. Stripe's "event destinations"
// model puts snapshot (v1) and thin (v2) events on separate destinations, each
// with its own whsec_… secret — production sets both here, comma-separated.
// The Stripe CLI prints a single whsec_… for local dev. Set it in .env as
// STRIPE_WEBHOOK_SECRET (e.g. `STRIPE_WEBHOOK_SECRET=whsec_aaa,whsec_bbb`).
const STRIPE_WEBHOOK_SECRETS = (process.env.STRIPE_WEBHOOK_SECRET || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
if (STRIPE_WEBHOOK_SECRETS.length === 0) {
  // In production, missing the webhook secret silently means every webhook
  // signature check fails and the app drifts out of sync with Stripe (paid
  // orders never finalize, capability changes never propagate). Refuse to
  // boot rather than serve traffic in that broken state. In dev, keep the
  // warning so local iteration without a Stripe CLI still works.
  const productionFatal = process.env.NODE_ENV === 'production';
  const message =
    '\n' +
    '┌──────────────────────────────────────────────────────────────┐\n' +
    '│  STRIPE_WEBHOOK_SECRET is not set — webhooks will fail.     │\n' +
    '│                                                              │\n' +
    '│  Start the Stripe CLI to get a signing secret:              │\n' +
    '│                                                              │\n' +
    '│  stripe listen \\                                            │\n' +
    '│    --events charge.refunded,charge.dispute.created,         │\n' +
    '│      charge.dispute.updated,transfer.failed \\               │\n' +
    '│    --thin-events \'v2.core.account[requirements].updated,    │\n' +
    '│      v2.core.account[.recipient].capability_status_updated, │\n' +
    '│      v2.core.account[.merchant].capability_status_updated\' \\\n' +
    '│    --forward-to http://localhost:4242/api/webhooks \\        │\n' +
    '│    --forward-thin-to http://localhost:4242/api/webhooks     │\n' +
    '│                                                              │\n' +
    '│  Then copy the whsec_… value into your .env file.           │\n' +
    '└──────────────────────────────────────────────────────────────┘\n';
  if (productionFatal) {
    console.error(message);
    console.error('Refusing to boot without STRIPE_WEBHOOK_SECRET in production.');
    process.exit(1);
  }
  console.warn(message);
}

const PORT = process.env.PORT || 4242;
const ROOT_URL = process.env.ROOT_URL || `http://localhost:${PORT}`;

const isProduction = process.env.NODE_ENV === 'production';
const allowUnauthenticatedApi =
  !isProduction && process.env.ALLOW_UNAUTHENTICATED_API === 'true';

const SUPABASE_URL = process.env.SUPABASE_URL || '';
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

let supabaseAdmin = null;
if (!allowUnauthenticatedApi) {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error(
      '\n' +
        '┌──────────────────────────────────────────────────────┐\n' +
        '│  Supabase server credentials missing!                │\n' +
        '│                                                      │\n' +
        '│  Set in .env (see .env.example):                    │\n' +
        '│    SUPABASE_URL                                     │\n' +
        '│    SUPABASE_SERVICE_ROLE_KEY                        │\n' +
        '│                                                      │\n' +
        '│  Dashboard: Project Settings → API                  │\n' +
        '│  Use the service_role key (server only).            │\n' +
        '│                                                      │\n' +
        '│  Local HTML demo only? Set (non-production):         │\n' +
        '│    ALLOW_UNAUTHENTICATED_API=true                   │\n' +
        '└──────────────────────────────────────────────────────┘\n'
    );
    process.exit(1);
  }
  supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
} else if (SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY) {
  supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
} else {
  console.warn(
    '[auth] ALLOW_UNAUTHENTICATED_API is set; Supabase keys missing — /api/* runs without JWT checks.'
  );
}

// ────────────────────────────────────────────────────────────
// 2. STRIPE CLIENT
// ────────────────────────────────────────────────────────────
// Create a single StripeClient instance. The SDK automatically
// pins to the latest API version (2026-03-25.dahlia) so we
// do not need to set apiVersion explicitly.
const stripeClient = new Stripe(STRIPE_SECRET_KEY);

// ────────────────────────────────────────────────────────────
// 3. IN-MEMORY STORE  (demo only — use a real DB in production)
// ────────────────────────────────────────────────────────────
// Maps Stripe account ID → { displayName, email }.
// In a production app you would persist this in your database
// (e.g. a `stripe_accounts` table linked to your users table).
const connectedAccounts = new Map();

// ────────────────────────────────────────────────────────────
// 4. EXPRESS APP SETUP
// ────────────────────────────────────────────────────────────
const app = express();

// CORS allowlist.
//
// The mobile app (React Native) does not send an Origin header and is
// unaffected by these checks. CORS only matters for browser-based callers:
// the Next.js web admin, local dev servers, and Vercel preview builds.
//
// Override or extend at runtime with the CORS_ALLOWED_ORIGINS env var
// (comma-separated). Wildcards: `*` matches one URL segment, so
// `https://*.vercel.app` covers every preview deploy.
const DEFAULT_CORS_ORIGINS = [
  'https://munchly-sg.vercel.app',
  'https://*.vercel.app',
  'https://munchly.sg',
  'https://www.munchly.sg',
  'https://*.munchly.sg',
  'http://localhost:3000',
  'http://localhost:3001',
  'http://localhost:8081',
];
const corsOriginPatterns = [
  ...DEFAULT_CORS_ORIGINS,
  ...(process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
].map((pattern) => {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]+');
  return new RegExp(`^${escaped}$`);
});

function isOriginAllowed(origin) {
  return corsOriginPatterns.some((re) => re.test(origin));
}

app.use((req, res, next) => {
  const origin = req.headers.origin;
  // No Origin header = non-browser caller (mobile app, curl, server-to-server).
  // CORS headers are irrelevant here; let the request through untouched.
  if (origin && isOriginAllowed(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Request-Id');
  }
  if (req.method === 'OPTIONS') {
    return res.sendStatus(origin && !isOriginAllowed(origin) ? 403 : 204);
  }
  next();
});

// Request ID + per-request logger. Honours an inbound `X-Request-Id` header so
// the same id flows mobile → server → Sentry → log aggregator. Without it we
// generate one. Tagged onto the Sentry scope so any captured exception during
// the request includes the same id as the access log line.
app.use((req, res, next) => {
  const inbound = req.headers['x-request-id'];
  const requestId =
    typeof inbound === 'string' && /^[A-Za-z0-9._-]{6,64}$/.test(inbound)
      ? inbound
      : crypto.randomUUID();
  req.requestId = requestId;
  req.log = logger.child({ requestId, method: req.method, path: req.path });
  res.setHeader('X-Request-Id', requestId);
  Sentry.getCurrentScope().setTag('request_id', requestId);

  const startedAt = Date.now();
  res.on('finish', () => {
    req.log.info('http_request', {
      status: res.statusCode,
      durationMs: Date.now() - startedAt,
    });
  });
  next();
});

// Liveness + readiness probe. Liveness only confirms the process is up;
// readiness checks the dependencies the server actually needs to serve real
// traffic (Supabase + Stripe key presence). Returns 200 / 503 so platform
// orchestrators (Railway, k8s) can route correctly.
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', uptimeSec: Math.round(process.uptime()) });
});

app.get('/health/ready', async (_req, res) => {
  const checks = { stripeKeyConfigured: Boolean(STRIPE_SECRET_KEY), supabase: 'unknown' };
  if (supabaseAdmin) {
    try {
      // Lightest possible touch — head request, count only. Fast even on cold
      // connections; surfaces auth/url misconfiguration without scanning data.
      const { error } = await supabaseAdmin
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .limit(1);
      checks.supabase = error ? `error:${error.code || 'unknown'}` : 'ok';
    } catch (e) {
      checks.supabase = `exception:${e instanceof Error ? e.message : 'unknown'}`;
    }
  } else {
    checks.supabase = 'not-configured';
  }
  const allOk = checks.stripeKeyConfigured && checks.supabase === 'ok';
  res.status(allOk ? 200 : 503).json({ status: allOk ? 'ready' : 'degraded', checks });
});

// Serve the HTML pages from /public.
app.use(express.static('public'));

// ────────────────────────────────────────────────────────────
// 5. WEBHOOK ENDPOINT  (thin events)
// ────────────────────────────────────────────────────────────
// IMPORTANT: This route MUST be registered BEFORE the
// express.json() middleware. Stripe signature verification
// requires the raw, unparsed request body.
app.post(
  '/api/webhooks',
  express.raw({ type: 'application/json' }),
  async (req, res) => {
    const sig = req.headers['stripe-signature'];

    // ── 5a. Detect event format (v2 thin vs v1 standard) and verify ──
    // Munchly subscribes to BOTH families on the same endpoint:
    //   • v2 thin events  (e.g. account requirements / capability changes)
    //   • v1 events       (e.g. charge.refunded, charge.dispute.*, transfer.failed)
    // Each has its own verification helper in the Stripe SDK. Peek at the
    // payload shape — v2 thin payloads have `related_object`, v1 payloads
    // have `data.object` — and route to the correct verifier. Snapshot and
    // thin destinations carry separate signing secrets, so we don't know up
    // front which secret signed this event: try every configured secret and
    // accept the first that verifies. Verification stays equally strict —
    // a forged event matches none of the secrets and is rejected.
    let thinEvent = null;
    let v1Event = null;
    try {
      // Cheap pre-parse to detect format. Done after-the-fact verification
      // is what actually proves authenticity — this just routes us.
      const peek = JSON.parse(req.body.toString('utf8'));
      const isThin = Boolean(peek && peek.related_object && !peek.data);
      let lastErr = null;
      for (const secret of STRIPE_WEBHOOK_SECRETS) {
        try {
          if (isThin) {
            thinEvent = stripeClient.parseThinEvent(req.body, sig, secret);
          } else {
            v1Event = stripeClient.webhooks.constructEvent(req.body, sig, secret);
          }
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
        }
      }
      if (lastErr) throw lastErr;
    } catch (err) {
      req.log.warn('webhook_signature_invalid', { err: err.message });
      return res.status(400).json({ error: 'Signature verification failed' });
    }

    const eventType = thinEvent?.type || v1Event?.type;
    const eventId = thinEvent?.id || v1Event?.id;
    req.log.info('webhook_received', { eventType, eventId, family: thinEvent ? 'v2' : 'v1' });

    // ── 5a.5 Idempotency check ──
    // Stripe redelivers the same event id on retry. Insert into a dedup table
    // first; UNIQUE conflict → we've already processed this event, so 200 OK
    // immediately and skip the side effects (transfers, order updates, etc.).
    if (supabaseAdmin) {
      const { error: dedupError } = await supabaseAdmin
        .from('processed_stripe_events')
        .insert({ event_id: eventId, type: eventType, status: 'processing' });
      if (dedupError) {
        // 23505 = unique_violation in Postgres. Anything else is a real failure
        // we want to know about (e.g. table missing) — log + Sentry, but still
        // 200 so Stripe doesn't retry against an unhealthy DB.
        if (dedupError.code === '23505') {
          req.log.info('webhook_duplicate_skipped', { eventId });
          return res.status(200).json({ received: true, deduplicated: true });
        }
        req.log.error('webhook_dedup_table_failed', { err: dedupError.message, code: dedupError.code });
        Sentry.captureException(dedupError, { tags: { stage: 'webhook_dedup' } });
        // Fall through and process anyway — better to risk a duplicate than
        // drop the event entirely. Stripe will retry on a non-2xx response.
      }
    }

    // ── 5b. Inspect & dispatch ──
    try {
      if (thinEvent) {
        // V2 thin events: fetch the full event for connected-account state.
        const event = await stripeClient.v2.core.events.retrieve(thinEvent.id);

        switch (event.type) {
          // ── Account requirements changed ──
          case 'v2.core.account[requirements].updated': {
            const accountId = thinEvent.related_object?.id;
            req.log.info('webhook_account_requirements_updated', { accountId });

            const account = await stripeClient.v2.core.accounts.retrieve(accountId, {
              include: ['requirements'],
            });

            const status = account.requirements?.summary?.minimum_deadline?.status;
            req.log.info('webhook_account_requirements_status', { accountId, status });

            if (status === 'currently_due' || status === 'past_due') {
              req.log.warn('webhook_account_action_needed', { accountId, status });
            }
            break;
          }

          // ── Capability status changed ──
          case 'v2.core.account[.recipient].capability_status_updated': {
            const accountId = thinEvent.related_object?.id;
            const account = await stripeClient.v2.core.accounts.retrieve(accountId, {
              include: ['configuration.recipient'],
            });
            const transferStatus =
              account.configuration?.recipient?.capabilities?.stripe_balance
                ?.stripe_transfers?.status;
            req.log.info('webhook_recipient_capability_updated', { accountId, transferStatus });
            // If a seller's transfer capability flips away from active, that's
            // an operational signal — they may have items in active carts that
            // will fail post-payment until they fix things.
            if (transferStatus && transferStatus !== 'active') {
              Sentry.captureMessage('seller_transfers_capability_lost', {
                level: 'warning',
                tags: { stripe_account_id: accountId, status: transferStatus },
              });
            }
            break;
          }

          case 'v2.core.account[.merchant].capability_status_updated': {
            const accountId = thinEvent.related_object?.id;
            const account = await stripeClient.v2.core.accounts.retrieve(accountId, {
              include: ['configuration.merchant'],
            });
            const cardPaymentsStatus =
              account.configuration?.merchant?.capabilities?.card_payments?.status;
            req.log.info('webhook_merchant_capability_updated', { accountId, cardPaymentsStatus });
            break;
          }

          default:
            req.log.info('webhook_unhandled_type', { eventType: event.type });
        }
      } else if (v1Event) {
        // V1 events: refunds, disputes, transfer failures. The full payload is
        // already on `v1Event.data.object` — no extra fetch needed.
        switch (v1Event.type) {
          // ── Buyer refund ──
          // Either issued by us via /api/admin or initiated by the buyer's
          // bank. We log + alert so ops can reconcile order rows. We don't
          // mutate the order here yet (no refund_status column) — that's a
          // follow-up migration. Surfacing it via Sentry ensures it's seen.
          case 'charge.refunded': {
            const charge = v1Event.data?.object || {};
            req.log.warn('webhook_charge_refunded', {
              chargeId: charge.id,
              paymentIntent: charge.payment_intent,
              amountRefunded: charge.amount_refunded,
              currency: charge.currency,
            });
            Sentry.captureMessage('charge_refunded', {
              level: 'info',
              tags: {
                charge_id: charge.id,
                payment_intent: charge.payment_intent,
              },
              extra: {
                amount_refunded: charge.amount_refunded,
                currency: charge.currency,
              },
            });
            break;
          }

          // ── Dispute / chargeback ──
          // These are urgent — failing to respond by the deadline auto-loses
          // the dispute. Send a high-severity Sentry alert so ops gets paged.
          case 'charge.dispute.created':
          case 'charge.dispute.updated': {
            const dispute = v1Event.data?.object || {};
            req.log.error('webhook_dispute', {
              type: v1Event.type,
              disputeId: dispute.id,
              chargeId: dispute.charge,
              reason: dispute.reason,
              status: dispute.status,
              amount: dispute.amount,
              evidenceDueBy: dispute.evidence_details?.due_by,
            });
            Sentry.captureMessage(
              v1Event.type === 'charge.dispute.created'
                ? 'stripe_dispute_opened'
                : 'stripe_dispute_updated',
              {
                level: 'error',
                tags: {
                  dispute_id: dispute.id,
                  charge_id: dispute.charge,
                  reason: dispute.reason,
                  status: dispute.status,
                },
                extra: {
                  amount: dispute.amount,
                  currency: dispute.currency,
                  evidence_due_by: dispute.evidence_details?.due_by,
                },
              },
            );
            break;
          }

          // ── Transfer to a connected account failed ──
          // Most commonly because the seller's stripe_transfers capability
          // is no longer active. The buyer has already paid; money is sitting
          // on the platform balance until ops intervenes. Loud alert.
          case 'transfer.failed': {
            const transfer = v1Event.data?.object || {};
            req.log.error('webhook_transfer_failed', {
              transferId: transfer.id,
              destination: transfer.destination,
              amount: transfer.amount,
              currency: transfer.currency,
              failureCode: transfer.failure_code,
              failureMessage: transfer.failure_message,
            });
            Sentry.captureMessage('stripe_transfer_failed', {
              level: 'error',
              tags: {
                transfer_id: transfer.id,
                destination: transfer.destination,
                failure_code: transfer.failure_code,
              },
              extra: {
                amount: transfer.amount,
                currency: transfer.currency,
                failure_message: transfer.failure_message,
              },
            });
            break;
          }

          default:
            req.log.info('webhook_unhandled_type', { eventType: v1Event.type });
        }
      }

      // Mark completed so this event_id is durably skipped on any retry.
      if (supabaseAdmin) {
        await supabaseAdmin
          .from('processed_stripe_events')
          .update({ status: 'completed', completed_at: new Date().toISOString() })
          .eq('event_id', eventId);
      }
    } catch (err) {
      req.log.error('webhook_processing_failed', { err: err.message, eventId });
      Sentry.captureException(err, { tags: { stage: 'webhook_process', event_type: eventType } });
      if (supabaseAdmin) {
        await supabaseAdmin
          .from('processed_stripe_events')
          .update({ status: 'failed', error_message: err.message })
          .eq('event_id', eventId);
      }
    }

    // Always acknowledge receipt so Stripe does not retry — duplicates are
    // already handled by the dedup table at the top of this handler.
    res.json({ received: true });
  }
);

// Parse JSON request bodies for all remaining routes.
app.use(express.json());

// ── Stripe mobile checkout redirects (browser; no JWT) ──
app.get('/api/checkout/mobile-return', (req, res) => {
  const sessionId = req.query.session_id || '';
  res.redirect(`munchly://checkout-complete?session_id=${sessionId}`);
});

app.get('/api/checkout/mobile-cancel', (req, res) => {
  const sessionId = req.query.session_id || '';
  const target = sessionId
    ? `munchly://checkout-cancel?session_id=${encodeURIComponent(sessionId)}`
    : 'munchly://checkout-cancel';
  res.redirect(target);
});

// ── Stripe Connect onboarding return bridges (browser; no JWT) ──
// Stripe's v2 Account Links require https return_url/refresh_url, so we
// land here and immediately bounce back into the mobile app via the
// munchly:// scheme. The Sell screen's browser-dismiss handler then
// re-fetches account status with a proper Supabase Bearer token.
app.get('/api/stripe/onboarding-return', (req, res) => {
  const accountId = req.query.accountId || '';
  res.redirect(`munchly://stripe/return?accountId=${encodeURIComponent(accountId)}`);
});

app.get('/api/stripe/onboarding-refresh', (req, res) => {
  const accountId = req.query.accountId || '';
  res.redirect(`munchly://stripe/refresh?accountId=${encodeURIComponent(accountId)}`);
});

// ────────────────────────────────────────────────────────────
// Authenticated JSON API (Bearer Supabase access_token from Munchly)
// ────────────────────────────────────────────────────────────

async function requireAuth(req, res, next) {
  if (allowUnauthenticatedApi) return next();
  if (!supabaseAdmin) {
    return res.status(500).json({ error: 'Server authentication is not configured.' });
  }
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'Missing or invalid Authorization header. Expected: Bearer <access_token>.',
    });
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'Missing access token.' });
  }
  const {
    data: { user },
    error,
  } = await supabaseAdmin.auth.getUser(token);
  if (error || !user) {
    return res.status(401).json({ error: 'Invalid or expired session.' });
  }
  req.authUser = user;
  // Tag the request scope so any Sentry event captured downstream is attributed
  // to the authenticated user — UID only, no email/PII.
  Sentry.getCurrentScope().setUser({ id: user.id });
  next();
}

// requireAdmin runs after requireAuth. It rejects unless the caller's
// profile row has is_admin = true. The lookup uses the service-role key
// so RLS does not get in the way.
async function requireAdmin(req, res, next) {
  if (allowUnauthenticatedApi) return next();
  if (!supabaseAdmin) {
    return res.status(500).json({ error: 'Server is not configured.' });
  }
  const userId = req.authUser?.id;
  if (!userId) return res.status(401).json({ error: 'Authentication required.' });

  const { data, error } = await supabaseAdmin
    .from('profiles')
    .select('is_admin')
    .eq('id', userId)
    .maybeSingle();
  if (error) {
    console.error('[admin] profile lookup failed:', error);
    return res.status(500).json({ error: 'Could not verify admin status.' });
  }
  if (!data?.is_admin) {
    return res.status(403).json({ error: 'Admin access required.' });
  }
  next();
}

async function writeAuditLog(actorId, action, targetType, targetId, details) {
  if (!supabaseAdmin) return;
  const { error } = await supabaseAdmin.from('admin_audit_log').insert({
    actor_id: actorId,
    action,
    target_type: targetType || null,
    target_id: targetId ? String(targetId) : null,
    details: details || {},
  });
  if (error) {
    console.error('[admin] audit log write failed:', error);
  }
}

// ────────────────────────────────────────────────────────────
// Refund core — shared by the admin endpoint, buyer/seller cancel,
// and admin approval of a refund request.
// ────────────────────────────────────────────────────────────

// issueRefund moves the money: a full-or-partial Stripe refund, reversing the
// per-seller transfer so the platform isn't out of pocket, then updates the
// order's refund bookkeeping and writes the audit log. Throws an Error with a
// `.statusCode` on any failure so HTTP callers can surface it cleanly.
async function issueRefund(orderId, { amountCents, reason, actorId, actorRole } = {}) {
  if (!supabaseAdmin) {
    const e = new Error('Server is not connected to Supabase.');
    e.statusCode = 500;
    throw e;
  }

  const { data: order, error: orderErr } = await supabaseAdmin
    .from('orders')
    .select('id, order_number, buyer_id, seller_id, total_cents, stripe_session_id, refunded_at')
    .eq('id', orderId)
    .maybeSingle();
  if (orderErr || !order) {
    const e = new Error('Order not found.');
    e.statusCode = 404;
    throw e;
  }
  if (order.refunded_at) {
    const e = new Error('This order has already been refunded.');
    e.statusCode = 409;
    throw e;
  }
  if (!order.stripe_session_id) {
    const e = new Error('Order has no Stripe session — cannot refund.');
    e.statusCode = 422;
    throw e;
  }

  const refundAmount = Number.isFinite(amountCents) && amountCents > 0
    ? Math.min(Math.floor(amountCents), order.total_cents)
    : order.total_cents;

  const session = await stripeClient.checkout.sessions.retrieve(order.stripe_session_id, {
    expand: ['payment_intent.latest_charge'],
  });
  const charge = session.payment_intent?.latest_charge;
  if (!charge?.id) {
    const e = new Error('Could not resolve charge for refund.');
    e.statusCode = 422;
    throw e;
  }

  const refund = await stripeClient.refunds.create(
    {
      charge: charge.id,
      amount: refundAmount,
      // reverse_transfer pulls funds back from the seller's connected account
      // so the platform doesn't eat the refund.
      reverse_transfer: true,
      metadata: {
        order_id: order.id,
        actor_id: actorId || '',
        actor_role: actorRole || '',
        reason: reason || '',
      },
    },
    // Namespaced per order so a double-approve / retry returns the same
    // refund instead of paying twice.
    { idempotencyKey: `refund:${order.id}` },
  );

  const { error: updateErr } = await supabaseAdmin
    .from('orders')
    .update({
      refunded_at: new Date().toISOString(),
      refund_amount_cents: refundAmount,
      refund_reason: reason || null,
      stripe_refund_id: refund.id,
      status: 'cancelled',
      refund_status: 'refunded',
    })
    .eq('id', order.id);
  if (updateErr) {
    // The Stripe refund already succeeded — log loudly but don't throw, or the
    // caller would retry and (idempotency aside) the books would drift.
    console.error('[refund] order bookkeeping update failed:', updateErr);
    Sentry.captureException(new Error('refund_order_update_failed'), {
      tags: { stage: 'refund_bookkeeping' },
      extra: { orderId: order.id, stripeRefundId: refund.id, dbError: updateErr.message },
    });
  }

  await writeAuditLog(actorId, 'refund.issued', 'order', order.id, {
    order_number: order.order_number,
    amount_cents: refundAmount,
    reason: reason || null,
    actor_role: actorRole || null,
    stripe_refund_id: refund.id,
  });

  console.log(`[refund] $${refundAmount / 100} refunded on order ${order.id} (${actorRole || 'unknown'})`);
  return { order, refund, refundAmount };
}

// A buyer may instant-cancel (full auto-refund) only while the order is still
// in the cancel window: the seller hasn't started preparing it AND the pickup
// window hasn't elapsed. Outside the window the buyer can only file a refund
// request for admin review. Pickup times are anchored to Singapore (UTC+8).
function isWithinCancelWindow(order) {
  if (!order || !['pending', 'confirmed'].includes(order.status)) return false;
  if (order.pickup_date) {
    const end = order.pickup_end_time || '23:59:59';
    const pickupEnd = new Date(`${order.pickup_date}T${end}+08:00`);
    if (!Number.isNaN(pickupEnd.getTime()) && pickupEnd.getTime() < Date.now()) {
      return false;
    }
  }
  return true;
}

const apiRouter = express.Router();
apiRouter.use(requireAuth);

// ────────────────────────────────────────────────────────────
// 5b. RATE LIMITERS  (per-authenticated-user, not per-IP)
// ────────────────────────────────────────────────────────────
// A leaked or stolen Supabase JWT shouldn't let an attacker spam Stripe
// session creation or transfer requests. Keying off req.authUser.id (set
// by requireAuth) gives the right blast radius — IP-based limits would
// punish whole carriers/offices that share egress IPs.
//
// Skipped entirely when ALLOW_UNAUTHENTICATED_API=true (dev-only), so
// local testing isn't blocked by your own retries.
function userKey(req) {
  // Authenticated requests bucket by user ID. Unauthenticated fallback uses
  // the library's IPv6-safe helper so a single /64 range can't masquerade as
  // 2^64 distinct keys and trivially bypass the limit.
  return req.authUser?.id || ipKeyGenerator(req.ip);
}
function rateLimitHandler(label) {
  return (req, res) => {
    req.log?.warn('rate_limit_hit', { endpoint: label, userId: req.authUser?.id });
    res.status(429).json({
      error:
        'You\'re moving a little too fast. Please wait a moment and try again.',
    });
  };
}
// Baseline limiter applied to every /api route. Acts as a coarse abuse
// ceiling for endpoints that don't have their own tighter limiter
// (account creation, onboarding-link generation, product listing, etc.).
// Stacked under the per-endpoint checkout limiters — those still enforce
// their tighter caps independently. Set high enough (120/min ≈ 2/s) that
// no legitimate UI burst hits it.
const apiBaselineLimiter = rateLimit({
  windowMs: 60_000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userKey,
  skip: () => allowUnauthenticatedApi,
  handler: rateLimitHandler('api_baseline'),
});
const checkoutCreateLimiter = rateLimit({
  windowMs: 60_000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userKey,
  skip: () => allowUnauthenticatedApi,
  handler: rateLimitHandler('checkout_create'),
});
const checkoutTransfersLimiter = rateLimit({
  windowMs: 60_000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userKey,
  skip: () => allowUnauthenticatedApi,
  handler: rateLimitHandler('checkout_transfers'),
});
const checkoutFinalizeLimiter = rateLimit({
  windowMs: 60_000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: userKey,
  skip: () => allowUnauthenticatedApi,
  handler: rateLimitHandler('checkout_finalize'),
});

// Mount the baseline limiter onto apiRouter *after* requireAuth (registered
// above) and *before* any route handlers below — so userKey() always sees
// req.authUser populated by requireAuth, and every /api/* route gets the
// coarse ceiling automatically.
apiRouter.use(apiBaselineLimiter);

// ────────────────────────────────────────────────────────────
// 6. CONNECTED ACCOUNTS API
// ────────────────────────────────────────────────────────────

// ── 6a. Create a connected account ──
// Uses the V2 Accounts API. The platform is responsible for
// pricing and fee collection (fees_collector & losses_collector
// are both set to 'application').
apiRouter.post('/accounts', async (req, res) => {
  try {
    const { displayName, email } = req.body;

    if (!displayName || !email) {
      return res.status(400).json({
        error: 'Both displayName and email are required.',
      });
    }

    const account = await stripeClient.v2.core.accounts.create({
      // Display name shown in the Stripe Dashboard and on receipts.
      display_name: displayName,

      // Contact email for the connected account holder.
      contact_email: email,

      // Country of the account holder — determines available
      // capabilities and onboarding requirements.
      identity: {
        country: 'sg',
      },

      // 'express' gives the account holder a lightweight
      // Stripe-hosted dashboard for viewing payouts and disputes.
      dashboard: 'express',

      // The platform handles pricing and absorbs losses
      // (e.g. chargebacks) on behalf of the connected account.
      defaults: {
        responsibilities: {
          fees_collector: 'application',
          losses_collector: 'application',
        },
      },

      // Stripe requires merchant card_payments before recipient
      // stripe_transfers can be requested.
      configuration: {
        merchant: {
          capabilities: {
            card_payments: {
              requested: true,
            },
          },
        },
        // Recipient: receive funds from platform destination charges.
        recipient: {
          capabilities: {
            stripe_balance: {
              stripe_transfers: {
                requested: true,
              },
            },
          },
        },
      },
    });

    // Persist the mapping so we can look up the display name
    // and email later (in production, save this to your DB).
    connectedAccounts.set(account.id, { displayName, email });

    console.log(`[accounts] Created account ${account.id} for "${displayName}"`);
    res.json({ account });
  } catch (err) {
    console.error('[accounts] Error creating account:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── 6b. List all connected accounts with live status ──
// Fetches each account from Stripe to get the latest
// onboarding and capability status. In production you would
// cache this or listen for webhook events instead of polling.
apiRouter.get('/accounts', async (req, res) => {
  try {
    const results = await Promise.all(
      Array.from(connectedAccounts.entries()).map(async ([accountId, meta]) => {
        try {
          const account = await stripeClient.v2.core.accounts.retrieve(accountId, {
            include: ['configuration.recipient', 'requirements'],
          });

          // Check whether the connected account can receive payments.
          const transferStatus =
            account.configuration?.recipient?.capabilities?.stripe_balance
              ?.stripe_transfers?.status;

          // Check whether onboarding requirements are satisfied.
          const requirementsStatus =
            account.requirements?.summary?.minimum_deadline?.status;
          const onboardingComplete =
            requirementsStatus !== 'currently_due' &&
            requirementsStatus !== 'past_due';

          return {
            id: accountId,
            displayName: meta.displayName,
            email: meta.email,
            readyToReceivePayments: transferStatus === 'active',
            onboardingComplete,
            requirementsStatus: requirementsStatus || 'none',
            transferStatus: transferStatus || 'inactive',
          };
        } catch (err) {
          return {
            id: accountId,
            displayName: meta.displayName,
            email: meta.email,
            error: err.message,
          };
        }
      })
    );

    res.json({ accounts: results });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── 6c. Retrieve a single account's status ──
// Always fetches from Stripe directly (not from the in-memory
// store) so the status is guaranteed to be current.
apiRouter.get('/accounts/:id', async (req, res) => {
  try {
    const account = await stripeClient.v2.core.accounts.retrieve(req.params.id, {
      include: ['configuration.recipient', 'requirements'],
    });

    const transferStatus =
      account.configuration?.recipient?.capabilities?.stripe_balance
        ?.stripe_transfers?.status;
    const requirementsStatus =
      account.requirements?.summary?.minimum_deadline?.status;
    const onboardingComplete =
      requirementsStatus !== 'currently_due' &&
      requirementsStatus !== 'past_due';

    const meta = connectedAccounts.get(req.params.id) || {};

    res.json({
      id: account.id,
      displayName: meta.displayName || account.display_name,
      email: meta.email || account.contact_email,
      readyToReceivePayments: transferStatus === 'active',
      onboardingComplete,
      requirementsStatus: requirementsStatus || 'none',
      transferStatus: transferStatus || 'inactive',
    });
  } catch (err) {
    console.error('[accounts] Error retrieving account:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── 6d. Create an Account Link for onboarding ──
// Account Links generate a short-lived URL that takes the
// connected account holder through Stripe's hosted onboarding
// flow. After completion, Stripe redirects to `return_url`.
// If the link expires, Stripe redirects to `refresh_url` so
// you can generate a new link.
apiRouter.post('/accounts/:id/account-link', async (req, res) => {
  try {
    const accountId = req.params.id;

    const accountLink = await stripeClient.v2.core.accountLinks.create({
      account: accountId,
      use_case: {
        type: 'account_onboarding',
        account_onboarding: {
          // Collect KYC / capability data for both merchant
          // (card_payments) and recipient (stripe_transfers).
          configurations: ['merchant', 'recipient'],

          // Stripe v2 Account Links require https URLs. We land on a
          // server bridge that immediately 302s into the munchly://
          // deep link, dropping the user back in the app.
          refresh_url: `${ROOT_URL}/api/stripe/onboarding-refresh?accountId=${accountId}`,
          return_url: `${ROOT_URL}/api/stripe/onboarding-return?accountId=${accountId}`,
        },
      },
    });

    console.log(`[accounts] Created account link for ${accountId}`);
    res.json({ url: accountLink.url });
  } catch (err) {
    console.error('[accounts] Error creating account link:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ────────────────────────────────────────────────────────────
// 7. PRODUCTS API
// ────────────────────────────────────────────────────────────

// ── 7a. Create a product (platform-level) ──
// Products are created on the *platform* account (not on the
// connected account). We store the connected account ID in the
// product's metadata so we know which seller owns it.
apiRouter.post('/products', async (req, res) => {
  try {
    const { name, description, priceInCents, currency, connectedAccountId } = req.body;

    if (!name || !priceInCents || !connectedAccountId) {
      return res.status(400).json({
        error: 'name, priceInCents, and connectedAccountId are required.',
      });
    }

    const product = await stripeClient.products.create({
      name,
      description: description || '',

      // default_price_data creates a Price object alongside
      // the Product, so we don't need a separate API call.
      default_price_data: {
        unit_amount: priceInCents,
        currency: currency || 'usd',
      },

      // Store the connected account mapping in metadata.
      // In production, you might also store this in your DB.
      metadata: {
        connected_account_id: connectedAccountId,
      },
    });

    console.log(`[products] Created "${name}" (${product.id}) for account ${connectedAccountId}`);
    res.json({ product });
  } catch (err) {
    console.error('[products] Error creating product:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── 7b. List all products with price and seller info ──
// Expands the default_price so we get the amount and currency
// in a single API call.
apiRouter.get('/products', async (req, res) => {
  try {
    const products = await stripeClient.products.list({
      expand: ['data.default_price'],
      active: true,
      limit: 100,
    });

    const enriched = products.data.map((product) => ({
      id: product.id,
      name: product.name,
      description: product.description,
      connectedAccountId: product.metadata?.connected_account_id,
      sellerName:
        connectedAccounts.get(product.metadata?.connected_account_id)?.displayName ||
        'Unknown Seller',
      priceId: product.default_price?.id,
      unitAmount: product.default_price?.unit_amount,
      currency: product.default_price?.currency,
    }));

    res.json({ products: enriched });
  } catch (err) {
    console.error('[products] Error listing products:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ────────────────────────────────────────────────────────────
// 8. CHECKOUT API  (separate charges and transfers)
// ────────────────────────────────────────────────────────────
//
// Security model:
//   The client sends only listing IDs + quantities. The server pulls
//   prices and seller Stripe accounts from Supabase, computes the
//   per-seller allocation, stores it on session.metadata, and uses
//   that on the transfer side. The client never gets to set amounts
//   or destination accounts.

const GST_RATE = 0.09;
const PLATFORM_COMMISSION_RATE = 0.1;

/**
 * Per-seller payout = gross − Stripe processing fee − platform commission.
 * Mirrored on the client only for display (estimateSellerPayoutCents).
 * The authoritative copy is here on the server.
 */
function computeSellerPayoutCents(grossCents) {
  const stripeFeeCents = Math.round(grossCents * 0.034 + 50);
  const commissionCents = Math.round(grossCents * PLATFORM_COMMISSION_RATE);
  return Math.max(0, grossCents - stripeFeeCents - commissionCents);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ── 8a. Create a Checkout Session ──
// Body: { items: [{listing_id, quantity}], currency, mobile?, returnUrl? }
// The mobile app passes `mobile: true` so the success URL deep-links
// back into the app via the `munchly://` scheme.
apiRouter.post('/checkout', checkoutCreateLimiter, async (req, res) => {
  try {
    if (!supabaseAdmin) {
      return res.status(500).json({ error: 'Server is not connected to Supabase.' });
    }

    const buyerId = req.authUser?.id;
    if (!buyerId) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const { items, currency, mobile, returnUrl, idempotencyKey } = req.body;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        error: 'items: [{ listing_id, quantity }] is required.',
      });
    }
    if (items.length > 50) {
      return res.status(400).json({ error: 'Too many items in one order.' });
    }

    const cleanItems = [];
    for (const it of items) {
      if (!it || typeof it !== 'object') {
        return res.status(400).json({ error: 'Each item must be an object.' });
      }
      const lid = String(it.listing_id || '').trim();
      const qty = Number(it.quantity);
      if (!UUID_RE.test(lid)) {
        return res.status(400).json({ error: `Invalid listing_id: ${lid || '(empty)'}` });
      }
      if (!Number.isInteger(qty) || qty < 1 || qty > 99) {
        return res.status(400).json({ error: `Invalid quantity for listing ${lid}.` });
      }
      cleanItems.push({ listing_id: lid, quantity: qty });
    }

    const listingIds = [...new Set(cleanItems.map((it) => it.listing_id))];

    // Fetch listings server-side — these prices are authoritative.
    const { data: listings, error: listingsErr } = await supabaseAdmin
      .from('listings')
      .select('id, seller_id, title, price_cents, is_available, quantity')
      .in('id', listingIds);
    if (listingsErr) {
      console.error('[checkout] listings fetch failed:', listingsErr);
      return res.status(500).json({ error: 'Could not load listings.' });
    }

    const listingById = new Map((listings || []).map((l) => [l.id, l]));

    for (const it of cleanItems) {
      const L = listingById.get(it.listing_id);
      if (!L) {
        return res.status(404).json({ error: `Listing ${it.listing_id} not found.` });
      }
      if (!L.is_available) {
        return res.status(422).json({ error: `"${L.title}" is no longer available.` });
      }
      if (L.seller_id === buyerId) {
        return res.status(422).json({ error: 'You cannot purchase your own listing.' });
      }
      if (L.quantity != null && it.quantity > L.quantity) {
        return res.status(422).json({
          error: `Only ${L.quantity} left of "${L.title}".`,
        });
      }
    }

    // Resolve every seller's connected account.
    const sellerIds = [...new Set(listings.map((l) => l.seller_id))];
    const { data: stores, error: storesErr } = await supabaseAdmin
      .from('stores')
      .select('owner_id, stripe_account_id')
      .in('owner_id', sellerIds);
    if (storesErr) {
      console.error('[checkout] stores fetch failed:', storesErr);
      return res.status(500).json({ error: 'Could not load seller accounts.' });
    }
    const stripeBySellerId = new Map(
      (stores || [])
        .filter((s) => s.stripe_account_id)
        .map((s) => [s.owner_id, s.stripe_account_id]),
    );
    const missingStripe = sellerIds.filter((sid) => !stripeBySellerId.has(sid));
    if (missingStripe.length > 0) {
      return res.status(422).json({
        error: 'One or more sellers in your cart cannot accept payments yet. Remove their items and try again.',
        sellersWithoutStripe: missingStripe,
      });
    }

    // Verify each seller's `stripe_transfers` capability is `active` BEFORE we
    // create a Checkout Session. Without this, a seller whose KYC is still
    // pending — or whose capability was revoked after a dispute spike — would
    // let the buyer pay successfully, but the post-payment transfer would fail
    // and the money would sit on the platform balance with no path to the
    // seller. Catching it here means the buyer is told upfront, the seller
    // gets time to fix their account, and ops never has to reconcile stuck
    // balances. Parallelised so a multi-seller cart doesn't pay N round-trip
    // latency in series.
    const capabilityChecks = await Promise.all(
      sellerIds.map(async (sid) => {
        const stripeAccountId = stripeBySellerId.get(sid);
        try {
          const account = await stripeClient.v2.core.accounts.retrieve(stripeAccountId, {
            include: ['configuration.recipient'],
          });
          const status =
            account.configuration?.recipient?.capabilities?.stripe_balance
              ?.stripe_transfers?.status;
          return { sellerId: sid, stripeAccountId, status, ok: status === 'active' };
        } catch (err) {
          req.log.error('checkout_capability_check_failed', {
            sellerId: sid,
            stripeAccountId,
            err: err.message,
          });
          return { sellerId: sid, stripeAccountId, status: 'unknown', ok: false };
        }
      }),
    );
    const sellersNotReady = capabilityChecks.filter((c) => !c.ok);
    if (sellersNotReady.length > 0) {
      req.log.warn('checkout_blocked_seller_not_ready', {
        buyerId,
        sellers: sellersNotReady.map((c) => ({
          sellerId: c.sellerId,
          status: c.status,
        })),
      });
      return res.status(422).json({
        error:
          'One or more sellers in your cart aren’t ready to accept payments yet. ' +
          'They may still be finishing their account setup. Please remove their items and ' +
          'try again, or contact support@munchly.sg if this keeps happening.',
        sellersNotReady: sellersNotReady.map((c) => c.sellerId),
      });
    }

    // Build line items + per-seller gross from DB-authoritative prices.
    const sessionCurrency = (typeof currency === 'string' && currency.trim()) || 'sgd';
    const lineItems = [];
    const grossBySellerId = new Map(sellerIds.map((sid) => [sid, 0]));

    for (const it of cleanItems) {
      const L = listingById.get(it.listing_id);
      lineItems.push({
        price_data: {
          currency: sessionCurrency,
          product_data: {
            name: L.title,
            metadata: { listing_id: L.id, seller_id: L.seller_id },
          },
          unit_amount: L.price_cents,
        },
        quantity: it.quantity,
      });
      grossBySellerId.set(
        L.seller_id,
        grossBySellerId.get(L.seller_id) + L.price_cents * it.quantity,
      );
    }

    // Per-seller GST (matches the client UX of showing one GST line per seller).
    for (const sid of sellerIds) {
      const subtotal = grossBySellerId.get(sid);
      const tax = Math.round(subtotal * GST_RATE);
      if (tax <= 0) continue;
      lineItems.push({
        price_data: {
          currency: sessionCurrency,
          product_data: {
            name: sellerIds.length > 1 ? `GST (seller ${sid.slice(0, 8)})` : 'GST (9%)',
            metadata: { tax_for_seller: sid },
          },
          unit_amount: tax,
        },
        quantity: 1,
      });
      grossBySellerId.set(sid, subtotal + tax);
    }

    const allocations = sellerIds.map((sid) => ({
      seller_id: sid,
      stripe_account_id: stripeBySellerId.get(sid),
      gross_cents: grossBySellerId.get(sid),
    }));

    const allocationsJson = JSON.stringify(allocations);
    if (allocationsJson.length > 480) {
      // Stripe metadata values cap at 500 chars. Typical orders are 1–3 sellers
      // (~80 chars per allocation) so this only trips on extreme multi-seller carts.
      return res.status(422).json({
        error: 'Too many sellers in one order — split your cart into smaller checkouts.',
      });
    }

    const successUrl = mobile
      ? `${ROOT_URL}/api/checkout/mobile-return?session_id={CHECKOUT_SESSION_ID}`
      : returnUrl
        ? `${returnUrl}/checkout-complete?session_id={CHECKOUT_SESSION_ID}`
        : `${ROOT_URL}/success.html?session_id={CHECKOUT_SESSION_ID}`;
    const cancelUrl = mobile
      ? `${ROOT_URL}/api/checkout/mobile-cancel?session_id={CHECKOUT_SESSION_ID}`
      : returnUrl
        ? `${returnUrl}/cart`
        : `${ROOT_URL}/storefront.html`;

    // Idempotency key is namespaced by buyer so one user's key cannot collide
    // with another's. Stripe accepts strings up to 255 chars.
    const stripeOptions = {};
    if (idempotencyKey != null) {
      if (
        typeof idempotencyKey !== 'string' ||
        idempotencyKey.length === 0 ||
        idempotencyKey.length > 200
      ) {
        return res.status(400).json({ error: 'Invalid idempotencyKey.' });
      }
      stripeOptions.idempotencyKey = `checkout:${buyerId}:${idempotencyKey}`;
    }

    const session = await stripeClient.checkout.sessions.create(
      {
        line_items: lineItems,
        mode: 'payment',
        success_url: successUrl,
        cancel_url: cancelUrl,
        metadata: {
          buyer_id: buyerId,
          allocations: allocationsJson,
        },
      },
      stripeOptions,
    );

    const grandTotal = allocations.reduce((s, a) => s + a.gross_cents, 0);
    console.log(
      `[checkout] Session ${session.id} — buyer ${buyerId} — ` +
        `$${grandTotal / 100} across ${sellerIds.length} seller(s) (platform charge)`,
    );

    res.json({ url: session.url, sessionId: session.id });
  } catch (err) {
    console.error('[checkout] Error creating session:', err.message);
    res.status(500).json({ error: 'Could not create checkout session.' });
  }
});

// ── 8b. Create post-payment transfers to connected accounts ──
// Body: { sessionId }.  All allocation data comes from session.metadata
// (written server-side at session creation), so a client cannot redirect
// funds or alter amounts. Idempotency keys make retries safe.
apiRouter.post('/checkout/transfers', checkoutTransfersLimiter, async (req, res) => {
  try {
    const { sessionId } = req.body;

    if (!sessionId || typeof sessionId !== 'string') {
      return res.status(400).json({ error: 'sessionId is required.' });
    }

    const session = await stripeClient.checkout.sessions.retrieve(sessionId, {
      expand: ['payment_intent.latest_charge'],
    });

    if (session.payment_status !== 'paid') {
      return res.status(400).json({ error: 'Payment has not been completed.' });
    }

    const buyerIdFromSession = session.metadata?.buyer_id;
    if (!buyerIdFromSession) {
      // Pre-migration session without recorded buyer_id — refuse rather than
      // create transfers we cannot authorize.
      return res.status(400).json({ error: 'Session is missing buyer metadata.' });
    }
    if (buyerIdFromSession !== req.authUser?.id) {
      return res.status(403).json({ error: 'You are not the buyer of this session.' });
    }

    const allocationsRaw = session.metadata?.allocations;
    if (!allocationsRaw) {
      // Sessions created before the new flow have no recorded allocations.
      // Don't fall back to client-supplied amounts — that's exactly the
      // attack we are closing here.
      console.warn(`[transfers] Session ${sessionId} has no allocations metadata; skipping.`);
      return res.json({ transfers: [] });
    }

    let allocations;
    try {
      allocations = JSON.parse(allocationsRaw);
    } catch {
      console.error(`[transfers] Session ${sessionId} has malformed allocations metadata.`);
      return res.status(400).json({ error: 'Bad session metadata.' });
    }
    if (!Array.isArray(allocations)) {
      return res.status(400).json({ error: 'Bad session metadata.' });
    }

    const charge = session.payment_intent?.latest_charge;
    if (!charge?.id) {
      return res.status(400).json({ error: 'Could not resolve charge for this session.' });
    }

    const results = [];
    for (const alloc of allocations) {
      if (
        !alloc ||
        typeof alloc.stripe_account_id !== 'string' ||
        !alloc.stripe_account_id ||
        !Number.isFinite(alloc.gross_cents) ||
        alloc.gross_cents <= 0
      ) {
        continue;
      }
      const payoutCents = computeSellerPayoutCents(alloc.gross_cents);
      if (payoutCents <= 0) continue;

      const transfer = await stripeClient.transfers.create(
        {
          amount: payoutCents,
          currency: session.currency || 'sgd',
          destination: alloc.stripe_account_id,
          source_transaction: charge.id,
          metadata: {
            checkout_session: sessionId,
            seller_id: alloc.seller_id || '',
          },
        },
        {
          // Stable per-(session, seller) key — retries return the existing
          // transfer instead of creating duplicates.
          idempotencyKey: `transfer:${sessionId}:${alloc.seller_id || alloc.stripe_account_id}`,
        },
      );

      results.push({
        id: transfer.id,
        destination: transfer.destination,
        amount: transfer.amount,
      });
      console.log(
        `[transfers] $${transfer.amount / 100} → ${alloc.stripe_account_id} ` +
          `(seller ${alloc.seller_id || '?'} · charge ${charge.id})`,
      );
    }

    res.json({ transfers: results });
  } catch (err) {
    console.error('[transfers] Error creating transfers:', err.message);
    res.status(500).json({ error: 'Could not create transfers.' });
  }
});

// ── 8c. Finalize a paid checkout session: create order rows ──
// The client only sends { sessionId, deliveryInfo }. Per-seller amounts
// come from session.metadata.allocations (written server-side at session
// creation time); item prices come from the Stripe line items themselves.
// The buyer is verified against session.metadata.buyer_id, and order
// creation is idempotent on (stripe_session_id, seller_id) — so a retry
// returns the same orders rather than duplicating them.
apiRouter.post('/checkout/finalize', checkoutFinalizeLimiter, async (req, res) => {
  try {
    if (!supabaseAdmin) {
      return res.status(500).json({ error: 'Server is not connected to Supabase.' });
    }

    const buyerId = req.authUser?.id;
    if (!buyerId) {
      return res.status(401).json({ error: 'Authentication required.' });
    }

    const { sessionId, deliveryInfo } = req.body || {};
    if (!sessionId || typeof sessionId !== 'string') {
      return res.status(400).json({ error: 'sessionId is required.' });
    }

    const session = await stripeClient.checkout.sessions.retrieve(sessionId);
    if (session.payment_status !== 'paid') {
      return res.status(400).json({ error: 'Payment has not been completed.' });
    }

    const buyerIdFromSession = session.metadata?.buyer_id;
    if (!buyerIdFromSession) {
      return res.status(400).json({ error: 'Session is missing buyer metadata.' });
    }
    if (buyerIdFromSession !== buyerId) {
      return res.status(403).json({ error: 'You are not the buyer of this session.' });
    }

    // Idempotency: if we've already created orders for this session, return them.
    const { data: existing, error: existingErr } = await supabaseAdmin
      .from('orders')
      .select('*, order_items(*)')
      .eq('stripe_session_id', sessionId);
    if (existingErr) {
      console.error('[finalize] existing-orders lookup failed:', existingErr);
      return res.status(500).json({ error: 'Could not check existing orders.' });
    }
    if (existing && existing.length > 0) {
      return res.json({ orders: existing });
    }

    let allocations;
    try {
      allocations = JSON.parse(session.metadata?.allocations || '[]');
    } catch {
      return res.status(400).json({ error: 'Bad session metadata.' });
    }
    if (!Array.isArray(allocations) || allocations.length === 0) {
      return res.status(400).json({ error: 'Session has no allocations recorded.' });
    }

    // Pull line items from Stripe — they are the source of truth for what
    // was charged. Product metadata carries listing_id/seller_id (set in
    // /checkout) so we can re-group them per seller.
    const lineItemsResp = await stripeClient.checkout.sessions.listLineItems(sessionId, {
      limit: 100,
      expand: ['data.price.product'],
    });

    const itemsBySeller = new Map();
    const subtotalBySeller = new Map();
    for (const li of lineItemsResp.data || []) {
      const product = li.price?.product;
      const productMeta = (product && typeof product === 'object' ? product.metadata : null) || {};
      const listingId = productMeta.listing_id;
      const sellerId = productMeta.seller_id;
      if (!listingId || !sellerId) continue; // skip GST / other synthetic line items
      const unitPrice = li.price?.unit_amount ?? 0;
      const qty = li.quantity || 1;
      if (!itemsBySeller.has(sellerId)) itemsBySeller.set(sellerId, []);
      itemsBySeller.get(sellerId).push({
        listing_id: listingId,
        title: (product && typeof product === 'object' && product.name) || li.description || 'Item',
        quantity: qty,
        unit_price_cents: unitPrice,
      });
      subtotalBySeller.set(
        sellerId,
        (subtotalBySeller.get(sellerId) || 0) + unitPrice * qty,
      );
    }

    // Image URLs aren't on Stripe — fetch them from Supabase.
    const allListingIds = [];
    for (const arr of itemsBySeller.values()) {
      for (const it of arr) allListingIds.push(it.listing_id);
    }
    const uniqueListingIds = [...new Set(allListingIds)];
    let imageById = new Map();
    if (uniqueListingIds.length > 0) {
      const { data: lst, error: lstErr } = await supabaseAdmin
        .from('listings')
        .select('id, image_url')
        .in('id', uniqueListingIds);
      if (lstErr) {
        console.error('[finalize] listings image lookup failed:', lstErr);
        return res.status(500).json({ error: 'Could not load listing images.' });
      }
      imageById = new Map((lst || []).map((l) => [l.id, l.image_url]));
    }

    // Pickup-slot info is per-seller and only known to the client (the
    // user picked the slot in the UI). It carries date/time strings only —
    // no money — so it's safe to accept from the request body.
    const deliveryBySeller =
      deliveryInfo && typeof deliveryInfo === 'object' && deliveryInfo.bySellerId
        ? deliveryInfo.bySellerId
        : {};

    const createdOrders = [];
    for (const alloc of allocations) {
      const sellerId = alloc.seller_id;
      const items = itemsBySeller.get(sellerId) || [];
      if (items.length === 0) {
        console.warn(`[finalize] No items for seller ${sellerId} in session ${sessionId}`);
        continue;
      }

      const subtotalCents = subtotalBySeller.get(sellerId) || 0;
      const totalCents = Number(alloc.gross_cents) || 0;
      const taxCents = Math.max(0, totalCents - subtotalCents);

      const pickup = deliveryBySeller[sellerId] || {};

      const { data: order, error: orderErr } = await supabaseAdmin
        .from('orders')
        .insert({
          buyer_id: buyerId,
          seller_id: sellerId,
          delivery_method: 'pickup',
          delivery_address: null,
          subtotal_cents: subtotalCents,
          shipping_cents: 0,
          tax_cents: taxCents,
          total_cents: totalCents,
          status: 'confirmed',
          stripe_session_id: sessionId,
          pickup_date: pickup.pickup_date || null,
          pickup_start_time: pickup.pickup_start_time || null,
          pickup_end_time: pickup.pickup_end_time || null,
        })
        .select('*')
        .single();

      if (orderErr) {
        // 23505 = unique_violation: another concurrent /finalize call won.
        // Re-read and return whatever's there.
        if (orderErr.code === '23505') {
          const { data: raced } = await supabaseAdmin
            .from('orders')
            .select('*, order_items(*)')
            .eq('stripe_session_id', sessionId);
          return res.json({ orders: raced || [] });
        }
        console.error('[finalize] order insert failed:', orderErr);
        return res.status(500).json({ error: 'Could not create order.' });
      }

      const itemRows = items.map((i) => ({
        order_id: order.id,
        listing_id: i.listing_id,
        title: i.title,
        quantity: i.quantity,
        unit_price_cents: i.unit_price_cents,
        image_url: imageById.get(i.listing_id) || null,
      }));
      const { error: itemErr } = await supabaseAdmin.from('order_items').insert(itemRows);
      if (itemErr) {
        console.error('[finalize] order_items insert failed:', itemErr);
        return res.status(500).json({ error: 'Could not create order items.' });
      }

      createdOrders.push({ ...order, order_items: itemRows });
    }

    console.log(
      `[finalize] Session ${sessionId} — buyer ${buyerId} — created ${createdOrders.length} order(s)`,
    );
    res.json({ orders: createdOrders });
  } catch (err) {
    console.error('[finalize] Error:', err.message);
    res.status(500).json({ error: 'Could not finalize checkout.' });
  }
});

// ── 8d. Retrieve a Checkout Session (for the success page) ──
apiRouter.get('/checkout/session/:id', async (req, res) => {
  try {
    const session = await stripeClient.checkout.sessions.retrieve(req.params.id);
    res.json({
      id: session.id,
      status: session.status,
      paymentStatus: session.payment_status,
      amountTotal: session.amount_total,
      currency: session.currency,
      customerEmail: session.customer_details?.email,
      metadata: session.metadata || {},
    });
  } catch (err) {
    console.error('[checkout] Error retrieving session:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── 8b. Cancel an order (buyer in-window, or seller any time pre-pickup) ──
// Body: { reason? }
// Either party to the order may call this. A buyer is only allowed while the
// order is still in the cancel window (see isWithinCancelWindow); a seller may
// cancel any non-terminal order. Both paths issue an immediate full refund.
apiRouter.post('/orders/:id/cancel', async (req, res) => {
  try {
    if (!supabaseAdmin) {
      return res.status(500).json({ error: 'Server is not connected to Supabase.' });
    }
    const userId = req.authUser.id;
    const orderId = req.params.id;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 2000) : '';

    const { data: order, error } = await supabaseAdmin
      .from('orders')
      .select('id, buyer_id, seller_id, status, pickup_date, pickup_end_time, refunded_at')
      .eq('id', orderId)
      .maybeSingle();
    if (error || !order) return res.status(404).json({ error: 'Order not found.' });

    const isBuyer = order.buyer_id === userId;
    const isSeller = order.seller_id === userId;
    if (!isBuyer && !isSeller) {
      return res.status(403).json({ error: 'You are not a party to this order.' });
    }
    if (order.refunded_at || order.status === 'cancelled') {
      return res.status(409).json({ error: 'This order is already cancelled.' });
    }
    if (['picked_up', 'completed'].includes(order.status)) {
      return res.status(409).json({ error: 'A completed order cannot be cancelled.' });
    }

    // Buyers may only instant-cancel inside the window; sellers may cancel any
    // non-terminal order (they're forfeiting the sale).
    if (isBuyer && !isSeller && !isWithinCancelWindow(order)) {
      return res.status(409).json({
        error: 'This order can no longer be cancelled. Please request a refund instead.',
        code: 'cancel_window_closed',
      });
    }

    const actorRole = isSeller ? 'seller' : 'buyer';
    const fallbackReason = isSeller ? 'Seller cancelled the order' : 'Buyer cancelled the order';
    const { refund, refundAmount } = await issueRefund(orderId, {
      reason: reason || fallbackReason,
      actorId: userId,
      actorRole,
    });

    // Record the instant refund in the queue so it shows in the admin view.
    await supabaseAdmin.from('refund_requests').insert({
      order_id: orderId,
      requested_by: userId,
      requester_role: actorRole,
      reason: reason || fallbackReason,
      amount_cents: refundAmount,
      status: 'auto_processed',
      reviewed_at: new Date().toISOString(),
      stripe_refund_id: refund.id,
    });

    // If a buyer's review request was already pending, close it out — the
    // cancellation refund supersedes it.
    await supabaseAdmin
      .from('refund_requests')
      .update({
        status: 'auto_processed',
        reviewed_at: new Date().toISOString(),
        decision_note: 'Superseded by a full cancellation refund.',
      })
      .eq('order_id', orderId)
      .eq('status', 'pending');

    res.json({
      ok: true,
      refund: { id: refund.id, amount: refund.amount, status: refund.status },
    });
  } catch (err) {
    console.error('[orders/cancel] error:', err.message);
    Sentry.captureException(err, { tags: { stage: 'order_cancel' } });
    res.status(err.statusCode || 500).json({ error: err.message || 'Cancellation failed.' });
  }
});

// ── 8c. Buyer files a refund request (out-of-window) ──
// Body: { reason }
// Creates a pending refund_requests row for admin review. Does NOT move money.
apiRouter.post('/orders/:id/refund-request', async (req, res) => {
  try {
    if (!supabaseAdmin) {
      return res.status(500).json({ error: 'Server is not connected to Supabase.' });
    }
    const userId = req.authUser.id;
    const orderId = req.params.id;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (reason.length < 1) {
      return res.status(400).json({ error: 'A reason is required.' });
    }

    const { data: order, error } = await supabaseAdmin
      .from('orders')
      .select('id, buyer_id, status, total_cents, refunded_at, refund_status, stripe_session_id')
      .eq('id', orderId)
      .maybeSingle();
    if (error || !order) return res.status(404).json({ error: 'Order not found.' });
    if (order.buyer_id !== userId) {
      return res.status(403).json({ error: 'Only the buyer can request a refund.' });
    }
    if (order.refunded_at) {
      return res.status(409).json({ error: 'This order has already been refunded.' });
    }
    if (!order.stripe_session_id) {
      return res.status(422).json({ error: 'This order has no payment to refund.' });
    }
    if (order.refund_status === 'requested') {
      return res.status(409).json({ error: 'A refund request is already open for this order.' });
    }

    const { data: created, error: insErr } = await supabaseAdmin
      .from('refund_requests')
      .insert({
        order_id: orderId,
        requested_by: userId,
        requester_role: 'buyer',
        reason: reason.slice(0, 2000),
        amount_cents: order.total_cents,
        status: 'pending',
      })
      .select('id')
      .single();
    if (insErr) {
      // 23505 → the one-pending-per-order unique index tripped (race).
      if (insErr.code === '23505') {
        return res.status(409).json({ error: 'A refund request is already open for this order.' });
      }
      throw insErr;
    }

    await supabaseAdmin.from('orders').update({ refund_status: 'requested' }).eq('id', orderId);

    res.json({ ok: true, requestId: created.id });
  } catch (err) {
    console.error('[orders/refund-request] error:', err.message);
    Sentry.captureException(err, { tags: { stage: 'refund_request' } });
    res.status(err.statusCode || 500).json({ error: err.message || 'Could not submit refund request.' });
  }
});

// ────────────────────────────────────────────────────────────
// 9. ADMIN API
// ────────────────────────────────────────────────────────────
//
// All routes require requireAuth + requireAdmin (profiles.is_admin = true).
// Stripe-side actions live here because the secret key only lives on this
// server. Each write also appends an admin_audit_log row so we have a
// permanent record of who did what.

const adminRouter = express.Router();
adminRouter.use(requireAdmin);

// ── 9a. Refund an order (direct admin refund) ──
// Body: { orderId, amountCents?, reason }
//   - amountCents omitted → full refund
//   - reverses the per-seller transfer too, so the platform isn't out of pocket
adminRouter.post('/refund', async (req, res) => {
  try {
    const { orderId, amountCents, reason } = req.body || {};
    if (!orderId || typeof orderId !== 'string') {
      return res.status(400).json({ error: 'orderId is required.' });
    }
    const { refund } = await issueRefund(orderId, {
      amountCents,
      reason,
      actorId: req.authUser.id,
      actorRole: 'admin',
    });
    res.json({ refund: { id: refund.id, amount: refund.amount, status: refund.status } });
  } catch (err) {
    console.error('[admin/refund] error:', err.message);
    res.status(err.statusCode || 500).json({ error: err.message || 'Refund failed.' });
  }
});

// ── 9a-ii. Refund request queue ──
// List requests (optionally filtered by status); each row carries a nested
// `orders` summary so the admin UI doesn't need a second query.
adminRouter.get('/refund-requests', async (req, res) => {
  try {
    if (!supabaseAdmin) {
      return res.status(500).json({ error: 'Server is not connected to Supabase.' });
    }
    const status = typeof req.query.status === 'string' ? req.query.status : null;
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 200);
    let q = supabaseAdmin
      .from('refund_requests')
      .select('*, orders(order_number, total_cents, status, buyer_id, seller_id)')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (status) q = q.eq('status', status);
    const { data, error } = await q;
    if (error) throw error;
    res.json({ requests: data || [] });
  } catch (err) {
    console.error('[admin/refund-requests] error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// Approve a pending request → issues the refund. Body: { note? }
adminRouter.post('/refund-requests/:id/approve', async (req, res) => {
  try {
    if (!supabaseAdmin) {
      return res.status(500).json({ error: 'Server is not connected to Supabase.' });
    }
    const requestId = req.params.id;
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 2000) : '';

    const { data: reqRow, error } = await supabaseAdmin
      .from('refund_requests')
      .select('id, order_id, reason, status')
      .eq('id', requestId)
      .maybeSingle();
    if (error || !reqRow) return res.status(404).json({ error: 'Refund request not found.' });
    if (reqRow.status !== 'pending') {
      return res.status(409).json({ error: `Request is already ${reqRow.status}.` });
    }

    let refund;
    try {
      ({ refund } = await issueRefund(reqRow.order_id, {
        reason: reqRow.reason || 'Approved refund request',
        actorId: req.authUser.id,
        actorRole: 'admin',
      }));
    } catch (refundErr) {
      // Don't leave the request stuck "pending" — mark it failed for ops triage.
      await supabaseAdmin
        .from('refund_requests')
        .update({
          status: 'failed',
          reviewed_by: req.authUser.id,
          reviewed_at: new Date().toISOString(),
          decision_note: `Refund failed: ${refundErr.message}`,
        })
        .eq('id', requestId);
      throw refundErr;
    }

    await supabaseAdmin
      .from('refund_requests')
      .update({
        status: 'approved',
        reviewed_by: req.authUser.id,
        reviewed_at: new Date().toISOString(),
        decision_note: note || null,
        stripe_refund_id: refund.id,
      })
      .eq('id', requestId);

    res.json({ ok: true, refund: { id: refund.id, amount: refund.amount, status: refund.status } });
  } catch (err) {
    console.error('[admin/refund-requests/approve] error:', err.message);
    res.status(err.statusCode || 500).json({ error: err.message || 'Approval failed.' });
  }
});

// Reject a pending request → no money moves. Body: { note? }
adminRouter.post('/refund-requests/:id/reject', async (req, res) => {
  try {
    if (!supabaseAdmin) {
      return res.status(500).json({ error: 'Server is not connected to Supabase.' });
    }
    const requestId = req.params.id;
    const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 2000) : '';

    const { data: reqRow, error } = await supabaseAdmin
      .from('refund_requests')
      .select('id, order_id, status')
      .eq('id', requestId)
      .maybeSingle();
    if (error || !reqRow) return res.status(404).json({ error: 'Refund request not found.' });
    if (reqRow.status !== 'pending') {
      return res.status(409).json({ error: `Request is already ${reqRow.status}.` });
    }

    await supabaseAdmin
      .from('refund_requests')
      .update({
        status: 'rejected',
        reviewed_by: req.authUser.id,
        reviewed_at: new Date().toISOString(),
        decision_note: note || null,
      })
      .eq('id', requestId);

    await supabaseAdmin
      .from('orders')
      .update({ refund_status: 'rejected' })
      .eq('id', reqRow.order_id);

    await writeAuditLog(req.authUser.id, 'refund_request.rejected', 'order', reqRow.order_id, {
      refund_request_id: requestId,
      note: note || null,
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/refund-requests/reject] error:', err.message);
    res.status(500).json({ error: err.message || 'Rejection failed.' });
  }
});

// ── 9b. Get a connected account's Stripe balance ──
adminRouter.get('/balance/:accountId', async (req, res) => {
  try {
    const accountId = req.params.accountId;
    if (!accountId) return res.status(400).json({ error: 'accountId required.' });

    // V1 balance retrieve, scoped to the connected account.
    const balance = await stripeClient.balance.retrieve({
      stripeAccount: accountId,
    });

    res.json({
      available: balance.available,
      pending: balance.pending,
      livemode: balance.livemode,
    });
  } catch (err) {
    console.error('[admin/balance] error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── 9c. List recent disputes across the platform ──
adminRouter.get('/disputes', async (req, res) => {
  try {
    const limit = Math.min(parseInt(req.query.limit, 10) || 25, 100);
    const disputes = await stripeClient.disputes.list({ limit });
    res.json({
      disputes: disputes.data.map((d) => ({
        id: d.id,
        amount: d.amount,
        currency: d.currency,
        reason: d.reason,
        status: d.status,
        charge: d.charge,
        evidence_due_by: d.evidence_details?.due_by,
        created: d.created,
      })),
    });
  } catch (err) {
    console.error('[admin/disputes] error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── 9d. Suspend / restore a user account ──
// Body: { userId, suspended: boolean, reason? }
// Done here (rather than via direct Supabase write from the web app) so the
// audit log entry is colocated with the action.
adminRouter.post('/suspend', async (req, res) => {
  try {
    if (!supabaseAdmin) {
      return res.status(500).json({ error: 'Server is not connected to Supabase.' });
    }
    const { userId, suspended, reason } = req.body || {};
    if (!userId || typeof userId !== 'string') {
      return res.status(400).json({ error: 'userId is required.' });
    }
    if (typeof suspended !== 'boolean') {
      return res.status(400).json({ error: 'suspended must be a boolean.' });
    }
    if (userId === req.authUser.id) {
      return res.status(422).json({ error: 'You cannot suspend your own account.' });
    }

    const update = suspended
      ? { suspended_at: new Date().toISOString(), suspension_reason: reason || null }
      : { suspended_at: null, suspension_reason: null };

    const { error } = await supabaseAdmin.from('profiles').update(update).eq('id', userId);
    if (error) {
      console.error('[admin/suspend] update failed:', error);
      return res.status(500).json({ error: 'Could not update profile.' });
    }

    await writeAuditLog(
      req.authUser.id,
      suspended ? 'account.suspended' : 'account.restored',
      'profile',
      userId,
      { reason: reason || null },
    );

    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/suspend] error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── 9e. Soft-remove a listing ──
// Body: { listingId, reason }
adminRouter.post('/listings/remove', async (req, res) => {
  try {
    if (!supabaseAdmin) {
      return res.status(500).json({ error: 'Server is not connected to Supabase.' });
    }
    const { listingId, reason } = req.body || {};
    if (!listingId || typeof listingId !== 'string') {
      return res.status(400).json({ error: 'listingId is required.' });
    }

    const { error } = await supabaseAdmin
      .from('listings')
      .update({
        removed_at: new Date().toISOString(),
        removed_reason: reason || null,
        removed_by: req.authUser.id,
        is_available: false,
      })
      .eq('id', listingId);
    if (error) {
      console.error('[admin/remove-listing] update failed:', error);
      return res.status(500).json({ error: 'Could not remove listing.' });
    }

    await writeAuditLog(req.authUser.id, 'listing.removed', 'listing', listingId, {
      reason: reason || null,
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/remove-listing] error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── 9f. Resolve a report ──
// Body: { reportId, resolution: 'actioned' | 'dismissed', notes? }
adminRouter.post('/reports/resolve', async (req, res) => {
  try {
    if (!supabaseAdmin) {
      return res.status(500).json({ error: 'Server is not connected to Supabase.' });
    }
    const { reportId, resolution, notes } = req.body || {};
    if (!reportId || typeof reportId !== 'string') {
      return res.status(400).json({ error: 'reportId is required.' });
    }
    if (resolution !== 'actioned' && resolution !== 'dismissed') {
      return res.status(400).json({ error: 'resolution must be "actioned" or "dismissed".' });
    }

    const { error } = await supabaseAdmin
      .from('reports')
      .update({
        status: resolution,
        resolved_by: req.authUser.id,
        resolved_at: new Date().toISOString(),
        resolution_notes: notes || null,
      })
      .eq('id', reportId);
    if (error) {
      console.error('[admin/resolve-report] update failed:', error);
      return res.status(500).json({ error: 'Could not resolve report.' });
    }

    await writeAuditLog(req.authUser.id, `report.${resolution}`, 'report', reportId, {
      notes: notes || null,
    });

    res.json({ ok: true });
  } catch (err) {
    console.error('[admin/resolve-report] error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

app.use('/api/admin', requireAuth, adminRouter);
app.use('/api', apiRouter);

// Verify endpoint (dev only) — visit /debug-sentry to confirm events land in
// the dashboard. Disabled in production to avoid a public crash trigger.
if (process.env.NODE_ENV !== 'production') {
  app.get('/debug-sentry', function debugSentry(_req, _res) {
    throw new Error('Sentry test error from /debug-sentry');
  });
}

// Sentry's express error handler must come AFTER all routes and BEFORE any
// other error middleware. Captures any error that bubbles out of a route.
Sentry.setupExpressErrorHandler(app);

// Fallthrough error handler — runs after Sentry has captured the error.
// Returns the Sentry event ID so support can correlate a user report to a
// specific captured exception.
app.use(function onError(err, _req, res, _next) {
  res.statusCode = err.statusCode || 500;
  res.json({
    error: process.env.NODE_ENV === 'production' ? 'Internal server error.' : String(err),
    sentryId: res.sentry,
  });
});

// ────────────────────────────────────────────────────────────
// 11. START SERVER
// ────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  const authLine = allowUnauthenticatedApi
    ? '│  API auth:     OFF (ALLOW_UNAUTHENTICATED_API)        │\n'
    : '│  API auth:     Supabase JWT (Bearer)                 │\n';
  console.log(
    '\n' +
      '┌──────────────────────────────────────────────────────┐\n' +
      '│  Stripe Connect Sample Server                       │\n' +
      '├──────────────────────────────────────────────────────┤\n' +
      `│  Dashboard:   ${ROOT_URL.padEnd(37)}│\n` +
      `│  Products:    ${(ROOT_URL + '/products.html').padEnd(37)}│\n` +
      `│  Storefront:  ${(ROOT_URL + '/storefront.html').padEnd(37)}│\n` +
      '├──────────────────────────────────────────────────────┤\n' +
      authLine +
      '│  Webhook URL: /api/webhooks                         │\n' +
      '└──────────────────────────────────────────────────────┘\n'
  );
});
