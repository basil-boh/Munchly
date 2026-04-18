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
import {
  ShoppingBag,
  Package,
  Clock,
  MapPin,
  ClipboardList,
  CheckCircle2,
  UtensilsCrossed,
  PackageOpen,
  HandPlatter,
  Check,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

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

const TIMELINE_META: {
  key: OrderStatus;
  label: string;
  short: string;
  Icon: LucideIcon;
}[] = [
  { key: "pending", label: "Placed", short: "Placed", Icon: ClipboardList },
  { key: "confirmed", label: "Confirmed", short: "OK", Icon: CheckCircle2 },
  { key: "preparing", label: "Preparing", short: "Prep", Icon: UtensilsCrossed },
  { key: "ready", label: "Ready", short: "Ready", Icon: PackageOpen },
  { key: "picked_up", label: "Picked up", short: "Done", Icon: HandPlatter },
];

const TIMELINE_STEPS: OrderStatus[] = TIMELINE_META.map((m) => m.key);

const STATUS_PROGRESS_HINT: Partial<Record<OrderStatus, string>> = {
  pending: "Waiting for the seller to confirm your order.",
  confirmed: "Order confirmed — the seller will start preparing soon.",
  preparing: "Your food is being prepared.",
  ready: "Your order is ready for pickup at the agreed time.",
  picked_up: "Enjoy your meal — thanks for ordering!",
};

function StatusTimeline({ status }: { status: OrderStatus }) {
  const activeIdx = TIMELINE_STEPS.indexOf(status);
  if (activeIdx === -1) return null;

  const hint = STATUS_PROGRESS_HINT[status];

  const stepCount = TIMELINE_META.length;
  const lastStepIndex = stepCount - 1;
  const trackInsetPct = 9;
  const trackWidthPct = 100 - 2 * trackInsetPct;
  const progressFraction =
    lastStepIndex <= 0 ? 0 : Math.min(1, activeIdx / lastStepIndex);
  const progressLineWidthPct = trackWidthPct * progressFraction;

  return (
    <div className="mt-4 rounded-xl border border-border/70 bg-gradient-to-br from-accent/50 to-card px-3 py-4 sm:px-4 shadow-sm">
      {hint ? (
        <p className="text-xs text-foreground/90 leading-relaxed mb-4 pl-1 border-l-2 border-primary/80 pl-3">
          {hint}
        </p>
      ) : null}

      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted mb-3">
        Order progress
      </p>

      {/* Continuous track + filled portion from first step through current */}
      <div className="relative px-1 sm:px-2">
        <div
          className="pointer-events-none absolute left-[9%] right-[9%] top-[18px] z-0 h-[3px] rounded-full bg-border"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute top-[18px] z-0 h-[3px] rounded-full bg-primary transition-[width] duration-500 ease-out"
          style={{
            left: `${trackInsetPct}%`,
            width: `${progressLineWidthPct}%`,
          }}
          aria-hidden
        />

        <div className="relative z-10 flex w-full items-start">
          {TIMELINE_META.map((step, i) => {
            const done = i < activeIdx;
            const current = i === activeIdx;
            const upcoming = i > activeIdx;
            const Icon = step.Icon;

            return (
              <div
                key={step.key}
                className="flex min-w-0 flex-1 flex-col items-center"
              >
                <div
                  className={cn(
                    "relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border-2 transition-colors",
                    done &&
                      "border-primary bg-primary text-primary-foreground shadow-sm",
                    current &&
                      "border-primary bg-accent text-primary shadow-[0_0_0_3px_rgba(234,88,12,0.2)]",
                    upcoming && "border-border bg-card text-muted-foreground"
                  )}
                  aria-current={current ? "step" : undefined}
                >
                  {done ? (
                    <Check className="h-4 w-4 stroke-[3]" aria-hidden />
                  ) : (
                    <Icon
                      className={cn("h-4 w-4", upcoming && "opacity-45")}
                      aria-hidden
                    />
                  )}
                </div>
                <span
                  className={cn(
                    "mt-2 block w-full max-w-[4.5rem] text-center text-[10px] leading-tight sm:max-w-none sm:text-xs font-medium",
                    (done || current) && "text-foreground",
                    upcoming && "text-muted-foreground"
                  )}
                >
                  <span className="sm:hidden">{step.short}</span>
                  <span className="hidden sm:inline">{step.label}</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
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
