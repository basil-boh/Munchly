# Munchly

> A two-sided marketplace for home-based food businesses. Home cooks list dishes; nearby buyers order them for pickup. Payments routed via Stripe Connect, with a platform commission per transaction.

---

## Table of contents

- [What is Munchly?](#what-is-munchly)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [Local development](#local-development)
- [Database & migrations](#database--migrations)
- [Testing](#testing)
- [CI/CD pipeline](#cicd-pipeline)
- [Branch protection & contribution flow](#branch-protection--contribution-flow)
- [Deployment](#deployment)
- [Observability & monitoring](#observability--monitoring)
- [Security posture](#security-posture)
- [Production readiness](#production-readiness)
- [Useful scripts reference](#useful-scripts-reference)

---

## What is Munchly?

Munchly connects home cooks (**sellers**) with nearby customers (**buyers**) on a single mobile-first marketplace.

| Actor | What they do |
|---|---|
| **Seller** (home chef) | Sets up a store, lists dishes (in-stock or pre-order), accepts orders, gets paid via Stripe Connect |
| **Buyer** | Browses nearby cooks, saves listings, places pickup orders, chats with the seller, leaves reviews |
| **Munchly platform** | Takes a commission per transaction. Funds land on the platform via Stripe, then transfer to the seller's connected account |
| **Admin** (internal) | Manages disputes, refunds, listing moderation, and platform analytics through the web admin |

The product was originally named **Kindra** — some legacy identifiers (Expo `slug`, EAS project IDs) intentionally retain the old name for continuity with infrastructure. The user-facing brand is **Munchly** everywhere it matters.

---

## Architecture

Munchly is composed of **three independently-deployed surfaces** that share a single Supabase Postgres database:

```
                    ┌─────────────────────────────┐
                    │     Supabase (Postgres)     │
                    │  Auth • Storage • Realtime  │
                    │     RLS-protected data       │
                    └──────────────▲──────────────┘
                                   │
        ┌──────────────────────────┼──────────────────────────┐
        │                          │                          │
        │                          │                          │
┌───────▼────────┐         ┌───────▼────────┐         ┌───────▼────────┐
│ Mobile (Expo)  │         │ Web admin      │         │ Stripe Connect │
│ React Native   │         │ Next.js 16     │         │ Express server │
│ iOS · Android  │         │ Vercel         │         │ Railway        │
│ EAS Build      │         │                │         │                │
└───────┬────────┘         └───────┬────────┘         └───────┬────────┘
        │                          │                          │
        └──────────────────────────┴──────────────────────────┘
                                   │
                            ┌──────▼──────┐
                            │   Stripe    │
                            │  Checkout · │
                            │   Connect   │
                            │  Webhooks   │
                            └─────────────┘
```

**Why this split:**
- **Mobile** is the primary product — buyers and sellers use this daily.
- **Web admin** is internal-only — disputes, refunds, listing moderation, analytics. Not a buyer/seller surface.
- **Stripe Connect server** is the only place that holds the Stripe secret key. Mobile and web both call it for payment-related operations. This isolates the most sensitive credential to one deployment.

---

## Tech stack

### Mobile (`/`, `/app`, `/lib`, `/components`, `/contexts`)

| | |
|---|---|
| **Framework** | Expo SDK 55, React Native 0.79, Expo Router (file-based routing) |
| **Language** | TypeScript (strict mode) |
| **State** | React Context for cart, auth; minimal — no Redux/Zustand |
| **UI kit** | Custom components in `components/ui/` (Gluestack UI underneath) |
| **Animations** | `react-native-reanimated` v4 |
| **Storage** | `expo-secure-store` for auth tokens (Keychain/Keystore), `AsyncStorage` for non-sensitive data |
| **Maps** | `expo-maps` + Google Maps SDK |
| **Push notifications** | `expo-notifications` (token registration WIP) |

### Web admin (`/web/`)

| | |
|---|---|
| **Framework** | Next.js 16 (App Router) with Turbopack |
| **Language** | TypeScript (strict mode) |
| **Styling** | Tailwind CSS v4 |
| **Components** | shadcn/ui (Radix primitives) |
| **Charts** | Recharts |
| **Auth** | Supabase Auth via `@supabase/ssr` (cookie-based sessions) |

### Stripe Connect server (`/stripe-connect-sample/`)

| | |
|---|---|
| **Runtime** | Node.js 20 LTS |
| **Framework** | Express 4 |
| **Stripe SDK** | `stripe` v21 (Connect Express, V2 thin webhooks) |
| **Supabase admin** | `@supabase/supabase-js` with service-role key |
| **Logger** | Custom structured JSON logger (`lib/logger.js`) |

### Backend (`/supabase/`)

| | |
|---|---|
| **Database** | Postgres (Supabase) with Row Level Security on every table |
| **Auth** | Supabase Auth (email + password, Google OAuth, Apple Sign In) |
| **Edge functions** | Deno runtime — currently `delete-account` |
| **Realtime** | Supabase Realtime for chat |
| **Storage** | Supabase Storage with per-user folder policies |

### Cross-cutting

| | |
|---|---|
| **Error monitoring** | Sentry on all 3 surfaces (`@sentry/react-native`, `@sentry/nextjs`, `@sentry/node`) |
| **CI/CD** | GitHub Actions |
| **Secret scanning** | TruffleHog in CI |
| **Dependency updates** | Dependabot (npm + GitHub Actions) |
| **Testing** | Jest + jest-expo (mobile + server) |

---

## Project structure

```
munchly/
├── app/                          # Mobile app screens (Expo Router file-based)
│   ├── (tabs)/                   # Bottom-tab routes (marketplace, chat, profile, sell)
│   ├── auth/                     # forgot-password, reset-password, confirmed
│   ├── chat/                     # Per-order chat screen
│   ├── checkout-complete.tsx     # Post-Stripe-checkout finalisation
│   ├── login.tsx                 # Sign-in / sign-up
│   ├── onboarding.tsx            # First-launch onboarding
│   └── _layout.tsx               # Root layout — providers, error boundary, Sentry init
│
├── components/                   # Shared mobile components
│   ├── ui/                       # Design-system primitives (Buttons, Fields, etc.)
│   └── RootErrorBoundary.tsx     # Catches errors above the route stack
│
├── contexts/                     # React Context providers
│   ├── AuthContext.tsx           # Supabase auth + Sentry user identification
│   └── CartContext.tsx
│
├── lib/                          # Mobile shared utilities
│   ├── api.ts                    # Supabase data-access layer
│   ├── env.ts                    # EXPO_PUBLIC_* validation
│   ├── pickupSlotTime.ts         # Timezone-safe slot helpers (Asia/Singapore)
│   ├── sentry.ts                 # Sentry init + PII scrubbing helpers
│   ├── stripe.ts                 # Calls to the Stripe Connect server
│   ├── supabase.ts               # Supabase client (SecureStore-backed)
│   └── __tests__/                # Mobile unit tests
│
├── web/                          # Next.js 16 admin
│   ├── src/app/
│   │   ├── (admin)/              # Auth-gated admin pages
│   │   ├── (auth)/               # login, signup, forgot-password
│   │   ├── (dashboard)/          # Seller dashboard
│   │   ├── (public)/             # Buyer-facing public pages
│   │   ├── auth/                 # Supabase callback routes
│   │   ├── instrumentation.ts    # Sentry server/edge init
│   │   └── instrumentation-client.ts  # Sentry browser init
│   ├── eslint.config.mjs
│   └── next.config.ts            # Wrapped with withSentryConfig
│
├── stripe-connect-sample/        # Stripe Connect Express server
│   ├── server.js                 # Routes for /api/checkout, /api/webhooks, etc.
│   ├── instrument.js             # Sentry init (loaded first)
│   ├── lib/
│   │   ├── logger.js             # Structured JSON logger
│   │   ├── pii-scrub.js          # PII redaction (testable)
│   │   └── __tests__/            # Server unit tests
│   └── public/                   # Static demo HTML
│
├── supabase/
│   ├── migrations/               # Timestamped SQL migrations
│   │   ├── 20260426120000_enable_rls_policies.sql
│   │   ├── 20260426130000_orders_server_side_creation.sql
│   │   ├── 20260428000000_delete_account_rpc.sql
│   │   ├── 20260501000000_admin_dashboard.sql
│   │   ├── 20260502000000_perf_indexes.sql
│   │   └── 20260502010000_webhook_idempotency.sql
│   ├── functions/                # Deno edge functions
│   │   └── delete-account/
│   └── schema.sql                # Generated reference (not authoritative)
│
├── docs/                         # Internal product/engineering docs
├── .github/
│   ├── workflows/ci.yml          # CI pipeline definition
│   └── dependabot.yml            # Dependency update config
├── app.config.ts                 # Expo config (dynamic)
├── eas.json                      # EAS Build profiles
├── package.json                  # Mobile root
├── tsconfig.json                 # Mobile root
├── jest.config.js                # Mobile test config
├── PRODUCTION_READINESS.md       # Launch checklist (audited)
└── Agents.MD                     # Orientation doc for AI agents/LLMs
```

---

## Quick start

```bash
# 1. Clone
git clone https://github.com/basil-boh/Munchly.git
cd Munchly

# 2. Install all three projects
npm install                                        # mobile root
cd web && npm install && cd ..                     # web admin
cd stripe-connect-sample && npm install && cd ..   # Stripe server

# 3. Create local .env files (see Environment variables section)
cp .env.example .env
cp web/.env.example web/.env
cp stripe-connect-sample/.env.example stripe-connect-sample/.env
# Fill in values for each

# 4. Apply Supabase migrations to your project
supabase db push

# 5. Run all three (in separate terminals)
npm start                                          # mobile (Expo dev server)
cd web && npm run dev                              # web admin (localhost:3000)
cd stripe-connect-sample && npm start              # Stripe server (localhost:4242)
```

---

## Environment variables

Munchly has **three** `.env` files. Each one has a strict role; mixing them is a security footgun.

### Root `.env` — mobile-facing public values only

Only `EXPO_PUBLIC_*` variables. These are bundled into the iOS/Android app, so anything secret would leak.

| Variable | Purpose |
|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Public anon key (RLS protects user data) |
| `EXPO_PUBLIC_STRIPE_API_URL` | URL of the Stripe Connect server |
| `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` | Restricted by bundle ID in Google Cloud |
| `EXPO_PUBLIC_SENTRY_DSN` | Sentry project DSN (mobile) |
| `EXPO_PUBLIC_EAS_PROJECT_ID` | EAS Update channel ID |

### `web/.env` — web admin public values only

Only `NEXT_PUBLIC_*` variables. These end up in the browser bundle.

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Same as mobile |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Same |
| `NEXT_PUBLIC_STRIPE_API_URL` | Stripe server URL |
| `NEXT_PUBLIC_GOOGLE_MAPS_KEY` | Maps key (browser-restricted) |
| `NEXT_PUBLIC_SENTRY_DSN` | Sentry DSN (web admin project) |

### `stripe-connect-sample/.env` — server secrets

This is the **only** file that holds server secrets. Never reference these from mobile or web.

| Variable | Purpose |
|---|---|
| `STRIPE_SECRET_KEY` | `sk_test_*` / `sk_live_*` |
| `STRIPE_WEBHOOK_SECRET` | Verifies webhook signatures |
| `SUPABASE_URL` | Same project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Bypasses RLS for admin operations |
| `SENTRY_DSN` | Server Sentry project |
| `PORT` | Default `4242` |
| `ROOT_URL` | LAN IP for Stripe redirects in dev |

> Production credentials live in **Railway / Vercel / EAS secret stores**, never in committed `.env` files. See [Deployment](#deployment).

---

## Local development

### Mobile

```bash
npm start                  # Expo dev server (interactive menu)
npm run ios                # Build & launch iOS simulator
npm run android            # Build & launch Android emulator
```

For Sentry, secure-store, and other native modules to work, you need a **dev client build** (Expo Go won't work):

```bash
npx expo prebuild --clean
npx expo run:ios           # or run:android
```

### Web admin

```bash
cd web
npm run dev                # Next.js with Turbopack on localhost:3000
```

### Stripe Connect server

```bash
cd stripe-connect-sample
npm start                  # Express on localhost:4242
```

For webhook testing, run the Stripe CLI in a separate terminal:

```bash
stripe listen \
  --thin-events 'v2.core.account[requirements].updated,v2.core.account[.recipient].capability_status_updated,v2.core.account[.merchant].capability_status_updated' \
  --forward-thin-to http://localhost:4242/api/webhooks
```

---

## Database & migrations

Migrations are timestamped SQL files in `supabase/migrations/`. They run in alphabetical order.

```bash
supabase db push           # apply pending migrations
supabase db reset          # drop & re-apply (DESTRUCTIVE — local only)
```

### Conventions

- File naming: `YYYYMMDDHHMMSS_description.sql`
- Always use `IF NOT EXISTS` / `IF EXISTS` so migrations are idempotent
- Single-line `COMMENT ON` strings (Supabase's SQL editor mishandles multi-line `||` concatenation)
- RLS enabled and `FORCE ROW LEVEL SECURITY` set on every user-data table — see `20260426120000_enable_rls_policies.sql`

### Key tables

| Table | Purpose |
|---|---|
| `profiles` | Linked 1:1 with `auth.users`; display name, avatar, `is_admin` flag |
| `stores` | Seller storefronts; one per seller; holds `stripe_account_id` |
| `listings` | Dishes; FK to seller; price in cents; `is_available`, `quantity` |
| `listing_pickup_slots` | Pre-order pickup time slots |
| `orders` | Buyer purchases; `status`, `total_cents`, `pickup_*`, `stripe_session_id` |
| `order_items` | Line items per order |
| `conversations` + `messages` | Per-order buyer↔seller chat (Realtime) |
| `processed_stripe_events` | Webhook idempotency dedup |
| `admin_audit_log` | Append-only audit log for admin actions |

---

## Testing

62 unit tests across mobile + server, all running in CI on every PR.

### Mobile (jest-expo)

```bash
npm test                   # interactive watch mode
npm run test:ci            # one-shot with coverage
```

Tests live in `lib/__tests__/`. Currently covered:
- `pickupSlotTime.test.ts` — timezone-safe time helpers, `formatHm12h` regression suite

### Server (plain Jest)

```bash
cd stripe-connect-sample
npm test                   # interactive
npm run test:ci            # one-shot with coverage
```

Tests live in `lib/__tests__/`. Currently covered:
- `pii-scrub.test.js` — PII regex, recursive redaction, Sentry `beforeSend` integration
- `logger.test.js` — level filtering, child-context inheritance, stdout/stderr routing

### Web admin

No Jest setup yet — Next.js + Turbopack testing has more setup overhead and the web admin is internal-only. CI lints + typechecks every PR; testing is the next investment.

### Writing new tests

Convention: when you add a feature or fix a bug, add a test alongside the change. The codebase will reject contributions that drop coverage on critical paths (payment, auth, transfers).

---

## CI/CD pipeline

Every PR and push to `master` runs **7 jobs in parallel** via GitHub Actions. Workflow lives at `.github/workflows/ci.yml`.

| Job | What it does | Blocks merge? |
|---|---|---|
| `Mobile · typecheck` | `tsc --noEmit` against the Expo app | ✅ Yes |
| `Mobile · jest` | Runs the 23 mobile unit tests | ✅ Yes |
| `Web · lint` | ESLint with `eslint-config-next` | ✅ Yes |
| `Web · typecheck` | `tsc --noEmit` against the Next.js admin | ✅ Yes |
| `Server · syntax + jest` | `node --check` + 39 server unit tests | ✅ Yes |
| `Security · trufflehog (secret scan)` | Scans the diff for committed credentials | ✅ Yes |
| `Security · npm audit (high)` | Reports high-severity dep CVEs (soft-fail today) | ⚠️ No (`continue-on-error`) |

**Concurrency:** runs are cancelled when a new push arrives on the same ref, so PR-update churn doesn't pile up.

**Runtime:** typically completes in ~2–3 minutes with parallelism.

**Lockfile compatibility:** Node 20 + npm 10 — matches what Vercel and Railway default to. When you `npm install` locally, ensure your local npm is 10.x as well to avoid lockfile drift (the project's lockfiles are generated with npm 10).

### Dependabot

Configured in `.github/dependabot.yml`:

| Ecosystem | Directory | Cadence | Grouping |
|---|---|---|---|
| `npm` | `/` (mobile) | Weekly Mondays | minor + patch grouped, majors separate |
| `npm` | `/web` | Weekly Mondays | same |
| `npm` | `/stripe-connect-sample` | Weekly Mondays | same |
| `github-actions` | `/` | Monthly | n/a |

Each Dependabot PR runs through the full 7-job CI pipeline. Auto-merge can be enabled for PRs that pass CI.

---

## Branch protection & contribution flow

`master` is locked behind a GitHub branch ruleset. Every change goes through a PR.

### Active rules

- ✅ **Restrict deletions** — `master` cannot be deleted
- ✅ **Block force pushes** — history cannot be rewritten
- ✅ **Require a pull request before merging** — no direct pushes to `master`
- ✅ **Require status checks to pass** — all 6 required CI checks must be green
- ✅ **Require branches to be up to date before merging** — must be rebased on latest `master`
- ✅ **Dismiss stale approvals when new commits push**
- ✅ **Require conversation resolution before merging**

### Standard contribution flow

```bash
# 1. Branch from master
git checkout master && git pull
git checkout -b feat/your-change

# 2. Code, commit, push
git add ...
git commit -m "feat: short description"
git push -u origin feat/your-change

# 3. Open PR on GitHub. Wait for CI (~2 min).
# 4. All 6 checks green → click Merge.
# 5. Branch auto-deletes (if "Automatically delete head branches" is on).
```

### Commit message convention

Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `test:`, etc.) — keeps history scannable and pairs well with future automated changelog generation.

---

## Deployment

Each surface deploys independently from `master`.

| Surface | Host | Trigger | Build |
|---|---|---|---|
| **Mobile** | EAS Build → App Store / Play Store | Manual `eas build --profile production` | iOS + Android binaries |
| **Web admin** | Vercel | Auto on push to `master` | `next build` |
| **Stripe Connect server** | Railway | Auto on push to `master` | `node server.js` |
| **Supabase** | Supabase Cloud | Manual `supabase db push` | SQL migrations |

### Environment variables in production

Each platform stores its own environment variables. **Never commit these.**

- **EAS** — `eas secret:create --scope project --name VAR_NAME --value ... [--visibility secret]`
- **Vercel** — Project → Settings → Environment Variables (mark sensitive vars as "Sensitive")
- **Railway** — Service → Variables → New Variable

See `PRODUCTION_READINESS.md` for the full list of required production env vars per platform, including Sentry source-map auth tokens.

### Mobile native rebuild

Adding any native module (Sentry, secure-store, push notifications) requires:

```bash
npx expo prebuild --clean
eas build --profile production --platform all
```

JS-only changes ship via EAS Update without a native rebuild.

---

## Observability & monitoring

### Sentry

All three surfaces send errors and performance traces to Sentry projects under the `nus-f4` org. PII is scrubbed in `beforeSend` on every surface — only the Supabase user UID is attached, never email/phone/IP.

| Project | Surface | Source-map upload |
|---|---|---|
| `react-native` | Mobile | Via `@sentry/wizard` (one-time setup) |
| `munchly-web` | Web admin | Via `withSentryConfig` in `next.config.ts` (auto on Vercel build) |
| `munchly-server` | Stripe server | n/a (runtime Node, no minification) |

### Structured logging (server)

`stripe-connect-sample/lib/logger.js` emits one JSON line per call to stdout/stderr. Format:

```json
{"ts":"2026-05-02T17:42:08.111Z","level":"info","msg":"http_request","requestId":"abc-123","method":"POST","path":"/api/checkout","status":200,"durationMs":340,"service":"munchly-server"}
```

Per-request `req.log` is a child logger with `requestId` baked in — every line for a request shares the same id, making cross-service tracing easy.

### Health endpoints (server)

| Endpoint | Returns |
|---|---|
| `GET /health` | `200 {"status":"ok","uptimeSec":123}` — liveness |
| `GET /health/ready` | `200 {"status":"ready"}` if Stripe + Supabase reachable, `503` otherwise |

Wire these to Railway's healthcheck and to any uptime monitoring (e.g. Better Stack, Pingdom).

### Webhook idempotency

The `processed_stripe_events` table prevents duplicate Stripe webhook processing. Status field (`processing` / `completed` / `failed`) makes stuck events queryable for ops triage:

```sql
select event_id, type, error_message, received_at
from processed_stripe_events
where status = 'failed'
order by received_at desc;
```

---

## Security posture

| Layer | Control |
|---|---|
| **Authentication** | Supabase Auth (email + Google + Apple). JWTs validated server-side on every protected endpoint. Mobile tokens stored in iOS Keychain / Android Keystore via `expo-secure-store`. |
| **Authorization** | Row Level Security on every user-data table with `FORCE ROW LEVEL SECURITY`. Admin operations gated by `is_admin()` function. |
| **Secrets management** | Three-tier `.env` partition: mobile public, web public, server secret. All `.env` files gitignored. Production secrets in Railway / Vercel / EAS secret stores only. |
| **Webhook verification** | Stripe webhook signatures verified before any DB writes. Idempotency table prevents replay. |
| **Payment integrity** | Order amounts computed server-side from authoritative DB prices; client only sends listing IDs. Idempotency keys on transfers and refunds. |
| **CI security gates** | TruffleHog secret scan + npm audit on every PR. |
| **Branch protection** | Force-push and direct-to-master blocked. All changes go through CI-validated PRs. |
| **Dependency management** | Dependabot weekly minor/patch + immediate security updates. |
| **PII handling** | Sentry `beforeSend` redacts email/phone/password/token/cookie/address recursively. Server logger PII-scrubs all `extra` context. |

What's not yet enforced (free-tier private repo limitations):
- GitHub native secret scanning + push protection (paid GHAS)
- CodeQL static analysis (paid GHAS) — TruffleHog covers secrets, but custom code-scanning rules would catch logic bugs

---

## Production readiness

Production-readiness status is tracked in [`PRODUCTION_READINESS.md`](PRODUCTION_READINESS.md), generated by an audit and updated every sprint.

**Current state (as of last audit):**
- ✅ Infrastructure, security, observability, CI/CD: production-grade
- ⚠️ Test coverage: foundation only (62 tests); expand alongside features
- ❌ Legal blockers: ToS / Privacy Policy require counsel review before App Store submission
- ❌ Failed-payment recovery: declined-card UX needs work
- ⚠️ Push notifications backend: half-wired

See `PRODUCTION_READINESS.md` for the full launch checklist and effort estimates.

---

## Useful scripts reference

### Root (mobile)

```bash
npm start              # Expo dev server
npm run ios            # iOS dev build
npm run android        # Android dev build
npm test               # Jest watch mode
npm run test:ci        # Jest one-shot with coverage
npm run typecheck      # tsc --noEmit
```

### Web admin

```bash
cd web
npm run dev            # Next dev server (Turbopack)
npm run build          # Production build
npm run start          # Run production build
npm run lint           # ESLint
npm run typecheck      # tsc --noEmit (with Next dev-types stub)
```

### Stripe server

```bash
cd stripe-connect-sample
npm start              # Express on :4242
npm run check          # node --check syntax pass
npm test               # Jest watch
npm run test:ci        # Jest with coverage
```

### Supabase

```bash
supabase db push       # Apply pending migrations
supabase functions deploy delete-account
supabase secrets set --env-file ./supabase/.env.production
```

### EAS (mobile builds)

```bash
eas build --profile development --platform ios
eas build --profile production --platform all
eas submit --platform ios --latest
eas secret:create --scope project --name VAR_NAME --value ...
eas secret:list
```

---

## Contributing

1. Read `Agents.MD` for an opinionated overview of conventions and architecture choices.
2. Branch from `master`, make changes, open a PR.
3. Wait for CI (6 required checks).
4. Address review comments + resolve all conversations.
5. Merge.

For larger changes, open an issue first to discuss approach.

---

## License

Proprietary. All rights reserved.
