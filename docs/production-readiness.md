# Munchly — Production Readiness Report

**Date:** 2026-04-28
**Scope:** Expo React Native app (iOS + Android) + Supabase backend + Stripe Connect server
**Verdict:** **Not yet production-ready.** Strong security foundations, but blockers exist around legal/compliance, observability, push notifications, and one missing database function. Most issues are tractable in days, not weeks.

---

## TL;DR — Top 5 things to fix before launch

1. **Write the `delete_account_data` SQL function.** The edge function calls it; it doesn't exist. Account deletion is broken.
2. **Get the legal documents reviewed by counsel.** All policies in `lib/legalContent.ts` are flagged as draft. App stores will reject without a real privacy policy.
3. **Add an error boundary + crash reporting (Sentry).** Currently zero observability into prod crashes.
4. **Wire `POST_NOTIFICATIONS` for Android 13+** and finish the push token registration flow.
5. **Set up CI** — lint, type-check, and a smoke test on every PR. Today there is none.

Everything else is polish or hardening.

---

## Scoring at a glance

| Area                       | Status        | Confidence |
| -------------------------- | ------------- | ---------- |
| Security – Auth & RLS      | Strong        | High       |
| Security – Stripe flow     | Strong        | High       |
| Secrets hygiene            | Good          | High       |
| Database migrations        | Has gaps      | High       |
| Error handling             | Inconsistent  | Medium     |
| Observability / crashes    | **Missing**   | High       |
| Testing & CI               | **Missing**   | High       |
| Legal & store readiness    | **Blocker**   | High       |
| Push notifications         | Half-wired    | High       |
| Performance                | Acceptable    | Medium     |
| Accessibility              | Partial       | Medium     |

---

## 1. Security

### Strong

- **RLS is enabled and forced on all 16 public tables** (`supabase/migrations/20260426120000_enable_rls_policies.sql`). Policies are scoped per-role with helper functions (`is_order_party`, `has_purchased_listing`, etc.). No `using (true)` on sensitive tables.
- **Order creation is server-only.** Client INSERT policies were deliberately dropped; orders are created by the Stripe Connect server using the service-role key after webhook validation (`20260426130000_orders_server_side_creation.sql`).
- **Stripe amounts and destinations are computed server-side**, never trusted from the client. Webhook signatures are verified with `parseThinEvent` before any DB write (`stripe-connect-sample/server.js:161-251`).
- **Auth tokens are not hand-rolled.** The Supabase SDK manages session lifecycle; OAuth uses native browser (`WebBrowser.openAuthSessionAsync`), not embedded WebView.
- **Edge function (`delete-account`) validates the JWT** and matches `auth.uid()` to the target before calling the privileged RPC.
- **Storage bucket policies** enforce per-user folder isolation via `(storage.foldername(name))[1] = auth.uid()::text` across all 4 buckets.
- **`.env` is gitignored and never committed** — only `.env.example` is tracked. (Verified via `git ls-files`.)

### Should-fix

- **No rate limiting on `/api/checkout*` endpoints.** A compromised JWT could be used to spam checkout/transfer/finalize calls. Add per-user + per-endpoint rate limiting (e.g. `express-rate-limit`).
- **Google Maps API key restrictions need to be confirmed** in Google Cloud Console (bundle IDs for iOS/Android, referrer for web). The `.env.example` reminds you to do it; verify it's actually done.
- **`dangerouslySetInnerHTML`** in `app/+html.tsx:22` — hardcoded CSS, not a real risk, but trivially replaceable with `<style>{cssString}</style>`.

---

## 2. Backend & Database

### Critical

- **Missing `delete_account_data` RPC.** `supabase/functions/delete-account/index.ts:74` calls `asUser.rpc("delete_account_data", { target: uid })`, but the function is **not defined in any migration**. Account deletion will throw `function does not exist` in production. App stores require working deletion flows for accounts that store personal data.

### Notable

