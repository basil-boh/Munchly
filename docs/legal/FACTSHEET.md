# Munchly — internal legal / compliance factsheet

**Purpose:** Single source of truth for counsel, Stripe, and Apple App Store Connect. Update when product or data flows change.

**Last reviewed:** 2026-04-18 (internal draft)

---

## 1. Business snapshot

| Item | Detail (fill / confirm) |
|------|-------------------------|
| **Product** | Two-sided marketplace: home cooks / small sellers list food; buyers discover, order, pay, and collect (self-pickup; preorder with pickup windows). |
| **Primary market** | Singapore-first; English-language app and web. |
| **Operating entity** | _[Add legal name + UEN after incorporation]_ |
| **Consumer-facing brand** | Munchly |
| **App platforms** | iOS (Expo / React Native), web (Next.js on Vercel). |
| **Revenue model** | _[Platform fee % / fixed fee / none — confirm]_ via Stripe Connect destination charges or equivalent. |

---

## 2. Money flow (for policy alignment)

| Step | System | Notes |
|------|--------|--------|
| Checkout | Stripe Checkout / Payment Element (web + app per implementation) | Card, Apple Pay, Google Pay as enabled in Stripe. |
| Seller payouts | Stripe Connect (Express accounts per Stripe interactive platform guide) | Platform may take application fee; liability model per Stripe dashboard configuration. |
| Alternative / local rails | PayNow / Paylah | _[If live: describe who confirms payment, settlement, and dispute handling. If not live: “Not offered in production yet.”]_ |

---

## 3. Refund, cancellation, and preorder (defaults to document in Refund Policy)

| Topic | Intended rule (lawyer to validate) |
|-------|--------------------------------------|
| **Fulfillment** | Self-pickup only (no platform-managed delivery). |
| **Preorder** | Buyer selects seller-offered pickup date/time before payment; seller sees confirmation in dashboard. |
| **Cancellations** | _[e.g. buyer may cancel until X hours before pickup; seller may cancel with notice — define]_ |
| **Refunds** | _[e.g. seller-initiated vs platform mediation vs Stripe chargeback path — define]_ |
| **No-show pickup** | _[Define]_ |

---

## 4. Data inventory (high level)

| Category | Examples | Purpose |
|----------|----------|---------|
| **Account** | Email, OAuth subject (Google / Apple), display name, username, avatar | Auth, profile, trust & safety. |
| **Commerce** | Orders, cart, listings, store metadata, transaction IDs, reviews (post-purchase) | Marketplace operation, disputes, analytics. |
| **Location** | Coarse/fine location when user enables maps / directions / “near me” | Discovery, routing, store pins. |
| **Media** | Listing photos, store banner, camera uploads | Listings and discovery. |
| **Diagnostics** | Sentry (errors, performance) | Reliability. |
| **Push** | Expo push tokens | Notifications (order updates, marketing only if consented). |

Retention: _[Define per category or “see Privacy Policy after counsel”]_.

---

## 5. Subprocessors (technical)

Documented for Privacy Policy / subprocessors page. Confirm actual vendors in use:

| Vendor | Role |
|--------|------|
| **Supabase** | Database, auth, storage, Edge Functions |
| **Stripe** | Payments, Connect, webhooks |
| **Google** | OAuth sign-in, Maps / Places / Directions APIs |
| **Apple** | OAuth sign-in, Apple Pay (via Stripe) |
| **Sentry** | Error / performance monitoring |
| **Vercel** | Web app hosting |
| **Railway** | Stripe Connect backend / API hosting (if applicable) |
| **Expo / EAS** | Builds, updates, push (if applicable) |

Cross-border transfers: _[Supabase region + whether PDPA transfer obligations apply — counsel]_.

---

## 6. Seller eligibility (intended)

- Sellers are independent third parties; Munchly does not prepare food.
- Sellers represent compliance with **Singapore** food / home-based business rules where applicable; Munchly does not warrant licensing status.
- Listings must be accurate (allergens, ingredients, pickup instructions — _expand with product team_).

---

## 7. Open items before “legal final”

- [ ] Final entity name, UEN, registered address, contact email for DPO / privacy inquiries.
- [ ] Final production URLs for web (`EXPO_PUBLIC_SITE_URL` / App Store privacy URL). Draft policy pages ship with the Next.js app under `/legal` (see repo `web/src/app/(public)/legal/`).
- [ ] Confirm PayNow / Paylah in production or remove from policies.
- [ ] Minimum age (e.g. 18+) and enforcement in signup.
- [ ] Marketing email consent flow (PDPA) if promotional emails are sent.

---

_This factsheet is not legal advice. It supports counsel engagement only._
