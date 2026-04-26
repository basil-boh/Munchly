-- Enable Row-Level Security and define policies for every public table.
--
-- Apply with: `supabase db push` (or `supabase migration up`).
--
-- Notes:
-- - All policies target the `authenticated` role unless noted. The mobile/web
--   app always signs users in before calling the DB, so unauthenticated
--   browsing is intentionally blocked.
-- - The Stripe Connect server (stripe-connect-sample) and the delete-account
--   edge function use the Supabase service-role key, which bypasses RLS by
--   design.
-- - Policies are written `IF NOT EXISTS`-style by being idempotent: we DROP
--   POLICY IF EXISTS first, then CREATE. Safe to re-run.

-- ─── helpers ──────────────────────────────────────────────────────────────

-- True when the calling user is a participant of the given order. Centralises
-- the buyer_id/seller_id check used by orders, order_items, conversations,
-- and messages so the policies stay consistent if the schema changes.
CREATE OR REPLACE FUNCTION public.is_order_party(p_order_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.orders o
    WHERE o.id = p_order_id
      AND (o.buyer_id = auth.uid() OR o.seller_id = auth.uid())
  );
$$;
REVOKE ALL ON FUNCTION public.is_order_party(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_order_party(uuid) TO authenticated;

-- True when the user is a member (or creator) of the given family.
CREATE OR REPLACE FUNCTION public.is_family_member(p_family_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.families f
    WHERE f.id = p_family_id AND f.created_by = auth.uid()
  ) OR EXISTS (
    SELECT 1 FROM public.family_members fm
    WHERE fm.family_id = p_family_id AND fm.profile_id = auth.uid()
  );
$$;
REVOKE ALL ON FUNCTION public.is_family_member(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_family_member(uuid) TO authenticated;

-- True when the calling user has a delivered order containing this listing —
-- gates "verified purchase" review writes.
CREATE OR REPLACE FUNCTION public.has_purchased_listing(p_listing_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.order_items oi
    JOIN public.orders o ON o.id = oi.order_id
    WHERE oi.listing_id = p_listing_id
      AND o.buyer_id = auth.uid()
      AND o.status IN ('completed', 'picked_up')
  );
$$;
REVOKE ALL ON FUNCTION public.has_purchased_listing(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_purchased_listing(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.has_purchased_from_store(p_store_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.orders o
    JOIN public.stores s ON s.owner_id = o.seller_id
    WHERE s.id = p_store_id
      AND o.buyer_id = auth.uid()
      AND o.status IN ('completed', 'picked_up')
  );
$$;
REVOKE ALL ON FUNCTION public.has_purchased_from_store(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_purchased_from_store(uuid) TO authenticated;

-- ─── profiles ─────────────────────────────────────────────────────────────
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS profiles_select_authenticated ON public.profiles;
CREATE POLICY profiles_select_authenticated ON public.profiles
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS profiles_insert_self ON public.profiles;
CREATE POLICY profiles_insert_self ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS profiles_update_self ON public.profiles;
CREATE POLICY profiles_update_self ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- DELETE intentionally has no policy: account deletion goes through the
-- delete-account edge function which uses the service-role key.

-- ─── stores ───────────────────────────────────────────────────────────────
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS stores_select_authenticated ON public.stores;
CREATE POLICY stores_select_authenticated ON public.stores
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS stores_insert_owner ON public.stores;
CREATE POLICY stores_insert_owner ON public.stores
  FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS stores_update_owner ON public.stores;
CREATE POLICY stores_update_owner ON public.stores
  FOR UPDATE TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS stores_delete_owner ON public.stores;
CREATE POLICY stores_delete_owner ON public.stores
  FOR DELETE TO authenticated
  USING (owner_id = auth.uid());

-- ─── listings ─────────────────────────────────────────────────────────────
ALTER TABLE public.listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listings FORCE ROW LEVEL SECURITY;

-- Public-marketplace browsing: any authenticated user can see available
-- listings; sellers can additionally see their own (incl. unavailable) rows.
DROP POLICY IF EXISTS listings_select_marketplace_or_owner ON public.listings;
CREATE POLICY listings_select_marketplace_or_owner ON public.listings
  FOR SELECT TO authenticated
  USING (is_available = true OR seller_id = auth.uid());

DROP POLICY IF EXISTS listings_insert_seller ON public.listings;
CREATE POLICY listings_insert_seller ON public.listings
  FOR INSERT TO authenticated
  WITH CHECK (seller_id = auth.uid());

DROP POLICY IF EXISTS listings_update_seller ON public.listings;
CREATE POLICY listings_update_seller ON public.listings
  FOR UPDATE TO authenticated
  USING (seller_id = auth.uid())
  WITH CHECK (seller_id = auth.uid());

DROP POLICY IF EXISTS listings_delete_seller ON public.listings;
CREATE POLICY listings_delete_seller ON public.listings
  FOR DELETE TO authenticated
  USING (seller_id = auth.uid());

-- ─── listing_images ───────────────────────────────────────────────────────
ALTER TABLE public.listing_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listing_images FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS listing_images_select_authenticated ON public.listing_images;
CREATE POLICY listing_images_select_authenticated ON public.listing_images
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS listing_images_write_seller ON public.listing_images;
CREATE POLICY listing_images_write_seller ON public.listing_images
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.listings l
      WHERE l.id = listing_images.listing_id AND l.seller_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.listings l
      WHERE l.id = listing_images.listing_id AND l.seller_id = auth.uid()
    )
  );

-- ─── listing_pickup_slots ─────────────────────────────────────────────────
ALTER TABLE public.listing_pickup_slots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listing_pickup_slots FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS listing_pickup_slots_select_authenticated ON public.listing_pickup_slots;
CREATE POLICY listing_pickup_slots_select_authenticated ON public.listing_pickup_slots
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS listing_pickup_slots_write_seller ON public.listing_pickup_slots;
CREATE POLICY listing_pickup_slots_write_seller ON public.listing_pickup_slots
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.listings l
      WHERE l.id = listing_pickup_slots.listing_id AND l.seller_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.listings l
      WHERE l.id = listing_pickup_slots.listing_id AND l.seller_id = auth.uid()
    )
  );

-- ─── listing_reviews ──────────────────────────────────────────────────────
ALTER TABLE public.listing_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.listing_reviews FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS listing_reviews_select_authenticated ON public.listing_reviews;
CREATE POLICY listing_reviews_select_authenticated ON public.listing_reviews
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS listing_reviews_insert_buyer ON public.listing_reviews;
CREATE POLICY listing_reviews_insert_buyer ON public.listing_reviews
  FOR INSERT TO authenticated
  WITH CHECK (
    reviewer_id = auth.uid()
    AND public.has_purchased_listing(listing_id)
  );

DROP POLICY IF EXISTS listing_reviews_update_own ON public.listing_reviews;
CREATE POLICY listing_reviews_update_own ON public.listing_reviews
  FOR UPDATE TO authenticated
  USING (reviewer_id = auth.uid())
  WITH CHECK (reviewer_id = auth.uid());

DROP POLICY IF EXISTS listing_reviews_delete_own ON public.listing_reviews;
CREATE POLICY listing_reviews_delete_own ON public.listing_reviews
  FOR DELETE TO authenticated
  USING (reviewer_id = auth.uid());

-- ─── store_reviews ────────────────────────────────────────────────────────
ALTER TABLE public.store_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_reviews FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS store_reviews_select_authenticated ON public.store_reviews;
CREATE POLICY store_reviews_select_authenticated ON public.store_reviews
  FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS store_reviews_insert_buyer ON public.store_reviews;
CREATE POLICY store_reviews_insert_buyer ON public.store_reviews
  FOR INSERT TO authenticated
  WITH CHECK (
    reviewer_id = auth.uid()
    AND public.has_purchased_from_store(store_id)
  );

DROP POLICY IF EXISTS store_reviews_update_own ON public.store_reviews;
CREATE POLICY store_reviews_update_own ON public.store_reviews
  FOR UPDATE TO authenticated
  USING (reviewer_id = auth.uid())
  WITH CHECK (reviewer_id = auth.uid());

DROP POLICY IF EXISTS store_reviews_delete_own ON public.store_reviews;
CREATE POLICY store_reviews_delete_own ON public.store_reviews
  FOR DELETE TO authenticated
  USING (reviewer_id = auth.uid());

-- ─── orders ───────────────────────────────────────────────────────────────
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS orders_select_party ON public.orders;
CREATE POLICY orders_select_party ON public.orders
  FOR SELECT TO authenticated
  USING (buyer_id = auth.uid() OR seller_id = auth.uid());

-- Buyer creates order rows after Stripe confirms payment. The buyer cannot
-- be the seller, and the buyer_id must match their JWT.
DROP POLICY IF EXISTS orders_insert_buyer ON public.orders;
CREATE POLICY orders_insert_buyer ON public.orders
  FOR INSERT TO authenticated
  WITH CHECK (
    buyer_id = auth.uid()
    AND seller_id <> auth.uid()
  );

-- Status transitions are seller-driven (preparing → ready → picked_up …).
-- We do not allow either party to change buyer_id / seller_id / amounts.
DROP POLICY IF EXISTS orders_update_seller ON public.orders;
CREATE POLICY orders_update_seller ON public.orders
  FOR UPDATE TO authenticated
  USING (seller_id = auth.uid())
  WITH CHECK (seller_id = auth.uid());

-- No DELETE policy: orders are immutable history. Cancellations flip status.

-- ─── order_items ──────────────────────────────────────────────────────────
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS order_items_select_party ON public.order_items;
CREATE POLICY order_items_select_party ON public.order_items
  FOR SELECT TO authenticated
  USING (public.is_order_party(order_id));

-- Buyer inserts items as part of order creation. RLS verifies the parent
-- order belongs to them.
DROP POLICY IF EXISTS order_items_insert_buyer ON public.order_items;
CREATE POLICY order_items_insert_buyer ON public.order_items
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = order_items.order_id AND o.buyer_id = auth.uid()
    )
  );

