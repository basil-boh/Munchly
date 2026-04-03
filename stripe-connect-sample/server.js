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

require('dotenv').config();
const express = require('express');
const Stripe = require('stripe');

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

// PLACEHOLDER — Your Stripe webhook signing secret.
// The Stripe CLI prints this (whsec_…) when you run `stripe listen`.
// Set it in your .env file as STRIPE_WEBHOOK_SECRET.
const STRIPE_WEBHOOK_SECRET = process.env.STRIPE_WEBHOOK_SECRET;
if (!STRIPE_WEBHOOK_SECRET) {
  console.warn(
    '\n' +
      '┌──────────────────────────────────────────────────────────────┐\n' +
      '│  STRIPE_WEBHOOK_SECRET is not set — webhooks will fail.     │\n' +
      '│                                                              │\n' +
      '│  Start the Stripe CLI to get a signing secret:              │\n' +
      '│                                                              │\n' +
      '│  stripe listen \\                                            │\n' +
      '│    --thin-events \'v2.core.account[requirements].updated,      │\n' +
      '│      v2.core.account[.recipient].capability_status_updated,  │\n' +
      '│      v2.core.account[.merchant].                             │\n' +
      '│      capability_status_updated\' \\                           │\n' +
      '│    --forward-thin-to http://localhost:4242/api/webhooks     │\n' +
      '│                                                              │\n' +
      '│  Then copy the whsec_… value into your .env file.           │\n' +
      '└──────────────────────────────────────────────────────────────┘\n'
  );
}

const PORT = process.env.PORT || 4242;
const ROOT_URL = process.env.ROOT_URL || `http://localhost:${PORT}`;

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

// Allow cross-origin requests from the React Native app
// (Expo dev server, iOS simulator, Android emulator).
app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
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

    // ── 5a. Verify signature & parse the thin event ──
    // Thin events contain only metadata (id, type, related_object)
    // — not the full resource. We must fetch the full event
    // separately in step 5b.
    let thinEvent;
    try {
      thinEvent = stripeClient.parseThinEvent(req.body, sig, STRIPE_WEBHOOK_SECRET);
    } catch (err) {
      console.error('Webhook signature verification failed:', err.message);
      return res.status(400).json({ error: 'Signature verification failed' });
    }

    console.log(`[webhook] Received: ${thinEvent.type}  (${thinEvent.id})`);

    // ── 5b. Retrieve the full event to inspect the data ──
    try {
      const event = await stripeClient.v2.core.events.retrieve(thinEvent.id);

      switch (event.type) {
        // ── Account requirements changed ──
        // This fires when a connected account's requirements
        // are added, removed, or change deadline. You should
        // prompt the account holder to supply any newly
        // required information.
        case 'v2.core.account[requirements].updated': {
          const accountId = thinEvent.related_object?.id;
          console.log(`[webhook] Requirements updated for account ${accountId}`);

          const account = await stripeClient.v2.core.accounts.retrieve(accountId, {
            include: ['requirements'],
          });

          const status = account.requirements?.summary?.minimum_deadline?.status;
          console.log(`[webhook]   requirements status → ${status}`);

          if (status === 'currently_due' || status === 'past_due') {
            console.log(
              '[webhook]   Action needed: direct the user to complete onboarding.'
            );
          }
          break;
        }

        // ── Capability status changed ──
        // This fires when a capability (e.g. stripe_transfers)
        // transitions between active / inactive / pending.
        case 'v2.core.account[.recipient].capability_status_updated': {
          const accountId = thinEvent.related_object?.id;
          console.log(`[webhook] Recipient capability updated for account ${accountId}`);

          const account = await stripeClient.v2.core.accounts.retrieve(accountId, {
            include: ['configuration.recipient'],
          });

          const transferStatus =
            account.configuration?.recipient?.capabilities?.stripe_balance
              ?.stripe_transfers?.status;
          console.log(`[webhook]   stripe_transfers status → ${transferStatus}`);
          break;
        }

        case 'v2.core.account[.merchant].capability_status_updated': {
          const accountId = thinEvent.related_object?.id;
          console.log(`[webhook] Merchant capability updated for account ${accountId}`);

          const account = await stripeClient.v2.core.accounts.retrieve(accountId, {
            include: ['configuration.merchant'],
          });

          const cardPaymentsStatus =
            account.configuration?.merchant?.capabilities?.card_payments?.status;
          console.log(`[webhook]   card_payments status → ${cardPaymentsStatus}`);
          break;
        }

        default:
          console.log(`[webhook] Unhandled event type: ${event.type}`);
      }
    } catch (err) {
      console.error('[webhook] Error processing event:', err.message);
    }

    // Always acknowledge receipt so Stripe does not retry.
    res.json({ received: true });
  }
);

// Parse JSON request bodies for all remaining routes.
app.use(express.json());

// ────────────────────────────────────────────────────────────
// 6. CONNECTED ACCOUNTS API
// ────────────────────────────────────────────────────────────

