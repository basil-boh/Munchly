-- Move order creation server-side.
--
-- After this migration, only the Stripe Connect server (using the
-- service-role key) can insert into orders / order_items. Clients still
-- read their own orders via the existing SELECT policies.
--
-- Why: amounts on orders are now read from session.metadata.allocations
-- in the Stripe server, not from the client. Removing the buyer-side
-- INSERT policy enforces this at the database layer so a malicious
-- client cannot bypass the server endpoint.

-- ─── orders.stripe_session_id ──────────────────────────────────────────────
-- Idempotency anchor: /api/checkout/finalize is safe to retry because
-- (stripe_session_id, seller_id) uniquely identifies one order row.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS stripe_session_id text;

CREATE UNIQUE INDEX IF NOT EXISTS orders_stripe_session_seller_idx
  ON public.orders (stripe_session_id, seller_id)
  WHERE stripe_session_id IS NOT NULL;

-- ─── drop client INSERT policies ──────────────────────────────────────────
-- Service-role bypasses RLS, so the Stripe server can still insert.
DROP POLICY IF EXISTS orders_insert_buyer ON public.orders;
DROP POLICY IF EXISTS order_items_insert_buyer ON public.order_items;
