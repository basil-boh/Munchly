# Brief for Singapore counsel — Munchly launch

Use this checklist when engaging a lawyer to draft or review **Terms of Service**, **Privacy Policy (PDPA)**, **Seller / Merchant Terms**, and related policies.

**Not legal advice.** Tick items with your counsel as you complete them.

---

## 1. What to send the firm

- [ ] [FACTSHEET.md](./FACTSHEET.md) (completed with entity UEN, revenue model, refund rules)
- [ ] [STRIPE_APPLE_ALIGNMENT.md](./STRIPE_APPLE_ALIGNMENT.md)
- [ ] Current **Stripe Connect** configuration (Express vs Custom, destination charges, fee schedule screenshot)
- [ ] Link to **published** draft policies on your web domain (`/legal/*`) for redline review
- [ ] Sample **seller onboarding** screens (Stripe Connect onboarding + your tick-boxes)
- [ ] **App Privacy** answers you intend to submit in App Store Connect (must match Privacy Policy)

---

## 2. Scope of work to request

1. **Terms of Service** — buyers and general users: marketplace disclaimer, acceptable use, accounts, IP, limitation of liability and indemnities (enforceability under Singapore law), governing law and dispute resolution, changes to terms.
2. **Privacy Policy** — PDPA: collection, use, disclosure, retention, overseas transfers, rights (access, correction, withdrawal of consent), complaint channel, cookies / similar technologies for web.
3. **Seller / Merchant Terms** — payout rules, representations (food safety, licensing, allergens, accurate listings), chargebacks, suspension, delisting, tax/GST responsibilities, grant of licence for listing content.
4. **Refund & cancellation policy** — aligned with actual preorder / pickup / Stripe behaviour.
5. **Community / content policy** — listings, photos, reviews (verified purchase only), moderation.
6. **Review** of in-app copy: checkout “agree to Terms and Privacy”, marketing consent (if any), seller tick-boxes.

---

## 3. Regulatory flags to discuss

- **NEA / SFA / home-based small business scheme** — whether Munchly’s role creates obligations as intermediary; how disclaimers and seller warranties should be framed.
- **Consumer protection / unfair contract terms** — caps and exclusions in B2C ToS.
- **PDPA** — consent basis for marketing vs transactional messages; DPIA if high-risk processing.

---

## 4. Deliverables you should get back

- [ ] Final **ToS**, **Privacy Policy**, **Seller Terms**, **Refund Policy**, **Community Policy** (Word/PDF + HTML or markdown for your site)
- [ ] **Cookie notice** text if web uses non-essential cookies
- [ ] Optional: **short FAQ** for Support on refunds and data deletion

---

## 5. After counsel sign-off

- [ ] Replace **draft** notices on `/legal/*` pages with production wording
- [ ] Set `EXPO_PUBLIC_SITE_URL` to production web origin for native deep links to policies
- [ ] App Store Connect: Privacy Policy URL + accuracy of App Privacy labels
- [ ] Stripe Dashboard: business URL, refund policy URL if required by Stripe
- [ ] Version and date each policy; consider storing **acceptance timestamps** for material ToS changes (counsel to advise)

---

_Internal document for Munchly. Not legal advice._
