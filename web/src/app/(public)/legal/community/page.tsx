import type { Metadata } from "next";
import { LastUpdated } from "@/components/legal/last-updated";
import { LEGAL_LAST_UPDATED_ISO } from "@/lib/legal-meta";

export const metadata: Metadata = {
  title: "Community & content — Munchly",
  description: "Community and user-generated content policy for Munchly.",
};

export default function CommunityPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold tracking-tight">Community & content</h1>
        <LastUpdated isoDate={LEGAL_LAST_UPDATED_ISO} />
      </header>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">1. Your content</h2>
        <p className="text-muted-foreground">
          You retain rights to content you submit. You grant Munchly a worldwide, non-exclusive
          licence to host, reproduce, modify for formatting, display, and distribute your content as
          needed to operate, promote, and improve the service.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">2. Prohibited content</h2>
        <p className="text-muted-foreground">
          You may not post unlawful, infringing, deceptive, hateful, harassing, or sexually
          explicit content unrelated to legitimate listings. You may not upload malware or attempt
          to scrape or overload systems.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">3. Reviews</h2>
        <p className="text-muted-foreground">
          Reviews should be honest and based on your experience. Munchly may remove reviews that are
          abusive, fraudulent, off-topic, or contain personal data about third parties.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold">4. Moderation</h2>
        <p className="text-muted-foreground">
          Munchly may remove content or restrict accounts to protect users and comply with the law.
          Where appropriate, we will tell you the reason, and you may contact us at
          support@munchly.sg to ask us to review the decision.
        </p>
      </section>
    </div>
  );
}
