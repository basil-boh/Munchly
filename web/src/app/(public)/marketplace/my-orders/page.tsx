"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { fetchBuyerOrders } from "@/lib/api";
import type { Order, OrderStatus } from "@/lib/types";
import { formatCents, formatDateTime, formatDate, formatTime } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import { ShoppingBag, Package, Clock, MapPin } from "lucide-react";

const ACTIVE_STATUSES: OrderStatus[] = [
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "picked_up",
];
const HISTORY_STATUSES: OrderStatus[] = ["completed", "cancelled"];

const STATUS_CONFIG: Record<
  OrderStatus,
  {
    label: string;
    variant: "default" | "secondary" | "success" | "warning" | "destructive";
  }
> = {
  pending: { label: "Pending", variant: "warning" },
  confirmed: { label: "Confirmed", variant: "default" },
  preparing: { label: "Preparing", variant: "default" },
  ready: { label: "Ready for Pickup", variant: "success" },
  picked_up: { label: "Picked Up", variant: "secondary" },
  completed: { label: "Completed", variant: "success" },
  cancelled: { label: "Cancelled", variant: "destructive" },
};

const TIMELINE_STEPS: OrderStatus[] = [
  "pending",
  "confirmed",
  "preparing",
  "ready",
  "picked_up",
];

function StatusTimeline({ status }: { status: OrderStatus }) {
  const activeIdx = TIMELINE_STEPS.indexOf(status);
  if (activeIdx === -1) return null;

  return (
    <div className="flex items-center gap-1 mt-3">
      {TIMELINE_STEPS.map((step, i) => {
        const isActive = i <= activeIdx;
        const labels: Record<string, string> = {
          pending: "Placed",
          confirmed: "Confirmed",
          preparing: "Preparing",
          ready: "Ready",
          picked_up: "Picked Up",
        };
        return (
          <div key={step} className="flex items-center gap-1 flex-1">
            <div className="flex flex-col items-center flex-1">
              <div
                className={`h-2 w-full rounded-full ${
                  isActive ? "bg-primary" : "bg-border"
                }`}
              />
              <span
                className={`text-[10px] mt-1 ${
                  isActive ? "text-foreground font-medium" : "text-muted"
                }`}
              >
                {labels[step]}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function OrderCard({ order }: { order: Order }) {
  const cfg = STATUS_CONFIG[order.status];
  const isActive = ACTIVE_STATUSES.includes(order.status);

  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-start justify-between mb-3">
          <div>
            <p className="text-sm font-semibold">
              Order #{order.order_number}
            </p>
            <p className="text-xs text-muted">
              {formatDateTime(order.created_at)}
            </p>
          </div>
          <Badge variant={cfg.variant}>{cfg.label}</Badge>
        </div>

        {/* Seller */}
        {order.seller && (
          <div className="flex items-center gap-2 mb-3">
            <Avatar className="h-7 w-7">
              {order.seller.avatar_url && (
                <AvatarImage src={order.seller.avatar_url} />
              )}
              <AvatarFallback className="text-xs">
                {(order.seller.display_name || "S")[0].toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div>
              <p className="text-sm font-medium">
                {order.seller.store?.name ||
                  order.seller.display_name ||
                  "Seller"}
              </p>
              {order.seller.store?.location && (
                <p className="text-xs text-muted flex items-center gap-0.5">
                  <MapPin className="h-3 w-3" />
                  {order.seller.store.location}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Timeline for active orders */}
        {isActive && <StatusTimeline status={order.status} />}

        <Separator className="my-3" />

        {/* Items */}
        <div className="space-y-2">
          {order.items?.map((item) => (
            <div key={item.id} className="flex items-center gap-3">
              {item.image_url && (
                <img
                  src={item.image_url}
                  alt={item.title}
                  className="h-10 w-10 rounded-lg object-cover shrink-0"
                />
              )}
              <div className="flex-1 min-w-0">
                <p className="text-sm truncate">{item.title}</p>
                <p className="text-xs text-muted">
                  x{item.quantity} &middot;{" "}
                  {formatCents(item.unit_price_cents)}
                </p>
              </div>
              <p className="text-sm font-medium shrink-0">
                {formatCents(item.unit_price_cents * item.quantity)}
              </p>
            </div>
          ))}
        </div>

        {/* Pickup info */}
        {order.pickup_date && (
          <div className="mt-3 flex items-center gap-1.5 text-xs text-muted">
            <Clock className="h-3 w-3" />
            Pickup: {formatDate(order.pickup_date)}
            {order.pickup_start_time &&
              order.pickup_end_time &&
              `, ${formatTime(order.pickup_start_time)} - ${formatTime(order.pickup_end_time)}`}
          </div>
        )}

        <Separator className="my-3" />

        <div className="flex justify-between text-sm font-semibold">
          <span>Total</span>
          <span>{formatCents(order.total_cents)}</span>
        </div>
      </CardContent>
    </Card>
  );
}

export default function MyOrdersPage() {
  const router = useRouter();
  const [activeOrders, setActiveOrders] = useState<Order[]>([]);
  const [historyOrders, setHistoryOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        router.push("/login");
        return;
      }

      const [active, history] = await Promise.all([
        fetchBuyerOrders(user.id, { status: ACTIVE_STATUSES }),
        fetchBuyerOrders(user.id, { status: HISTORY_STATUSES }),
      ]);
      setActiveOrders(active);
      setHistoryOrders(history);
      setLoading(false);
    }
    load();
  }, [router]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-muted text-sm">Loading orders...</p>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-6 py-8">
      <h1 className="text-2xl font-bold mb-6">My Orders</h1>

      <Tabs defaultValue="active">
        <TabsList className="mb-4">
          <TabsTrigger value="active">
            Active ({activeOrders.length})
          </TabsTrigger>
          <TabsTrigger value="history">
            Past ({historyOrders.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="active">
          {activeOrders.length === 0 ? (
            <div className="py-12 text-center">
              <Package className="h-10 w-10 text-muted mx-auto mb-3" />
              <p className="text-muted mb-4">No active orders</p>
              <Link href="/marketplace">
                <Button variant="outline">Browse Marketplace</Button>
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              {activeOrders.map((order) => (
                <OrderCard key={order.id} order={order} />
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="history">
          {historyOrders.length === 0 ? (
            <div className="py-12 text-center">
              <ShoppingBag className="h-10 w-10 text-muted mx-auto mb-3" />
              <p className="text-muted">No past orders yet</p>
            </div>
          ) : (
            <div className="space-y-4">
              {historyOrders.map((order) => (
                <OrderCard key={order.id} order={order} />
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
