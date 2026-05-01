"use client";

import { useEffect, useState, use } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { adminSuspendAccount } from "@/lib/admin-api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatCents } from "@/lib/utils";

type Profile = {
  id: string;
  display_name: string | null;
  username: string | null;
  avatar_url: string | null;
  is_admin: boolean;
  suspended_at: string | null;
  suspension_reason: string | null;
  created_at: string;
};

type Store = {
  id: string;
  name: string;
  stripe_account_id: string | null;
};

type OrderRow = {
  id: string;
  order_number: number;
  status: string;
  total_cents: number;
  created_at: string;
  refunded_at: string | null;
};

export default function AdminAccountDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [store, setStore] = useState<Store | null>(null);
  const [buyerOrders, setBuyerOrders] = useState<OrderRow[]>([]);
  const [sellerOrders, setSellerOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);

  const [suspendOpen, setSuspendOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    const supabase = createClient();
    const [{ data: p }, { data: s }, { data: bo }, { data: so }] =
      await Promise.all([
        supabase.from("profiles").select("*").eq("id", id).maybeSingle(),
        supabase.from("stores").select("id, name, stripe_account_id").eq("owner_id", id).maybeSingle(),
        supabase
          .from("orders")
          .select("id, order_number, status, total_cents, created_at, refunded_at")
          .eq("buyer_id", id)
          .order("created_at", { ascending: false })
          .limit(20),
        supabase
          .from("orders")
          .select("id, order_number, status, total_cents, created_at, refunded_at")
          .eq("seller_id", id)
          .order("created_at", { ascending: false })
          .limit(20),
      ]);
    setProfile(p as Profile | null);
    setStore(s as Store | null);
    setBuyerOrders((bo as OrderRow[]) || []);
    setSellerOrders((so as OrderRow[]) || []);
    setLoading(false);
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function handleSuspendToggle() {
    if (!profile) return;
    const willSuspend = !profile.suspended_at;
    if (willSuspend && !reason.trim()) {
      alert("A reason is required to suspend.");
      return;
    }
    setBusy(true);
    try {
      await adminSuspendAccount({
        userId: profile.id,
        suspended: willSuspend,
        reason: willSuspend ? reason.trim() : undefined,
      });
      setSuspendOpen(false);
      setReason("");
      await load();
    } catch (e) {
      alert((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <p className="text-sm text-muted">Loading…</p>;
  }
  if (!profile) {
    return <p className="text-sm">Account not found.</p>;
  }

  const isSuspended = !!profile.suspended_at;

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            {profile.display_name || "Unnamed user"}
          </h1>
          <p className="text-sm text-muted mt-1">
            {profile.username ? `@${profile.username} · ` : ""}
            <span className="font-mono text-xs">{profile.id}</span>
          </p>
          <div className="flex gap-2 mt-3">
            {profile.is_admin && <Badge variant="default">Admin</Badge>}
            {isSuspended ? (
              <Badge variant="destructive">Suspended</Badge>
            ) : (
              <Badge variant="success">Active</Badge>
            )}
          </div>
        </div>

        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => router.back()}>
            Back
          </Button>
          <Button
            variant={isSuspended ? "default" : "destructive"}
            onClick={() => setSuspendOpen(true)}
          >
            {isSuspended ? "Restore account" : "Suspend account"}
          </Button>
        </div>
      </div>

      {isSuspended && profile.suspension_reason && (
        <Card>
          <CardContent className="py-4">
            <div className="text-xs text-muted">Suspension reason</div>
            <p className="text-sm mt-1">{profile.suspension_reason}</p>
            <p className="text-xs text-muted mt-2">
              Suspended{" "}
              {profile.suspended_at &&
                new Date(profile.suspended_at).toLocaleString("en-SG")}
            </p>
          </CardContent>
        </Card>
      )}

      {store && (
        <Card>
          <CardHeader>
            <CardTitle>Store</CardTitle>
          </CardHeader>
          <CardContent className="text-sm space-y-1">
            <div>
              <span className="text-muted">Name: </span>
              {store.name}
            </div>
            <div>
              <span className="text-muted">Stripe account: </span>
              <span className="font-mono text-xs">
                {store.stripe_account_id || "—"}
              </span>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Recent orders as buyer</CardTitle>
          </CardHeader>
          <CardContent>
            {buyerOrders.length === 0 ? (
              <p className="text-sm text-muted py-4 text-center">None.</p>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {buyerOrders.map((o) => (
                  <li key={o.id} className="py-2 flex justify-between gap-3">
                    <span>#{o.order_number}</span>
                    <span className="text-muted">
                      {formatCents(o.total_cents)}
                    </span>
                    <Badge
                      variant={
                        o.refunded_at
                          ? "destructive"
                          : o.status === "completed"
                            ? "success"
                            : "secondary"
                      }
                    >
                      {o.refunded_at ? "refunded" : o.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Recent orders as seller</CardTitle>
          </CardHeader>
          <CardContent>
            {sellerOrders.length === 0 ? (
              <p className="text-sm text-muted py-4 text-center">None.</p>
            ) : (
              <ul className="divide-y divide-border text-sm">
                {sellerOrders.map((o) => (
                  <li key={o.id} className="py-2 flex justify-between gap-3">
                    <span>#{o.order_number}</span>
                    <span className="text-muted">
                      {formatCents(o.total_cents)}
                    </span>
                    <Badge
                      variant={
                        o.refunded_at
                          ? "destructive"
                          : o.status === "completed"
                            ? "success"
                            : "secondary"
                      }
                    >
                      {o.refunded_at ? "refunded" : o.status}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Dialog open={suspendOpen} onOpenChange={setSuspendOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {isSuspended ? "Restore account" : "Suspend account"}
            </DialogTitle>
          </DialogHeader>
          {isSuspended ? (
            <p className="text-sm">
              Restoring this account lets the user list new items and edit
              existing ones again.
            </p>
          ) : (
            <div className="space-y-2">
              <label className="text-sm font-medium">
                Reason (required, written to audit log)
              </label>
              <Textarea
                rows={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>
          )}
          <DialogFooter>
            <Button
              variant="ghost"
              onClick={() => setSuspendOpen(false)}
              disabled={busy}
            >
              Cancel
            </Button>
            <Button
              variant={isSuspended ? "default" : "destructive"}
              onClick={handleSuspendToggle}
              disabled={busy}
            >
              {busy
                ? "Working…"
                : isSuspended
                  ? "Restore"
                  : "Suspend"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
