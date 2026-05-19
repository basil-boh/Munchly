"use client";

import { useEffect, useState, useCallback } from "react";
import { createClient } from "@/lib/supabase/client";
import { fetchSellerOrders, updateOrderStatus } from "@/lib/api";
import { cancelOrderWithRefund } from "@/lib/stripe";
import type { Order, OrderStatus } from "@/lib/types";
import { formatCents, formatDateTime, formatDate, formatTime } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import { Package, ArrowRight } from "lucide-react";

const ACTIVE_STATUSES: OrderStatus[] = [
  "pending",
  "confirmed",
  "preparing",
  "ready",
];
const HISTORY_STATUSES: OrderStatus[] = [
  "completed",
  "picked_up",
  "cancelled",
];

const STATUS_BADGE: Record<
  OrderStatus,
  {
    label: string;
    variant: "default" | "secondary" | "success" | "warning" | "destructive";
  }
> = {
  pending: { label: "Pending", variant: "warning" },
  confirmed: { label: "Confirmed", variant: "default" },
  preparing: { label: "Preparing", variant: "default" },
  ready: { label: "Ready", variant: "success" },
  picked_up: { label: "Picked Up", variant: "secondary" },
  completed: { label: "Completed", variant: "success" },
  cancelled: { label: "Cancelled", variant: "destructive" },
};

const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  pending: "confirmed",
  confirmed: "preparing",
  preparing: "ready",
  ready: "picked_up",
  picked_up: "completed",
};

function nextStatusLabel(status: OrderStatus): string | null {
  const next = NEXT_STATUS[status];
  if (!next) return null;
  return STATUS_BADGE[next].label;
}

