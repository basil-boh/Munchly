"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCart, type CartItem } from "@/contexts/cart-context";
import { formatCents } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  ArrowLeft,
  Minus,
  Plus,
  Trash2,
  ShoppingBag,
  Store,
} from "lucide-react";

function groupBySeller(
  items: CartItem[]
): { sellerId: string; sellerName: string | null; storeName: string | null; items: CartItem[] }[] {
  const map = new Map<
    string,
    {
      sellerId: string;
      sellerName: string | null;
      storeName: string | null;
      items: CartItem[];
    }
  >();
  for (const item of items) {
    let group = map.get(item.sellerId);
    if (!group) {
      group = {
        sellerId: item.sellerId,
        sellerName: item.sellerName,
        storeName: item.storeName,
        items: [],
      };
      map.set(item.sellerId, group);
    }
    group.items.push(item);
  }
  return Array.from(map.values());
}

export default function CartPage() {
  const router = useRouter();
  const { items, updateQuantity, removeItem, itemCount, totalCents } =
    useCart();

  if (items.length === 0) {
    return (
      <div className="max-w-3xl mx-auto px-6 py-16 text-center">
        <ShoppingBag className="h-12 w-12 text-muted mx-auto mb-4" />
        <h1 className="text-2xl font-bold mb-2">Your cart is empty</h1>
        <p className="text-muted mb-6">
          Browse the marketplace to find delicious homemade food
        </p>
        <Link href="/marketplace">
          <Button>Browse Marketplace</Button>
        </Link>
      </div>
    );
  }

  const groups = groupBySeller(items);

  return (
    <div className="max-w-3xl mx-auto px-6 py-8">
      <Link
        href="/marketplace"
        className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground mb-6 transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Continue Shopping
      </Link>

      <h1 className="text-2xl font-bold mb-6">
        Cart ({itemCount} item{itemCount !== 1 ? "s" : ""})
      </h1>

      {groups.length > 1 && (
        <p className="text-sm text-muted mb-4">
          Your cart has items from {groups.length} sellers. A separate
          order will be created for each.
        </p>
      )}

      <div className="space-y-6">
        {groups.map((group) => {
          const groupSubtotal = group.items.reduce(
            (sum, i) => sum + i.priceCents * i.quantity,
            0
          );
          return (
            <Card key={group.sellerId}>
              <CardHeader className="pb-3">
                <CardTitle className="text-base flex items-center gap-2">
                  <Store className="h-4 w-4 text-muted" />
                  {group.storeName || group.sellerName || "Seller"}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {group.items.map((item) => (
                  <div
                    key={item.listingId}
                    className="flex items-center gap-4"
                  >
                    {item.imageUrl && (
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        className="h-16 w-16 rounded-lg object-cover shrink-0"
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm truncate">
                        {item.title}
                      </p>
                      <p className="text-sm text-primary font-semibold">
                        {formatCents(item.priceCents)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() =>
                          item.quantity <= 1
                            ? removeItem(item.listingId)
                            : updateQuantity(
                                item.listingId,
                                item.quantity - 1
                              )
                        }
                        className="flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted hover:text-foreground transition-colors cursor-pointer"
                      >
                        {item.quantity <= 1 ? (
                          <Trash2 className="h-3.5 w-3.5 text-destructive" />
                        ) : (
                          <Minus className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <span className="w-8 text-center text-sm font-medium">
                        {item.quantity}
                      </span>
                      <button
                        onClick={() =>
                          updateQuantity(
                            item.listingId,
                            item.quantity + 1
                          )
                        }
                        className="flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted hover:text-foreground transition-colors cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <p className="text-sm font-semibold w-20 text-right shrink-0">
                      {formatCents(item.priceCents * item.quantity)}
                    </p>
                  </div>
                ))}
                <Separator />
                <div className="flex justify-between text-sm">
                  <span className="text-muted">Subtotal</span>
                  <span className="font-semibold">
                    {formatCents(groupSubtotal)}
                  </span>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Totals & checkout */}
      <Card className="mt-6">
        <CardContent className="p-6">
          <div className="flex justify-between text-lg font-bold mb-4">
            <span>Total</span>
            <span>{formatCents(totalCents)}</span>
          </div>
          <Button
            className="w-full h-12 text-base"
            onClick={() => router.push("/marketplace/checkout")}
          >
            Proceed to Checkout
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
