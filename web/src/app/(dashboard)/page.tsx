"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import {
  fetchSellerStats,
  fetchSellerDailyRevenue,
  fetchSellerOrders,
  fetchSellerActiveOrderCount,
  fetchSellerCombinedRatingStats,
} from "@/lib/api";
import type { Order, OrderStatus } from "@/lib/types";
import { formatCents, formatDateTime } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DollarSign,
  UtensilsCrossed,
  ShoppingBag,
  Star,
  Plus,
  ArrowRight,
  TrendingUp,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";

const STATUS_BADGE: Record<OrderStatus, { label: string; variant: "default" | "secondary" | "success" | "warning" | "destructive" }> = {
  pending: { label: "Pending", variant: "warning" },
  confirmed: { label: "Confirmed", variant: "default" },
  preparing: { label: "Preparing", variant: "default" },
  ready: { label: "Ready", variant: "success" },
  picked_up: { label: "Picked Up", variant: "secondary" },
  completed: { label: "Completed", variant: "success" },
  cancelled: { label: "Cancelled", variant: "destructive" },
};

export default function DashboardPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [stats, setStats] = useState<{
    totalOrders: number;
    completedOrders: number;
    totalRevenueCents: number;
    activeListings: number;
  } | null>(null);
  const [activeOrders, setActiveOrders] = useState(0);
  const [rating, setRating] = useState<{
    avg_rating: number | null;
    review_count: number;
  }>({ avg_rating: null, review_count: 0 });
  const [recentOrders, setRecentOrders] = useState<Order[]>([]);
  const [chartData, setChartData] = useState<
    { date: string; revenue: number }[]
  >([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);

      const [s, ao, r, orders, daily] = await Promise.all([
        fetchSellerStats(user.id),
        fetchSellerActiveOrderCount(user.id),
        fetchSellerCombinedRatingStats(user.id),
        fetchSellerOrders(user.id, { limit: 5 }),
        fetchSellerDailyRevenue(user.id, 14),
      ]);
      setStats(s);
      setActiveOrders(ao);
      setRating(r);
      setRecentOrders(orders);
      setChartData(
        daily.map((d) => ({
          date: d.date.slice(5),
          revenue: d.revenueCents / 100,
        }))
      );
      setLoading(false);
    }
    load();
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-muted text-sm">Loading dashboard...</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Dashboard</h1>
          <p className="text-sm text-muted mt-1">
            Overview of your store performance
          </p>
        </div>
        <Link href="/listings?action=create">
          <Button>
            <Plus className="h-4 w-4 mr-1" />
            New Listing
          </Button>
        </Link>
      </div>

      {/* Stat cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted">
              Total Revenue
            </CardTitle>
            <DollarSign className="h-4 w-4 text-muted" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatCents(stats?.totalRevenueCents ?? 0)}
            </div>
            <p className="text-xs text-muted mt-1">
              {stats?.completedOrders ?? 0} completed orders
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted">
              Active Listings
            </CardTitle>
            <UtensilsCrossed className="h-4 w-4 text-muted" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {stats?.activeListings ?? 0}
            </div>
            <p className="text-xs text-muted mt-1">
              Currently on marketplace
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted">
              Active Orders
            </CardTitle>
            <ShoppingBag className="h-4 w-4 text-muted" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{activeOrders}</div>
            <p className="text-xs text-muted mt-1">
              Need your attention
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted">
              Average Rating
            </CardTitle>
            <Star className="h-4 w-4 text-star" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {rating.avg_rating != null
                ? rating.avg_rating.toFixed(1)
                : "--"}
            </div>
            <p className="text-xs text-muted mt-1">
              {rating.review_count} reviews
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Revenue chart */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Revenue (14 days)</CardTitle>
          </div>
          <Link href="/analytics">
            <Button variant="ghost" size="sm">
              <TrendingUp className="h-4 w-4 mr-1" />
              View Analytics
            </Button>
          </Link>
        </CardHeader>
        <CardContent>
          <div className="h-[260px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="revenueGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#ea580c" stopOpacity={0.15} />
                    <stop offset="95%" stopColor="#ea580c" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 12 }}
                  stroke="#9ca3af"
                />
                <YAxis
                  tick={{ fontSize: 12 }}
                  stroke="#9ca3af"
                  tickFormatter={(v) => `$${v}`}
                />
                <Tooltip
                  formatter={(value) => [
                    `$${Number(value).toFixed(2)}`,
                    "Revenue",
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#ea580c"
                  strokeWidth={2}
                  fill="url(#revenueGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </CardContent>
      </Card>

      {/* Recent orders */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle>Recent Orders</CardTitle>
          <Link href="/orders">
            <Button variant="ghost" size="sm">
              View All
              <ArrowRight className="h-4 w-4 ml-1" />
            </Button>
          </Link>
        </CardHeader>
        <CardContent>
          {recentOrders.length === 0 ? (
            <p className="text-sm text-muted py-8 text-center">
              No orders yet. Create a listing to get started!
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left">
                    <th className="pb-3 font-medium text-muted">Order</th>
                    <th className="pb-3 font-medium text-muted">Buyer</th>
                    <th className="pb-3 font-medium text-muted">Status</th>
                    <th className="pb-3 font-medium text-muted">Total</th>
                    <th className="pb-3 font-medium text-muted">Date</th>
                  </tr>
                </thead>
                <tbody>
                  {recentOrders.map((order) => {
                    const badge = STATUS_BADGE[order.status];
                    return (
                      <tr
                        key={order.id}
                        className="border-b border-border last:border-0"
                      >
                        <td className="py-3 font-medium">
                          #{order.order_number}
                        </td>
                        <td className="py-3 text-muted">
                          {order.buyer?.display_name || "Anonymous"}
                        </td>
                        <td className="py-3">
                          <Badge variant={badge.variant}>{badge.label}</Badge>
                        </td>
                        <td className="py-3">
                          {formatCents(order.total_cents)}
                        </td>
                        <td className="py-3 text-muted">
                          {formatDateTime(order.created_at)}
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