export default function OrdersPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [activeOrders, setActiveOrders] = useState<Order[]>([]);
  const [historyOrders, setHistoryOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [updating, setUpdating] = useState<string | null>(null);

  const loadOrders = useCallback(async (sellerId: string) => {
    const [active, history] = await Promise.all([
      fetchSellerOrders(sellerId, { status: ACTIVE_STATUSES }),
      fetchSellerOrders(sellerId, { status: HISTORY_STATUSES }),
    ]);
    setActiveOrders(active);
    setHistoryOrders(history);
  }, []);

  useEffect(() => {
    async function init() {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);
      await loadOrders(user.id);
      setLoading(false);
    }
    init();
  }, [loadOrders]);

  async function handleStatusUpdate(order: Order) {
    const next = NEXT_STATUS[order.status];
    if (!next || !userId) return;
    setUpdating(order.id);
    try {
      await updateOrderStatus(order.id, next);
      await loadOrders(userId);
      if (selectedOrder?.id === order.id) {
        setSelectedOrder(null);
      }
    } catch {
      // Silently fail
    }
    setUpdating(null);
  }

  // Cancelling an order issues an immediate full refund to the buyer (and
  // reverses the seller transfer) via the server — confirm first.
  async function handleCancel(order: Order) {
    if (!userId) return;
    const buyerName = order.buyer?.display_name || "the buyer";
    const ok = window.confirm(
      `Cancel order #${order.order_number}? This refunds ${formatCents(
        order.total_cents
      )} to ${buyerName} in full and pulls the funds back from your account. ` +
        `This can't be undone.`
    );
    if (!ok) return;
    setUpdating(order.id);
    try {
      await cancelOrderWithRefund(order.id);
      await loadOrders(userId);
      if (selectedOrder?.id === order.id) {
        setSelectedOrder(null);
      }
    } catch (err) {
      window.alert(
        err instanceof Error
          ? err.message
          : "Could not cancel the order. Please try again."
      );
    } finally {
      setUpdating(null);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-muted text-sm">Loading orders...</div>
      </div>
    );
  }

  function OrderTable({
    orders,
    showActions,
  }: {
    orders: Order[];
    showActions: boolean;
  }) {
    if (orders.length === 0) {
      return (
        <div className="p-12 text-center">
          <Package className="h-10 w-10 text-muted mx-auto mb-3" />
          <p className="text-muted">No orders in this category</p>
        </div>
      );
    }

    return (
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left">
              <th className="p-4 font-medium text-muted">Order</th>
              <th className="p-4 font-medium text-muted">Buyer</th>
              <th className="p-4 font-medium text-muted">Items</th>
              <th className="p-4 font-medium text-muted">Total</th>
              <th className="p-4 font-medium text-muted">Status</th>
              <th className="p-4 font-medium text-muted">Date</th>
              {showActions && (
                <th className="p-4 font-medium text-muted">Actions</th>
              )}
            </tr>
          </thead>
          <tbody>
            {orders.map((order) => {
              const badge = STATUS_BADGE[order.status];
              const nextLabel = nextStatusLabel(order.status);
              return (
                <tr
                  key={order.id}
                  className="border-b border-border last:border-0 hover:bg-surface/50 cursor-pointer"
                  onClick={() => setSelectedOrder(order)}
                >
                  <td className="p-4 font-medium">#{order.order_number}</td>
                  <td className="p-4">
                    <div className="flex items-center gap-2">
                      <Avatar className="h-7 w-7">
                        {order.buyer?.avatar_url && (
                          <AvatarImage src={order.buyer.avatar_url} />
                        )}
                        <AvatarFallback className="text-xs">
                          {(order.buyer?.display_name || "?")[0].toUpperCase()}
                        </AvatarFallback>
                      </Avatar>
                      <span className="text-muted">
                        {order.buyer?.display_name || "Anonymous"}
                      </span>
                    </div>
                  </td>
                  <td className="p-4 text-muted">
                    {order.items?.length ?? 0} item
                    {(order.items?.length ?? 0) !== 1 ? "s" : ""}
                  </td>
                  <td className="p-4">{formatCents(order.total_cents)}</td>
                  <td className="p-4">
                    <Badge variant={badge.variant}>{badge.label}</Badge>
                  </td>
                  <td className="p-4 text-muted">
                    {formatDateTime(order.created_at)}
                  </td>
                  {showActions && (
                    <td className="p-4">
                      <div
                        className="flex gap-2"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {nextLabel && (
                          <Button
                            size="sm"
                            disabled={updating === order.id}
                            onClick={() => handleStatusUpdate(order)}
                          >
                            {nextLabel}
                            <ArrowRight className="h-3 w-3 ml-1" />
                          </Button>
                        )}
                        {ACTIVE_STATUSES.includes(order.status) && (
                          <Button
                            size="sm"
                            variant="destructive"
                            disabled={updating === order.id}
                            onClick={() => handleCancel(order)}
                          >
                            Cancel &amp; refund
                          </Button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Orders</h1>
        <p className="text-sm text-muted mt-1">Manage incoming orders</p>
      </div>

      <Card>
        <Tabs defaultValue="active">
          <CardHeader>
            <TabsList>
              <TabsTrigger value="active">
                Active ({activeOrders.length})
              </TabsTrigger>
              <TabsTrigger value="history">
                History ({historyOrders.length})
              </TabsTrigger>
            </TabsList>
          </CardHeader>
          <CardContent className="p-0">
            <TabsContent value="active" className="mt-0">
              <OrderTable orders={activeOrders} showActions />
            </TabsContent>
            <TabsContent value="history" className="mt-0">
              <OrderTable orders={historyOrders} showActions={false} />
            </TabsContent>
          </CardContent>
        </Tabs>
      </Card>

      {/* Order detail dialog */}
      <Dialog
        open={selectedOrder !== null}
        onOpenChange={(open) => !open && setSelectedOrder(null)}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              Order #{selectedOrder?.order_number}
            </DialogTitle>
          </DialogHeader>
          {selectedOrder && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <Badge
                  variant={STATUS_BADGE[selectedOrder.status].variant}
                >
                  {STATUS_BADGE[selectedOrder.status].label}
                </Badge>
                <span className="text-sm text-muted">
                  {formatDateTime(selectedOrder.created_at)}
                </span>
              </div>

              <Separator />

              {/* Buyer info */}
              <div>
                <h4 className="text-sm font-medium mb-2">Buyer</h4>
                <div className="flex items-center gap-3">
                  <Avatar className="h-9 w-9">
                    {selectedOrder.buyer?.avatar_url && (
                      <AvatarImage src={selectedOrder.buyer.avatar_url} />
                    )}
                    <AvatarFallback>
                      {(
                        selectedOrder.buyer?.display_name || "?"
                      )[0].toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <div className="font-medium text-sm">
                      {selectedOrder.buyer?.display_name || "Anonymous"}
                    </div>
                    {selectedOrder.buyer?.username && (
                      <div className="text-xs text-muted">
                        @{selectedOrder.buyer.username}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <Separator />

              {/* Items */}
              <div>
                <h4 className="text-sm font-medium mb-2">Items</h4>
                <div className="space-y-2">
                  {selectedOrder.items?.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between"
                    >
                      <div className="flex items-center gap-2">
                        {item.image_url && (
                          <img
                            src={item.image_url}
                            alt={item.title}
                            className="h-8 w-8 rounded object-cover"
                          />
                        )}
                        <div>
                          <span className="text-sm">{item.title}</span>
                          <span className="text-xs text-muted ml-2">
                            x{item.quantity}
                          </span>
                        </div>
                      </div>
                      <span className="text-sm">
                        {formatCents(
                          item.unit_price_cents * item.quantity
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <Separator />

              {/* Pickup info */}
              {selectedOrder.pickup_date && (
                <>
                  <div>
                    <h4 className="text-sm font-medium mb-1">Pickup</h4>
                    <p className="text-sm text-muted">
                      {formatDate(selectedOrder.pickup_date)}
                      {selectedOrder.pickup_start_time &&
                        selectedOrder.pickup_end_time &&
                        `, ${formatTime(selectedOrder.pickup_start_time)} - ${formatTime(selectedOrder.pickup_end_time)}`}
                    </p>
                  </div>
                  <Separator />
                </>
              )}

              {/* Notes */}
              {selectedOrder.notes && (
                <>
                  <div>
                    <h4 className="text-sm font-medium mb-1">Notes</h4>
                    <p className="text-sm text-muted">
                      {selectedOrder.notes}
                    </p>
                  </div>
                  <Separator />
                </>
              )}

              {/* Totals */}
              <div className="space-y-1 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted">Subtotal</span>
                  <span>{formatCents(selectedOrder.subtotal_cents)}</span>
                </div>
                {selectedOrder.shipping_cents > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted">Shipping</span>
                    <span>
                      {formatCents(selectedOrder.shipping_cents)}
                    </span>
                  </div>
                )}
                {selectedOrder.tax_cents > 0 && (
                  <div className="flex justify-between">
                    <span className="text-muted">Tax</span>
                    <span>{formatCents(selectedOrder.tax_cents)}</span>
                  </div>
                )}
                <div className="flex justify-between font-semibold pt-1 border-t border-border">
                  <span>Total</span>
                  <span>{formatCents(selectedOrder.total_cents)}</span>
                </div>
              </div>

              {/* Actions */}
              {NEXT_STATUS[selectedOrder.status] && (
                <div className="flex gap-2 pt-2">
                  <Button
                    className="flex-1"
                    disabled={updating === selectedOrder.id}
                    onClick={() => handleStatusUpdate(selectedOrder)}
                  >
                    Mark as{" "}
                    {nextStatusLabel(selectedOrder.status)}
                  </Button>
                  {ACTIVE_STATUSES.includes(selectedOrder.status) && (
                    <Button
                      variant="destructive"
                      disabled={updating === selectedOrder.id}
                      onClick={() => handleCancel(selectedOrder)}
                    >
                      Cancel &amp; refund
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
