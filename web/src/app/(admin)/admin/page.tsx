import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Flag,
  RefreshCcw,
  MessageSquare,
  Users,
  Store,
  ArrowRight,
} from "lucide-react";
import { formatCents } from "@/lib/utils";

async function loadStats() {
  const supabase = await createClient();

  const [openReports, totalUsers, suspendedUsers, totalStores, openFeedback, recentRefunds] =
    await Promise.all([
      supabase
        .from("reports")
        .select("id", { count: "exact", head: true })
        .eq("status", "open"),
      supabase.from("profiles").select("id", { count: "exact", head: true }),
      supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .not("suspended_at", "is", null),
      supabase.from("stores").select("id", { count: "exact", head: true }),
      supabase.from("feedback").select("id", { count: "exact", head: true }),
      supabase
        .from("orders")
        .select("id, order_number, total_cents, refund_amount_cents, refunded_at, buyer_id")
        .not("refunded_at", "is", null)
        .order("refunded_at", { ascending: false })
        .limit(5),
    ]);

  return {
    openReports: openReports.count ?? 0,
    totalUsers: totalUsers.count ?? 0,
    suspendedUsers: suspendedUsers.count ?? 0,
    totalStores: totalStores.count ?? 0,
    feedbackCount: openFeedback.count ?? 0,
    recentRefunds: recentRefunds.data ?? [],
  };
}

export default async function AdminOverviewPage() {
  const stats = await loadStats();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Admin overview</h1>
        <p className="text-sm text-muted mt-1">
          Platform-wide signals and pending work.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted">
              Open reports
            </CardTitle>
            <Flag className="h-4 w-4 text-muted" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.openReports}</div>
            <Link
              href="/admin/reports"
              className="text-xs text-primary hover:underline mt-1 inline-flex items-center"
            >
              Review queue <ArrowRight className="h-3 w-3 ml-1" />
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted">
              Users
            </CardTitle>
            <Users className="h-4 w-4 text-muted" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalUsers}</div>
            <p className="text-xs text-muted mt-1">
              {stats.suspendedUsers} suspended
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted">
              Stores
            </CardTitle>
            <Store className="h-4 w-4 text-muted" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.totalStores}</div>
            <Link
              href="/admin/stores"
              className="text-xs text-primary hover:underline mt-1 inline-flex items-center"
            >
              View all <ArrowRight className="h-3 w-3 ml-1" />
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted">
              Feedback
            </CardTitle>
            <MessageSquare className="h-4 w-4 text-muted" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.feedbackCount}</div>
            <Link
              href="/admin/feedback"
              className="text-xs text-primary hover:underline mt-1 inline-flex items-center"
            >
              Read <ArrowRight className="h-3 w-3 ml-1" />
            </Link>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Recent refunds</CardTitle>
          <Link href="/admin/refunds">
            <Button variant="ghost" size="sm">
              <RefreshCcw className="h-4 w-4 mr-1" />
              Issue refund
            </Button>
          </Link>
        </CardHeader>
        <CardContent>
          {stats.recentRefunds.length === 0 ? (
            <p className="text-sm text-muted py-8 text-center">
              No refunds yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left">
                    <th className="pb-3 font-medium text-muted">Order</th>
                    <th className="pb-3 font-medium text-muted">
                      Refund amount
                    </th>
                    <th className="pb-3 font-medium text-muted">Order total</th>
                    <th className="pb-3 font-medium text-muted">Refunded at</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.recentRefunds.map((o) => (
                    <tr
                      key={o.id}
                      className="border-b border-border last:border-0"
                    >
                      <td className="py-3 font-medium">#{o.order_number}</td>
                      <td className="py-3">
                        {formatCents(o.refund_amount_cents ?? 0)}
                      </td>
                      <td className="py-3 text-muted">
                        {formatCents(o.total_cents)}
                      </td>
                      <td className="py-3 text-muted">
                        {o.refunded_at
                          ? new Date(o.refunded_at).toLocaleString("en-SG")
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
