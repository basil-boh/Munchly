"use client";

import { useCallback, useEffect, useState } from "react";
import {
  adminListRefundRequests,
  adminApproveRefundRequest,
  adminRejectRefundRequest,
  type AdminRefundRequest,
} from "@/lib/admin-api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatCents, formatDateTime } from "@/lib/utils";
import { Loader2, Inbox, Check, X } from "lucide-react";

type StatusFilter =
  | "pending"
  | "approved"
  | "rejected"
  | "auto_processed"
  | "all";

const FILTERS: { key: StatusFilter; label: string }[] = [
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
  { key: "auto_processed", label: "Auto" },
  { key: "all", label: "All" },
];

const STATUS_BADGE: Record<
  AdminRefundRequest["status"],
  {
    label: string;
    variant: "default" | "secondary" | "success" | "warning" | "destructive";
  }
> = {
  pending: { label: "Pending", variant: "warning" },
  approved: { label: "Approved", variant: "success" },
  rejected: { label: "Rejected", variant: "destructive" },
  auto_processed: { label: "Auto-refunded", variant: "secondary" },
  failed: { label: "Failed", variant: "destructive" },
};

const ROLE_LABEL: Record<AdminRefundRequest["requester_role"], string> = {
  buyer: "Buyer request",
  seller: "Seller cancellation",
  admin: "Admin",
};

export default function RefundRequestsPage() {
  const [filter, setFilter] = useState<StatusFilter>("pending");
  const [requests, setRequests] = useState<AdminRefundRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Approve / reject confirmation dialog.
  const [action, setAction] = useState<{
    request: AdminRefundRequest;
    kind: "approve" | "reject";
  } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { requests } = await adminListRefundRequests(
        filter === "all" ? undefined : filter
      );
      setRequests(requests);
    } catch (e) {
      setLoadError(
        e instanceof Error ? e.message : "Could not load refund requests."
      );
      setRequests([]);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void load();
  }, [load]);

  async function confirmAction() {
    if (!action) return;
    setBusy(true);
    try {
      if (action.kind === "approve") {
        await adminApproveRefundRequest({ requestId: action.request.id, note });
      } else {
        await adminRejectRefundRequest({ requestId: action.request.id, note });
      }
      setAction(null);
      setNote("");
      await load();
    } catch (e) {
      alert(e instanceof Error ? e.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Refund requests</h1>
        <p className="text-sm text-muted mt-1">
          Buyer-filed refund requests awaiting review, plus a record of instant
          cancellations.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Button
            key={f.key}
            size="sm"
            variant={filter === f.key ? "default" : "secondary"}
            onClick={() => setFilter(f.key)}
          >
            {f.label}
          </Button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16">
          <Loader2 className="h-6 w-6 animate-spin text-muted" />
        </div>
      ) : loadError ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-destructive">
            {loadError}
          </CardContent>
        </Card>
      ) : requests.length === 0 ? (
        <Card>
          <CardContent className="py-14 text-center">
            <Inbox className="h-10 w-10 text-muted mx-auto mb-3" />
            <p className="text-muted text-sm">No refund requests to show.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {requests.map((r) => {
            const badge = STATUS_BADGE[r.status];
            return (
              <Card key={r.id}>
                <CardHeader className="flex flex-row items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-base">
                      Order #{r.orders?.order_number ?? "—"} ·{" "}
                      {formatCents(r.amount_cents)}
                    </CardTitle>
                    <p className="text-xs text-muted mt-1">
                      {ROLE_LABEL[r.requester_role]} ·{" "}
                      {formatDateTime(r.created_at)}
                    </p>
                  </div>
                  <Badge variant={badge.variant}>{badge.label}</Badge>
                </CardHeader>
                <CardContent className="space-y-3">
                  {r.reason ? (
                    <div>
                      <div className="text-xs text-muted">Reason</div>
                      <p className="text-sm">{r.reason}</p>
                    </div>
                  ) : null}
                  {r.decision_note ? (
                    <div>
                      <div className="text-xs text-muted">Decision note</div>
                      <p className="text-sm">{r.decision_note}</p>
                    </div>
                  ) : null}
                  {r.stripe_refund_id ? (
                    <div className="font-mono text-xs text-muted">
                      Stripe refund: {r.stripe_refund_id}
                    </div>
                  ) : null}
                  {r.status === "pending" ? (
                    <div className="flex gap-2 pt-1">
                      <Button
                        size="sm"
                        onClick={() => {
                          setNote("");
                          setAction({ request: r, kind: "approve" });
                        }}
                      >
                        <Check className="h-4 w-4 mr-1" />
                        Approve &amp; refund
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        onClick={() => {
                          setNote("");
                          setAction({ request: r, kind: "reject" });
                        }}
                      >
                        <X className="h-4 w-4 mr-1" />
                        Reject
                      </Button>
                    </div>
                  ) : null}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog
        open={action !== null}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setAction(null);
            setNote("");
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {action?.kind === "approve"
                ? "Approve refund request"
                : "Reject refund request"}
            </DialogTitle>
          </DialogHeader>
          {action ? (
            <div className="space-y-4">
              <p className="text-sm text-muted">
                {action.kind === "approve" ? (
                  <>
                    This issues a full refund of{" "}
                    <span className="font-semibold text-foreground">
                      {formatCents(action.request.amount_cents)}
                    </span>{" "}
                    to the buyer for order #
                    {action.request.orders?.order_number ?? "—"}, reversing the
                    seller transfer. This can&apos;t be undone.
                  </>
                ) : (
                  <>
                    This declines the refund request for order #
                    {action.request.orders?.order_number ?? "—"}. No money
                    moves.
                  </>
                )}
              </p>
              <div className="space-y-1.5">
                <label className="text-xs text-muted">
                  Note{" "}
                  {action.kind === "reject"
                    ? "(recorded with the decision)"
                    : "(optional)"}
                </label>
                <Textarea
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={3}
                  placeholder={
                    action.kind === "approve"
                      ? "Optional internal note…"
                      : "Why is this being declined?"
                  }
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => {
                    setAction(null);
                    setNote("");
                  }}
                >
                  Cancel
                </Button>
                <Button
                  variant={action.kind === "approve" ? "default" : "destructive"}
                  disabled={busy}
                  onClick={confirmAction}
                >
                  {busy
                    ? "Working…"
                    : action.kind === "approve"
                      ? "Approve & refund"
                      : "Reject request"}
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
