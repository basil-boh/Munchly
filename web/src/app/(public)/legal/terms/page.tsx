import type { Metadata } from "next";
import { LastUpdated } from "@/components/legal/last-updated";
import { LEGAL_LAST_UPDATED_ISO } from "@/lib/legal-meta";

export const metadata: Metadata = {
  title: "Terms of Service — Munchly",
  description: "Terms of service for the Munchly marketplace.",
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
          Munchly provides software and a marketplace that helps buyers discover and order from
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
          To the maximum extent permitted by Singapore law, Munchly is not liable for any indirect,
          incidental, special, or consequential loss, or for any loss of profits, data, or goodwill,
          arising out of or relating to your use of the service. To the maximum extent permitted by
          law, Munchly&apos;s total aggregate liability arising out of or relating to these terms or
          the service shall not exceed the greater of (a) the total platform fees Munchly earned on
          your transactions in the twelve (12) months before the event giving rise to the claim, or
          (b) SGD 100.
        </p>
        <p className="text-muted-foreground">
          Nothing in these terms limits or excludes liability that cannot be limited or excluded
          under Singapore law, including liability for death or personal injury caused by
          negligence, or for fraud.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">9. Governing law and disputes</h2>
        <p className="text-muted-foreground">
          These terms, and any dispute arising out of or relating to them or the service, are
          governed by the laws of the Republic of Singapore, without regard to its conflict-of-laws
          principles. You and Munchly submit to the exclusive jurisdiction of the courts of
          Singapore.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">10. Changes</h2>
        <p className="text-muted-foreground">
          Munchly may update these terms from time to time. For material changes, we will give
          reasonable notice before they take effect — for example, an in-app notice or an email to
          the address on your account. Continued use of the service after the effective date
          constitutes acceptance of the updated terms.
        </p>
      </section>
    </div>
  );
}
