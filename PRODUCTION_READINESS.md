# Munchly Production Readiness Checklist

> **Generated:** 2026-05-01
> **Scope:** mobile app (Expo/React Native), web admin (Next.js), Supabase backend, Stripe Connect Express
> **Method:** Five parallel audit subagents covering security, features, correctness, performance, and operations.

**Overall verdict:** ⚠️ **Launch-ready core, NOT yet shippable.** 1 launch blocker remains: the push-notifications backend is absent. (The legal docs were finalised 2026-05-20 — all placeholders removed across native + web, draft banner dropped; text is standard self-drafted language, a professional review is advisable but no longer launch-blocking.) The buyer/seller/admin **refund system was built, committed, and deployed to Railway 2026-05-20** — DB migration applied to production, all 5 UI surfaces + 4 server endpoints live (verified: endpoints return 401 not 404, `/health/ready` green). Live Stripe keys + live-mode webhook secret are set in Railway (both verified 2026-05-20). Still **needs a live end-to-end test** before the refund feature is fully signed off. Prior resolved work (down from 15 original blockers): env-var partitioning, SecureStore migration, Android notifications perm, double-submit guard, root error boundary, Sentry across all 3 surfaces, password reset on mobile + web, DB perf indexes, fetchListings pagination, pickup-slot timezone fix, CI/CD + observability foundations + Jest seed coverage (all 2026-05-02), failed-payment recovery (2026-05-04), iOS export-compliance flag + baseline API rate limit + mobile Sentry source-map upload (all 2026-05-12).

Legend: ❌ **BLOCKER** · ⚠️ **HIGH** · 🟡 **MEDIUM** · 🟢 **LOW** · ✅ **OK**

---

## 1. Security Audit

**Verdict:** ⚠️ NEAR READY — original 3 blockers resolved (env-var partitioning + SecureStore for auth tokens, both 2026-05-01). 2 remaining items are MEDIUM/HIGH polish, not blockers.

### 1.1 Secrets & Credentials
- ✅ **Git history clean.** Verified 2026-05-01 via `git log --all -- .env web/.env stripe-connect-sample/.env` (empty result) and `git ls-files | grep .env` (only `.env.example` tracked). The audit's "live keys committed to git" claim was a false positive — `.gitignore` (`.env`, `.env.*`, `!.env.example`) has prevented commits. No history scrub needed.
- ✅ **`STRIPE_SECRET_KEY` relocated to `stripe-connect-sample/.env`** (2026-05-01). Root `.env` now contains only `EXPO_PUBLIC_*` vars; `web/.env` contains only `NEXT_PUBLIC_*` vars. Both files have headers documenting the rule.
- ✅ Dead `STRIPE_PUBLISHABLE_KEY` (no consumers in any source file) removed from `web/.env` and `stripe-connect-sample/.env`.
- ✅ Service-role key not exposed in client bundles. `lib/env.ts` and `web/src/lib/*` only read `EXPO_PUBLIC_*` / `NEXT_PUBLIC_*`. `stripe-connect-sample/server.js:28` calls `dotenv.config()` from its own folder.
- ✅ **Live Stripe keys + webhook secret set in Railway** (2026-05-20). `sk_live_*` configured in the Railway secret manager (`/health/ready` confirms `stripeKeyConfigured: true`); `STRIPE_WEBHOOK_SECRET` set to the live-mode `whsec_*` and verified live.

### 1.2 Supabase Row-Level Security
- ✅ All user-data tables have RLS enabled with `FORCE ROW LEVEL SECURITY` (`supabase/migrations/20260426120000_enable_rls_policies.sql:97-608`).
- ✅ Orders (lines 281-294), messages (364-408), listings (150-169), saved lists (414-428) correctly scoped.
- ✅ No permissive `using (true)` policies.
- ✅ Admin tables gated by `is_admin()` (`supabase/migrations/20260501000000_admin_dashboard.sql:33-46`).

### 1.3 Authentication & Authorization
- ✅ **Auth tokens now in SecureStore** (resolved 2026-05-01). `lib/supabase.ts` uses a `SecureStore` adapter on iOS (Keychain) and Android (Keystore), with an AsyncStorage fallback on web (localStorage is the only persistent option in browsers). One-time migration moves any legacy AsyncStorage session into SecureStore on first read so existing users stay signed in.
- ✅ Server-side JWT validation: `stripe-connect-sample/server.js:289`, `supabase/functions/delete-account/index.ts:61`.
- ✅ Web admin redirects unauthorized users (`web/src/app/(admin)/layout.tsx:26-29`).

### 1.4 Stripe / Payments Security
- ✅ Webhook signatures verified via `parseThinEvent` (`stripe-connect-sample/server.js:173-176`).
- ✅ Idempotency keys on transfers (line 521) and refunds (line 525).
- ✅ Amounts computed server-side; client only sends listing IDs.

### 1.5 Injection / XSS / SSRF
- ✅ All DB access via parameterized Supabase SDK calls.
- ✅ Only safe `dangerouslySetInnerHTML` use (internal CSS, `app/+html.tsx:22`).
- ✅ No SSRF vectors.

### 1.6 Mobile-Specific
- ✅ OAuth deep-link uses `Linking.createURL('auth/callback')` (`contexts/AuthContext.tsx:88`).
- ✅ HTTPS-only network calls.

