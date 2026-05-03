-- Allow anonymous (logged-out) users to browse the marketplace.
--
-- Until this migration, every SELECT policy in the schema was scoped to the
-- `authenticated` role, so a logged-out user opening the app saw nothing.
-- The marketplace is a public-facing surface — buyers should be able to
-- preview listings before signing up. Sign-in is only needed to *transact*
-- (place an order, save listings, leave reviews, chat with a seller).
--
-- This migration broadens the SELECT policies on public marketplace tables
-- to `anon, authenticated`. Write policies (INSERT/UPDATE/DELETE) are
-- unchanged — those still require an authenticated user.
--
-- Tables affected:
--   - listings           : the products themselves
--   - listing_images     : product photos
--   - listing_pickup_slots: pickup time options for pre-orders
--   - stores             : seller storefronts
--   - profiles           : seller display info (display_name, avatar, username)
--   - listing_reviews    : product reviews
--   - store_reviews      : store reviews
--
-- Sensitive tables (orders, messages, conversations, saved_*, family_*, etc.)
-- remain authenticated-only — anon users have no business reading those.
--
-- Note on `profiles.is_admin`: this column is technically visible to anon
-- after this migration. That's acceptable — it's a flag, not a credential —
-- and it would also be inferable by attempting an admin action and watching
-- for a 403. The app UI does not expose admin status to non-admins.
--
-- Each block drops both the OLD policy name (authenticated-only) and the NEW
-- policy name (public) before recreating, so partial-run recovery and
-- straight re-runs are both safe.

-- ─── listings ────────────────────────────────────────────────────────────
drop policy if exists listings_select_marketplace_or_owner on public.listings;
create policy listings_select_marketplace_or_owner on public.listings
  for select to anon, authenticated
  using (is_available = true or seller_id = auth.uid());
-- For anon, auth.uid() is null, so the OR collapses to `is_available = true`.
-- Anon never sees unavailable / draft listings, only published ones.

-- ─── listing_images ──────────────────────────────────────────────────────
drop policy if exists listing_images_select_authenticated on public.listing_images;
drop policy if exists listing_images_select_public on public.listing_images;
create policy listing_images_select_public on public.listing_images
  for select to anon, authenticated
  using (true);

-- ─── listing_pickup_slots ────────────────────────────────────────────────
drop policy if exists listing_pickup_slots_select_authenticated on public.listing_pickup_slots;
drop policy if exists listing_pickup_slots_select_public on public.listing_pickup_slots;
create policy listing_pickup_slots_select_public on public.listing_pickup_slots
  for select to anon, authenticated
  using (true);

-- ─── stores ──────────────────────────────────────────────────────────────
drop policy if exists stores_select_authenticated on public.stores;
drop policy if exists stores_select_public on public.stores;
create policy stores_select_public on public.stores
  for select to anon, authenticated
  using (true);

-- ─── profiles ────────────────────────────────────────────────────────────
drop policy if exists profiles_select_authenticated on public.profiles;
drop policy if exists profiles_select_public on public.profiles;
create policy profiles_select_public on public.profiles
  for select to anon, authenticated
  using (true);

-- ─── listing_reviews ─────────────────────────────────────────────────────
drop policy if exists listing_reviews_select_authenticated on public.listing_reviews;
drop policy if exists listing_reviews_select_public on public.listing_reviews;
create policy listing_reviews_select_public on public.listing_reviews
  for select to anon, authenticated
  using (true);

-- ─── store_reviews ───────────────────────────────────────────────────────
drop policy if exists store_reviews_select_authenticated on public.store_reviews;
drop policy if exists store_reviews_select_public on public.store_reviews;
create policy store_reviews_select_public on public.store_reviews
  for select to anon, authenticated
  using (true);
