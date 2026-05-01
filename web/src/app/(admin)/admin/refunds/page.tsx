"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { adminRefundOrder } from "@/lib/admin-api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { formatCents } from "@/lib/utils";
import { Search, RefreshCcw } from "lucide-react";

type AdminOrder = {
  id: string;
  order_number: number;
  buyer_id: string;
  seller_id: string;
  status: string;
  total_cents: number;
  subtotal_cents: number;
  tax_cents: number;
  stripe_session_id: string | null;
  refunded_at: string | null;
  refund_amount_cents: number | null;
  refund_reason: string | null;
  created_at: string;
};

export default function AdminRefundsPage() {
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState<AdminOrder | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);

  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<string | null>(null);

  async function search() {
    setSearchError(null);
    setOrder(null);
    setResult(null);
    if (!query.trim()) return;
    setSearching(true);

    const supabase = createClient();
    const num = parseInt(query.trim().replace(/^#/, ""), 10);
    let q = supabase.from("orders").select("*").limit(1);
    q = Number.isFinite(num) ? q.eq("order_number", num) : q.eq("id", query.trim());
    const { data, error } = await q.maybeSingle();

    if (error) {
      setSearchError(error.message);
    } else if (!data) {
      setSearchError("No order found.");
    } else {
      setOrder(data as AdminOrder);
      setAmount("");
      setReason("");
    }
    setSearching(false);
  }

  async function issueRefund() {
    if (!order) return;
    if (!reason.trim()) {
      alert("A reason is required.");
      return;
    }
    const cents = amount.trim()
      ? Math.round(parseFloat(amount.trim()) * 100)
      : undefined;
    if (cents !== undefined && (!Number.isFinite(cents) || cents <= 0)) {
      alert("Invalid refund amount.");
      return;
    }

    setBusy(true);
    setResult(null);
    try {
      const r = await adminRefundOrder({
        orderId: order.id,
        amountCents: cents,
        reason: reason.trim(),
      });
      setResult(
        `Refunded ${formatCents(r.refund.amount)} (Stripe ID: ${r.refund.id}).`
      );
      // Reload the order so the UI shows it as refunded.
      const supabase = createClient();
      const { data } = await supabase
        .from("orders")
        .select("*")
        .eq("id", order.id)
        .maybeSingle();
      if (data) setOrder(data as AdminOrder);
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Refunds</h1>
        <p className="text-sm text-muted mt-1">
          Look up an order, then issue a full or partial refund.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Find order</CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              search();
            }}
          >
            <Input
              placeholder="Order number (e.g. 1042) or order UUID"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <Button type="submit" disabled={searching}>
              <Search className="h-4 w-4 mr-1" />
              {searching ? "Searching…" : "Search"}
            </Button>
          </form>
          {searchError && (
            <p className="text-sm text-destructive mt-3">{searchError}</p>
          )}
        </CardContent>
      </Card>

      {order && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle>Order #{order.order_number}</CardTitle>
            {order.refunded_at ? (
              <Badge variant="destructive">Refunded</Badge>
            ) : (
              <Badge variant="secondary">{order.status}</Badge>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <div className="text-muted text-xs">Total</div>
                <div className="font-semibold">
                  {formatCents(order.total_cents)}
                </div>
              </div>
              <div>
                <div className="text-muted text-xs">Subtotal · tax</div>
                <div>
                  {formatCents(order.subtotal_cents)} ·{" "}
                  {formatCents(order.tax_cents)}
                </div>
              </div>
              <div>
                <div className="text-muted text-xs">Buyer ID</div>
                <div className="font-mono text-xs">{order.buyer_id}</div>
              </div>
              <div>
                <div className="text-muted text-xs">Seller ID</div>
                <div className="font-mono text-xs">{order.seller_id}</div>
              </div>
              <div className="col-span-2">
                <div className="text-muted text-xs">Stripe session</div>
                <div className="font-mono text-xs">
                  {order.stripe_session_id || "—"}
                </div>
              </div>
              {order.refunded_at && (
                <>
                  <div>
                    <div className="text-muted text-xs">Refund amount</div>
                    <div className="font-semibold">
                      {formatCents(order.refund_amount_cents ?? 0)}
                    </div>
                  </div>
                  <div>
                    <div className="text-muted text-xs">Refunded at</div>
                    <div>
                      {new Date(order.refunded_at).toLocaleString("en-SG")}
                    </div>
                  </div>
                  {order.refund_reason && (
                    <div className="col-span-2">
                      <div className="text-muted text-xs">Reason</div>
                      <div>{order.refund_reason}</div>
                    </div>
                  )}
                </>
              )}
            </div>

            {!order.refunded_at && order.stripe_session_id && (
              <div className="space-y-3 border-t border-border pt-4">
                <div className="space-y-2">
                  <label className="text-sm font-medium">
                    Refund amount (SGD; blank = full refund of{" "}
                    {formatCents(order.total_cents)})
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0.01"
                    placeholder="e.g. 12.50"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-medium">
                    Reason (required, written to audit log)
                  </label>
                  <Textarea
                    rows={3}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="e.g. Buyer never received the order; seller confirmed by message."
                  />
                </div>

                <div className="rounded-md border border-warning/40 bg-warning/5 p-3 text-xs">
                  This refunds the buyer through Stripe and reverses the
                  seller&apos;s transfer. The order will be marked{" "}
                  <strong>cancelled</strong>.
                </div>

                <Button onClick={issueRefund} disabled={busy}>
                  <RefreshCcw className="h-4 w-4 mr-1" />
                  {busy ? "Refunding…" : "Issue refund"}
                </Button>
              </div>
            )}

            {result && (
              <div className="rounded-md border border-success/40 bg-success/5 p-3 text-sm">
                {result}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
