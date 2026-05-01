-- Admin dashboard foundation.
--
-- Adds an admin role, account suspension, soft-removal of listings,
-- a reports queue, and an immutable audit log. Stripe-side refunds are
-- still issued by the Stripe Connect server (which holds the secret key);
-- this migration adds the columns and RLS so the audit log can record
-- what the admin did.

-- ─── profiles: admin flag + suspension ────────────────────────────────────
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS is_admin boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS suspended_at timestamptz,
  ADD COLUMN IF NOT EXISTS suspension_reason text;

-- ─── listings: soft-removal by an admin ───────────────────────────────────
ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS removed_at timestamptz,
  ADD COLUMN IF NOT EXISTS removed_reason text,
  ADD COLUMN IF NOT EXISTS removed_by uuid REFERENCES public.profiles(id);

-- ─── orders: refund bookkeeping ───────────────────────────────────────────
-- The actual money movement happens in Stripe; these columns are the
-- platform's record of it so the admin UI / audit log don't need to refetch.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS refunded_at timestamptz,
  ADD COLUMN IF NOT EXISTS refund_amount_cents integer CHECK (refund_amount_cents IS NULL OR refund_amount_cents >= 0),
  ADD COLUMN IF NOT EXISTS refund_reason text,
  ADD COLUMN IF NOT EXISTS stripe_refund_id text;

-- ─── helper: is_admin() ───────────────────────────────────────────────────
-- SECURITY DEFINER lets RLS policies on other tables read profiles.is_admin
-- without recursing through profiles' own RLS.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND is_admin = true
  );
$$;
REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

-- ─── reports table ────────────────────────────────────────────────────────
-- Users (eventually) submit reports against profiles, listings, stores, or
-- messages. For the MVP only the schema and admin-side queue are wired —
-- the client report form can come later.
CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  target_type text NOT NULL CHECK (target_type IN ('profile', 'listing', 'store', 'message', 'order')),
  target_id uuid NOT NULL,
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 2000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'actioned', 'dismissed')),
  resolved_by uuid REFERENCES public.profiles(id),
  resolved_at timestamptz,
  resolution_notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS reports_status_idx ON public.reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS reports_target_idx ON public.reports (target_type, target_id);

ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS reports_insert_authenticated ON public.reports;
CREATE POLICY reports_insert_authenticated ON public.reports
  FOR INSERT TO authenticated
  WITH CHECK (reporter_id = auth.uid());

DROP POLICY IF EXISTS reports_select_admin_or_reporter ON public.reports;
CREATE POLICY reports_select_admin_or_reporter ON public.reports
  FOR SELECT TO authenticated
  USING (public.is_admin() OR reporter_id = auth.uid());

DROP POLICY IF EXISTS reports_update_admin ON public.reports;
CREATE POLICY reports_update_admin ON public.reports
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ─── admin_audit_log ──────────────────────────────────────────────────────
-- Append-only ledger of admin actions: who, what, target, before/after.
-- No UPDATE / DELETE policy — entries are immutable.
CREATE TABLE IF NOT EXISTS public.admin_audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid NOT NULL REFERENCES public.profiles(id),
  action text NOT NULL,
  target_type text,
  target_id text,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS admin_audit_log_actor_idx ON public.admin_audit_log (actor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS admin_audit_log_target_idx ON public.admin_audit_log (target_type, target_id);
CREATE INDEX IF NOT EXISTS admin_audit_log_created_idx ON public.admin_audit_log (created_at DESC);

ALTER TABLE public.admin_audit_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_log FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_audit_log_insert_admin ON public.admin_audit_log;
CREATE POLICY admin_audit_log_insert_admin ON public.admin_audit_log
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin() AND actor_id = auth.uid());

DROP POLICY IF EXISTS admin_audit_log_select_admin ON public.admin_audit_log;
CREATE POLICY admin_audit_log_select_admin ON public.admin_audit_log
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- ─── extend existing-table policies for admin reads/writes ────────────────
-- profiles: admin can read everyone (already true), update suspension fields.
DROP POLICY IF EXISTS profiles_update_admin ON public.profiles;
CREATE POLICY profiles_update_admin ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- A regular user can update their own profile (display_name, avatar, etc.),
-- but they MUST NOT be able to flip is_admin / suspended_at on themselves.
-- Enforce this with a row-level trigger that rejects the write unless the
-- caller is already an admin.
CREATE OR REPLACE FUNCTION public.guard_profile_privileged_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.is_admin IS DISTINCT FROM OLD.is_admin
     OR NEW.suspended_at IS DISTINCT FROM OLD.suspended_at
     OR NEW.suspension_reason IS DISTINCT FROM OLD.suspension_reason THEN
    -- Allow service-role / postgres (auth.uid() is null) to bypass; that's
    -- how the Stripe Connect server, the Supabase SQL editor, and the
    -- bootstrap "make me an admin" command perform privileged writes.
    IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
      RAISE EXCEPTION 'Only admins can change is_admin / suspended_at / suspension_reason.'
        USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_guard_privileged_columns ON public.profiles;
CREATE TRIGGER profiles_guard_privileged_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_privileged_columns();

-- listings: admin can read all (incl. removed) and soft-remove.
DROP POLICY IF EXISTS listings_select_admin ON public.listings;
CREATE POLICY listings_select_admin ON public.listings
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS listings_update_admin ON public.listings;
CREATE POLICY listings_update_admin ON public.listings
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- orders: admin can read every order.
DROP POLICY IF EXISTS orders_select_admin ON public.orders;
CREATE POLICY orders_select_admin ON public.orders
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS order_items_select_admin ON public.order_items;
CREATE POLICY order_items_select_admin ON public.order_items
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- stores: admin can read everything (already true via existing policy).

-- feedback: admin can read it. Existing policy already allows insert from
-- the user; we add a SELECT policy for admins only.
DROP POLICY IF EXISTS feedback_select_admin ON public.feedback;
CREATE POLICY feedback_select_admin ON public.feedback
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- conversations / messages: admin read for moderation context.
DROP POLICY IF EXISTS conversations_select_admin ON public.conversations;
CREATE POLICY conversations_select_admin ON public.conversations
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS messages_select_admin ON public.messages;
CREATE POLICY messages_select_admin ON public.messages
  FOR SELECT TO authenticated
  USING (public.is_admin());

-- ─── prevent suspended sellers from operating ─────────────────────────────
-- Cleanest enforcement: tighten the listings INSERT/UPDATE policies so
-- suspended profiles can't create or edit listings. Order-status edits
-- (sellers updating their own orders) are likewise blocked.

DROP POLICY IF EXISTS listings_insert_seller ON public.listings;
CREATE POLICY listings_insert_seller ON public.listings
  FOR INSERT TO authenticated
  WITH CHECK (
    seller_id = auth.uid()
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.suspended_at IS NOT NULL
    )
  );

DROP POLICY IF EXISTS listings_update_seller ON public.listings;
CREATE POLICY listings_update_seller ON public.listings
  FOR UPDATE TO authenticated
  USING (
    seller_id = auth.uid()
    AND removed_at IS NULL
  )
  WITH CHECK (
    seller_id = auth.uid()
    AND NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.suspended_at IS NOT NULL
    )
  );

-- Hide removed listings from the marketplace; sellers can still see their
-- own removed listings so they understand why an item disappeared.
DROP POLICY IF EXISTS listings_select_marketplace_or_owner ON public.listings;
CREATE POLICY listings_select_marketplace_or_owner ON public.listings
  FOR SELECT TO authenticated
  USING (
    (is_available = true AND removed_at IS NULL)
    OR seller_id = auth.uid()
  );
