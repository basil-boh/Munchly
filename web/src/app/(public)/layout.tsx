import Link from "next/link";
import { Flame, MapPin } from "lucide-react";
import { CartNavIcon } from "@/components/marketplace/cart-nav-icon";
import { CartProvider } from "@/contexts/cart-context";
import { legalPaths } from "@/lib/legal-paths";

export default function PublicLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <CartProvider>
      <div className="min-h-screen flex flex-col">
        {/* Public navbar */}
        <header className="sticky top-0 z-30 border-b border-border bg-card">
          <div className="max-w-6xl mx-auto flex h-16 items-center justify-between px-6">
            <Link
              href="/"
              className="flex items-center gap-2 rounded-lg outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Munchly — home"
            >
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary">
                <Flame className="h-4 w-4 text-white" />
              </div>
              <span className="text-lg font-bold text-foreground">
                Munchly
              </span>
            </Link>
            <nav className="flex items-center gap-4">
              <Link
                href="/marketplace"
                className="text-sm text-muted hover:text-foreground transition-colors"
              >
                Browse
              </Link>
              <Link
                href="/marketplace/map"
                className="text-sm text-muted hover:text-foreground transition-colors flex items-center gap-1"
              >
                <MapPin className="h-3.5 w-3.5" />
                Map
              </Link>
              <Link
                href="/marketplace/my-orders"
                className="text-sm text-muted hover:text-foreground transition-colors"
              >
                My Orders
              </Link>
              <CartNavIcon />
              <Link
                href="/login"
                className="text-sm font-medium text-primary hover:text-primary/80 transition-colors"
              >
                Dashboard
              </Link>
            </nav>
          </div>
        </header>

        <main className="flex-1">{children}</main>

        {/* Footer */}
        <footer className="border-t border-border bg-card py-8">
          <div className="max-w-6xl mx-auto px-6 text-center">
            <Link
              href="/"
              className="inline-flex items-center justify-center gap-2 mb-3 rounded-lg outline-none ring-offset-background focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Munchly — home"
            >
              <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary">
                <Flame className="h-3.5 w-3.5 text-white" />
              </div>
              <span className="font-bold text-foreground">Munchly</span>
            </Link>
            <p className="text-sm text-muted">
              Discover home-cooked food from your neighbours
            </p>
            <nav
              aria-label="Legal"
              className="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-muted"
            >
              <Link href={legalPaths.privacy} className="hover:text-foreground transition-colors">
                Privacy
              </Link>
              <Link href={legalPaths.terms} className="hover:text-foreground transition-colors">
                Terms
              </Link>
              <Link href={legalPaths.index} className="hover:text-foreground transition-colors">
                All policies
              </Link>
            </nav>
          </div>
        </footer>
      </div>
    </CartProvider>
  );
}