// ── 6a. Create a connected account ──
// Uses the V2 Accounts API. The platform is responsible for
// pricing and fee collection (fees_collector & losses_collector
// are both set to 'application').
app.post('/api/accounts', async (req, res) => {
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
app.get('/api/accounts', async (req, res) => {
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
app.get('/api/accounts/:id', async (req, res) => {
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
app.post('/api/accounts/:id/account-link', async (req, res) => {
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

          // Where to send the user if the link expires.
          refresh_url: `${ROOT_URL}/?accountId=${accountId}&refresh=true`,

          // Where to send the user after they complete (or
          // exit) onboarding. We include the accountId so the
          // dashboard can fetch the updated status.
          return_url: `${ROOT_URL}/?accountId=${accountId}`,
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
app.post('/api/products', async (req, res) => {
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
app.get('/api/products', async (req, res) => {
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
// 8. CHECKOUT API  (destination charges)
// ────────────────────────────────────────────────────────────

// ── 8a. Create a Checkout Session ──
// Uses a *destination charge*: the platform collects the full
// payment, takes an application fee, and transfers the
// remainder to the connected account.
//
// When `mobile: true` is passed, the success/cancel URLs point
// to endpoints that redirect back to the React Native app via
// the `mealprep://` deep-link scheme.
app.post('/api/checkout', async (req, res) => {
  try {
    const {
      lineItems,
      productName, unitAmount, quantity,
      currency, connectedAccountId, mobile, metadata,
    } = req.body;

    // Support both the new multi-item format (lineItems array) and
    // the legacy single-item format (productName + unitAmount + quantity).
    const items = Array.isArray(lineItems) && lineItems.length
      ? lineItems
      : productName && unitAmount
        ? [{ name: productName, unitAmount, quantity: quantity || 1 }]
        : null;

    if (!items || !connectedAccountId) {
      return res.status(400).json({
        error: 'lineItems (or productName + unitAmount) and connectedAccountId are required.',
      });
    }

    // Stripe processing fee for Singapore: 3.4% + S$0.50.
    // See https://stripe.com/sg/pricing for current rates.
    const lineTotal = items.reduce(
      (sum, item) => sum + item.unitAmount * (item.quantity || 1),
      0,
    );
    const stripeFee = Math.round(lineTotal * 0.034 + 50);

    // Platform fee: 10% of the line-item total + Stripe processing fee.
    const applicationFeeAmount = Math.round(lineTotal * 0.1) + stripeFee;

    // Choose URLs based on whether the caller is the mobile app or web storefront.
    const successUrl = mobile
      ? `${ROOT_URL}/api/checkout/mobile-return?session_id={CHECKOUT_SESSION_ID}`
      : `${ROOT_URL}/success.html?session_id={CHECKOUT_SESSION_ID}`;
    const cancelUrl = mobile
      ? `${ROOT_URL}/api/checkout/mobile-cancel`
      : `${ROOT_URL}/storefront.html`;

    // Optional metadata (strings only).
    const meta =
      metadata && typeof metadata === 'object' && !Array.isArray(metadata)
        ? Object.fromEntries(
            Object.entries(metadata).map(([k, v]) => [String(k), v == null ? '' : String(v)]),
          )
        : {};

    const session = await stripeClient.checkout.sessions.create({
      line_items: items.map((item) => ({
        price_data: {
          currency: currency || 'sgd',
          product_data: { name: item.name },
          unit_amount: item.unitAmount,
        },
        quantity: item.quantity || 1,
      })),

      payment_intent_data: {
        application_fee_amount: applicationFeeAmount,
        transfer_data: {
          destination: connectedAccountId,
        },
      },

      mode: 'payment',
      success_url: successUrl,
      cancel_url: cancelUrl,
      metadata: Object.keys(meta).length ? meta : undefined,
    });

    console.log(
      `[checkout] Created session ${session.id} — ` +
        `$${lineTotal / 100} (${items.length} line item(s)) ` +
        `with $${applicationFeeAmount / 100} fee → ${connectedAccountId}`
    );
    res.json({ url: session.url, sessionId: session.id });
  } catch (err) {
    console.error('[checkout] Error creating session:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// ── 8b. Mobile checkout return ──
// After successful payment, Stripe redirects to this endpoint.
// We redirect into the React Native app via the mealprep:// scheme
// so the app can verify the session and record the order.
app.get('/api/checkout/mobile-return', (req, res) => {
  const sessionId = req.query.session_id || '';
  res.redirect(`mealprep://checkout-complete?session_id=${sessionId}`);
});

app.get('/api/checkout/mobile-cancel', (_req, res) => {
  res.redirect('mealprep://checkout-cancel');
});

// ── 8c. Retrieve a Checkout Session (for the success page) ──
app.get('/api/checkout/session/:id', async (req, res) => {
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

// ────────────────────────────────────────────────────────────
// 9. START SERVER
// ────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(
    '\n' +
      '┌──────────────────────────────────────────────────────┐\n' +
      '│  Stripe Connect Sample Server                       │\n' +
      '├──────────────────────────────────────────────────────┤\n' +
      `│  Dashboard:   ${ROOT_URL.padEnd(37)}│\n` +
      `│  Products:    ${(ROOT_URL + '/products.html').padEnd(37)}│\n` +
      `│  Storefront:  ${(ROOT_URL + '/storefront.html').padEnd(37)}│\n` +
      '├──────────────────────────────────────────────────────┤\n' +
      '│  Webhook URL: /api/webhooks                         │\n' +
      '└──────────────────────────────────────────────────────┘\n'
  );
});
