import type { Metadata } from "next";
import { LastUpdated } from "@/components/legal/last-updated";
import { LEGAL_LAST_UPDATED_ISO } from "@/lib/legal-meta";

export const metadata: Metadata = {
  title: "Subprocessors — Munchly",
  description: "Infrastructure and service providers used by Munchly.",
};

const rows: { name: string; purpose: string }[] = [
  { name: "Supabase", purpose: "Database, authentication, storage, Edge Functions" },
  { name: "Stripe", purpose: "Payments and Connect payouts" },
  { name: "Google", purpose: "Sign-in, Maps, Places, Directions (as enabled)" },
  { name: "Apple", purpose: "Sign-in; Apple Pay via Stripe where enabled" },
  { name: "Sentry", purpose: "Error and performance monitoring" },
  { name: "Vercel", purpose: "Web application hosting" },
  { name: "Railway", purpose: "Backend API hosting (if used for Stripe server)" },
  { name: "Expo / EAS", purpose: "Mobile builds and over-the-air updates (if used)" },
];

export default function SubprocessorsPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Subprocessors</h1>
        <LastUpdated isoDate={LEGAL_LAST_UPDATED_ISO} />
      </header>

      <p className="text-muted-foreground">
        Munchly uses third-party services to operate the platform. This list is a technical draft
        for transparency and should be reconciled with your Privacy Policy and vendor DPAs after
        legal review.
      </p>

      <div className="overflow-x-auto rounded-lg border border-border">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-border bg-muted/50">
            <tr>
              <th className="px-4 py-3 font-semibold">Provider</th>
              <th className="px-4 py-3 font-semibold">Role</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name} className="border-b border-border last:border-0">
                <td className="px-4 py-3 font-medium">{row.name}</td>
                <td className="px-4 py-3 text-muted-foreground">{row.purpose}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
