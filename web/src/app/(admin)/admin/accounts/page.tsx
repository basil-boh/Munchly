"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

type AccountRow = {
  id: string;
  display_name: string | null;
  username: string | null;
  is_admin: boolean;
  suspended_at: string | null;
  created_at: string;
};

export default function AdminAccountsPage() {
  const [rows, setRows] = useState<AccountRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");

  useEffect(() => {
    async function load() {
      setLoading(true);
      const supabase = createClient();
      let q = supabase
        .from("profiles")
        .select("id, display_name, username, is_admin, suspended_at, created_at")
        .order("created_at", { ascending: false })
        .limit(100);
      if (query.trim()) {
        const term = `%${query.trim()}%`;
        q = q.or(`display_name.ilike.${term},username.ilike.${term}`);
      }
      const { data } = await q;
      setRows((data as AccountRow[]) || []);
      setLoading(false);
    }
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [query]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Accounts</h1>
        <p className="text-sm text-muted mt-1">
          All Munchly users. Click an account to view details and suspend.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Search</CardTitle>
        </CardHeader>
        <CardContent>
          <Input
            placeholder="Search by display name or username…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Users</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted py-6 text-center">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted py-6 text-center">
              No accounts match.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left">
                    <th className="pb-3 font-medium text-muted">Display name</th>
                    <th className="pb-3 font-medium text-muted">Username</th>
                    <th className="pb-3 font-medium text-muted">Status</th>
                    <th className="pb-3 font-medium text-muted">Created</th>
                    <th className="pb-3 font-medium text-muted text-right">

                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr
                      key={r.id}
                      className="border-b border-border last:border-0"
                    >
                      <td className="py-3 font-medium">
                        {r.display_name || (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="py-3 text-muted">
                        {r.username ? `@${r.username}` : "—"}
                      </td>
                      <td className="py-3 space-x-1">
                        {r.is_admin && (
                          <Badge variant="default">Admin</Badge>
                        )}
                        {r.suspended_at ? (
                          <Badge variant="destructive">Suspended</Badge>
                        ) : (
                          <Badge variant="success">Active</Badge>
                        )}
                      </td>
                      <td className="py-3 text-muted">
                        {new Date(r.created_at).toLocaleDateString("en-SG")}
                      </td>
                      <td className="py-3 text-right">
                        <Link href={`/admin/accounts/${r.id}`}>
                          <Button size="sm" variant="ghost">
                            View
                          </Button>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
