import type { Metadata } from "next";
import { LastUpdated } from "@/components/legal/last-updated";
import { LEGAL_LAST_UPDATED_ISO } from "@/lib/legal-meta";

export const metadata: Metadata = {
  title: "Cookies — Munchly",
  description: "Draft cookies and similar technologies notice for Munchly web.",
};

export default function CookiesPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Cookies & similar technologies</h1>
        <LastUpdated isoDate={LEGAL_LAST_UPDATED_ISO} />
      </header>

      <p className="text-muted-foreground">
        This page describes how Munchly&apos;s website may use cookies and similar technologies.
        Update it when you add analytics or advertising pixels that require consent under the PDPA
        or ePrivacy-style expectations for your audience.
      </p>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">1. Essential cookies</h2>
        <p className="text-muted-foreground">
          Some cookies are required to operate the site (for example, session and security cookies).
          These are typically exempt from marketing consent requirements but should still be
          described in the final version.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">2. Analytics and performance</h2>
        <p className="text-muted-foreground">
          If you enable optional analytics on the marketing site, describe the vendor, what is
          collected, and how users can opt out or withdraw consent.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">3. Managing cookies</h2>
        <p className="text-muted-foreground">
          Users can control cookies through browser settings. Munchly may provide a preference
          centre if non-essential cookies are used at scale.
        </p>
      </section>
    </div>
  );
}
