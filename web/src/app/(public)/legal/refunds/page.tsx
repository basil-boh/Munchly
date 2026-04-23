import type { Metadata } from "next";
import { LastUpdated } from "@/components/legal/last-updated";
import { LEGAL_LAST_UPDATED_ISO } from "@/lib/legal-meta";

export const metadata: Metadata = {
  title: "Refunds & cancellations — Munchly",
  description: "Draft refund and cancellation policy for Munchly orders.",
};

export default function RefundsPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Refunds & cancellations</h1>
        <LastUpdated isoDate={LEGAL_LAST_UPDATED_ISO} />
      </header>

      <p className="text-muted-foreground">
        This draft sets expectations for buyers and sellers. Replace timelines and procedures with
        counsel-approved language that matches your actual Stripe configuration and operational
        playbook.
      </p>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">1. General</h2>
        <p className="text-muted-foreground">
          Munchly is a marketplace. Many refund decisions involve the Seller who fulfilled the order.
          Munchly may intervene where needed for policy violations, fraud, or chargebacks handled
          under payment network rules.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">2. Cancellations before pickup</h2>
        <p className="text-muted-foreground">
          Draft placeholder: define whether buyers may cancel until X hours before the scheduled
          pickup window, how Sellers cancel, and how partial prep affects refunds.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">3. Failed pickup or no-show</h2>
        <p className="text-muted-foreground">
          Draft placeholder: define whether fees are forfeited, whether Sellers must offer a
          one-time reschedule, and how to evidence a no-show.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">4. Quality and safety issues</h2>
        <p className="text-muted-foreground">
          Buyers should contact Sellers first for order issues. Munchly may support dispute
          handling where the product flow allows. Serious safety concerns may be escalated and may
          result in account action.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">5. Chargebacks</h2>
        <p className="text-muted-foreground">
          Card issuers may allow buyers to dispute charges. Where Stripe processes the payment,
          chargebacks follow Stripe and network rules. Sellers agree to cooperate with reasonable
          evidence requests.
        </p>
      </section>
    </div>
  );
}
