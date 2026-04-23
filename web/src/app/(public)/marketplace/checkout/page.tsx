"use client";

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { useCart, type CartItem } from "@/contexts/cart-context";
import {
  fetchListingStockRows,
  fetchPickupSlotsForListing,
  fetchStoreByOwnerId,
  createOrder,
  type ListingStockRow,
} from "@/lib/api";
import type { PickupSlot, OrderStatus } from "@/lib/types";
import {
  createCheckoutSession,
  isStripeConfigured,
} from "@/lib/stripe";
import { primaryPendingCheckoutKey } from "@/lib/checkout-storage";
import { legalPaths } from "@/lib/legal-paths";
import { formatCents, formatDate, formatTime } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowLeft,
  Store,
  CreditCard,
  Loader2,
  AlertCircle,
} from "lucide-react";

const GST_RATE = 0.09;

type SellerGroup = {
  sellerId: string;
  sellerName: string | null;
  storeName: string | null;
  items: CartItem[];
  stripeAccountId: string | null;
};

function groupBySeller(items: CartItem[]): SellerGroup[] {
  const map = new Map<string, SellerGroup>();
  for (const item of items) {
    let g = map.get(item.sellerId);
    if (!g) {
      g = {
        sellerId: item.sellerId,
        sellerName: item.sellerName,
        storeName: item.storeName,
        items: [],
        stripeAccountId: null,
      };
      map.set(item.sellerId, g);
    }
    g.items.push(item);
  }
  return Array.from(map.values());
}

function estimateSellerPayoutCents(totalCents: number): number {
  const stripeFeeCents = Math.round(totalCents * 0.034 + 50);
  const platformCommissionCents = Math.round(totalCents * 0.1);
  return Math.max(0, totalCents - stripeFeeCents - platformCommissionCents);
}

function stockBlockingMessage(
  items: CartItem[],
  stock: ListingStockRow[]
): string | null {
  const stockMap = new Map(stock.map((s) => [s.id, s]));
  for (const item of items) {
    const row = stockMap.get(item.listingId);
    if (!row) return `"${item.title}" is no longer available.`;
    if (!row.is_available)
      return `"${item.title}" has been taken off the marketplace.`;
    if (row.quantity !== null && item.quantity > row.quantity)
      return `Only ${row.quantity} left of "${item.title}" (you have ${item.quantity} in cart).`;
  }
  return null;
}

