import type { Metadata } from "next";
import Link from "next/link";
import { LastUpdated } from "@/components/legal/last-updated";
import { LEGAL_LAST_UPDATED_ISO } from "@/lib/legal-meta";
import { legalPaths } from "@/lib/legal-paths";

export const metadata: Metadata = {
  title: "Privacy Policy — Munchly",
  description: "Privacy policy for Munchly (Singapore PDPA-aligned).",
};

export default function PrivacyPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Privacy Policy</h1>
        <LastUpdated isoDate={LEGAL_LAST_UPDATED_ISO} />
      </header>

      <p className="text-muted-foreground">
        This Privacy Policy explains how Munchly collects, uses, and discloses personal data in
        connection with the Munchly marketplace. It is written to align with Singapore&apos;s
        Personal Data Protection Act 2012 (PDPA).
      </p>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">1. Who holds your data</h2>
        <p className="text-muted-foreground">
          Munchly is operated as a sole proprietorship registered in Singapore (&quot;Munchly&quot;,
          &quot;we&quot;, &quot;us&quot;). For any question about this policy, or to make a request
          about your personal data, contact us at support@munchly.sg.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">2. What we collect</h2>
        <ul className="list-disc space-y-2 pl-5 text-muted-foreground">
          <li>
            <span className="font-medium text-foreground">Account and profile:</span> email,
            authentication identifiers from Google or Apple where you use those sign-in methods,
            display name, username, profile photo.
          </li>
          <li>
            <span className="font-medium text-foreground">Commerce:</span> orders, cart, listings
            you create, store information, pickup selections, transaction references, and reviews
            after eligible purchases.
          </li>
          <li>
            <span className="font-medium text-foreground">Location:</span> when you allow it,
            approximate or precise location to show maps, directions, or nearby Sellers.
          </li>
          <li>
            <span className="font-medium text-foreground">Media:</span> photos you upload for
            listings or profile.
          </li>
          <li>
            <span className="font-medium text-foreground">Diagnostics:</span> error and performance
            data (for example via Sentry) to keep the app reliable.
          </li>
          <li>
            <span className="font-medium text-foreground">Notifications:</span> device push tokens
            where you enable notifications.
          </li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">3. Purposes of use</h2>
        <p className="text-muted-foreground">
          We use personal data to provide and improve the marketplace, authenticate users, process
          orders and payments, prevent fraud and abuse, comply with law, and send service-related
          messages. Marketing messages will only be sent with appropriate consent under the PDPA.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">4. Disclosure and subprocessors</h2>
        <p className="text-muted-foreground">
          We disclose data to service providers who help us run Munchly, such as hosting, database,
          authentication, maps, analytics, and payments. A non-exhaustive list appears on our{" "}
          <Link href={legalPaths.subprocessors} className="font-medium text-primary hover:underline">
            Subprocessors
          </Link>{" "}
          page. Payment data is handled by payment partners under their agreements and PCI
          obligations.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">5. Cross-border transfers</h2>
        <p className="text-muted-foreground">
          Some providers may process data outside Singapore. Munchly will describe the safeguards
          required under the PDPA (for example, standard contractual clauses or comparable
          measures) in the final policy.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">6. Retention</h2>
        <p className="text-muted-foreground">
          We retain personal data only as long as needed for the purposes above, including legal,
          tax, and accounting obligations, dispute resolution, and safety.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">7. Your rights</h2>
        <p className="text-muted-foreground">
          Subject to the exceptions in the PDPA, you may request access to and correction of your
          personal data, and withdraw consent for certain optional uses. You may also lodge a
          complaint with the Personal Data Protection Commission of Singapore. To make a request,
          contact us at support@munchly.sg; we will respond within a reasonable time as required by
          the PDPA.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">8. Cookies (web)</h2>
        <p className="text-muted-foreground">
          See our{" "}
          <Link href={legalPaths.cookies} className="font-medium text-primary hover:underline">
            Cookies
          </Link>{" "}
          page for web technologies.
        </p>
      </section>
    </div>
  );
}
