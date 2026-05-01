"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { adminFetchBalance, type StripeBalance } from "@/lib/admin-api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

type StoreRow = {
  id: string;
  owner_id: string;
  name: string;
  stripe_account_id: string | null;
  created_at: string;
};

function fmtAmount(amount: number, currency: string) {
  return new Intl.NumberFormat("en-SG", {
    style: "currency",
    currency: (currency || "sgd").toUpperCase(),
    minimumFractionDigits: 2,
  }).format(amount / 100);
}

export default function AdminStoresPage() {
  const [rows, setRows] = useState<StoreRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [balances, setBalances] = useState<
    Record<string, StripeBalance | { error: string }>
  >({});
  const [loadingBalance, setLoadingBalance] = useState<string | null>(null);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const supabase = createClient();
      const { data } = await supabase
        .from("stores")
        .select("id, owner_id, name, stripe_account_id, created_at")
        .order("created_at", { ascending: false })
        .limit(100);
      setRows((data as StoreRow[]) || []);
      setLoading(false);
    }
    load();
  }, []);

  async function fetchBalance(accountId: string) {
    if (balances[accountId]) return;
    setLoadingBalance(accountId);
    try {
      const b = await adminFetchBalance(accountId);
      setBalances((m) => ({ ...m, [accountId]: b }));
    } catch (e) {
      setBalances((m) => ({
        ...m,
        [accountId]: { error: (e as Error).message },
      }));
    } finally {
      setLoadingBalance(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Stores</h1>
        <p className="text-sm text-muted mt-1">
          Every seller storefront. Click <em>Check balance</em> to query Stripe
          for the connected account&apos;s balance.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All stores</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted py-6 text-center">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted py-6 text-center">
              No stores yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left">
                    <th className="pb-3 font-medium text-muted">Store</th>
                    <th className="pb-3 font-medium text-muted">
                      Stripe account
                    </th>
                    <th className="pb-3 font-medium text-muted">Balance</th>
                    <th className="pb-3 font-medium text-muted text-right">

                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((s) => {
                    const b = s.stripe_account_id
                      ? balances[s.stripe_account_id]
                      : null;
                    return (
                      <tr
                        key={s.id}
                        className="border-b border-border last:border-0 align-top"
                      >
                        <td className="py-3 font-medium">{s.name}</td>
                        <td className="py-3 font-mono text-xs">
                          {s.stripe_account_id || (
                            <Badge variant="warning">No Stripe</Badge>
                          )}
                        </td>
                        <td className="py-3 text-xs">
                          {!s.stripe_account_id ? (
                            <span className="text-muted">—</span>
                          ) : !b ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={loadingBalance === s.stripe_account_id}
                              onClick={() => fetchBalance(s.stripe_account_id!)}
                            >
                              {loadingBalance === s.stripe_account_id
                                ? "Loading…"
                                : "Check balance"}
                            </Button>
                          ) : "error" in b ? (
                            <span className="text-destructive">{b.error}</span>
                          ) : (
                            <div className="space-y-1">
                              <div>
                                <span className="text-muted">Available: </span>
                                {b.available
                                  .map((a) => fmtAmount(a.amount, a.currency))
                                  .join(", ") || "—"}
                              </div>
                              <div>
                                <span className="text-muted">Pending: </span>
                                {b.pending
                                  .map((a) => fmtAmount(a.amount, a.currency))
                                  .join(", ") || "—"}
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="py-3 text-right">
                          <Link href={`/admin/accounts/${s.owner_id}`}>
                            <Button size="sm" variant="ghost">
                              Owner
                            </Button>
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