export default function CheckoutPage() {
  const router = useRouter();
  const { items, clearCart } = useCart();
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stockRows, setStockRows] = useState<ListingStockRow[]>([]);
  const [preorderSlots, setPreorderSlots] = useState<
    Map<string, PickupSlot[]>
  >(new Map());
  const [selectedSlots, setSelectedSlots] = useState<
    Map<string, string>
  >(new Map());
  const [groups, setGroups] = useState<SellerGroup[]>([]);

  useEffect(() => {
    if (items.length === 0) return;

    async function init() {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        router.push("/login");
        return;
      }
      setUserId(user.id);

      const sellerGroups = groupBySeller(items);

      // Fetch stock
      const ids = items.map((i) => i.listingId);
      const stock = await fetchListingStockRows(ids);
      setStockRows(stock);

      // Fetch preorder slots
      const preorderItems = items.filter(
        (i) => i.listingType === "preorder"
      );
      const slotsMap = new Map<string, PickupSlot[]>();
      for (const item of preorderItems) {
        const slots = await fetchPickupSlotsForListing(item.listingId);
        if (slots.length > 0) slotsMap.set(item.listingId, slots);
      }
      setPreorderSlots(slotsMap);

      // Fetch Stripe account IDs
      for (const g of sellerGroups) {
        try {
          const store = await fetchStoreByOwnerId(g.sellerId);
          g.stripeAccountId = store?.stripe_account_id ?? null;
        } catch {
          g.stripeAccountId = null;
        }
      }
      setGroups(sellerGroups);
      setLoading(false);
    }

    init();
  }, [items, router]);

  const stockMessage = useMemo(
    () => stockBlockingMessage(items, stockRows),
    [items, stockRows]
  );

  const hasPreorders = items.some((i) => i.listingType === "preorder");
  const preordersMissing = useMemo(() => {
    for (const [listingId, slots] of preorderSlots) {
      if (slots.length > 0 && !selectedSlots.has(listingId)) return true;
    }
    return false;
  }, [preorderSlots, selectedSlots]);

  // Pricing
  const subtotalCents = items.reduce(
    (s, i) => s + i.priceCents * i.quantity,
    0
  );
  const shippingCents = 0;
  const taxCents = Math.round((subtotalCents + shippingCents) * GST_RATE);
  const grandTotalCents = subtotalCents + shippingCents + taxCents;

  const anySellerHasStripe = groups.some((g) => !!g.stripeAccountId);
  const useStripe = isStripeConfigured && anySellerHasStripe;

  async function handlePlaceOrder() {
    if (!userId || placing) return;
    setError(null);
    setPlacing(true);

    try {
      // Build pending orders for each seller group
      type PendingOrder = Parameters<typeof createOrder>[0];
      const pendingOrders: PendingOrder[] = groups.map((g) => {
        const groupSubtotal = g.items.reduce(
          (s, i) => s + i.priceCents * i.quantity,
          0
        );
        const groupShipping = 0;
        const groupTax = Math.round(
          (groupSubtotal + groupShipping) * GST_RATE
        );
        const groupTotal = groupSubtotal + groupShipping + groupTax;

        // Find pickup slot from first preorder item in this group
        const firstPreorder = g.items.find(
          (i) => i.listingType === "preorder"
        );
        let pickupDate: string | null = null;
        let pickupStart: string | null = null;
        let pickupEnd: string | null = null;
        if (firstPreorder) {
          const slotId = selectedSlots.get(firstPreorder.listingId);
          const slots = preorderSlots.get(firstPreorder.listingId);
          const slot = slots?.find((s) => s.id === slotId);
          if (slot) {
            pickupDate = slot.pickup_date;
            pickupStart = slot.start_time;
            pickupEnd = slot.end_time;
          }
        }

        return {
          buyer_id: userId,
          seller_id: g.sellerId,
          delivery_method: "pickup" as const,
          delivery_address: null,
          subtotal_cents: groupSubtotal,
          shipping_cents: groupShipping,
          tax_cents: groupTax,
          total_cents: groupTotal,
          notes: null,
          pickup_date: pickupDate,
          pickup_start_time: pickupStart,
          pickup_end_time: pickupEnd,
          items: g.items.map((i) => ({
            listing_id: i.listingId,
            title: i.title,
            quantity: i.quantity,
            unit_price_cents: i.priceCents,
            image_url: i.imageUrl,
          })),
        };
      });

      if (useStripe) {
        // Build Stripe line items (all items + tax lines per group)
        const allLineItems: {
          name: string;
          unitAmount: number;
          quantity: number;
        }[] = [];
        const sellerAllocations: {
          connectedAccountId: string;
          amount: number;
        }[] = [];

        for (const g of groups) {
          for (const item of g.items) {
            allLineItems.push({
              name: item.title,
              unitAmount: item.priceCents,
              quantity: item.quantity,
            });
          }
          const groupSubtotal = g.items.reduce(
            (s, i) => s + i.priceCents * i.quantity,
            0
          );
          const groupTax = Math.round(groupSubtotal * GST_RATE);
          if (groupTax > 0) {
            allLineItems.push({
              name: `GST (${g.storeName || "Seller"})`,
              unitAmount: groupTax,
              quantity: 1,
            });
          }
          const groupTotal = groupSubtotal + groupTax;
          if (g.stripeAccountId) {
            sellerAllocations.push({
              connectedAccountId: g.stripeAccountId,
              amount: estimateSellerPayoutCents(groupTotal),
            });
          }
        }

        const { url, sessionId } = await createCheckoutSession({
          lineItems: allLineItems,
          currency: "sgd",
          metadata: { buyer_id: userId },
        });

        // Save pending data to localStorage for checkout-complete
        localStorage.setItem(
          primaryPendingCheckoutKey(sessionId),
          JSON.stringify({
            buyerId: userId,
            sellerAllocations,
            pendingOrders,
          })
        );

        window.location.href = url;
        return;
      }

      // Non-Stripe path: create orders directly
      for (const po of pendingOrders) {
        await createOrder(po);
      }
      clearCart();
      router.push("/marketplace/my-orders");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Checkout failed"
      );
      setPlacing(false);
    }
  }

  if (items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-16 text-center">
        <p className="text-muted mb-4">Your cart is empty</p>
        <Link href="/marketplace">
          <Button>Browse Marketplace</Button>
        </Link>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-6 w-6 animate-spin text-muted" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-6 py-8">
      <Link
        href="/marketplace/cart"
        className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground mb-6 transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Cart
      </Link>

      <h1 className="text-2xl font-bold mb-6">Checkout</h1>

      {/* Stock warning */}
      {stockMessage && (
        <div className="bg-destructive/10 border border-destructive/20 rounded-lg p-4 mb-6 flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
          <p className="text-sm text-destructive">{stockMessage}</p>
        </div>
      )}

      {/* Order summary per seller */}
      <div className="space-y-4 mb-6">
        {groups.map((group) => {
          const groupSubtotal = group.items.reduce(
            (s, i) => s + i.priceCents * i.quantity,
            0
          );
          return (
            <Card key={group.sellerId}>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Store className="h-4 w-4 text-muted" />
                  {group.storeName || group.sellerName || "Seller"}
                  {group.stripeAccountId && (
                    <Badge variant="success" className="text-[10px]">
                      <CreditCard className="h-3 w-3 mr-0.5" />
                      Stripe
                    </Badge>
                  )}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {group.items.map((item) => (
                  <div key={item.listingId}>
                    <div className="flex justify-between text-sm">
                      <span>
                        {item.title} x {item.quantity}
                      </span>
                      <span className="font-medium">
                        {formatCents(item.priceCents * item.quantity)}
                      </span>
                    </div>

                    {/* Pickup slot selector for preorder items */}
                    {item.listingType === "preorder" &&
                      preorderSlots.has(item.listingId) && (
                        <div className="mt-2">
                          <Select
                            value={
                              selectedSlots.get(item.listingId) ?? ""
                            }
                            onValueChange={(v) =>
                              setSelectedSlots(
                                (prev) =>
                                  new Map(prev).set(item.listingId, v)
                              )
                            }
                          >
                            <SelectTrigger className="h-9 text-xs">
                              <SelectValue placeholder="Select pickup slot" />
                            </SelectTrigger>
                            <SelectContent>
                              {preorderSlots
                                .get(item.listingId)!
                                .map((slot) => (
                                  <SelectItem
                                    key={slot.id}
                                    value={slot.id}
                                  >
                                    {formatDate(slot.pickup_date)},{" "}
                                    {formatTime(slot.start_time)} -{" "}
                                    {formatTime(slot.end_time)}
                                  </SelectItem>
                                ))}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                  </div>
                ))}
                <Separator />
                <div className="flex justify-between text-sm">
                  <span className="text-muted">Subtotal</span>
                  <span>{formatCents(groupSubtotal)}</span>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Order total */}
      <Card>
        <CardContent className="p-6 space-y-2">
          <div className="flex justify-between text-sm">
            <span className="text-muted">Subtotal</span>
            <span>{formatCents(subtotalCents)}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted">Delivery</span>
            <span>{shippingCents === 0 ? "Self-pickup" : formatCents(shippingCents)}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-muted">GST (9%)</span>
            <span>{formatCents(taxCents)}</span>
          </div>
          <Separator />
          <div className="flex justify-between text-lg font-bold">
            <span>Total</span>
            <span>{formatCents(grandTotalCents)}</span>
          </div>

          {error && (
            <p className="text-sm text-destructive mt-2">{error}</p>
          )}

          <Button
            className="w-full h-12 text-base mt-4"
            disabled={
              placing ||
              !!stockMessage ||
              (hasPreorders && preordersMissing)
            }
            onClick={handlePlaceOrder}
          >
            {placing ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Processing...
              </>
            ) : useStripe ? (
              <>
                <CreditCard className="h-4 w-4 mr-2" />
                Pay {formatCents(grandTotalCents)}
              </>
            ) : (
              `Place Order — ${formatCents(grandTotalCents)}`
            )}
          </Button>

          <p className="text-xs text-muted-foreground text-center mt-3 leading-relaxed">
            By placing an order you agree to our{" "}
            <Link href={legalPaths.terms} className="font-medium text-primary underline-offset-2 hover:underline">
              Terms
            </Link>{" "}
            and{" "}
            <Link href={legalPaths.privacy} className="font-medium text-primary underline-offset-2 hover:underline">
              Privacy Policy
            </Link>
            .
          </p>

          {hasPreorders && preordersMissing && (
            <p className="text-xs text-warning text-center mt-2">
              Select a pickup slot for all pre-order items
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
