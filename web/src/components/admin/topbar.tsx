"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LogOut, ExternalLink } from "lucide-react";

type AdminTopbarProps = {
  displayName: string | null;
  email: string | undefined;
  avatarUrl: string | null;
};

export function AdminTopbar({ displayName, email, avatarUrl }: AdminTopbarProps) {
  const router = useRouter();

  async function handleSignOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const initials = (displayName || email || "A")
    .split(" ")
    .map((w) => w[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-border bg-card px-6">
      <div className="flex items-center gap-3">
        <span className="rounded bg-foreground px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-card">
          Admin
        </span>
        <h2 className="text-sm font-medium text-muted">Platform operations</h2>
      </div>

      <div className="flex items-center gap-4">
        <a
          href="/dashboard"
          className="text-sm text-muted hover:text-foreground transition-colors flex items-center gap-1"
        >
          Seller dashboard
          <ExternalLink className="h-3 w-3" />
        </a>

        <DropdownMenu>
          <DropdownMenuTrigger className="flex items-center gap-2 rounded-lg p-1.5 hover:bg-surface transition-colors cursor-pointer">
            <Avatar className="h-8 w-8">
              {avatarUrl && <AvatarImage src={avatarUrl} alt={displayName || ""} />}
              <AvatarFallback className="text-xs">{initials}</AvatarFallback>
            </Avatar>
            <span className="text-sm font-medium max-w-[120px] truncate hidden sm:block">
              {displayName || email}
            </span>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuLabel>
              <div className="text-sm font-medium">{displayName || "Admin"}</div>
              {email && (
                <div className="text-xs text-muted font-normal truncate">
                  {email}
                </div>
              )}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleSignOut} className="cursor-pointer">
              <LogOut className="mr-2 h-4 w-4" />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
