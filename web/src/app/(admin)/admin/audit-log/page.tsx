"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

type AuditRow = {
  id: string;
  actor_id: string;
  action: string;
  target_type: string | null;
  target_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
  actor?: { display_name: string | null } | null;
};

export default function AdminAuditLogPage() {
  const [rows, setRows] = useState<AuditRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const supabase = createClient();
      const { data } = await supabase
        .from("admin_audit_log")
        .select("*, actor:profiles!admin_audit_log_actor_id_fkey(display_name)")
        .order("created_at", { ascending: false })
        .limit(200);
      setRows((data as AuditRow[]) || []);
      setLoading(false);
    }
    load();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Audit log</h1>
        <p className="text-sm text-muted mt-1">
          Every refund, suspension, listing removal, and report resolution.
          Append-only.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent admin actions</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted py-6 text-center">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted py-6 text-center">
              No admin actions yet.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {rows.map((r) => (
                <li key={r.id} className="py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center gap-2 text-sm">
                    <Badge variant="secondary">{r.action}</Badge>
                    {r.target_type && (
                      <span className="text-muted text-xs">
                        {r.target_type}
                        {r.target_id && (
                          <>
                            ·{" "}
                            <span className="font-mono">
                              {r.target_id.slice(0, 8)}…
                            </span>
                          </>
                        )}
                      </span>
                    )}
                    <span className="text-muted text-xs ml-auto">
                      {new Date(r.created_at).toLocaleString("en-SG")}
                    </span>
                  </div>
                  <div className="text-xs text-muted mt-1">
                    by {r.actor?.display_name || r.actor_id.slice(0, 8) + "…"}
                  </div>
                  {Object.keys(r.details || {}).length > 0 && (
                    <pre className="text-xs bg-surface rounded p-2 mt-2 overflow-x-auto">
                      {JSON.stringify(r.details, null, 2)}
                    </pre>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
