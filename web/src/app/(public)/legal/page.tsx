import type { Metadata } from "next";
import Link from "next/link";
import { legalPaths } from "@/lib/legal-paths";

export const metadata: Metadata = {
  title: "Legal centre — Munchly",
  description: "Index of Munchly legal and policy documents.",
};

export default function LegalIndexPage() {
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Legal centre</h1>
        <p className="mt-2 text-muted-foreground">
          Munchly connects buyers with independent home cooks in Singapore. The policies below
          explain how the service works and how we handle your personal data.
        </p>
      </header>
      <ul className="list-none space-y-3 border-t border-border pt-6">
        <li>
          <Link href={legalPaths.terms} className="font-medium text-primary hover:underline">
            Terms of Service
          </Link>
          <p className="text-muted-foreground">Rules for using Munchly as a buyer or visitor.</p>
        </li>
        <li>
          <Link href={legalPaths.privacy} className="font-medium text-primary hover:underline">
            Privacy Policy
          </Link>
          <p className="text-muted-foreground">How we collect, use, and protect your personal data (PDPA-aligned).</p>
        </li>
        <li>
          <Link href={legalPaths.sellerTerms} className="font-medium text-primary hover:underline">
            Seller / merchant terms
          </Link>
          <p className="text-muted-foreground">Additional terms for sellers, payouts, and Stripe Connect.</p>
        </li>
        <li>
          <Link href={legalPaths.refunds} className="font-medium text-primary hover:underline">
            Refunds & cancellations
          </Link>
          <p className="text-muted-foreground">Cancellations, refunds, and payment disputes.</p>
        </li>
        <li>
          <Link href={legalPaths.community} className="font-medium text-primary hover:underline">
            Community & content
          </Link>
          <p className="text-muted-foreground">Rules for listings, photos, and reviews.</p>
        </li>
        <li>
          <Link href={legalPaths.cookies} className="font-medium text-primary hover:underline">
            Cookies & similar technologies
          </Link>
          <p className="text-muted-foreground">How the website uses cookies and similar technologies.</p>
        </li>
        <li>
          <Link href={legalPaths.subprocessors} className="font-medium text-primary hover:underline">
            Subprocessors
          </Link>
          <p className="text-muted-foreground">Infrastructure and payment processors we use.</p>
        </li>
      </ul>
    </div>
  );
}
