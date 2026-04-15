"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  fetchSellerDashboardPayoutStats,
  fetchSellerDailyRevenue,
  fetchSellerListingPurchaseCounts,
  fetchSellerCombinedRatingStats,
  fetchMyActiveListings,
} from "@/lib/api";
import type { Listing } from "@/lib/types";
import { formatCents } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import {
  DollarSign,
  TrendingUp,
  ArrowUpRight,
  Star,
  ShoppingBag,
  UtensilsCrossed,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";

type DailyData = { date: string; revenue: number; units: number };

export default function AnalyticsPage() {
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<"7" | "14" | "30">("14");
  const [chartData, setChartData] = useState<DailyData[]>([]);
  const [payoutStats, setPayoutStats] = useState<{
    totalOrders: number;
    completedOrders: number;
    totalRevenueCents: number;
    totalPayoutCents: number;
    upcomingOrders: number;
    upcomingPayoutCents: number;
    activeListings: number;
  } | null>(null);
  const [rating, setRating] = useState<{
    avg_rating: number | null;
    review_count: number;
  }>({ avg_rating: null, review_count: 0 });
  const [listingRanking, setListingRanking] = useState<
    { listing: Listing; sold: number }[]
  >([]);

  useEffect(() => {
    async function load() {
      setLoading(true);
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;

      const days = parseInt(period, 10);
      const [payout, daily, counts, r, listings] = await Promise.all([
        fetchSellerDashboardPayoutStats(user.id),
        fetchSellerDailyRevenue(user.id, days),
        fetchSellerListingPurchaseCounts(user.id),
        fetchSellerCombinedRatingStats(user.id),
        fetchMyActiveListings(user.id),
      ]);
      setPayoutStats(payout);
      setChartData(
        daily.map((d) => ({
          date: d.date.slice(5),
          revenue: d.revenueCents / 100,
          units: d.unitsSold,
        }))
      );
      setRating(r);

      const ranked = listings
        .map((l) => ({ listing: l, sold: counts.get(l.id) ?? 0 }))
        .sort((a, b) => b.sold - a.sold);
      setListingRanking(ranked);
      setLoading(false);
    }
    load();
  }, [period]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-muted text-sm">Loading analytics...</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Analytics</h1>
        <p className="text-sm text-muted mt-1">
          Revenue, payouts, and performance metrics
        </p>
      </div>

      {/* Payout stat cards */}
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
              {formatCents(payoutStats?.totalRevenueCents ?? 0)}
            </div>
            <p className="text-xs text-muted mt-1">
              {payoutStats?.completedOrders ?? 0} completed orders
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted">
              Your Earnings
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-success" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-success">
              {formatCents(payoutStats?.totalPayoutCents ?? 0)}
            </div>
            <p className="text-xs text-muted mt-1">
              After platform & processing fees
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted">
              Upcoming Payouts
            </CardTitle>
            <ArrowUpRight className="h-4 w-4 text-warning" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatCents(payoutStats?.upcomingPayoutCents ?? 0)}
            </div>
            <p className="text-xs text-muted mt-1">
              {payoutStats?.upcomingOrders ?? 0} orders in progress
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
              {rating.review_count} total reviews
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Period selector */}
      <div className="flex justify-end">
        <Tabs value={period} onValueChange={(v) => setPeriod(v as "7" | "14" | "30")}>
          <TabsList>
            <TabsTrigger value="7">7 days</TabsTrigger>
            <TabsTrigger value="14">14 days</TabsTrigger>
            <TabsTrigger value="30">30 days</TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* Charts */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <DollarSign className="h-4 w-4" />
              Revenue
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient
                      id="revenueGrad2"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="5%"
                        stopColor="#ea580c"
                        stopOpacity={0.15}
                      />
                      <stop
                        offset="95%"
                        stopColor="#ea580c"
                        stopOpacity={0}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11 }}
                    stroke="#9ca3af"
                  />
                  <YAxis
                    tick={{ fontSize: 11 }}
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
                    fill="url(#revenueGrad2)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4" />
              Units Sold
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 11 }}
                    stroke="#9ca3af"
                  />
                  <YAxis
                    tick={{ fontSize: 11 }}
                    stroke="#9ca3af"
                    allowDecimals={false}
                  />
                  <Tooltip
                    formatter={(value) => [Number(value), "Units"]}
                  />
                  <Bar
                    dataKey="units"
                    fill="#ea580c"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Per-listing breakdown */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UtensilsCrossed className="h-4 w-4" />
            Listing Performance
          </CardTitle>
        </CardHeader>
        <CardContent>
          {listingRanking.length === 0 ? (
            <p className="text-sm text-muted py-6 text-center">
              No listing data yet
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left">
                    <th className="pb-3 font-medium text-muted">#</th>
                    <th className="pb-3 font-medium text-muted">Listing</th>
                    <th className="pb-3 font-medium text-muted">Price</th>
                    <th className="pb-3 font-medium text-muted">Units Sold</th>
                    <th className="pb-3 font-medium text-muted">Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  {listingRanking.map(({ listing, sold }, i) => (
                    <tr
                      key={listing.id}
                      className="border-b border-border last:border-0"
                    >
                      <td className="py-3 text-muted">{i + 1}</td>
                      <td className="py-3">
                        <div className="flex items-center gap-2">
                          {listing.image_url && (
                            <img
                              src={listing.image_url}
                              alt={listing.title}
                              className="h-8 w-8 rounded object-cover"
                            />
                          )}
                          <span className="font-medium">{listing.title}</span>
                        </div>
                      </td>
                      <td className="py-3">
                        {formatCents(listing.price_cents)}
                      </td>
                      <td className="py-3">
                        <Badge variant="secondary">{sold}</Badge>
                      </td>
                      <td className="py-3">
                        {formatCents(sold * listing.price_cents)}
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