- **No indexes on foreign keys.** 32 FKs are declared, only 1 explicit index exists (`orders_stripe_session_seller_idx`). Hot columns like `seller_id`, `buyer_id`, `order_id`, `conversation_id` will degrade as data grows — and RLS policies subquery them on every row check. Add B-tree indexes on every FK referenced by RLS or application queries.
- **Only 2 migrations exist.** The "baseline schema" file (`supabase/schema.sql`) is documented as non-executable. If you need to bootstrap a fresh environment (staging, hot DR), you currently can't from migrations alone. Either flatten the live schema into a real baseline migration, or document the bootstrap path explicitly.
- **`delete-account` is not idempotent.** A double-tap will succeed once, then 500. Wrap the RPC call so a "user already deleted" condition returns 200.
- **Conversations cascade-delete from orders.** If you ever soft-delete an order, message history goes with it. Currently orders are immutable so this is latent, but worth a comment in the migration.

### OK

- Realtime channel cleanup uses `supabase.removeChannel(channel)` — correct.
- Storage policies are tight; user folder enforcement is consistent across buckets.
- RLS policies use `DROP POLICY IF EXISTS` — safely re-runnable.

---

## 3. Application Code Quality

### Critical

- **No error boundary at the root.** `app/_layout.tsx:18` re-exports `ErrorBoundary` from expo-router but never wraps the app in one. Uncaught render errors will white-screen the app.
- **No crash reporting.** `lib/legalContent.ts:141` advertises Sentry to users in the privacy policy, but Sentry is **not in `package.json`** and not initialized anywhere. Either add it (recommended) or remove the claim from the policy.
- **Silent error swallowing in user-visible flows.** Notable spots:
  - `app/(tabs)/sell/index.tsx:741-745` — Stripe account setup failures only `console.warn`. Sellers won't know onboarding broke.
  - `app/chat/[orderId].tsx:169` — `.catch(() => {})` on "mark read" hides failures silently.

### Notable

- **No tests.** No `__tests__/`, no `*.test.ts`, no jest/Detox/Maestro config, no `test` script in `package.json`. Even one Maestro happy-path flow (signup → list → buy → fulfill) would catch most regressions.
- **No linter or formatter wired up.** No `.eslintrc`, no `.prettierrc`, no `lint` script, no Husky / lint-staged. Strongly recommend at least `eslint-config-expo` + `prettier` + a pre-commit hook.
- **16 stray `console.*` calls** in app code. Strip them with a Babel plugin (`babel-plugin-transform-remove-console`) for production builds.
- **One TODO** in `app/(tabs)/(marketplace)/index.tsx` ("profile / account action") — resolve before launch.

### OK

- TypeScript `strict` is on. Only ~12 `any` references in the entire app; only 2 `as any` casts. Type discipline is good.
- Consistent error patterns in `AuthContext` and `CartContext` (try/catch with typed error returns).
- FlatList usage is correct: `keyExtractor` provided, `useMemo` for derived data on hot screens (chat).

---

## 4. Build & Release

### Blocker

- **Legal documents are placeholders.** `lib/legalContent.ts:9` and lines 111-112 explicitly mark the privacy policy, terms, seller terms, refunds, community guidelines, cookies, and subprocessor list as "draft pending lawyer review." App Store and Play Store both require working privacy policy URLs at submission. **This is the single biggest blocker.**
- **Android `POST_NOTIFICATIONS` permission missing.** Required on Android 13+ for runtime notification prompt. Add to `android/app/src/main/AndroidManifest.xml`.
- **Push notification backend not wired.** `expo-notifications` plugin is configured, but there's no token registration flow or server-side sender. The app can receive notifications but nothing can target users. Either finish the integration or remove the plugin and the privacy-policy claim.

### Should-fix

