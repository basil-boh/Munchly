import type { Metadata } from "next";
import { LastUpdated } from "@/components/legal/last-updated";
import { LEGAL_LAST_UPDATED_ISO } from "@/lib/legal-meta";

export const metadata: Metadata = {
  title: "Seller terms — Munchly",
  description: "Merchant terms for Munchly sellers and Stripe Connect.",
};

export default function SellerTermsPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Seller / merchant terms</h1>
        <LastUpdated isoDate={LEGAL_LAST_UPDATED_ISO} />
      </header>

      <p className="text-muted-foreground">
        These terms apply to users who create listings, receive orders, or receive payouts through
        Munchly (&quot;Sellers&quot;). They are additional to the general Terms of Service and apply
        alongside the Stripe Connect agreement you accept during onboarding.
      </p>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">1. Independent seller</h2>
        <p className="text-muted-foreground">
          You act as an independent seller. Nothing in these terms creates an employment,
          partnership, or agency relationship with Munchly.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">2. Stripe Connect</h2>
        <p className="text-muted-foreground">
          Payouts and payment processing may be provided through Stripe Connect (including Express
          accounts). You must complete Stripe onboarding accurately, keep payout details current,
          and comply with Stripe&apos;s terms and acceptable use policies. Munchly may withhold or
          offset payouts where required to cover chargebacks, refunds, or platform fees described
          in your seller settings or dashboard.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">3. Listings and food safety</h2>
        <p className="text-muted-foreground">
          You are responsible for the accuracy of listings (including ingredients, allergens,
          pricing, availability, and pickup instructions). You represent that you will comply with
          applicable Singapore laws and licences for home-based or small-scale food sale where
          they apply to your operations.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">4. Preorders and pickup</h2>
        <p className="text-muted-foreground">
          Where you offer preorders, you must honour the pickup windows you publish or promptly
          communicate changes to buyers through the channels Munchly provides.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">5. Taxes</h2>
        <p className="text-muted-foreground">
          You are responsible for determining and remitting applicable taxes (including GST where
          relevant) on your sales. Munchly does not provide tax advice.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">6. Suspension and delisting</h2>
        <p className="text-muted-foreground">
          Munchly may remove listings or suspend seller accounts that create safety, legal, or
          reputational risk, or that violate platform policies after appropriate notice where
          required by law.
        </p>
      </section>
    </div>
  );
}
