"use client";

import { useEffect, useState } from "react";
import { adminListDisputes, type StripeDispute } from "@/lib/admin-api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

function fmtAmount(amount: number, currency: string) {
  return new Intl.NumberFormat("en-SG", {
    style: "currency",
    currency: (currency || "sgd").toUpperCase(),
    minimumFractionDigits: 2,
  }).format(amount / 100);
}

const STATUS_VARIANT: Record<
  string,
  "default" | "secondary" | "success" | "warning" | "destructive"
> = {
  warning_needs_response: "warning",
  warning_under_review: "warning",
  needs_response: "warning",
  under_review: "warning",
  charge_refunded: "secondary",
  won: "success",
  lost: "destructive",
};

export default function AdminDisputesPage() {
  const [disputes, setDisputes] = useState<StripeDispute[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const r = await adminListDisputes(50);
        setDisputes(r.disputes);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Disputes</h1>
        <p className="text-sm text-muted mt-1">
          Live data from Stripe. Respond to a dispute from the Stripe Dashboard
          for now — submitting evidence is not yet wired in this app.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Recent disputes</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted py-6 text-center">Loading…</p>
          ) : error ? (
            <p className="text-sm text-destructive py-6 text-center">
              {error}
            </p>
          ) : disputes.length === 0 ? (
            <p className="text-sm text-muted py-6 text-center">No disputes.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left">
                    <th className="pb-3 font-medium text-muted">Dispute</th>
                    <th className="pb-3 font-medium text-muted">Amount</th>
                    <th className="pb-3 font-medium text-muted">Reason</th>
                    <th className="pb-3 font-medium text-muted">Status</th>
                    <th className="pb-3 font-medium text-muted">
                      Evidence due
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {disputes.map((d) => (
                    <tr
                      key={d.id}
                      className="border-b border-border last:border-0"
                    >
                      <td className="py-3 font-mono text-xs">
                        {d.id.slice(0, 12)}…
                      </td>
                      <td className="py-3">
                        {fmtAmount(d.amount, d.currency)}
                      </td>
                      <td className="py-3 capitalize text-muted">
                        {d.reason.replace(/_/g, " ")}
                      </td>
                      <td className="py-3">
                        <Badge
                          variant={STATUS_VARIANT[d.status] || "secondary"}
                        >
                          {d.status.replace(/_/g, " ")}
                        </Badge>
                      </td>
                      <td className="py-3 text-muted text-xs">
                        {d.evidence_due_by
                          ? new Date(
                              d.evidence_due_by * 1000
                            ).toLocaleString("en-SG")
                          : "—"}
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
