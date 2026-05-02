-- Performance indexes on foreign-key + sort columns.
--
-- Postgres does NOT auto-index FK columns; without these, every join/filter
-- on (e.g.) listings.seller_id is a sequential scan that gets worse as the
-- table grows. The indexes here cover the hot paths identified in the
-- production-readiness audit:
--   * marketplace browse (listings.is_available + created_at)
--   * seller dashboard (listings.seller_id, orders.seller_id)
--   * buyer history (orders.buyer_id)
--   * chat (messages.conversation_id, conversations.{buyer,seller}_id)
--   * listing/store detail (reviews + images + pickup slots by parent id)
--   * saves (saved_listings.user_id, saved_sellers.user_id)
--   * family feature (family_members.family_id, etc.)
--
-- All `CREATE INDEX IF NOT EXISTS` so the migration is idempotent.

-- ── listings ────────────────────────────────────────────────
create index if not exists listings_seller_id_idx
  on public.listings (seller_id);
create index if not exists listings_available_created_idx
  on public.listings (is_available, created_at desc);
create index if not exists listings_created_at_idx
  on public.listings (created_at desc);

-- ── listing_images / listing_pickup_slots / listing_reviews ──
create index if not exists listing_images_listing_id_idx
  on public.listing_images (listing_id);
create index if not exists listing_pickup_slots_listing_id_idx
  on public.listing_pickup_slots (listing_id);
create index if not exists listing_reviews_listing_id_idx
  on public.listing_reviews (listing_id);
create index if not exists listing_reviews_reviewer_id_idx
  on public.listing_reviews (reviewer_id);

-- ── orders / order_items ─────────────────────────────────────
create index if not exists orders_buyer_id_idx
  on public.orders (buyer_id, created_at desc);
create index if not exists orders_seller_id_idx
  on public.orders (seller_id, created_at desc);
create index if not exists orders_status_idx
  on public.orders (status, created_at desc);
create index if not exists order_items_order_id_idx
  on public.order_items (order_id);
create index if not exists order_items_listing_id_idx
  on public.order_items (listing_id);

-- ── stores / store_reviews ───────────────────────────────────
create index if not exists stores_owner_id_idx
  on public.stores (owner_id);
create index if not exists store_reviews_store_id_idx
  on public.store_reviews (store_id);
create index if not exists store_reviews_reviewer_id_idx
  on public.store_reviews (reviewer_id);

-- ── messaging ────────────────────────────────────────────────
-- conversations.order_id is UNIQUE — already has an auto-index, no need to add one.
create index if not exists conversations_buyer_id_idx
  on public.conversations (buyer_id, updated_at desc);
create index if not exists conversations_seller_id_idx
  on public.conversations (seller_id, updated_at desc);
create index if not exists messages_conversation_created_idx
  on public.messages (conversation_id, created_at);
create index if not exists messages_sender_id_idx
  on public.messages (sender_id);

-- ── saves ────────────────────────────────────────────────────
create index if not exists saved_listings_user_id_idx
  on public.saved_listings (user_id);
create index if not exists saved_listings_listing_id_idx
  on public.saved_listings (listing_id);
create index if not exists saved_sellers_user_id_idx
  on public.saved_sellers (user_id);
create index if not exists saved_sellers_seller_id_idx
  on public.saved_sellers (seller_id);

-- ── families ─────────────────────────────────────────────────
create index if not exists family_members_family_id_idx
  on public.family_members (family_id);
create index if not exists family_members_profile_id_idx
  on public.family_members (profile_id);
create index if not exists family_dishes_family_id_idx
  on public.family_dishes (family_id);
create index if not exists family_menu_nights_family_id_idx
  on public.family_menu_nights (family_id);
create index if not exists menu_night_attendees_night_id_idx
  on public.menu_night_attendees (night_id);
create index if not exists menu_night_attendees_member_id_idx
  on public.menu_night_attendees (member_id);
create index if not exists member_dish_reactions_member_id_idx
  on public.member_dish_reactions (member_id);
create index if not exists member_dish_reactions_dish_id_idx
  on public.member_dish_reactions (dish_id);

-- ── feedback / profiles ──────────────────────────────────────
create index if not exists feedback_user_id_idx
  on public.feedback (user_id);