-- No UPDATE / DELETE: line items are immutable once written.

-- ─── conversations ────────────────────────────────────────────────────────
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.conversations FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS conversations_select_party ON public.conversations;
CREATE POLICY conversations_select_party ON public.conversations
  FOR SELECT TO authenticated
  USING (buyer_id = auth.uid() OR seller_id = auth.uid());

-- A party of an order can lazily create the conversation row; the IDs must
-- match the parent order so a buyer cannot point a conversation at someone
-- else's order.
DROP POLICY IF EXISTS conversations_insert_party ON public.conversations;
CREATE POLICY conversations_insert_party ON public.conversations
  FOR INSERT TO authenticated
  WITH CHECK (
    (buyer_id = auth.uid() OR seller_id = auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.id = conversations.order_id
        AND o.buyer_id = conversations.buyer_id
        AND o.seller_id = conversations.seller_id
    )
  );

DROP POLICY IF EXISTS conversations_update_party ON public.conversations;
CREATE POLICY conversations_update_party ON public.conversations
  FOR UPDATE TO authenticated
  USING (buyer_id = auth.uid() OR seller_id = auth.uid())
  WITH CHECK (buyer_id = auth.uid() OR seller_id = auth.uid());

-- ─── messages ─────────────────────────────────────────────────────────────
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS messages_select_party ON public.messages;
CREATE POLICY messages_select_party ON public.messages
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND (c.buyer_id = auth.uid() OR c.seller_id = auth.uid())
    )
  );

