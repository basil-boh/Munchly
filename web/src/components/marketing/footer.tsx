import Link from "next/link";
import { Flame } from "lucide-react";
import { legalPaths } from "@/lib/legal-paths";

function InstagramIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17.5" cy="6.5" r="0.8" fill="currentColor" />
    </svg>
  );
}

function TikTokIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden
    >
      <path d="M19.3 7.7a6.4 6.4 0 0 1-3.7-1.2v8.4a5.6 5.6 0 1 1-4.9-5.6v2.7a2.9 2.9 0 1 0 2.1 2.8V2h2.7a3.8 3.8 0 0 0 3.8 3.3Z" />
    </svg>
  );
}

export function MarketingFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="bg-stone-50/40">
      <div className="mx-auto max-w-7xl px-6 py-16">
        <div className="grid gap-12 md:grid-cols-4">
          <div className="md:col-span-2">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-lg outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Munchly — home"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-amber-400 via-orange-500 to-red-600">
                <Flame className="h-4 w-4 text-white" strokeWidth={2.5} />
              </div>
              <span className="text-lg font-bold tracking-tight text-stone-800">
                Munchly
              </span>
            </Link>
            <p className="mt-4 max-w-sm text-sm leading-relaxed text-stone-600">
              Singapore&apos;s marketplace for home-cooked food. Taste your neighbourhood,
              one plate at a time.
            </p>
            <div className="mt-6 flex items-center gap-3">
              <a
                href="#"
                aria-label="Instagram"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white text-stone-600 shadow-sm transition-colors hover:bg-orange-50 hover:text-primary"
              >
                <InstagramIcon className="h-4 w-4" />
              </a>
              <a
                href="#"
                aria-label="TikTok"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white text-stone-600 shadow-sm transition-colors hover:bg-orange-50 hover:text-primary"
              >
                <TikTokIcon className="h-4 w-4" />
              </a>
            </div>
          </div>

          <div>
            <h4 className="text-sm font-semibold tracking-wide text-stone-700 uppercase">
              For customers
            </h4>
            <ul className="mt-4 space-y-3 text-sm text-stone-600">
              <li>
                <Link href="/marketplace" className="hover:text-primary">
                  Browse marketplace
                </Link>
              </li>
              <li>
                <Link href="/marketplace/map" className="hover:text-primary">
                  Map view
                </Link>
              </li>
              <li>
                <Link href="/marketplace/my-orders" className="hover:text-primary">
                  My orders
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h4 className="text-sm font-semibold tracking-wide text-stone-700 uppercase">
              For sellers
            </h4>
            <ul className="mt-4 space-y-3 text-sm text-stone-600">
              <li>
                <Link href="/signup" className="hover:text-primary">
                  Start selling
                </Link>
              </li>
              <li>
                <Link href="/login" className="hover:text-primary">
                  Seller sign-in
                </Link>
              </li>
              <li>
                <Link href="#for-sellers" className="hover:text-primary">
                  Seller benefits
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-14 flex flex-col-reverse gap-4 pt-8 md:flex-row md:items-center md:justify-between">
          <p className="text-xs text-stone-500">
            © {year} Munchly. Made with love in Singapore.
          </p>
          <div className="flex items-center gap-6 text-xs text-stone-500">
            <Link href={legalPaths.privacy} className="hover:text-primary">
              Privacy
            </Link>
            <Link href={legalPaths.terms} className="hover:text-primary">
              Terms
            </Link>
            <Link href={legalPaths.index} className="hover:text-primary">
              All policies
            </Link>
            <a href="#" className="hover:text-primary">
              Contact
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}