- **No CI/CD.** No `.github/workflows/`, no pre-commit hook. Add a workflow that runs type-check + lint + the smoke test on every PR.
- **No app store assets in repo.** Screenshots, descriptions, keywords, promo text are nowhere to be found. Plan a pass for App Store Connect / Play Console copy.
- **EAS submit profile is empty.** `eas.json` has `submit: { production: {} }` with no team IDs / credentials config. Fine to set up at submission time, but don't be surprised by it.
- **Hermes engine** isn't explicitly enabled in `app.config.ts`. It's the default in recent Expo SDKs but worth confirming with `npx expo-doctor` and a build log check — it materially reduces startup time and bundle size.

### Nice-to-have

- **Image assets are heavyweight.** `icon.png` 384KB, `sell_hero.png` 303KB, `LandingPageListing.png` 264KB. Run them through `pngquant` or convert to WebP. Won't block launch but easy win.
- **Per-profile env vars.** Today every build inherits the local `.env`. Set up `EXPO_PUBLIC_*` overrides per EAS profile (development / preview / production) so staging and prod can hit different Supabase projects.

---

## 5. Observability

This is the area where Munchly is weakest. Today, if a user crashes, you will not know. If an order fails, you will not know. If a Stripe webhook 500s, you will not know unless you go log-diving on the Stripe Connect server.

**Minimum recommended stack before launch:**

- **Sentry** (or equivalent) — wire into Expo app + Stripe Connect server + Supabase edge functions.
- **Structured server logs** — the Stripe Connect server uses `console.log` heavily; pipe through a real logger (pino, bunyan) and ship to a log aggregator (Logtail, Papertrail, Axiom).
- **Stripe webhook event monitoring** — alert on signature failures and on `payment_intent.payment_failed`.
- **Supabase project alerts** — enable for DB CPU, connection saturation, and edge function error rate.

Without these, you are launching blind.

---

## 6. Accessibility & i18n

- Some screens have `accessibilityRole` and `accessibilityLabel`; others don't. Do a one-pass audit of every interactive element.
- Images often lack `accessibilityLabel`/alt text — important for VoiceOver / TalkBack.
- No internationalization library in use (no `i18next`, no `react-i18next`). If you plan to launch outside English-speaking Malaysia in the next 6 months, structure copy now — retrofitting is painful.

---

## Prioritized fix list

### Must-fix before submission

1. Write `delete_account_data` migration.
2. Replace placeholder legal docs with counsel-reviewed versions.
3. Add Android `POST_NOTIFICATIONS` permission.
4. Add error boundary + Sentry (or remove Sentry mention from privacy policy).
5. Either finish push notifications end-to-end or remove the plugin.

### Strongly recommended before launch

6. Add B-tree indexes on every FK used in RLS/queries.
7. Set up basic CI: type-check + lint + at least one Maestro smoke test.
8. Strip `console.*` in production builds via Babel plugin.
9. Add per-user rate limiting on `/api/checkout*` server endpoints.
10. Make `delete-account` idempotent.

### First week post-launch

11. Replace silent `console.warn`/empty catches with user-visible error states for Stripe onboarding and message read receipts.
12. Compress image assets, verify Hermes is on.
13. Wire EAS submit credentials per platform.
14. Resolve outstanding TODO in marketplace index.
15. Per-EAS-profile env vars for staging vs. prod.

### Backlog

16. Accessibility sweep: roles, labels, alt text on every interactive surface.
17. Localization scaffolding if international launch is on roadmap.
18. Soft-delete + archival strategy for orders and conversations.

---

## Notes on what was checked

This report combined four parallel audits: security (auth, RLS, Stripe, secrets), code quality (error handling, types, tests, lint), build/release (Expo config, EAS, store metadata, push), and dependencies/backend (package.json, migrations, edge functions, storage). Two agent claims were verified and corrected:

- An earlier draft suggested `.env` was committed to git. **Verified false** — `.env` is gitignored, only `.env.example` is tracked, and `.env` has never appeared in `git log`.
- An earlier draft flagged a missing `stripe` npm package. **Verified intentional** — the app redirects to a standalone Stripe Connect server for checkout and never imports the Stripe SDK in-app, by design.

The single correctness-critical backend gap (`delete_account_data`) was confirmed missing via grep.
