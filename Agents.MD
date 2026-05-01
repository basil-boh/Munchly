# Agents.MD — Munchly

This file is the orientation doc for any LLM/agent working on this codebase. Read it before making changes.

---

## 1. What is Munchly?

**Munchly is a two-sided marketplace for home-based food businesses (HBBs).** It connects home cooks (sellers) with nearby customers (buyers), and Munchly takes a commission on each transaction.

- **For sellers (home chefs):** create a store, list dishes (active/in-stock or pre-order), accept orders, get paid via Stripe Connect.
- **For buyers:** browse a marketplace of nearby home cooks, save listings/sellers, place orders for pickup, chat with the seller about the order, leave reviews.
- **For Munchly (the platform):** earns a commission per transaction. Money is routed to sellers via Stripe Connect (platform-charge model — funds land on the platform first, then are transferred to the seller's connected account).

The product was previously named "Kindra"; the user-facing brand is now **Munchly**. Some legacy identifiers (e.g. the Expo `slug: 'kindra'` in `app.config.ts`) intentionally remain on the old name for continuity with Expo/EAS infrastructure — **do not "fix" these to `munchly`**.

---

## 2. Tech stack

### Mobile app (primary surface)
- **Expo SDK 55** + **React Native 0.83** + **React 19**
- **expo-router** (file-based routing, typed routes enabled)
- **TypeScript** (strict mode), path alias `@/*` → repo root
- **Gluestack UI v1** (`@gluestack-ui/themed`) as the component library
- **react-native-reanimated 4** + **react-native-gesture-handler**
- **react-native-bottom-tabs** / `expo-router/unstable-native-tabs` for native tabs
- **expo-maps** (Google Maps on Android, Apple Maps on iOS) for the location tab
- **expo-apple-authentication** + Google OAuth (via `expo-web-browser`) for social sign-in
- **expo-notifications** for push (partially wired; see production-readiness doc)

### Backend
- **Supabase** (Postgres + Auth + Storage + Realtime + Edge Functions)
  - Auth: email/password, Google OAuth, Sign in with Apple
  - RLS is enabled and **forced** on all public tables
  - Realtime is used for chat (`messages` table) and order status updates
  - Storage buckets enforce per-user folder isolation
- **Stripe Connect** (V2 Accounts API + V1 Checkout/Transfers)
  - Sellers onboard as Express connected accounts
  - Platform-charge model: the platform creates the Checkout Session, then transfers per-seller allocations after payment
  - Order rows are written **server-side only** after `checkout.session.completed`

### Stripe Connect server (`stripe-connect-sample/`)
- **Node.js + Express** standalone service (deployed separately, e.g. Railway)
- All Stripe SDK usage lives here — the mobile app **never** holds Stripe secret keys
- Validates Supabase JWTs on every request, computes amounts/destinations from the DB (never trusts client-supplied prices)
- Verifies webhook signatures with `parseThinEvent` before any DB write

### Web app (`web/`)
- **Next.js 16** (App Router) + **React 19**
- **Tailwind CSS v4** + **Radix UI** + **shadcn-style** components (`web/src/components/ui`)
- **@supabase/ssr** for server-side auth
- **recharts** for analytics, **@vis.gl/react-google-maps** for maps
- Hosts: marketing site, legal pages, public marketplace browsing, seller dashboard (analytics, listings, orders, store management)

### Tooling
- **Yarn 1.22** (see `packageManager` in `package.json`)
- **EAS** for builds and OTA updates (project ID in `app.config.ts`)
- TypeScript across the board; **no test runner or CI is configured yet** (see `docs/production-readiness.md`)

---

## 3. Repository layout

```
munchly/
├── app/                        # Expo Router routes (mobile app)
│   ├── _layout.tsx             # Root: providers, auth, cart, fonts, splash
│   ├── (tabs)/                 # Native bottom tabs
│   │   ├── _layout.tsx         # NativeTabs config
│   │   ├── (marketplace)/      # Marketplace tab — browse, listing detail, store, cart, checkout, order progress
│   │   ├── sell/               # Seller tab — dashboard, active listings, edit listing, manage orders, reviews
│   │   ├── location/           # Map tab — nearby listings on Google/Apple Maps
│   │   └── (profile)/          # Profile tab — order history, saved listings, payment methods, family
│   ├── chat/[orderId].tsx      # Per-order buyer↔seller chat
│   ├── legal/                  # ToS, Privacy, etc.
│   ├── support/                # Support index + feedback form
│   ├── login.tsx               # Auth modal
│   ├── onboarding.tsx          # First-launch onboarding
│   └── checkout-{complete,cancel}.tsx
│
├── components/                 # Shared mobile components
│   ├── ui/                     # Design system (Buttons, Fields, Typography, Toast, Skeleton, theme)
│   ├── ListingCard.tsx, ListingDetailContent.tsx, ListingMapDetailSheet.tsx, ...
│   ├── CartIconButton.tsx, FlyToCart.tsx
│   └── icons/, navigation/
│
├── contexts/
│   ├── AuthContext.tsx         # Supabase session, sign in/up/out, Apple/Google, deleteAccount
│   └── CartContext.tsx         # Cart state (multi-seller-aware)
│
├── lib/                        # Mobile app domain logic & helpers
│   ├── supabase.ts             # Supabase client (AsyncStorage session)
│   ├── api.ts                  # All DB reads/writes (listings, orders, families, reviews, ...)
│   ├── stripe.ts               # Wraps the Stripe Connect server endpoints
│   ├── env.ts                  # EXPO_PUBLIC_* env wiring + `is*Configured` flags
│   ├── types.ts                # Domain types (Listing, Order, Store, Conversation, ...)
│   ├── checkoutStorage.ts, distance.ts, drivingRoute.ts, listingQuantity.ts,
│   ├── marketplaceSeller.ts, onboarding.ts, orderFormat.ts, orderProgressUi.ts,
│   ├── pickupSlotTime.ts, placesAutocomplete.ts, recommendations.ts,
│   ├── sellerDailyChartBuckets.ts, toast.ts, useUnreadOrderCounts.ts,
│   ├── legalContent.ts, legalUrls.ts, openLegalDocument.ts, prestoStyle.ts
│
├── constants/                  # Colors.ts, Navigation.ts
├── assets/                     # Icons, fonts, images, splash
│
├── supabase/
│   ├── schema.sql              # Reference schema (NOT executable — read-only doc of live DB)
│   ├── migrations/             # Real migrations: RLS policies, server-side order creation, delete_account RPC
│   └── functions/delete-account/index.ts   # Edge function — validates JWT, calls delete_account_data RPC
│
├── stripe-connect-sample/      # Standalone Express server for Stripe Connect
│   ├── server.js               # All Stripe SDK calls; webhook validation; checkout/transfers/finalize
│   └── public/                 # Tiny dev UI for testing onboarding flows
│
├── web/                        # Next.js 16 web app (marketing + dashboard + public marketplace)
│   └── src/app/
│       ├── (marketing)/        # Public landing
│       ├── (auth)/             # login, signup, social auth
│       ├── (public)/           # marketplace browsing, legal, checkout-complete
│       ├── (dashboard)/        # Seller analytics, listings, orders, store, settings
│       └── auth/callback/      # OAuth callback
│
├── android/, ios/              # Native projects (managed by Expo prebuild)
├── docs/
│   ├── brand-guide.md          # Voice, palette, tone — mirror the app
│   └── production-readiness.md # Current state & remaining blockers (READ THIS)
│
├── app.config.ts               # Expo config (name, slug, plugins, permissions)
├── eas.json                    # EAS build/update config
├── tsconfig.json               # strict TS, `@/*` path alias
└── .env.example                # Required EXPO_PUBLIC_* vars
```

---

## 4. Architecture & data model

### Auth & user identity
- Single source of truth: `auth.users` (Supabase). A row in `public.profiles` (1:1 with `auth.users.id`) holds `display_name`, `avatar_url`, `username`. `lib/api.ts:ensureUserProfile` lazily creates the profile if the auth.users → profiles trigger hasn't fired yet.
- Sessions live in AsyncStorage on mobile; the web app uses `@supabase/ssr` cookies.

### Core domain tables (see `supabase/schema.sql`)
- **`profiles`** — public user info, FK to `auth.users`
- **`stores`** — seller's storefront (1:1 per profile via `owner_id` UNIQUE). Holds location (lat/lng + place_id), social links, banner, and `stripe_account_id` (the Stripe Connect connected account)
- **`listings`** — a sellable item. `listing_type` ∈ `{active, preorder}`, `quantity` optional, `category`, `image_url` (cover) + multi-image gallery via `listing_images`. Pickup slots in `listing_pickup_slots`
- **`listing_reviews`** / **`store_reviews`** — half-star ratings (1.0–5.0 in 0.5 steps), one per buyer
- **`saved_listings`** / **`saved_sellers`** — bookmarks
- **`orders`** — buyer↔seller order; statuses: `pending → confirmed → preparing → ready → picked_up → completed` (or `cancelled`). Orders are split per-seller (one Checkout Session can produce multiple orders if the cart has items from multiple sellers). Holds pickup date/time window. Has an integer `order_number` (sequence) for human-readable IDs
- **`order_items`** — line items within an order, snapshotted from listings at purchase time
- **`conversations`** + **`messages`** — per-order chat (1:1 with `orders` via `order_id` UNIQUE), with `read_at` for unread counts and a `locked` flag
- **`feedback`** — in-app feedback form submissions

### "Family" feature
A side feature for organizing meal nights with family members and tracking dish reactions: `families`, `family_members`, `family_dishes`, `family_menu_nights`, `member_dish_reactions`, `menu_night_attendees`. Lives under `app/(tabs)/(profile)/family/`.

### Money flow (Stripe Connect — important)
1. Buyer hits **Checkout** in mobile app. Client calls `POST /api/checkout` on the Stripe Connect server with **only listing IDs + quantities** (and currency).
2. Server resolves listings/prices from Supabase, computes per-seller allocation (subtotal, GST/tax, platform commission), and creates a **platform-charge** Stripe Checkout Session. Allocation is stored in `session.metadata`.
3. Buyer pays at the Stripe-hosted Checkout URL.
4. After payment, client calls `POST /api/checkout/transfers` → server reads the metadata it wrote, verifies the caller is the original buyer, and creates `Transfer` objects to each seller's connected account (less commission).
5. Client calls `POST /api/checkout/finalize` → server creates the per-seller `orders` rows + `order_items` (idempotent on `stripe_session_id`). Pickup slot info comes from the client; **no money fields are accepted from the client at any step**.
6. Client INSERT policies on `orders` are deliberately **dropped** in migration `20260426130000_orders_server_side_creation.sql`. Orders can only be created by the service-role key server-side after webhook validation.

### Realtime
- Chat (`messages`) uses Supabase Realtime channels.
- Order status updates also use Realtime so buyer/seller see status changes live.
- Always pair `supabase.channel(...)` with `supabase.removeChannel(channel)` in cleanup.

### File storage
- Storage buckets enforce `(storage.foldername(name))[1] = auth.uid()::text` — users can only write to a folder named after their own UID.
- Listing images, store banners, avatars, and family dish photos go through `expo-image-manipulator` (resize/compress) before upload.

---

## 5. Environment variables

The mobile app only sees `EXPO_PUBLIC_*` vars. Server secrets (Stripe secret key, Supabase service-role key) belong in `stripe-connect-sample/.env` or your hosting provider's secret store — **never** in the root `.env`.

Required for the mobile/web app (see `.env.example`):
- `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`
- `EXPO_PUBLIC_STRIPE_API_URL` — base URL of the Stripe Connect server
- `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` (+ optional Android/Directions overrides)
- `EXPO_PUBLIC_SITE_URL` — public web origin for legal links
- `EXPO_PUBLIC_EAS_PROJECT_ID`, `EXPO_PUBLIC_UPDATES_URL` (defaults baked into `app.config.ts`)

The Stripe Connect server additionally needs `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.

---

## 6. Common workflows for an agent

### Run the mobile app
```bash
yarn start          # Expo dev server
yarn ios            # iOS native build + run
yarn android        # Android native build + run
yarn web            # Expo web (less polished — production web is the Next.js app)
```

### Run the web app
```bash
cd web && npm run dev   # Next.js on :3000
```

### Run the Stripe Connect server
```bash
cd stripe-connect-sample && npm start   # Express on :4242
# In another terminal, forward webhooks:
stripe listen --thin-events '...' --forward-thin-to http://localhost:4242/api/webhooks
```

### Apply DB migrations
Migrations are plain SQL in `supabase/migrations/`. Apply them via the Supabase CLI or the SQL editor. `supabase/schema.sql` is a **non-executable reference**, not a baseline migration (this is a known gap — see production-readiness doc).

---

## 7. Conventions an agent should follow

- **Path alias:** import with `@/lib/...`, `@/components/...`, `@/contexts/...`. Don't introduce relative imports across top-level dirs.
- **TypeScript strict mode is on.** No `any` unless you have a real reason; prefer the types in `lib/types.ts`.
- **Money is integer cents.** Every `*_cents` column and field is an integer — don't accidentally use floats.
- **Never compute prices, shipping, tax, or seller routing on the client.** All of this is server-authoritative in `stripe-connect-sample/server.js`. The client supplies only `{ listing_id, quantity }`.
- **Never bypass RLS by using the service-role key in the mobile/web client.** Service-role usage is confined to the Stripe Connect server and the `delete-account` edge function.
- **UI components** — prefer the existing primitives in `components/ui/` (Buttons, Fields, Typography, Toast, Skeleton, Screen) and the Gluestack `@gluestack-ui/themed` set. Theme tokens live in `components/ui/theme.ts` (re-exported as `ui`).
- **Tone & copy** — match `docs/brand-guide.md`: warm, neighborly, short sentences, verbs first. Not corporate.
- **Don't rename `kindra` slug.** The Expo project slug, iOS/Android schemes, and EAS project linkage still reference the old name for continuity. Only the user-facing product name is "Munchly". (Saved in agent memory.)

---

## 8. Known gaps / things in flight

From `docs/production-readiness.md` (dated 2026-04-28):
- **Account deletion is broken in prod** until the `delete_account_data` RPC exists. There's a recent migration (`20260428000000_delete_account_rpc.sql`) — verify it's deployed.
- No error boundary / crash reporting (Sentry) wired up.
- Push notifications only half-wired (Android 13+ `POST_NOTIFICATIONS` not requested; token registration incomplete).
- No CI: no lint, type-check, or test step on PRs. No test suite exists.
- Legal documents in `lib/legalContent.ts` are draft — needs counsel review before app store submission.
- No rate limiting on `/api/checkout*`.
- Most FK columns lack supporting indexes; will degrade with scale.

When in doubt about whether something is intentional or a bug, check `docs/production-readiness.md` first — it's a relatively complete inventory of what is and isn't shippable.

---

## 9. Quick orientation pointers

- "Where does X get created/updated in the DB?" → `lib/api.ts` for the mobile client; `stripe-connect-sample/server.js` for orders/payments.
- "What does the buyer see when browsing?" → `app/(tabs)/(marketplace)/index.tsx` and `components/ListingCard.tsx`, `components/ListingDetailContent.tsx`.
- "What does a seller manage?" → `app/(tabs)/sell/` (dashboard, active-listings, edit-listing, manage-orders, reviews, seller-dashboard, order-details).
- "How does checkout work end-to-end?" → `lib/stripe.ts` (client wrappers) → `stripe-connect-sample/server.js` (server) → `app/checkout-complete.tsx` (post-payment finalization).
- "Where is auth wired?" → `contexts/AuthContext.tsx` + `lib/supabase.ts`.
- "Where is the cart?" → `contexts/CartContext.tsx`; the cart UI is `app/(tabs)/(marketplace)/cart.tsx` with the `FlyToCart` animation host mounted in `app/_layout.tsx`.
- "What's the design system?" → `components/ui/` and `components/ui/theme.ts`. Brand reference: `docs/brand-guide.md`.
