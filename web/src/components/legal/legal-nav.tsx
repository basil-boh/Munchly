"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { legalPaths } from "@/lib/legal-paths";

const links: { href: string; label: string }[] = [
  { href: legalPaths.index, label: "Overview" },
  { href: legalPaths.terms, label: "Terms of Service" },
  { href: legalPaths.privacy, label: "Privacy Policy" },
  { href: legalPaths.sellerTerms, label: "Seller terms" },
  { href: legalPaths.refunds, label: "Refunds & cancellations" },
  { href: legalPaths.community, label: "Community & content" },
  { href: legalPaths.cookies, label: "Cookies" },
  { href: legalPaths.subprocessors, label: "Subprocessors" },
];

export function LegalNav() {
  const pathname = usePathname() ?? "";
  return (
    <nav aria-label="Legal documents" className="mt-6">
      <ul className="flex flex-wrap gap-2">
        {links.map(({ href, label }) => {
          const active = href === pathname;
          return (
            <li key={href}>
              <Link
                href={href}
                className={`inline-flex rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "border-stone-300 bg-white text-stone-800 shadow-sm hover:border-orange-300 hover:bg-orange-50/90 hover:text-stone-900"
                }`}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
