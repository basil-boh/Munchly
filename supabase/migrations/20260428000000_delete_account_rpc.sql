-- Defines public.delete_account_data(target uuid), the RPC called by the
-- delete-account edge function. The function:
--   * anonymizes the user's profile row (kept as an FK target for orders,
--     reviews, conversations, and messages — bookkeeping integrity)
--   * soft-deletes their listings (deleted_at + is_available = false)
--   * soft-deletes their store and strips the personal/business fields
--   * hard-deletes purely-private rows (saved_listings, saved_sellers)
--   * detaches them from any family_members rows (profile_id := null)
--
-- It is SECURITY DEFINER and asserts auth.uid() = target so a forged target
-- argument cannot be used to delete somebody else's data.
--
-- The companion change here drops the FK from profiles.id to auth.users.id.
-- Without the drop, auth.admin.deleteUser(uid) — called by the edge function
-- right after this RPC — would fail because the (anonymized) profile row
-- still references the auth user. Profile rows now live independently of
-- auth.users; new sign-ups still create them via the existing app flow.

-- 1. Tombstone columns. lib/api.ts already filters listings on
--    `deleted_at IS NULL`, so the column is expected to exist. Use
--    IF NOT EXISTS so the migration is safe whether it's already there
--    (production) or not (fresh environments).
alter table public.listings
  add column if not exists deleted_at timestamptz;

alter table public.stores
  add column if not exists deleted_at timestamptz;

-- 2. Decouple profiles from auth.users so account deletion can complete
--    without cascading the profile row out from under orders/reviews.
alter table public.profiles
  drop constraint if exists profiles_id_fkey;

-- 3. The RPC itself.
create or replace function public.delete_account_data(target uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or auth.uid() <> target then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  -- Idempotency: a re-run after a successful first pass should be a no-op,
  -- not a 500. We treat display_name = '[deleted]' as the tombstone marker.
  if exists (
    select 1 from public.profiles
    where id = target and display_name = '[deleted]'
  ) then
    return;
  end if;

  update public.profiles
  set display_name = '[deleted]',
      avatar_url = null,
      username = null,
      updated_at = now()
  where id = target;

  -- Listings: soft-delete and strip the description (free-text PII surface).
  -- Title/image are preserved because order_items already snapshot them, but
  -- listing_reviews still need this row as an FK target.
  update public.listings
  set deleted_at = now(),
      is_available = false,
      description = null,
      updated_at = now()
  where seller_id = target
    and deleted_at is null;

  -- Store: soft-delete and strip every personal/business identifier. Row is
  -- kept so store_reviews still resolves.
  update public.stores
  set deleted_at = now(),
      name = '[deleted]',
      description = null,
      location = null,
      location_lat = null,
      location_lng = null,
      location_place_id = null,
      stripe_account_id = null,
      image_url = null,
      banner_url = null,
      tiktok_url = null,
      instagram_url = null,
      meta_url = null,
      phone = null,
      updated_at = now()
  where owner_id = target
    and deleted_at is null;

  -- Purely-private rows: nothing else references them, hard-delete.
  delete from public.saved_listings where user_id = target;
  delete from public.saved_sellers  where user_id = target or seller_id = target;

  -- Families are shared between members; detach the user but leave the
  -- family-level data (dishes, menu nights, other members) intact for the
  -- people who remain.
  update public.family_members
  set profile_id = null
  where profile_id = target;
end;
$$;

-- 4. Lock down execution. Only authenticated callers (going through the
--    edge function under their own JWT) can invoke this.
revoke all on function public.delete_account_data(uuid) from public, anon;
grant execute on function public.delete_account_data(uuid) to authenticated;