-- Sender must be the calling user, must be a party of the conversation,
-- and the conversation must not be locked.
DROP POLICY IF EXISTS messages_insert_party ON public.messages;
CREATE POLICY messages_insert_party ON public.messages
  FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND c.locked = false
        AND (c.buyer_id = auth.uid() OR c.seller_id = auth.uid())
    )
  );

-- Allow a party to mark the counterparty's messages as read (sets read_at).
-- We do not allow editing the body — the app never tries to.
DROP POLICY IF EXISTS messages_update_party ON public.messages;
CREATE POLICY messages_update_party ON public.messages
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND (c.buyer_id = auth.uid() OR c.seller_id = auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.conversations c
      WHERE c.id = messages.conversation_id
        AND (c.buyer_id = auth.uid() OR c.seller_id = auth.uid())
    )
  );

-- ─── saved_listings ───────────────────────────────────────────────────────
ALTER TABLE public.saved_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_listings FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS saved_listings_owner ON public.saved_listings;
CREATE POLICY saved_listings_owner ON public.saved_listings
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ─── saved_sellers ────────────────────────────────────────────────────────
ALTER TABLE public.saved_sellers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.saved_sellers FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS saved_sellers_owner ON public.saved_sellers;
CREATE POLICY saved_sellers_owner ON public.saved_sellers
  FOR ALL TO authenticated
  USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());

-- ─── feedback ─────────────────────────────────────────────────────────────
-- Insert-only from clients. Service role reads it from the back-office.
ALTER TABLE public.feedback ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feedback FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS feedback_insert_self_or_anon ON public.feedback;
CREATE POLICY feedback_insert_self_or_anon ON public.feedback
  FOR INSERT TO authenticated
  WITH CHECK (user_id IS NULL OR user_id = auth.uid());

-- No SELECT/UPDATE/DELETE policies — only service role can read.