### 1.7 Other
- ✅ **CORS allowlist shipped** (resolved 2026-05-04). `stripe-connect-sample/server.js` replaced the `*` with an explicit allowlist: `https://munchly-sg.vercel.app` (production web admin), `https://*.vercel.app` (preview deploys), `http://localhost:{3000,3001,8081}` (dev). Extendable at runtime via `CORS_ALLOWED_ORIGINS` env var (comma-separated) for future custom domains. Origin echoed back per request (not `*`); requests with no Origin header (mobile app, server-to-server) bypass CORS entirely. Regex anchoring blocks impersonation like `vercel.app.evil.com`.
- ✅ **Rate limiting shipped** (resolved 2026-05-12, PR #15). Two layers now in place: (1) tight per-endpoint limiters on `/checkout` (5/min), `/checkout/transfers` (10/min), `/checkout/finalize` (10/min) — already present, keyed by authenticated user id with IPv6-safe fallback; (2) **new** `apiBaselineLimiter` (120/min per authenticated user) mounted on `apiRouter` covering `/accounts`, `/accounts/:id/account-link`, `/products`, etc., to prevent spam Stripe account creation or onboarding-link generation. Auth itself runs through Supabase Auth (which has its own rate limits), so no separate `/auth/*` middleware needed. The buyer-facing refund endpoints added 2026-05-20 (`/api/orders/:id/cancel`, `/api/orders/:id/refund-request`) sit on `apiRouter`, so they inherit the 120/min baseline limiter.
- ✅ No PII in logs; storage bucket policies enforce per-user folders; immutable admin audit log present.

---

## 2. Feature Completeness

**Verdict:** ⚠️ ~74% complete — core marketplace works; refund system built (deploy pending); remaining gaps: email verification, transactional email, push notifications, GDPR export, admin moderation UI.

### 2.1 Marketplace Core
- ✅ Listing CRUD (`lib/api.ts`, `app/(tabs)/sell/edit-listing/[id].tsx`).
- ✅ Search / browse / filter / map (`app/(tabs)/(marketplace)/index.tsx`).
- ✅ Order placement, tracking, history.
- ✅ Order cancellation (buyer + seller).
- ✅ **Refund system built — buyer + seller + admin** (built 2026-05-20, on branch `feature/buyer-seller-refunds`). Buyers get a state-gated **Cancel order** (in-window — `pending`/`confirmed`, pickup not passed → instant full refund) and **Request a refund** (out-of-window → admin-reviewed request), on both mobile (`order-progress.tsx`) and web (`my-orders`). Seller cancellation auto-refunds the buyer with a confirmation dialog (mobile `manage-orders.tsx`, web `dashboard/orders`). New admin **Refund Requests** queue (`/admin/refund-requests`) approves/rejects. New `refund_requests` table + `orders.refund_status` column (**migration applied to production, verified 2026-05-20**). All refund paths share one `issueRefund()` server core. **Committed + deployed to Railway 2026-05-20** — `/api/orders/*` and `/api/admin/refund-requests` verified live. ⚠️ **Pending: a live end-to-end test** (buyer cancel / request → admin approve / seller cancel → confirm Stripe refund + transfer reversal).
- 🟡 **MEDIUM — Reviews schema-only.** No post-completion review prompt UI.

### 2.2 Payments (Stripe Connect)
- ✅ Buyer checkout, multi-seller grouping, GST 9% calculation.
- ✅ Seller onboarding via Stripe V2 Accounts (Express).
- 🟡 **MEDIUM — Payouts partial.** Auto-transfers work post-checkout; no manual payout UI for failed/incomplete transfers.
- ✅ Refund end-to-end: admin direct refund + buyer/seller flows (see §2.1), all sharing one `issueRefund()` server core (Stripe refund + `reverse_transfer` + ledger + audit log). `transfer.failed` handler is dead code — Stripe has no such event; failed transfers surface synchronously at `transfers.create()` (see §3.1).
- ✅ **Failed-payment recovery shipped** (resolved 2026-05-04). Cancel screen (`app/checkout-cancel.tsx`) now reads `session_id` from the deep link, surfaces a primary **Try again** CTA that routes back to `/checkout` with the cart still loaded, and cleans up the stale `pending_checkout_<sessionId>` AsyncStorage entry. Server (`stripe-connect-sample/server.js`) appends `?session_id={CHECKOUT_SESSION_ID}` to `cancel_url` and forwards it through `/api/checkout/mobile-cancel`. Empty-cart edge case falls back to "Back to marketplace" only. Note: out of scope — in-app retry-with-different-card without leaving the app (would require migrating off Stripe Checkout to PaymentSheet) and decline-reason surfacing (a cancelled Checkout Session doesn't expose the underlying decline detail).
- ✅ Tax + platform commission (2%) + Stripe fee deduction computed server-side.

### 2.3 Account Management
- ✅ Sign up / sign in / sign out (email + Google + Apple).
- ✅ **Password reset flow shipped on mobile + web admin** (resolved 2026-05-02).
  - **Mobile:** `app/auth/forgot-password.tsx`, `app/auth/reset-password.tsx`, `AuthContext.resetPassword`/`updatePassword`. Redirect target: `munchly://auth/reset-password`.
  - **Web admin:** `web/src/app/(auth)/forgot-password/page.tsx` (request) + `web/src/app/auth/reset-password/page.tsx` (set new password). Routes via existing `/auth/callback?next=/auth/reset-password` so the recovery code is exchanged server-side (cookie session) before landing on the form. Login page gained an inline "Forgot password?" link plus a `?reset=ok` success banner shown after a successful reset.
  - Both: requires Supabase redirect URLs allow-listed (`munchly://auth/reset-password` for mobile, `https://<your-vercel-domain>/auth/callback` for web).
- ⚠️ **HIGH — No email verification gate.** Users can sign in unverified. **Fix:** check `email_confirmed_at` post-login, show verify-email screen.
- ⚠️ **HIGH — `delete_account_data` RPC.** Edge function calls an RPC; per ops audit, RPC was added in `20260428000000_delete_account_rpc.sql` — **verify migration applied to production DB**.
- ✅ Profile editing + avatar upload.

### 2.4 Communication & Support
- ✅ Buyer-seller per-order chat (`app/chat/[orderId].tsx`) via Supabase Realtime.
- ✅ Support form writes to `feedback` table.
- ⚠️ **HIGH — Push notifications half-wired.** Plugin configured; no token registration, no server sender, missing Android 13+ `POST_NOTIFICATIONS`.
- ⚠️ **HIGH — No email notifications.** No transactional email (Resend/SendGrid) wired. Order receipts, refund notices, status updates absent.

### 2.5 Legal & Compliance
- ✅ **Legal docs finalised** (2026-05-20). All placeholders removed from `lib/legalContent.ts` and the mirrored `web/src/app/(public)/legal/*` pages: ToS §8 has a real limitation-of-liability clause (SGD 100 / 12-month-fees cap), §9 sets Singapore governing law + courts; Refunds §2–3 describe the actual shipped cancellation/refund behaviour; Privacy §1 names the operator (sole proprietorship registered in Singapore) with `support@munchly.sg` as contact. The `LegalDraftNotice` banner is removed. Text is standard self-drafted language matching how the app works — a professional legal review before scaling is advisable but is no longer a launch blocker (stores reject *placeholder* copy, which is now gone).
- 🟡 **MEDIUM — No age gate / dietary-allergen filtering** on a food marketplace.
- ⚠️ **HIGH — No GDPR data-export endpoint.** Required for EU users.

### 2.6 Admin (`web/src/app/(admin)`)
- ⚠️ **HIGH — User management partial.** Counts shown; no list/suspend/export UI.
- ✅ Order management + dispute view + admin-issued refunds + **refund-request review queue** (`/admin/refund-requests`, built 2026-05-20 — approve/reject buyer requests, plus a record of instant cancellations).
- 🟡 **MEDIUM — Listing moderation stub only.** No moderation queue or takedown.
- 🟢 **LOW — Analytics light.** Counts only; no revenue/cohort breakdown.

### 2.7 Edge Cases & Resilience
- ✅ Skeleton loaders, empty states, currency in cents (SGD, `Intl.NumberFormat('en-SG')`).
- ⚠️ **HIGH — Error boundary not mounted at root** (defined but unused — see §5.2).
- 🟡 **MEDIUM — Offline handling unclear.** No explicit offline queue for orders/chat.
- 🟡 **MEDIUM — Address validation missing** at checkout.

---

## 3. Bugs & Correctness

**Verdict:** ⚠️ NOT READY — 3 critical bugs, ~2–3 days to fix.

### 3.1 Error Handling Gaps
- ⚠️ **HIGH — Silent transfer-failure swallow.** `app/checkout-complete.tsx:401-403` and `stripe-connect-sample/server.js:245-247` only `console.warn` on transfer failure → seller never paid, buyer unaware. **Fix:** persist failed transfer to retry queue + surface to user/admin.
- 🟡 **MEDIUM — Empty `.catch`** in `app/(tabs)/(marketplace)/checkout.tsx:190-192` and `app/chat/[orderId].tsx:169`. **Fix:** at minimum log with context.
- 🟡 Inconsistent `data || []` null-guards in `lib/api.ts:82,699,720,776`.

### 3.2 Race Conditions / State Bugs
- ✅ **Double-submit on checkout fixed** (resolved 2026-05-01). Synchronous `placingOrderRef` blocks re-entry before any state flush; idempotency key sent to server, namespaced per-buyer, and forwarded to `stripe.checkout.sessions.create` so retries return the same session instead of creating duplicates. `app/(tabs)/(marketplace)/checkout.tsx`, `lib/stripe.ts`, `stripe-connect-sample/server.js`.
- ⚠️ **HIGH — Stale closure / setState-after-unmount** in `app/checkout-complete.tsx:97-107` retry loop. **Fix:** check `cancelled` flag inside the for-loop.
- 🟡 **MEDIUM — Missing `useCallback` deps** (`selectedSlots`, `preorderSlots`) in `placeOrder` (`checkout.tsx:419`).

### 3.3 Data Integrity
- ✅ **Pickup-slot timezone fix shipped** (resolved 2026-05-02). `formatHm12h` rewritten as pure string math (no `Date` / `setHours` / local-TZ dependence) so a buyer abroad sees the same `2:00 PM` the seller meant in Singapore — not a misinterpreted local time. New `MUNCHLY_TIMEZONE = 'Asia/Singapore'` constant + `formatPickupDate` / `formatPickupTimeRange` helpers anchor any date display to the seller's canonical TZ. Storage format unchanged (`HH:MM` strings, `pickup_date` DATE column). When/if Munchly expands beyond Singapore, swap the constant for a per-store `timezone` column — the helpers are the only call sites that need to evolve.
- ⚠️ **HIGH — Client/server GST base mismatch.** `checkout.tsx:232` adds shipping into GST base; `server.js:769` doesn't. Fragile if shipping ever non-zero.
- 🟡 Approximate Stripe fee formula (`server.js:637-640`) drifts $0.01–0.02/txn.
- 🟡 No runtime validation that `price_cents` is a non-negative integer.

### 3.4 TypeScript Correctness
- ⚠️ **HIGH — `stripeApi<T = any>`** (`lib/stripe.ts:12`) — no compile-time guarantee server response matches type. **Fix:** add zod runtime validation.
- 🟡 Unsafe `JSON.parse` with no schema validation (`checkout-complete.tsx:139`).
- 🟡 Defensive `as { quantity?: unknown }` casts in `lib/api.ts:84-87` indicate missing Supabase codegen types.

### 3.5 API / Network
- ⚠️ **HIGH — No deduplication of Stripe webhook events.** `server.js:181` retrieves full event by ID; no `processed_event_ids` table. **Fix:** add idempotency table.
- 🟡 Global 10s fetch timeout (`lib/stripe.ts:39-62`); some transfers exceed.
- 🟡 No retry on transient 5xx; no client-side idempotency on checkout session create.

### 3.6 UX Bugs
- ⚠️ **HIGH — No persistent error UI** on Google sign-in failure (`login.tsx:122-127`); 3-second toast only.
- 🟡 Toast queue has no max-count limit (`lib/toast.ts`).
- 🟡 Disabled-button styling not validated on Android.

### 3.7 Mobile-Specific
- 🟡 Manual `cancelled` flags everywhere; should use `AbortController` (cleaner cleanup).
- 🟡 No Android hardware back-button handler on checkout (no "discard order?" prompt).

### 3.8 Test Coverage
- ⚠️ **Foundations + 62 unit tests shipped** (started 2026-05-02). Jest infrastructure in place; broader coverage is an ongoing investment.
  - **Mobile (Jest + jest-expo, `jest.config.js`):** 23 tests covering `lib/pickupSlotTime` — `formatHm12h` regression for the timezone bug, date/time range helpers, validation, `MUNCHLY_TIMEZONE` invariant.
  - **Server (Jest, `stripe-connect-sample/jest.config.js`):** 39 tests covering PII scrubbing (regex, recursive redaction, Sentry `beforeSend` integration) + structured logger (level filtering, child-context inheritance, stdout/stderr routing, PII redaction in extras).
  - **Scripts:** `npm test` + `npm run test:ci` in both projects; CI runs `test:ci` with coverage on every PR.
  - **Still ahead:** integration tests for payment flow, stock validation, double-submit guard, transfer retries. That's a multi-week effort. The PII scrub and timezone-fix tests prioritize security-critical + regression-prone paths; the rule going forward is "write the test alongside the change" so coverage compounds with feature work.

---

## 4. Performance

**Verdict:** ⚠️ Will struggle past ~1000 concurrent users. ~5 high-impact wins, ~5 hours total to implement.

### 4.1 Database
- ✅ **FK + sort indexes added** (resolved 2026-05-02). New migration `supabase/migrations/20260502000000_perf_indexes.sql` covers `listings.seller_id`, `listings(is_available, created_at DESC)`, `orders.{buyer_id,seller_id}` (composite with `created_at DESC`), `orders.status`, `messages(conversation_id, created_at)`, `conversations.{buyer_id,seller_id}` (composite with `updated_at DESC`), all reviews/saves/family-feature FKs, and `feedback.user_id`. Idempotent (`IF NOT EXISTS`). Apply with `supabase db push` or via the Supabase dashboard SQL editor.
- ✅ **`fetchListings()` paginated** (resolved 2026-05-02) — `lib/api.ts:250` now accepts `{ limit, cursor }` with `FETCH_LISTINGS_DEFAULT_LIMIT = 50`. `cursor` is ISO `created_at` of the last item from the previous page; the query uses `.lt('created_at', cursor)` so future infinite-scroll wiring is a one-line change in the marketplace screen.
- ⚠️ **HIGH — N+1 ratings query.** `fetchAllListingRatingStats()` (`lib/api.ts:1810`) loads every review row, aggregates in JS. **Fix:** SQL `GROUP BY listing_id, AVG(rating), COUNT(*)`.
- 🟡 **MEDIUM — Loop of store ratings** (`(marketplace)/index.tsx:346-351`) issues 150+ queries on a 50-store load. **Fix:** single batched JOIN+GROUP BY.

### 4.2 Mobile
- 🟡 No `React.memo` on `ListingCard` / no `useCallback` on `keyExtractor`.
- 🟡 Animation paths look fine (Reanimated v4 native by default), but unverified on login.
- 🟡 Likely re-render hotspots from inline object/array prop literals — profile with React DevTools.

### 4.3 Web Admin
- ✅ RSC + server-side auth check, no oversized client bundles, recharts only in admin.

### 4.4 Network
- ⚠️ **HIGH — No client-side cache.** Every screen mount re-queries Supabase; no React Query / SWR. **Fix:** TanStack Query with `staleTime: 60000`.
- 🟡 Verify `subscribeToConversation()` (`app/chat/[orderId].tsx:162`) is filter-scoped to one conversation.

### 4.5 Build / Startup
- ✅ Root layouts minimal; providers initialize lazily.

### 4.6 Memory
- 🟡 `expo-image` cache size not tuned; unbounded by default.

---

## 5. Production Infrastructure & Operations

**Verdict:** ❌ NO-GO — 5 ops blockers; ~1-week hardening sprint.

### 5.1 Environment Configuration
- ✅ **Secrets correctly partitioned across three `.env` files** (resolved 2026-05-01):
  - `/.env` → `EXPO_PUBLIC_*` only (mobile)
  - `/web/.env` → `NEXT_PUBLIC_*` only (web admin)
  - `/stripe-connect-sample/.env` → `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY` (server only)
- ✅ All three `.env` files gitignored and never committed (verified via `git log --all`).
- ✅ All three `.env.example` files now have headers documenting which vars belong where and why.
- ✅ `app.config.ts` branches per platform with correct bundle IDs and permissions.
- ✅ `lib/env.ts` exposes `isSupabaseConfigured` / `isStripeConfigured` flags.
- 🟡 **MEDIUM — Production secret store.** Local `.env` is fine for dev, but production Railway deployment of `stripe-connect-sample` should pull `STRIPE_SECRET_KEY` etc. from Railway's secret manager (not from a committed file). Verify Railway env config matches `stripe-connect-sample/.env.example`.

### 5.2 Error Monitoring & Logging
- ✅ **Sentry integrated across all three surfaces** (resolved 2026-05-01):
  - **Mobile (`@sentry/react-native@~7.11`)** — `lib/sentry.ts` (init + helpers + PII scrubbing), called at module load in `app/_layout.tsx`, root export wrapped with `Sentry.wrap`. Plugin `@sentry/react-native/expo` registered in `app.config.ts`.
  - **Web admin (`@sentry/nextjs@^10.51`)** — `web/src/instrumentation.ts` (server/edge), `web/src/instrumentation-client.ts` (browser), `next.config.ts` wrapped with `withSentryConfig`. Browser router transitions auto-traced via `captureRouterTransitionStart`.
  - **Stripe server (`@sentry/node@^10.51`)** — `stripe-connect-sample/instrument.js` loaded as the very first require so auto-instrumentation patches `express`/`http`. `Sentry.setupExpressErrorHandler(app)` mounted after all routes.
- ✅ **`RootErrorBoundary` forwards to Sentry** via `captureException(error, { source, componentStack })`.
- ✅ **User context wired** to Supabase auth state change (mobile `contexts/AuthContext.tsx`, server `requireAuth` middleware, web admin layout via `<SentryUserContext userId={user.id} />`). Only the UID is sent — no email/IP/username. Cleared on signout.
- ✅ **PII scrubbing** in `beforeSend` on every surface — redacts `email`, `phone`, `password`, `token`, `authorization`, `cookie`, `secret`, `address`, `postcode`, `postal` keys recursively; strips query strings; deletes auto-collected `email`/`ip_address`/`username` from `event.user`.
- ✅ **`sendDefaultPii: false`** everywhere; **`tracesSampleRate: 0.1`** in production (1.0 in dev). Mobile drops `console.log` breadcrumbs in production (keeps warn/error).
- ✅ **DSNs deployed across all three production environments** (resolved 2026-05-01):
  - **EAS (mobile)** — `EXPO_PUBLIC_SENTRY_DSN`, `SENTRY_AUTH_TOKEN` (secret-visibility), `SENTRY_ORG=nus-f4`, `SENTRY_PROJECT=react-native` set as project-scoped vars on production environment via `eas env:create`.
  - **Vercel (web admin)** — `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_DSN`, `SENTRY_ORG`, `SENTRY_PROJECT_WEB`, `SENTRY_AUTH_TOKEN` set in Vercel project env (production scope, sensitive).
  - **Railway (Stripe server)** — `SENTRY_DSN`, `NODE_ENV=production` set in Railway service env.
- ✅ **Server-only secrets purged from EAS** (resolved 2026-05-01) — `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_PUBLISHABLE_KEY`, bare `SUPABASE_URL` deleted from EAS production environment. Mobile env now contains only `EXPO_PUBLIC_*` vars + Sentry build-time identifiers.
- ✅ **`EXPO_PUBLIC_STRIPE_API_URL` switched to HTTPS** (resolved 2026-05-01) on EAS production. Required for iOS App Transport Security; plain-HTTP Stripe API calls would have silently failed on device.
- ✅ **Mobile source-map upload shipped** (resolved 2026-05-12, PR #16). Ran `npx @sentry/wizard@latest -i reactNative`; created `metro.config.js` wrapping Metro with `getSentryExpoConfig()` so EAS bundle uploads source maps automatically on every build. `SENTRY_AUTH_TOKEN` registered as an EAS project secret (rotated after accidental chat-paste). Wizard also added a duplicate `Sentry.init()` to `app/_layout.tsx` with `sendDefaultPii: true` and a hardcoded DSN — both reverted to preserve the existing PII-scrubbing init in `lib/sentry.ts`. Web source maps upload automatically via `withSentryConfig` in `next.config.ts`.
- ❌ **BLOCKER — Silent error swallowing** across 15+ `console.warn`/empty `.catch` sites.
- ⚠️ No Babel plugin to strip console calls in prod builds.

### 5.3 Observability
- ✅ **Foundations shipped (2026-05-02).** What's now in place:
  - **Structured JSON logger** (`stripe-connect-sample/lib/logger.js`) with levels (debug/info/warn/error), `LOG_LEVEL` env-driven floor, child loggers for per-request context, PII auto-redaction on extras, stdout/stderr routing for platform native log capture (Railway, Vercel, etc.).
  - **Request IDs** — every inbound request gets a `req.requestId` (honours inbound `X-Request-Id` header, generates UUID otherwise) wired into Sentry scope and the access-log line. Client → server → Sentry → log aggregator share one id.
  - **Access log** — one JSON line per request with method, path, status, durationMs, requestId.
  - **Liveness / readiness probes** — `GET /health` (always-200, uptime) and `GET /health/ready` (checks Stripe key + Supabase reachability, returns 503 on degraded).
  - **Webhook idempotency table** (`processed_stripe_events`, migration `20260502010000_webhook_idempotency.sql`) — UNIQUE on `event_id`; INSERT-and-catch-23505 dedup pattern in the webhook handler. Status field (`processing`/`completed`/`failed`) makes stuck events queryable for ops triage.
  - **Webhook handler** logs structured events (`webhook_received`, `webhook_duplicate_skipped`, `webhook_processing_failed`), captures unhandled errors to Sentry with stage tags, and durably marks each `event_id` so a Stripe retry against the same event becomes a 200 OK no-op.
- ⚠️ **Still ahead** (~1–2d when you have time):
  - Replace remaining `console.log` calls in `server.js` (account/checkout/refund flows) with the structured logger so log lines are uniform.
  - Set up Supabase alerts (DB connections, RLS policy errors) in the Supabase dashboard.
  - Wire a "stuck webhooks" alert (`select count(*) from processed_stripe_events where status='failed'` polled hourly).

### 5.4 Build & Deployment
- ✅ `eas.json` has dev/preview/production profiles.
- ✅ `next.config.ts` configured for Next 16 + Turbopack.
- ⚠️ EAS submit profile empty — needs Apple/Google team IDs at submission.
- ✅ **CI/CD shipped (2026-05-02)** — `.github/workflows/ci.yml` runs on every PR + push to `master`/`main`:
  - `mobile-typecheck` — `tsc --noEmit` against the Expo app
  - `mobile-test` — `jest --ci --coverage`
  - `web-lint` — `eslint`
  - `web-typecheck` — `tsc --noEmit` against the Next.js admin
  - `server-check` — `node --check` syntax pass + `jest --ci --coverage`
  - `security-audit` — `npm audit --audit-level=high` per project (soft-fails today; flip to hard-fail once Dependabot remediations land)
  - All jobs run in parallel with concurrency cancellation on the same ref. Add the `npm run` scripts: `typecheck`, `test`, `test:ci` are wired in each project's `package.json`.
- ⚠️ **Recommended next:** turn on **Dependabot** (Settings → Code security → Dependency graph + Dependabot alerts/updates) and **GitHub secret scanning** + **CodeQL** (free for public + GitHub Advanced Security on private). Layered on top of the CI we just set up, that closes the gap on supply-chain + accidentally-committed secrets.
- ✅ **Test runner / tests shipped** (cross-listed with §3.8).
- ⚠️ Migration baseline unclear — `schema.sql` is reference-only; bootstrap path on fresh env not documented. **2026-05-20 spot-check** (service-role object probe) confirmed `admin_dashboard`, `webhook_idempotency`, and `refund_requests` migrations are applied to production. For a definitive list, run `select version from supabase_migrations.schema_migrations order by version;` in the Supabase SQL editor and compare to `supabase/migrations/`.

### 5.5 App Store Readiness
- ✅ iOS bundle ID, icon, splash, location permission set.
- ✅ **iOS export-compliance flag shipped** (resolved 2026-05-12, PR #15). `app.config.ts` now sets `ios.config.usesNonExemptEncryption = false` — Munchly uses only standard HTTPS, which Apple classifies as exempt. App Store / TestFlight uploads no longer prompt for export-compliance documentation.
- ⚠️ APNS certs not yet configured.
- ✅ **Android `POST_NOTIFICATIONS` permission added** (resolved 2026-05-01) — `app.config.ts` `android.permissions` includes it; will appear in `AndroidManifest.xml` after next prebuild.
- ⚠️ FCM credentials not documented.
- ❌ **BLOCKER — Push token registration / server sender absent** (see §2.4).

### 5.6 Data Lifecycle / Backups
- 🟡 Supabase backup status not documented (verify in dashboard — managed default likely fine).
- ✅ Account deletion RPC now present (`20260428000000_delete_account_rpc.sql`); verify applied to prod.
- ⚠️ No GDPR data-export endpoint (cross-listed §2.5).
- 🟢 No log/chat retention policy documented.

### 5.7 Legal & Compliance
- ✅ **Legal docs finalised** (2026-05-20, cross-listed §2.5) — placeholders removed across native + web, draft banner dropped.
- ✅ Stripe Connect ToS shown at seller onboarding.
- 🟡 No cookie consent banner on web (relevant if EU users).

### 5.8 Operational Readiness
- ❌ **BLOCKER — No on-call doc, no runbook, no support backend wiring, no status page, no feature flags / kill switches.**

### 5.9 Stripe Connect
- ✅ `stripe-connect-sample/` IS the production server (deployed at `munchly-production-sg.up.railway.app`).
- ✅ Webhook signature verification, server-side order creation, idempotency keys.
- ✅ Per-authenticated-user rate limiting on `/api/checkout*` (5–10/min) + baseline limiter (120/min) on the rest of `/api/*` (cross-listed §1.7).

### 5.10 Repo Hygiene
- ✅ `.gitignore` covers node_modules, `.env`, native builds, `.DS_Store`.
- ✅ No binaries / `.DS_Store` committed.
- 🟢 ~15 stray `console.*` calls in app code; one TODO in marketplace screen.

---

## Top Blockers (synthesized — must fix before launch)

| # | Category | Blocker | Effort |
|---|---|---|---|
| 1 | Ops | Push notifications half-wired (no token registration / sender) | 2d |

### Pending (refund system — deployed, one check left)
- ✅ Refund branch committed + deployed to Railway 2026-05-20; endpoints verified live; DB migration applied.
- ✅ Live Stripe keys + live-mode webhook secret set in Railway and verified.
- ⚠️ **Live end-to-end test still required** — a real buyer-cancel / refund-request → admin-approve / seller-cancel pass against the live deployment to confirm the Stripe refund + transfer reversal land.

### Recently resolved
- ✅ **Legal docs finalised (2026-05-20)** — all `Draft placeholder` / "counsel" / "X hours" / "once incorporated" placeholders removed from `lib/legalContent.ts` and the 7 mirrored `web/.../legal/*` pages + index. ToS gained a real limitation-of-liability clause and Singapore governing-law clause; Refunds now describes the actual shipped cancel/refund behaviour; Privacy names the operator (Singapore sole proprietorship) and `support@munchly.sg`. `LegalDraftNotice` banner removed; `draft-notice.tsx` deleted. Web typechecks clean. Standard self-drafted language — a professional review is still advisable pre-scale but no longer blocks launch.
- ✅ **Buyer/seller/admin refund system built (2026-05-20)** — `refund_requests` migration (applied to prod) + `issueRefund()` server core + `POST /api/orders/:id/cancel`, `POST /api/orders/:id/refund-request`, `GET /api/admin/refund-requests`, approve/reject endpoints. UI on all 5 surfaces: mobile buyer (`order-progress.tsx`), mobile seller (`manage-orders.tsx`), web buyer (`my-orders`), web seller (`dashboard/orders`), web admin (`/admin/refund-requests`). Buyers cancel instantly in-window or file a reviewed request out-of-window; seller cancellation auto-refunds with confirmation. All typechecked; server boots + routes verified. **Not yet committed or deployed — see "Pending" above.**
- ✅ **iOS export-compliance flag (2026-05-12, PR #15)** — `app.config.ts` adds `ios.config.usesNonExemptEncryption = false`. Munchly uses only HTTPS, which Apple treats as exempt, so this is accurate. Stops Apple from prompting for export-compliance docs on every TestFlight / App Store upload.
- ✅ **Baseline API rate limiter (2026-05-12, PR #15)** — `stripe-connect-sample/server.js` adds `apiBaselineLimiter` (120 req/min per authenticated user) mounted on `apiRouter` after `requireAuth`. Closes the gap on `/accounts`, `/accounts/:id/account-link`, `/products` which had no rate limit. Existing tighter per-endpoint checkout limiters (`/checkout` 5/min, `/checkout/transfers` 10/min, `/checkout/finalize` 10/min) still stack on top — this is a coarse abuse ceiling, not a replacement.
- ✅ **Mobile Sentry source-map upload (2026-05-12, PR #16)** — ran `npx @sentry/wizard@latest -i reactNative`, kept the `metro.config.js` it generated (wraps Metro with `getSentryExpoConfig()` so EAS uploads source maps on every build), reverted the wizard's duplicate `Sentry.init()` to `app/_layout.tsx` (would have overridden the PII-scrubbing init in `lib/sentry.ts` with `sendDefaultPii: true` and a hardcoded DSN). `SENTRY_AUTH_TOKEN` set as EAS project secret. Crash reports on production mobile builds will now resolve to real file paths and line numbers instead of `index.android.bundle:1:48291`. Cleanup of accidentally-committed `.claude/settings.local.json` shipped in PR #17.
- ✅ **Failed-payment recovery (2026-05-04)** — `app/checkout-cancel.tsx` now reads `session_id` from the deep link, surfaces a primary **Try again** CTA that routes back to `/checkout` with the cart still loaded, falls back to "Back to marketplace" only when the cart is empty, and clears the stale `pending_checkout_<sessionId>` AsyncStorage entry. Server appends `?session_id={CHECKOUT_SESSION_ID}` to the Stripe `cancel_url` and forwards it through `/api/checkout/mobile-cancel`. Requires Railway redeploy of `stripe-connect-sample` for the URL change to land in production.
- ✅ **CI/CD pipeline (2026-05-02)** — `.github/workflows/ci.yml` running 6 parallel jobs on every PR + push to master: mobile typecheck + jest, web lint + typecheck, server syntax + jest, security npm-audit. Adds `typecheck` and `test:ci` scripts to all three `package.json`s.
- ✅ **Observability foundations (2026-05-02)** — structured JSON logger (`stripe-connect-sample/lib/logger.js`) with PII redaction; per-request `requestId` middleware (Sentry-tagged + access log); `/health` + `/health/ready` probes (Stripe key + Supabase ping); webhook idempotency table + dedup pattern that turns Stripe retries into 200-OK no-ops with status tracking for ops triage.
- ✅ **Jest seed coverage (2026-05-02)** — 62 unit tests across mobile + server. Mobile (jest-expo): `lib/pickupSlotTime` regression suite for the timezone-fix bug. Server (plain Jest): PII scrubbing (regex + recursive redaction + Sentry `beforeSend` integration) and the structured logger (level filter, child context, stdout/stderr routing). All tests run in CI on every PR.
- ✅ **DB perf indexes (2026-05-02)** — `supabase/migrations/20260502000000_perf_indexes.sql` adds idempotent `IF NOT EXISTS` indexes on every hot FK column + sort key (listings/orders/messages/conversations/reviews/saves/family/feedback). Apply via `supabase db push`.
- ✅ **`fetchListings()` paginated (2026-05-02)** — `{ limit, cursor }` API, default 50 rows; cursor uses `created_at` for infinite-scroll-ready ordering.
- ✅ **Pickup-slot timezone fix (2026-05-02)** — `formatHm12h` is now pure string math (no `Date` / local TZ dep). Buyers abroad see the seller's canonical Singapore time. `MUNCHLY_TIMEZONE` constant + `formatPickupDate` / `formatPickupTimeRange` helpers added for future per-store TZ evolution.
- ✅ **Password reset flow shipped (2026-05-02)** — `app/auth/forgot-password.tsx` (request link), `app/auth/reset-password.tsx` (set new password), `AuthContext.resetPassword(email)` + `AuthContext.updatePassword(newPassword)`. Deep link `munchly://auth/reset-password` redirected from the Supabase reset email. Login screen's "Forgot password?" link now navigates instead of showing a "coming soon" toast.
- ✅ **Sentry production-grade monitoring across mobile, web admin, and Stripe server** (2026-05-01) — PII scrubbing, user context (UID-only) on auth state change, error boundary forwarding, browser router tracing, Express auto-instrumentation. **All DSNs and auth tokens deployed to EAS / Vercel / Railway production environments** and verified live (Stripe server confirmed receiving events via `/debug-sentry` test). EAS server-only secrets purged. Mobile source-map upload wired via `metro.config.js` + `getSentryExpoConfig()` on 2026-05-12 (PR #16).
- ✅ **Double-submit on checkout fixed** — synchronous `useRef` guard + per-buyer-namespaced Stripe idempotency key forwarded from client → server → Stripe. Retries now return the same session instead of charging twice.
- ✅ **Root error boundary mounted** — new `components/RootErrorBoundary.tsx` catches provider-init errors (above expo-router's auto-mounted route boundary) and shows a "Try again" UI.
- ✅ **Android `POST_NOTIFICATIONS` permission** added to `app.config.ts` (will land in `AndroidManifest.xml` on next prebuild).
- ✅ **Auth tokens now in SecureStore** (Keychain on iOS, Keystore on Android) with web AsyncStorage fallback and one-time legacy migration — `lib/supabase.ts`
- ✅ `expo-secure-store` installed (~55.0.13) and registered in `app.config.ts` plugins
- ✅ Env-var partitioning across `/.env`, `/web/.env`, `/stripe-connect-sample/.env` with documented headers
- ✅ Dead `STRIPE_PUBLISHABLE_KEY` removed (was unused everywhere)
- ✅ Verified git history clean — no scrub needed
- ✅ **Server-only secrets removed from EAS production env** — `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_PUBLISHABLE_KEY`, bare `SUPABASE_URL` all deleted (they had no business sitting on the mobile build environment, even unused)
- ✅ **`EXPO_PUBLIC_STRIPE_API_URL` switched to HTTPS** on EAS production — was `http://munchly-production-sg...`; iOS App Transport Security would have blocked every Stripe API call on a release build
- ✅ Sentry/error-boundary blocker collapsed into a single ops task: install Sentry & wire it to `RootErrorBoundary.componentDidCatch` (also resolves the privacy-policy legal-exposure item — one fix, two checks)

## Top High-Priority Items (fix before launch or hot-fix shortly after)

1. ~~Refund flow: wire buyer-initiated cancellation→refund.~~ — **built 2026-05-20** (commit + deploy pending — see "Pending").
2. **Email verification gate:** check `email_confirmed_at` post-login.
3. **Email notifications:** integrate Resend/SendGrid for receipts + refund notices.
4. **GDPR data-export endpoint** for EU users.
5. **Database indexes** on FK + sort columns (5-min change, 10× perf at scale).
6. **Pagination on `fetchListings()`** (prevents mobile OOM).
7. **N+1 ratings → SQL `GROUP BY`** (`fetchAllListingRatingStats`, store ratings loop).
8. **Client cache layer** (TanStack Query) — eliminate redundant Supabase queries.
9. **Silent transfer-failure handling** — persist + surface to admin/buyer.
10. **CORS allowlist** on Stripe Connect server (currently `*`).
11. **Webhook event-id deduplication** table.
12. **Stale-closure / setState-after-unmount** in `checkout-complete.tsx`.
13. **Persistent error UI** on auth / payment failures (replace 3s toast).
14. **APNS / FCM cert config** for push notifications (iOS export-compliance flag now done — 2026-05-12).
15. **Admin moderation UI** (listing takedown queue, user list/suspend).
16. **Error boundary at root** + structured logging.
17. **Stripe response validation** (zod) — eliminate `<T = any>` blind spots.
18. ~~Rate limiting on auth + payment endpoints~~ — **resolved 2026-05-12** (see Recently resolved).

---

## Estimated Timeline to Production

- **Week 1 (engineering hardening):** secrets rotation, SecureStore swap, error boundary + Sentry, CI workflow, password reset, Android perms, double-submit fix, DB indexes + pagination, push token registration, error-handling cleanup.
- **Week 2 (parallel):** legal counsel review of ToS / Privacy / Refund / Community / Cookies; counsel-approved versions hosted at real URLs.
- **Week 3 (test + observability):** Jest + RTL coverage on payment/auth/transfer state machines, structured logging + request IDs, webhook DLQ + idempotency, support inbox wiring, runbook draft.

**Earliest realistic launch:** 3 weeks from today (2026-05-22) assuming legal review starts immediately and runs in parallel with engineering.
