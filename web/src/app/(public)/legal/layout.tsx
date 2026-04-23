import type { Metadata } from "next";
import { LegalDraftNotice } from "@/components/legal/draft-notice";
import { LegalNav } from "@/components/legal/legal-nav";

export const metadata: Metadata = {
  title: "Legal — Munchly",
  description: "Terms, privacy, and related policies for Munchly.",
};

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      <LegalDraftNotice />
      <LegalNav />
      <article className="mt-8 space-y-6 text-sm leading-relaxed text-foreground">
        {children}
      </article>
    </div>
  );
}
