# Stripe & Apple alignment — Munchly

**Purpose:** Keep public policies, App Store disclosures, and Stripe’s requirements consistent with the real product. Update when you change payments, data collection, or hosting.

**Not legal advice.**

---

## 1. Stripe (Connect marketplace)

### What Stripe typically expects you to publish

- **Terms of Service** (or equivalent) describing the marketplace and user obligations.
- **Privacy Policy** describing data use, including data passed to Stripe.
- **Refund / return policy** URL or clear in-product disclosure (especially for disputes and chargebacks).
- Accurate **business description** and **customer support contact** in the Stripe Dashboard.

### Connect-specific items to align with counsel + engineering

| Topic | Engineering source of truth | Policy must reflect |
|-------|----------------------------|---------------------|
| Account type | Stripe Connect **Express** (per platform guide) | Seller onboarding, Stripe’s role, your role as platform. |
| Charge flow | Destination charges (or your actual model) | Who debits the buyer, when the seller is paid, application fees. |
| Refunds | Who initiates in Dashboard / API | Buyer-facing refund rules and timelines. |
| Chargebacks | Stripe dispute flow | How sellers are notified; reserve / debit of payouts if applicable. |
| Payout timing | Stripe Express payout schedule | Seller Terms copy. |

### URLs to configure in Stripe Dashboard (when live)

- Public **Terms** and **Privacy** URLs (same as web `/legal/terms`, `/legal/privacy`).
- **Refund policy** URL (`/legal/refunds`) if Stripe requests it.

### PayNow / Paylah (if used)

If payments are **not** solely through Stripe, document the **actual** flow (manual confirmation, proof of payment, reconciliation). Stripe’s published policies may not cover PayNow; your **Refund Policy** and **ToS** must describe non-Stripe rails to avoid contradictions.

---

## 2. Apple App Store

### Privacy Policy URL

- App Store Connect requires a **publicly accessible Privacy Policy URL**.
- Use your production domain, e.g. `https://<your-domain>/legal/privacy` (this repo serves that path from the Next.js app under `web/src/app/(public)/legal/privacy/`).

### App Privacy (nutrition labels)

The questionnaire must match **actual** data collection. Cross-check against [FACTSHEET.md](./FACTSHEET.md) and the published **Privacy Policy**. Common categories for Munchly:

| Data type | Example use | Linked to user? |
|-----------|-------------|-----------------|
| Contact info | Email, name | Yes |
| Financial info | Payment info (often “No” if only Stripe handles card data in-app) | Per implementation |
| Location | Maps, directions, nearby stores | Yes |
| User content | Listings, photos, reviews | Yes |
| Identifiers | User ID, device ID | Yes |
| Diagnostics | Sentry | Often yes / per SDK config |

**Rule:** If the SDK *could* collect it, disclose unless you have configured it out and Apple’s definitions allow “not collected”.

### Sign in with Apple

If you offer third-party sign-in (Google), Apple may require **Sign in with Apple** under their guidelines. Ensure **Privacy Policy** mentions Apple OAuth data received.

---

## 3. Change control

When you ship a feature that touches **payments**, **location**, **health** (unlikely), **contacts**, or **new analytics**:

1. Update [FACTSHEET.md](./FACTSHEET.md).
2. Ask counsel to update **Privacy Policy** / **ToS** if needed.
3. Update **App Privacy** in App Store Connect before or with the release.
4. Update **Stripe** business settings if customer-facing URLs or description change.

---

_Internal document for Munchly._
