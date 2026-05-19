import type { Metadata } from "next";
import { LastUpdated } from "@/components/legal/last-updated";
import { LEGAL_LAST_UPDATED_ISO } from "@/lib/legal-meta";

export const metadata: Metadata = {
  title: "Cookies — Munchly",
  description: "How the Munchly website uses cookies and similar technologies.",
};

export default function CookiesPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Cookies & similar technologies</h1>
        <LastUpdated isoDate={LEGAL_LAST_UPDATED_ISO} />
      </header>

      <p className="text-muted-foreground">
        This page describes how the Munchly website uses cookies and similar technologies. If we
        introduce analytics or advertising technologies that require consent, we will update this
        page and ask for consent as required.
      </p>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">1. Essential cookies</h2>
        <p className="text-muted-foreground">
          Some cookies are required for the site to function — for example, session and security
          cookies that keep you signed in and protect against fraud. These are not used for
          marketing and cannot be switched off through the site.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">2. Analytics and performance</h2>
        <p className="text-muted-foreground">
          If Munchly introduces optional analytics on the website, this page will be updated to name
          the provider, describe what is collected, and explain how to opt out or withdraw consent.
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