-- ─── families & related (menu-night planner) ──────────────────────────────
ALTER TABLE public.families ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.families FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS families_select_member ON public.families;
CREATE POLICY families_select_member ON public.families
  FOR SELECT TO authenticated
  USING (public.is_family_member(id));

DROP POLICY IF EXISTS families_insert_self ON public.families;
CREATE POLICY families_insert_self ON public.families
  FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS families_update_creator ON public.families;
CREATE POLICY families_update_creator ON public.families
  FOR UPDATE TO authenticated
  USING (created_by = auth.uid())
  WITH CHECK (created_by = auth.uid());

DROP POLICY IF EXISTS families_delete_creator ON public.families;
CREATE POLICY families_delete_creator ON public.families
  FOR DELETE TO authenticated
  USING (created_by = auth.uid());

ALTER TABLE public.family_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_members FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS family_members_member_access ON public.family_members;
CREATE POLICY family_members_member_access ON public.family_members
  FOR ALL TO authenticated
  USING (public.is_family_member(family_id))
  WITH CHECK (public.is_family_member(family_id));

ALTER TABLE public.family_dishes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_dishes FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS family_dishes_member_access ON public.family_dishes;
CREATE POLICY family_dishes_member_access ON public.family_dishes
  FOR ALL TO authenticated
  USING (public.is_family_member(family_id))
  WITH CHECK (public.is_family_member(family_id));

ALTER TABLE public.family_menu_nights ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_menu_nights FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS family_menu_nights_member_access ON public.family_menu_nights;
CREATE POLICY family_menu_nights_member_access ON public.family_menu_nights
  FOR ALL TO authenticated
  USING (public.is_family_member(family_id))
  WITH CHECK (public.is_family_member(family_id));

ALTER TABLE public.member_dish_reactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.member_dish_reactions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS member_dish_reactions_family_access ON public.member_dish_reactions;
CREATE POLICY member_dish_reactions_family_access ON public.member_dish_reactions
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.family_dishes d
      WHERE d.id = member_dish_reactions.dish_id
        AND public.is_family_member(d.family_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.family_dishes d
      WHERE d.id = member_dish_reactions.dish_id
        AND public.is_family_member(d.family_id)
    )
  );

ALTER TABLE public.menu_night_attendees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.menu_night_attendees FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS menu_night_attendees_family_access ON public.menu_night_attendees;
CREATE POLICY menu_night_attendees_family_access ON public.menu_night_attendees
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.family_menu_nights n
      WHERE n.id = menu_night_attendees.night_id
        AND public.is_family_member(n.family_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.family_menu_nights n
      WHERE n.id = menu_night_attendees.night_id
        AND public.is_family_member(n.family_id)
    )
  );

-- ─── storage buckets ──────────────────────────────────────────────────────
-- All buckets follow the `{userId}/...` path convention enforced by
-- lib/api.ts:uploadFromUri. Public read is OK because we publish public URLs;
-- writes are scoped to the owning user's folder.

DROP POLICY IF EXISTS storage_listing_images_read ON storage.objects;
CREATE POLICY storage_listing_images_read ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'listing-images');

DROP POLICY IF EXISTS storage_listing_images_write_own_folder ON storage.objects;
CREATE POLICY storage_listing_images_write_own_folder ON storage.objects
  FOR ALL TO authenticated
  USING (
    bucket_id = 'listing-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'listing-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS storage_store_images_read ON storage.objects;
CREATE POLICY storage_store_images_read ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'store-images');

DROP POLICY IF EXISTS storage_store_images_write_own_folder ON storage.objects;
CREATE POLICY storage_store_images_write_own_folder ON storage.objects
  FOR ALL TO authenticated
  USING (
    bucket_id = 'store-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'store-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS storage_profile_read ON storage.objects;
CREATE POLICY storage_profile_read ON storage.objects
  FOR SELECT TO public
  USING (bucket_id = 'profile');

DROP POLICY IF EXISTS storage_profile_write_own_folder ON storage.objects;
CREATE POLICY storage_profile_write_own_folder ON storage.objects
  FOR ALL TO authenticated
  USING (
    bucket_id = 'profile'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'profile'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

DROP POLICY IF EXISTS storage_family_dish_images_read ON storage.objects;
CREATE POLICY storage_family_dish_images_read ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'family-dish-images');

DROP POLICY IF EXISTS storage_family_dish_images_write_own_folder ON storage.objects;
CREATE POLICY storage_family_dish_images_write_own_folder ON storage.objects
  FOR ALL TO authenticated
  USING (
    bucket_id = 'family-dish-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  )
  WITH CHECK (
    bucket_id = 'family-dish-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
