import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AdminSidebar } from "@/components/admin/sidebar";
import { AdminTopbar } from "@/components/admin/topbar";
import { SentryUserContext } from "@/components/SentryUserContext";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, avatar_url, is_admin")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile?.is_admin) {
    redirect("/dashboard");
  }

  return (
    <div className="flex min-h-screen">
      <SentryUserContext userId={user.id} />
      <AdminSidebar />
      <div className="flex-1 ml-60">
        <AdminTopbar
          displayName={profile?.display_name as string | null}
          email={user.email}
          avatarUrl={profile?.avatar_url as string | null}
        />
        <main className="p-6">{children}</main>
      </div>
    </div>
  );
}
