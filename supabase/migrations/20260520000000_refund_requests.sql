-- Buyer / seller initiated refunds.
--
-- Builds on the admin_dashboard migration's order refund columns. Adds:
--   • orders.refund_status — denormalised state so list screens can show a
--     badge without joining refund_requests
--   • refund_requests — the request / review queue. Holds buyer "request a
--     refund" asks (reviewed by an admin), and auto_processed rows for
--     instant cancellations (buyer in-window cancel, seller cancel).
--
-- The actual money movement still happens in the Stripe Connect server via
-- stripe.refunds.create() — this migration only adds the platform's record
-- and the RLS so each surface (buyer / seller / admin) sees the right rows.

-- ─── orders: refund_status ────────────────────────────────────────────────
-- none      → no refund activity
-- requested → a buyer filed a request that is awaiting admin review
-- refunded  → money has been returned (full refund issued)
-- rejected  → an admin declined the buyer's request
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS refund_status text NOT NULL DEFAULT 'none'
    CHECK (refund_status IN ('none', 'requested', 'refunded', 'rejected'));

-- ─── refund_requests ──────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.refund_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  -- Who triggered it. NULL-able so deleting a profile doesn't erase history.
  requested_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  requester_role text NOT NULL CHECK (requester_role IN ('buyer', 'seller', 'admin')),
  reason text CHECK (reason IS NULL OR char_length(reason) BETWEEN 1 AND 2000),
  amount_cents integer NOT NULL CHECK (amount_cents >= 0),
  -- pending        → awaiting admin review (buyer out-of-window request)
  -- approved       → admin approved, refund issued
  -- rejected       → admin declined
  -- auto_processed → instant refund (in-window buyer cancel / seller cancel)
  -- failed         → refund attempt errored at Stripe; needs ops attention
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'auto_processed', 'failed')),
  reviewed_by uuid REFERENCES public.profiles(id),
  reviewed_at timestamptz,
  decision_note text,
  stripe_refund_id text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS refund_requests_status_idx
  ON public.refund_requests (status, created_at DESC);
CREATE INDEX IF NOT EXISTS refund_requests_order_idx
  ON public.refund_requests (order_id);
CREATE INDEX IF NOT EXISTS refund_requests_requester_idx
  ON public.refund_requests (requested_by, created_at DESC);

-- At most one OPEN (pending) request per order — a buyer can't spam the queue.
CREATE UNIQUE INDEX IF NOT EXISTS refund_requests_one_pending_per_order
  ON public.refund_requests (order_id)
  WHERE status = 'pending';

ALTER TABLE public.refund_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refund_requests FORCE ROW LEVEL SECURITY;

-- SELECT: the order's buyer, the order's seller, the requester, or any admin.
DROP POLICY IF EXISTS refund_requests_select ON public.refund_requests;
CREATE POLICY refund_requests_select ON public.refund_requests
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR requested_by = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = refund_requests.order_id
        AND (o.buyer_id = auth.uid() OR o.seller_id = auth.uid())
    )
  );

-- UPDATE: admin only (approve / reject). Inserts and the money-moving updates
-- all go through the Stripe Connect server with the service-role key, which
-- bypasses RLS — so there is intentionally no INSERT/DELETE policy for
-- `authenticated`: clients can never create a request except via the server
-- endpoint, which enforces eligibility.
DROP POLICY IF EXISTS refund_requests_update_admin ON public.refund_requests;
CREATE POLICY refund_requests_update_admin ON public.refund_requests
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ─── guard: order refund columns are server-managed ───────────────────────
-- Buyers and sellers can already UPDATE their own orders (status changes via
-- the marketplace client). Without a guard, a crafted client request could
-- set refunded_at / refund_status = 'refunded' with no real Stripe refund.
-- Block any change to the refund columns unless the writer is the service
-- role (the Stripe Connect server) — i.e. auth.uid() IS NULL.
CREATE OR REPLACE FUNCTION public.guard_order_refund_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (NEW.refund_status       IS DISTINCT FROM OLD.refund_status
   OR NEW.refunded_at         IS DISTINCT FROM OLD.refunded_at
   OR NEW.refund_amount_cents IS DISTINCT FROM OLD.refund_amount_cents
   OR NEW.refund_reason       IS DISTINCT FROM OLD.refund_reason
   OR NEW.stripe_refund_id    IS DISTINCT FROM OLD.stripe_refund_id)
  THEN
    IF auth.uid() IS NOT NULL THEN
      RAISE EXCEPTION 'Refund columns are server-managed and cannot be set by clients.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_guard_refund_columns ON public.orders;
CREATE TRIGGER orders_guard_refund_columns
  BEFORE UPDATE ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.guard_order_refund_columns();
