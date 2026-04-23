"use client";

import { Suspense, useEffect, useState, useRef } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { useCart } from "@/contexts/cart-context";
import { createOrder } from "@/lib/api";
import type { OrderStatus } from "@/lib/types";
import {
  getCheckoutSession,
  createPostPaymentTransfers,
  isStripeConfigured,
} from "@/lib/stripe";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CheckCircle, XCircle, Loader2, ShoppingBag } from "lucide-react";
import {
  legacyPendingCheckoutKey,
  migrateLegacyCheckoutKeys,
  primaryCheckoutDoneKey,
  primaryPendingCheckoutKey,
} from "@/lib/checkout-storage";

type Phase = "loading" | "success" | "error";

export default function CheckoutCompletePage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-6 w-6 animate-spin text-muted" />
        </div>
      }
    >
      <CheckoutCompleteInner />
    </Suspense>
  );
}

function CheckoutCompleteInner() {
  const searchParams = useSearchParams();
  const sessionId = searchParams.get("session_id");
  const { clearCart } = useCart();
  const [phase, setPhase] = useState<Phase>("loading");
  const [errorMsg, setErrorMsg] = useState("");
  const processedRef = useRef(false);

  useEffect(() => {
    if (!sessionId || processedRef.current) return;
    processedRef.current = true;

    async function process() {
      if (!sessionId) return;
      const sid = sessionId;
      migrateLegacyCheckoutKeys(sid);
      const doneKey = primaryCheckoutDoneKey(sid);
      const pendingKey = primaryPendingCheckoutKey(sid);

      // Already processed
      if (localStorage.getItem(doneKey) === "1") {
        clearCart();
        setPhase("success");
        return;
      }

      try {
        // Verify Stripe payment
        if (isStripeConfigured) {
          const session = await getCheckoutSession(sid);
          if (session.paymentStatus !== "paid") {
            throw new Error("Payment was not completed.");
          }
        }

        // Get pending data
        const raw = localStorage.getItem(pendingKey);
        if (!raw) {
          throw new Error(
            "Checkout data not found. If you already completed this order, check your orders page."
          );
        }

        const { buyerId, sellerAllocations, pendingOrders } =
          JSON.parse(raw) as {
            buyerId: string;
            sellerAllocations: {
              connectedAccountId: string;
              amount: number;
            }[];
            pendingOrders: Parameters<typeof createOrder>[0][];
          };

        // Verify current user matches
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!user || user.id !== buyerId) {
          throw new Error("Session mismatch. Please sign in again.");
        }

        // Create transfers (best-effort)
        if (
          sellerAllocations.length > 0 &&
          isStripeConfigured
        ) {
          try {
            await createPostPaymentTransfers({
              sessionId: sid,
              transfers: sellerAllocations,
            });
          } catch (err) {
            console.error("Transfer error (non-fatal):", err);
          }
        }

        // Create orders
        for (const po of pendingOrders) {
          await createOrder({
            ...po,
            status: "confirmed" as OrderStatus,
          });
        }

        // Mark done and cleanup
        localStorage.setItem(doneKey, "1");
        localStorage.removeItem(pendingKey);
        localStorage.removeItem(legacyPendingCheckoutKey(sid));
        clearCart();
        setPhase("success");
      } catch (err) {
        setErrorMsg(
          err instanceof Error ? err.message : "Something went wrong"
        );
        setPhase("error");
      }
    }

    process();
  }, [sessionId, clearCart]);

  return (
    <div className="max-w-lg mx-auto px-6 py-16">
      <Card>
        <CardContent className="p-8 text-center">
          {phase === "loading" && (
            <>
              <Loader2 className="h-12 w-12 text-primary mx-auto mb-4 animate-spin" />
              <h1 className="text-xl font-bold mb-2">
                Finalizing your order...
              </h1>
              <p className="text-sm text-muted">
                Please wait while we confirm your payment and create
                your order.
              </p>
            </>
          )}

          {phase === "success" && (
            <>
              <CheckCircle className="h-12 w-12 text-success mx-auto mb-4" />
              <h1 className="text-xl font-bold mb-2">
                Order placed!
              </h1>
              <p className="text-sm text-muted mb-6">
                Your payment was successful and your order has been
                sent to the seller. You can track the status from
                your orders page.
              </p>
              <div className="flex gap-3 justify-center">
                <Link href="/marketplace/my-orders">
                  <Button>
                    <ShoppingBag className="h-4 w-4 mr-1" />
                    View Orders
                  </Button>
                </Link>
                <Link href="/marketplace">
                  <Button variant="outline">
                    Continue Shopping
                  </Button>
                </Link>
              </div>
            </>
          )}

          {phase === "error" && (
            <>
              <XCircle className="h-12 w-12 text-destructive mx-auto mb-4" />
              <h1 className="text-xl font-bold mb-2">
                Something went wrong
              </h1>
              <p className="text-sm text-muted mb-6">{errorMsg}</p>
              <div className="flex gap-3 justify-center">
                <Link href="/marketplace/my-orders">
                  <Button variant="outline">Check Orders</Button>
                </Link>
                <Link href="/marketplace">
                  <Button variant="outline">
                    Back to Marketplace
                  </Button>
                </Link>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
