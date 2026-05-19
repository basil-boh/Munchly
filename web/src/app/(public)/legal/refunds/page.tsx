import type { Metadata } from "next";
import { LastUpdated } from "@/components/legal/last-updated";
import { LEGAL_LAST_UPDATED_ISO } from "@/lib/legal-meta";

export const metadata: Metadata = {
  title: "Refunds & cancellations — Munchly",
  description: "Refund and cancellation policy for Munchly orders.",
};

export default function RefundsPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Refunds & cancellations</h1>
        <LastUpdated isoDate={LEGAL_LAST_UPDATED_ISO} />
      </header>

      <p className="text-muted-foreground">
        This policy explains how cancellations and refunds work for orders placed through Munchly,
        and reflects how the Munchly app actually processes them. Refunds are returned to the
        original payment method through our payment provider, Stripe.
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
          A buyer may cancel an order for a full, automatic refund at any time before the Seller has
          started preparing it — that is, while the order is still marked &quot;pending&quot; or
          &quot;confirmed&quot;. Once the Seller has begun preparing the order, it can no longer be
          cancelled directly; the buyer may instead submit a refund request (see section 3).
        </p>
        <p className="text-muted-foreground">
          A Seller may cancel an order at any time before the buyer collects it. When a Seller
          cancels, the buyer is automatically refunded in full.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">3. Refund requests</h2>
        <p className="text-muted-foreground">
          When an order can no longer be cancelled directly — for example, the Seller has already
          started preparing it, or the pickup window has passed — the buyer may submit a refund
          request through the app, with a reason. Munchly reviews each request and either approves a
          full refund or declines it, taking into account whether the order was prepared, collected,
          or affected by a quality or safety issue.
        </p>
        <p className="text-muted-foreground">
          Munchly will not unreasonably withhold a refund where an order was not made available for
          collection. Refund requests are usually reviewed within a few business days.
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
