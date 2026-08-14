<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/munchly-wordmark-dark.png">
  <img src="assets/images/munchly-wordmark.png" width="300" alt="Munchly" />
</picture>

### The marketplace for home kitchens

**Someone two streets away cooks better than any restaurant near you. They already sell it — through Instagram DMs, a WhatsApp order form and a PayNow screenshot. Munchly gives them a storefront, a checkout and a payout instead.**

[![Expo](https://img.shields.io/badge/Expo_SDK_55-ships_the_app-000020?style=for-the-badge&logo=expo&logoColor=white&labelColor=000020)](https://expo.dev)
[![Next.js](https://img.shields.io/badge/Next.js_16-serves_the_web-000000?style=for-the-badge&logo=nextdotjs&logoColor=white&labelColor=000000)](https://nextjs.org)
[![Supabase](https://img.shields.io/badge/Supabase-holds_the_data-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white&labelColor=3ECF8E)](https://supabase.com)
[![Stripe Connect](https://img.shields.io/badge/Stripe_Connect-moves_the_money-635BFF?style=for-the-badge&logo=stripe&logoColor=white&labelColor=635BFF)](https://stripe.com/connect)
[![TypeScript](https://img.shields.io/badge/TypeScript-strict_everywhere-3178C6?style=for-the-badge&logo=typescript&logoColor=white&labelColor=3178C6)](https://www.typescriptlang.org)

*Not a delivery app. A neighborhood, with a menu.*

</div>

---

## The idea in 30 seconds

Home kitchens are a real restaurant scene, and the hardest one in the city to actually buy from. The cook has no storefront, so discovery is word of mouth. There's no cart, so orders arrive as free text. There's no checkout, so payment is a transfer screenshot someone has to reconcile by hand. Every one of those gaps is a reason a good cook stays small.

Munchly closes them in one app:

1. **A buyer opens the map** and sees the kitchens actually near them — dishes ready to collect now, and pre-orders they can claim a pickup slot for.
2. **They pay by card, once**, even when the cart spans three different cooks.
3. **Each cook is paid separately and automatically** into their own Stripe Connect account, minus processing and a flat 10% platform commission — no invoices, no chasing, no screenshots.
4. **The order runs its course in the app**: accepted, being cooked, ready, collected — with a per-order chat between the two people involved, and a review at the end.

> ### What we're building
> **Turn home kitchens into businesses, and neighborhoods into menus.**

---

## Why it's shaped this way

Three decisions do most of the work, and each one is visible throughout the codebase.

**Pickup, not delivery.** A one-person kitchen cooking twenty portions a day cannot absorb courier economics, and the moment a third party carries the food, the cook stops controlling the thing their reputation rests on. Pickup keeps the margin with the person who cooked, and keeps Munchly out of the business of running a fleet. Orders carry a pickup window, not an address.

**Two kinds of supply.** Home cooking isn't a restaurant line. Some dishes exist right now in a fridge (`active`); most are batch-cooked to order for a specific evening (`preorder`). Listings are typed accordingly, and pre-orders sell against real pickup slots with real capacity — so "sold out" means something, and neither side has to negotiate a time over chat.

**Commission only.** No listing fee, no subscription, no monthly minimum. The platform earns 10% when the cook earns, and nothing when they don't — the only pricing a person testing whether their cooking is a business will accept.

---

## Three surfaces, one database

| | | |
|---|---|---|
| <img src="assets/readme/icons/store.svg" width="20" align="middle" alt="" /> **Mobile** | `/app` · `/lib` · `/components` | The product. Buyers browse, order and chat; sellers run their whole store from the same app. Expo SDK 55, React Native 0.83, Expo Router, TypeScript strict. |
| <img src="assets/readme/icons/orders.svg" width="20" align="middle" alt="" /> **Web** | `/web` | Marketing site, a full browser marketplace, the seller dashboard, and the internal admin console for disputes, refunds and moderation. Next.js 16, Tailwind v4, shadcn/ui. |
| <img src="assets/readme/icons/payments.svg" width="20" align="middle" alt="" /> **Payments server** | `/stripe-connect-sample` | The only deployment that holds the Stripe secret key. Prices every cart, creates every order, fans out every payout. Express 4 on Node 20. |
| <img src="assets/readme/icons/shield.svg" width="20" align="middle" alt="" /> **Backend** | `/supabase` | Postgres with Row Level Security on every user table, plus Auth, Storage, Realtime and a Deno edge function for account deletion. |

```mermaid
flowchart TB
    M["Mobile · Expo<br/>buyers and sellers"]
    W["Web · Next.js 16<br/>marketplace · dashboard · admin"]
    S["Payments · Express<br/>holds the Stripe secret key"]
    DB[("Supabase Postgres<br/>Auth · Storage · Realtime · RLS")]
    ST["Stripe<br/>Checkout · Connect · Webhooks"]

    M -->|anon key, RLS-scoped| DB
    W -->|anon key, RLS-scoped| DB
    M -->|JWT| S
    W -->|JWT| S
    S -->|service role| DB
    S <--> ST

    classDef surface fill:#FFF7F5,stroke:#F26B38,stroke-width:1.5px,color:#201A18
    classDef core fill:#FEF1ED,stroke:#A93702,stroke-width:1.5px,color:#201A18
    class M,W,S surface
    class DB,ST core
```

Mobile and web talk to Postgres directly with the public anon key, because RLS — not application code — is what decides which rows a person can see. Anything requiring more authority than a logged-in user has (pricing a cart, creating an order, moving money, refunding) goes through the payments server, which is the only place a service-role key or a Stripe secret exists.

---

## How it works

### <img src="assets/readme/icons/map.svg" width="20" align="middle" alt="" /> Discovery — the kitchens actually near you

The location tab renders two kinds of pins on one map (`expo-maps`, Apple Maps on iOS and Google Maps on Android): **stores**, and **individual dishes** for people browsing by craving rather than by cook. Tapping either opens a detail sheet in place instead of a new screen, distance is computed against the buyer's coordinates (`lib/distance.ts`), and a driving route can be drawn to a store the buyer commits to (`lib/drivingRoute.ts`). Addresses are entered once, through Places autocomplete, and stored as coordinates.

### <img src="assets/readme/icons/slots.svg" width="20" align="middle" alt="" /> Pickup slots, and the timezone problem underneath them

A pre-order listing carries `listing_pickup_slots` — a date plus a start and end time. That sounds trivial and isn't: a slot is a *wall-clock* fact in the seller's city, and treating it as an instant means a buyer's phone set to another timezone reads back the wrong evening. Every conversion runs through `lib/pickupSlotTime.ts`, which composes a date and a local time into an `Asia/Singapore` instant explicitly, and it carries more tests than any other file in the mobile app — 23 of them, including a regression suite for 12-hour formatting.

### <img src="assets/readme/icons/payments.svg" width="20" align="middle" alt="" /> The money — one charge in, many payouts out

The interesting constraint: **one cart can contain dishes from several different home cooks**, but a buyer should see one card charge, and each cook should be paid only for their own food.

```mermaid
flowchart LR
    C["Cart<br/>listing ids + quantities"] --> P["Server prices it<br/>DB prices · 9% GST per seller"]
    P --> CS["One Stripe Checkout<br/>buyer pays once"]
    CS --> O["Orders created<br/>idempotent on session id"]
    CS --> T1["Transfer → cook A"]
    CS --> T2["Transfer → cook B"]

    classDef step fill:#FFF7F5,stroke:#F26B38,stroke-width:1.5px,color:#201A18
    classDef money fill:#FEF1ED,stroke:#A93702,stroke-width:1.5px,color:#201A18
    class C,P,CS step
    class O,T1,T2 money
```

The client sends **listing IDs and quantities — never amounts**. The server reads prices and connected-account IDs from Postgres, groups the cart by seller, adds a 9% GST line per seller, and writes the resulting allocation into the Checkout Session's metadata. That metadata is the authoritative record of who is owed what; the client never gets a chance to set a price or a destination account.

Funds land on the platform, then fan out as one Stripe transfer per seller, each `source_transaction`-linked to the original charge:

```
payout = gross − Stripe processing (3.4% + $0.50) − 10% platform commission
```

Every mutation that touches money is keyed so a retry can't duplicate it — `transfer:{session}:{seller}` on payouts, `refund:{order}` on refunds, `checkout:{buyer}:{key}` on session creation — and order creation is idempotent by looking up existing orders for the session before writing new ones. A buyer who taps twice, a network that drops a response, a webhook Stripe redelivers: all converge on the same single outcome.

### <img src="assets/readme/icons/orders.svg" width="20" align="middle" alt="" /> After checkout — the order, the chat, the refund

An order moves `pending → confirmed → preparing → ready → picked_up → completed`, with `cancelled` available on either side until it's collected. The seller drives it from the manage-orders screen; the buyer watches the same states on an order-progress screen.

Each order opens its own conversation, backed by Supabase Realtime — scoped to that order, so the relationship between a buyer and a cook is a thread about a specific meal rather than an inbox. Unread counts are aggregated across orders for the tab badge.

Refunds are a three-party flow rather than a button: the buyer requests one against an order, an admin reviews it in the web console, and only an approval calls Stripe. The order carries a denormalized `refund_status` so both sides always see the same state, and the Stripe call is idempotent on the order ID.

### <img src="assets/readme/icons/table.svg" width="20" align="middle" alt="" /> Private dining — the seller opens their table

A cook who is comfortable hosting can publish availability, either as **recurring weekly windows** or **one-off dates**, each with a capacity — the number of independent bookings that can run in parallel in that window. A guest requests a slot with a party size, an occasion and any special requests; the cook confirms or declines with a reason, from an inbox on the sell tab.

One detail worth stealing: a confirmed booking whose end time has passed *displays* as completed without anything being written to the database (`lib/privateDining.ts`). Status decay is computed at read time, which removes both a chore from the seller and a cron job from the backend.

### <img src="assets/readme/icons/family.svg" width="20" align="middle" alt="" /> The family table

The part of the app that isn't a marketplace at all. A household creates a **family**, adds members, and records dishes with per-member reactions — `like`, `neutral`, `dislike`. On a menu night, you mark who's actually at the table and Munchly returns the dishes that work for everyone present.

The rule is deliberately conservative: a dish is out if **anyone** present dislikes it, and a missing reaction counts as fine rather than as a veto (`lib/recommendations.ts`). It optimizes for nobody being unhappy instead of for most people being delighted, which is the correct objective function for dinner.

---

## Try it yourself

Munchly needs a Supabase project and Stripe test keys — there's no offline mode, because every meaningful path in the app is a database row or a payment.

```bash
git clone https://github.com/basil-boh/Munchly.git && cd Munchly

npm install                                        # mobile root
cd web && npm install && cd ..                     # web
cd stripe-connect-sample && npm install && cd ..   # payments server

cp .env.example .env                               # then fill each in — see below
cp web/.env.example web/.env
cp stripe-connect-sample/.env.example stripe-connect-sample/.env

supabase db push                                   # apply migrations to your project
```

Then run the three surfaces in separate terminals:

```bash
npm start                                 # Expo dev server
cd web && npm run dev                     # localhost:3000
cd stripe-connect-sample && npm start     # localhost:4242
```

Native modules (Sentry, SecureStore, maps, notifications) mean **Expo Go won't do** — build a dev client once with `npx expo prebuild --clean && npx expo run:ios`. JS-only changes after that ship over EAS Update without another native build.

For webhooks, point the Stripe CLI at the local server:

```bash
stripe listen \
  --thin-events 'v2.core.account[requirements].updated,v2.core.account[.recipient].capability_status_updated,v2.core.account[.merchant].capability_status_updated' \
  --forward-thin-to http://localhost:4242/api/webhooks
```

<details>
<summary><b>The three .env files, and why mixing them is a security bug</b></summary>

Each file has one role. The partition is the point: anything in the first two ends up inside a shipped app bundle or a browser, so a secret placed there is a published secret.

**Root `.env` — bundled into the iOS/Android binary. Public values only.**

| Variable | Purpose |
|---|---|
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | Anon key — RLS is what protects the data |
| `EXPO_PUBLIC_STRIPE_API_URL` | Payments server base URL |
| `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` | Restricted by bundle ID in Google Cloud (`_ANDROID_KEY` and `_DIRECTIONS_API_KEY` optionally split it per platform / per API) |
| `EXPO_PUBLIC_SENTRY_DSN` | Sentry DSN (mobile) |
| `EXPO_PUBLIC_SITE_URL` | Public site, used for deep links and legal pages |
| `EXPO_PUBLIC_EAS_PROJECT_ID` / `EXPO_PUBLIC_UPDATES_URL` | EAS Update channel and manifest URL |

**`web/.env` — shipped to the browser. Public values only.**

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Same project, same anon key |
| `NEXT_PUBLIC_STRIPE_API_URL` | Payments server base URL |
| `NEXT_PUBLIC_GOOGLE_MAPS_KEY` | Browser-restricted maps key |
| `NEXT_PUBLIC_SENTRY_DSN` | Sentry DSN (web) |

**`stripe-connect-sample/.env` — server only. The one file with real secrets.**

| Variable | Purpose |
|---|---|
| `STRIPE_SECRET_KEY` | `sk_test_*` / `sk_live_*` |
| `STRIPE_WEBHOOK_SECRET` | Verifies webhook signatures |
| `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` | Service role — bypasses RLS, never leaves this deployment |
| `SENTRY_DSN` | Sentry DSN (server) |
| `PORT` / `ROOT_URL` | Defaults to `4242`; `ROOT_URL` is your LAN IP for Stripe redirects in dev |
| `CORS_ALLOWED_ORIGINS` | Optional extra origins, comma-separated |

The `.env.example` files cover the required variables; the optional ones above (`SENTRY_DSN`, `ROOT_URL`, `CORS_ALLOWED_ORIGINS`, the split maps keys) are read by the code and can be added as needed.

Production values live in **Railway, Vercel and EAS secret stores** — never in a committed file. Web source-map uploads additionally need `SENTRY_ORG` and `SENTRY_PROJECT_WEB` at build time on Vercel.

</details>

<details>
<summary><b>Database, migrations and the tables that matter</b></summary>

Migrations are timestamped SQL in `supabase/migrations/`, applied in filename order.

```bash
supabase db push      # apply pending migrations
supabase db reset     # drop and re-apply — DESTRUCTIVE, local only
```

Conventions: `YYYYMMDDHHMMSS_description.sql`; always `IF NOT EXISTS` / `IF EXISTS` so re-running is safe; single-line `COMMENT ON` strings (Supabase's SQL editor mishandles multi-line `||` concatenation); RLS enabled **and** `FORCE ROW LEVEL SECURITY` on every user-data table.

| Table | Purpose |
|---|---|
| `profiles` | 1:1 with `auth.users` — display name, avatar, `is_admin` |
| `stores` | One storefront per seller; holds `stripe_account_id` |
| `listings` | Dishes; `active` or `preorder`, price in cents, quantity |
| `listing_pickup_slots` | Pre-order pickup windows |
| `orders` / `order_items` | Purchases and line items; status, totals, pickup window, `stripe_session_id` |
| `conversations` / `messages` | Per-order chat over Realtime |
| `store_private_dining_slots` / `private_dining_reservations` | Recurring or one-off hosting windows, and bookings against them |
| `families` / `family_members` / `family_dishes` / `member_dish_reactions` | The family table, and who likes what |
| `family_menu_nights` / `menu_night_attendees` | A specific dinner, and who's at it |
| `refund_requests` | Buyer-initiated refunds awaiting admin review |
| `processed_stripe_events` | Webhook idempotency ledger |
| `reports` / `admin_audit_log` | User reports, and an append-only record of every admin action |

</details>

---

## How it's kept honest

Marketplaces fail on trust before they fail on features, so the boring infrastructure is treated as product work.

### Continuous integration

Seven jobs run in parallel on every PR and every push to `master` (`.github/workflows/ci.yml`), typically finishing in two to three minutes. Six of them block the merge.

| Job | What it does | Blocks merge |
|---|---|---|
| `Mobile · typecheck` | `tsc --noEmit` across the Expo app | ✅ |
| `Mobile · jest` | 23 unit tests | ✅ |
| `Web · lint` | ESLint (`eslint-config-next`) | ✅ |
| `Web · typecheck` | `tsc --noEmit` across the Next.js app | ✅ |
| `Server · syntax + jest` | `node --check` plus 39 unit tests | ✅ |
| `Security · trufflehog` | Secret scan over the diff | ✅ |
| `Security · npm audit (high)` | High-severity CVEs across all three projects | ⚠️ soft-fail |

`master` itself is behind a ruleset: no force pushes, no deletions, no direct commits, required checks green, branch up to date, stale approvals dismissed on new commits, and conversations resolved before merge. Commits follow Conventional Commits.

### Tests

**62 unit tests**, concentrated on the code where a subtle bug is expensive rather than spread thin for a coverage number:

- `lib/__tests__/pickupSlotTime.test.ts` — timezone-safe slot composition and 12-hour formatting (23 tests)
- `stripe-connect-sample/lib/__tests__/pii-scrub.test.js` — recursive PII redaction and the Sentry `beforeSend` hook (34 tests)
- `stripe-connect-sample/lib/__tests__/logger.test.js` — level filtering, child-context inheritance, stdout/stderr routing (5 tests)

The web app has no Jest setup yet; it's linted and typechecked on every PR, and tests are the next investment there. Convention for new work: a feature or a bug fix arrives with a test beside it, and payment, auth and transfer paths don't lose coverage.

### <img src="assets/readme/icons/shield.svg" width="20" align="middle" alt="" /> Security posture

| Layer | Control |
|---|---|
| **Authentication** | Supabase Auth (email, Google, Apple). Tokens in the iOS Keychain / Android Keystore via `expo-secure-store`; JWTs validated server-side on every protected endpoint. |
| **Authorization** | RLS with `FORCE ROW LEVEL SECURITY` on every user-data table, no permissive `using (true)` policies, admin routes gated by `is_admin()`. |
| **Secrets** | Three-way `.env` partition (mobile public / web public / server secret). All gitignored; production values in Railway, Vercel and EAS only. |
| **Payment integrity** | Amounts and destinations computed server-side from DB prices; idempotency keys on checkout, transfers, refunds and order creation. |
| **Webhooks** | Stripe signatures verified before any write; `processed_stripe_events` prevents replay. |
| **Rate limiting** | Per-user limiters on `/checkout` (5/min), `/checkout/transfers` and `/checkout/finalize` (10/min), plus a 120/min baseline across the API. |
| **CORS** | Explicit allowlist with anchored regexes, origin echoed per request — never `*`. |
| **PII** | Sentry `beforeSend` recursively redacts email, phone, password, token, cookie and address on all three surfaces; only the Supabase user ID is attached. |
| **Supply chain** | TruffleHog and `npm audit` in CI; Dependabot weekly across all three package roots. |

Not yet in place: GitHub native secret scanning with push protection, and CodeQL — both gated behind paid GHAS on a private repo. TruffleHog covers the secret case in the meantime.

### Observability

All three surfaces report to Sentry (`nus-f4` org), with source maps uploaded from the mobile Metro build and the Vercel web build. The payments server emits one JSON line per event, and every line for a request shares a `requestId` via a child logger:

```json
{"ts":"2026-05-02T17:42:08.111Z","level":"info","msg":"http_request","requestId":"abc-123","method":"POST","path":"/api/checkout","status":200,"durationMs":340,"service":"munchly-server"}
```

`GET /health` answers liveness; `GET /health/ready` returns 503 unless Stripe and Supabase are both reachable — wire it to Railway's healthcheck. Stuck webhooks are a query away:

```sql
select event_id, type, error_message, received_at
from processed_stripe_events
where status = 'failed'
order by received_at desc;
```

<details>
<summary><b>Project layout</b></summary>

```
munchly/
├── app/                        # Mobile screens (Expo Router, file-based)
│   ├── (tabs)/(marketplace)/   # Browse · listing · store · cart · checkout · order progress
│   ├── (tabs)/location/        # Map of nearby stores and dishes
│   ├── (tabs)/sell/            # Seller: listings, orders, reviews, dashboard, private dining
│   ├── (tabs)/(profile)/       # Profile, saved listings, order history, family
│   ├── chat/[orderId].tsx      # Per-order chat
│   ├── reserve/ · reservations.tsx   # Private dining booking and inbox
│   └── legal/ · support/ · auth/
│
├── components/                 # Shared mobile components (ui/ = design-system primitives)
├── contexts/                   # AuthContext · CartContext
├── lib/                        # api · stripe · supabase · pickupSlotTime · privateDining ·
│                               # recommendations · distance · sentry · env · types
│
├── web/src/app/
│   ├── (marketing)/            # Landing page
│   ├── (public)/               # Browser marketplace + legal pages
│   ├── (dashboard)/            # Seller dashboard and analytics
│   └── (admin)/                # Disputes · refund requests · reports · stores · audit log
│
├── stripe-connect-sample/
│   ├── server.js               # Checkout, finalize, transfers, refunds, webhooks, admin API
│   └── lib/                    # logger · pii-scrub (+ tests)
│
├── supabase/
│   ├── migrations/             # Timestamped SQL, applied in order
│   └── functions/delete-account/   # Deno edge function
│
├── docs/                       # Brand guide · legal · recruiting collateral
├── PRODUCTION_READINESS.md     # Audited launch checklist
└── Agents.MD                   # Orientation doc for LLM agents working in this repo
```

The product was originally named **Kindra**. Some infrastructure identifiers — the Expo `slug`, EAS project IDs — intentionally keep the old name so builds and updates stay continuous. The user-facing brand is Munchly everywhere it's seen.

</details>

<details>
<summary><b>Scripts and deployment</b></summary>

| Surface | Host | Trigger |
|---|---|---|
| Mobile | EAS Build → App Store / Play Store | `eas build --profile production --platform all` |
| Web | Vercel | Auto on push to `master` |
| Payments server | Railway | Auto on push to `master` |
| Database | Supabase Cloud | `supabase db push` |

```bash
# mobile — repo root
npm start                  # Expo dev server
npm run ios                # or: npm run android
npm test                   # watch mode; npm run test:ci for one-shot + coverage
npm run typecheck

# web — cd web
npm run dev                # Turbopack on :3000
npm run build && npm start
npm run lint && npm run typecheck

# payments server — cd stripe-connect-sample
npm start                  # Express on :4242
npm run check              # node --check syntax pass
npm run test:ci

# supabase
supabase db push
supabase functions deploy delete-account

# eas
eas build --profile production --platform all
eas submit --platform ios --latest
eas secret:create --scope project --name VAR_NAME --value ...
```

</details>

---

## Where we're taking Munchly

The core marketplace is built, deployed and audited. What's left is the last mile between working and launchable — tracked in detail, with effort estimates, in [`PRODUCTION_READINESS.md`](PRODUCTION_READINESS.md).

- **Push notifications.** The remaining launch blocker. `expo-notifications` is wired on the client; the token registration and send path on the backend is not, and a marketplace where a cook doesn't know an order arrived isn't one.
- **Transactional email.** Receipts, refund outcomes and pickup reminders currently live only inside the app.
- **A live end-to-end refund.** The buyer → admin → Stripe path is deployed against live keys and verified endpoint by endpoint; it still needs one real money round-trip before it's signed off.
- **Tests on the web surface.** Lint and typecheck block merges today; the seller dashboard and admin console deserve the same coverage the payment path has.
- **Account data export**, to sit beside the existing delete-account edge function.

---

## Contributing

Start with [`Agents.MD`](Agents.MD) — the orientation doc covering conventions, architecture decisions and the traps (the Kindra identifiers, the timezone rules, the `.env` partition). Then branch from `master`, open a PR, get the six required checks green, resolve every conversation, and merge. For anything structural, open an issue first.

---

## Status

Munchly is pre-launch. The marketplace, payments, chat, reviews, private dining and admin tooling all work end to end, and the payments server runs against live Stripe keys — but the app has not shipped to the App Store or Play Store, and the checklist above is honest about what remains. Treat this repository as a working product in its final stretch, not a finished one.

**License:** proprietary. All rights reserved.

---

<div align="center">

<img src="assets/images/munchly-mark.png" width="48" alt="Munchly" />

**Munchly** — turn home kitchens into businesses, and neighborhoods into menus.

Built with [Expo](https://expo.dev) &nbsp;·&nbsp; [React Native](https://reactnative.dev) &nbsp;·&nbsp; [Next.js](https://nextjs.org) &nbsp;·&nbsp; [Supabase](https://supabase.com) &nbsp;·&nbsp; [Stripe Connect](https://stripe.com/connect)

</div>
