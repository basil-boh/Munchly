import type { Metadata } from "next";
import { LastUpdated } from "@/components/legal/last-updated";
import { LEGAL_LAST_UPDATED_ISO } from "@/lib/legal-meta";

export const metadata: Metadata = {
  title: "Terms of Service — Munchly",
  description: "Draft terms of service for the Munchly marketplace.",
};

export default function TermsPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Terms of Service</h1>
        <LastUpdated isoDate={LEGAL_LAST_UPDATED_ISO} />
      </header>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">1. Who we are</h2>
        <p className="text-muted-foreground">
          Munchly provides software and a marketplace that helps buyers discover orders from
          independent sellers (&quot;Sellers&quot;) who offer home-prepared food for pickup.
          Munchly does not prepare food and is not a party to the sale of food between you and a
          Seller except as needed to operate payments and the platform.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">2. The marketplace model</h2>
        <p className="text-muted-foreground">
          When you place an order, you contract with the Seller for the goods described in the
          listing. Munchly facilitates discovery, checkout, messaging features where available, and
          may route payments through third-party payment providers (such as Stripe). Sellers are
          independent businesses or individuals and are responsible for their listings, food safety
          communications, allergens, and compliance with applicable Singapore laws.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">3. Accounts and eligibility</h2>
        <p className="text-muted-foreground">
          You must provide accurate registration information. You may not misuse the service,
          interfere with other users, attempt to access non-public systems, or use Munchly for
          unlawful goods or services. Munchly may suspend or terminate accounts that violate these
          terms or create risk for users or the platform.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">4. Payments</h2>
        <p className="text-muted-foreground">
          Payments are processed by regulated payment partners (for example, Stripe). You agree
          to their terms where presented at checkout. Additional local payment methods may be
          offered; where they are, the checkout flow will describe how payment is confirmed.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">5. Pickup and preorders</h2>
        <p className="text-muted-foreground">
          Unless a listing states otherwise, fulfilment is by self-pickup at arrangements shown
          in the order or listing. Preorders require you to select an offered pickup window where
          the product flow provides one.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">6. Reviews and content</h2>
        <p className="text-muted-foreground">
          Reviews may only be available after a verified purchase. You grant Munchly a licence to
          host and display content you submit (such as reviews and profile information) as needed
          to operate the service. See the Community &amp; content policy for unacceptable content.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">7. Disclaimers</h2>
        <p className="text-muted-foreground">
          The service is provided on an &quot;as is&quot; basis to the maximum extent permitted by
          law. Munchly does not warrant uninterrupted or error-free operation. Food-related risks
          are inherent in purchasing from independent Sellers; you are responsible for checking
          allergens and suitability before consumption.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">8. Limitation of liability</h2>
        <p className="text-muted-foreground">
          To the extent permitted by Singapore law, Munchly&apos;s aggregate liability arising out
          of these terms or the service shall be limited as set out in counsel-approved terms.
          Some jurisdictions do not allow certain limitations; those limits apply only to the extent
          permitted.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">9. Governing law and disputes</h2>
        <p className="text-muted-foreground">
          Draft placeholder: governing law and dispute resolution for Singapore-based users shall
          be specified by counsel (for example, courts of the Republic of Singapore or arbitration
          rules).
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">10. Changes</h2>
        <p className="text-muted-foreground">
          Munchly may update these terms. Material changes should be communicated as counsel advises
          (for example, in-app notice or email). Continued use after the effective date may
          constitute acceptance.
        </p>
      </section>
    </div>
  );
}
