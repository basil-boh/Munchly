"use client";

import { useEffect, useState, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { adminResolveReport, adminRemoveListing } from "@/lib/admin-api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

type Report = {
  id: string;
  reporter_id: string | null;
  target_type: string;
  target_id: string;
  reason: string;
  status: "open" | "actioned" | "dismissed";
  resolved_at: string | null;
  resolution_notes: string | null;
  created_at: string;
};

export default function AdminReportsPage() {
  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<"open" | "actioned" | "dismissed">("open");
  const [activeReport, setActiveReport] = useState<Report | null>(null);
  const [resolution, setResolution] = useState<"actioned" | "dismissed">(
    "actioned"
  );
  const [notes, setNotes] = useState("");
  const [removeListingId, setRemoveListingId] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const supabase = createClient();
    const { data } = await supabase
      .from("reports")
      .select("*")
      .eq("status", tab)
      .order("created_at", { ascending: false })
      .limit(100);
    setReports((data as Report[]) || []);
    setLoading(false);
  }, [tab]);

  useEffect(() => {
    load();
  }, [load]);

  function openReport(r: Report) {
    setActiveReport(r);
    setResolution("actioned");
    setNotes("");
    setRemoveListingId(r.target_type === "listing" ? r.target_id : "");
  }

  async function submitResolution() {
    if (!activeReport) return;
    setBusy(true);
    try {
      if (
        resolution === "actioned" &&
        activeReport.target_type === "listing" &&
        removeListingId
      ) {
        await adminRemoveListing({
          listingId: removeListingId,
          reason: notes || `Resolved from report ${activeReport.id}`,
        });
      }
      await adminResolveReport({
        reportId: activeReport.id,
        resolution,
        notes: notes || undefined,
      });
      setActiveReport(null);
      await load();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Reports</h1>
        <p className="text-sm text-muted mt-1">
          User-submitted reports against profiles, listings, stores, or
          messages.
        </p>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
        <TabsList>
          <TabsTrigger value="open">Open</TabsTrigger>
          <TabsTrigger value="actioned">Actioned</TabsTrigger>
          <TabsTrigger value="dismissed">Dismissed</TabsTrigger>
        </TabsList>
      </Tabs>

      <Card>
        <CardHeader>
          <CardTitle className="capitalize">{tab} reports</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted py-6 text-center">Loading…</p>
          ) : reports.length === 0 ? (
            <p className="text-sm text-muted py-6 text-center">
              No {tab} reports.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left">
                    <th className="pb-3 font-medium text-muted">Type</th>
                    <th className="pb-3 font-medium text-muted">Target</th>
                    <th className="pb-3 font-medium text-muted">Reason</th>
                    <th className="pb-3 font-medium text-muted">Created</th>
                    <th className="pb-3 font-medium text-muted text-right">
                      Action
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {reports.map((r) => (
                    <tr
                      key={r.id}
                      className="border-b border-border last:border-0"
                    >
                      <td className="py-3">
                        <Badge variant="secondary">{r.target_type}</Badge>
                      </td>
                      <td className="py-3 font-mono text-xs text-muted">
                        {r.target_id.slice(0, 8)}…
                      </td>
                      <td className="py-3 max-w-md truncate">{r.reason}</td>
                      <td className="py-3 text-muted">
                        {new Date(r.created_at).toLocaleString("en-SG")}
                      </td>
                      <td className="py-3 text-right">
                        {r.status === "open" ? (
                          <Button size="sm" onClick={() => openReport(r)}>
                            Resolve
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => openReport(r)}
                          >
                            View
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={!!activeReport}
        onOpenChange={(o) => !o && setActiveReport(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Resolve report</DialogTitle>
            <DialogDescription>
              {activeReport?.target_type} · {activeReport?.target_id}
            </DialogDescription>
          </DialogHeader>

          {activeReport && (
            <div className="space-y-4">
              <div className="rounded-md border border-border bg-surface p-3 text-sm">
                <div className="text-xs text-muted mb-1">Reported reason</div>
                <p>{activeReport.reason}</p>
              </div>

              {activeReport.status === "open" ? (
                <>
                  <div className="space-y-2">
                    <label className="text-sm font-medium">Resolution</label>
                    <div className="flex gap-2">
                      <Button
                        variant={
                          resolution === "actioned" ? "default" : "outline"
                        }
                        size="sm"
                        onClick={() => setResolution("actioned")}
                      >
                        Action
                      </Button>
                      <Button
                        variant={
                          resolution === "dismissed" ? "default" : "outline"
                        }
                        size="sm"
                        onClick={() => setResolution("dismissed")}
                      >
                        Dismiss
                      </Button>
                    </div>
                  </div>

                  {resolution === "actioned" &&
                    activeReport.target_type === "listing" && (
                      <div className="rounded-md border border-warning/40 bg-warning/5 p-3 text-xs">
                        Resolving as <strong>actioned</strong> will also remove
                        listing{" "}
                        <span className="font-mono">
                          {removeListingId.slice(0, 8)}
                        </span>
                        … from the marketplace.
                      </div>
                    )}

                  <div className="space-y-2">
                    <label className="text-sm font-medium">
                      Notes (optional)
                    </label>
                    <Textarea
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      rows={3}
                      placeholder="Internal notes for the audit log…"
                    />
                  </div>
                </>
              ) : (
                <div className="space-y-2 text-sm">
                  <div>
                    <span className="text-muted">Status: </span>
                    <Badge variant="secondary">{activeReport.status}</Badge>
                  </div>
                  {activeReport.resolution_notes && (
                    <div>
                      <span className="text-muted">Notes: </span>
                      {activeReport.resolution_notes}
                    </div>
                  )}
                  {activeReport.resolved_at && (
                    <div className="text-muted text-xs">
                      Resolved{" "}
                      {new Date(activeReport.resolved_at).toLocaleString(
                        "en-SG"
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeReport?.status === "open" && (
            <DialogFooter>
              <Button
                variant="ghost"
                onClick={() => setActiveReport(null)}
                disabled={busy}
              >
                Cancel
              </Button>
              <Button onClick={submitResolution} disabled={busy}>
                {busy ? "Saving…" : "Save"}
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
