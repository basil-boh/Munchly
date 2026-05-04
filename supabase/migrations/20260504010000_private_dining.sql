-- Private dining reservations.
--
-- Stores can opt into offering private dining (a separate booking surface from
-- ordering listings). They define a recurring weekly schedule of slots, and
-- buyers reserve specific dates within that schedule.
--
-- Tables:
--   * stores (extended)              — flag + cosmetic copy + booking guards
--   * store_private_dining_slots     — recurring weekly windows
--   * private_dining_reservations    — actual bookings against those windows
--
-- Apply with: `supabase db push` (or `supabase migration up`).
-- Idempotent — every CREATE uses IF NOT EXISTS, every POLICY does DROP+CREATE.

-- ─── stores: opt-in flag and booking guards ───────────────────────────────
alter table public.stores
  add column if not exists private_dining_enabled boolean not null default false;

alter table public.stores
  add column if not exists private_dining_description text;

-- Party-size guards (NULL = no limit). Clients still validate, but the DB
-- check stops a bad client from inserting nonsensical values.
alter table public.stores
  add column if not exists private_dining_min_party_size integer;

alter table public.stores
  add column if not exists private_dining_max_party_size integer;

-- Booking window. min_lead_hours: how far in advance a customer must book
-- (e.g. 24 = no same-day bookings). max_advance_days: cap on how far ahead a
-- customer can book (e.g. 60 days). Both default to sensible values.
alter table public.stores
  add column if not exists private_dining_min_lead_hours integer not null default 24;

alter table public.stores
  add column if not exists private_dining_max_advance_days integer not null default 60;

-- Sanity-bound the integers so a typo on the client can't poison the row.
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'stores_pd_party_min_chk'
  ) then
    alter table public.stores
      add constraint stores_pd_party_min_chk
      check (private_dining_min_party_size is null or private_dining_min_party_size between 1 and 100);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'stores_pd_party_max_chk'
  ) then
    alter table public.stores
      add constraint stores_pd_party_max_chk
      check (private_dining_max_party_size is null or private_dining_max_party_size between 1 and 100);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'stores_pd_party_order_chk'
  ) then
    alter table public.stores
      add constraint stores_pd_party_order_chk
      check (
        private_dining_min_party_size is null
        or private_dining_max_party_size is null
        or private_dining_min_party_size <= private_dining_max_party_size
      );
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'stores_pd_lead_chk'
  ) then
    alter table public.stores
      add constraint stores_pd_lead_chk
      check (private_dining_min_lead_hours between 0 and 720);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'stores_pd_advance_chk'
  ) then
    alter table public.stores
      add constraint stores_pd_advance_chk
      check (private_dining_max_advance_days between 1 and 365);
  end if;
end$$;

-- ─── recurring weekly slots ───────────────────────────────────────────────
-- One row = one window the store offers, e.g. "Friday 18:00–20:00, capacity 1".
-- Capacity is the number of independent reservations that can run in parallel
-- in that window (e.g. two private rooms = capacity 2).
create table if not exists public.store_private_dining_slots (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 0 and 6),
  start_time time without time zone not null,
  end_time time without time zone not null,
  capacity integer not null default 1 check (capacity between 1 and 50),
  created_at timestamptz not null default now(),
  constraint store_pd_slots_time_order_chk check (end_time > start_time)
);

create index if not exists store_private_dining_slots_store_idx
  on public.store_private_dining_slots (store_id, day_of_week, start_time);

-- ─── reservations ─────────────────────────────────────────────────────────
-- A row = one party booking a specific date+window. status flow:
--   pending   → owner has not yet acted
--   confirmed → owner approved the booking
--   declined  → owner rejected (party / time conflict)
--   cancelled → customer cancelled before the date
--   completed → date has passed and everything went fine
-- Only `pending` and `confirmed` count against capacity.
create table if not exists public.private_dining_reservations (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  customer_id uuid not null references public.profiles(id),
  reservation_date date not null,
  start_time time without time zone not null,
  end_time time without time zone not null,
  party_size integer not null check (party_size between 1 and 100),
  occasion text,
  special_requests text,
  contact_name text not null,
  contact_phone text not null,
  status text not null default 'pending'
    check (status in ('pending', 'confirmed', 'declined', 'cancelled', 'completed')),
  decline_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pd_reservations_time_order_chk check (end_time > start_time),
  constraint pd_reservations_occasion_len_chk check (occasion is null or char_length(occasion) <= 80),
  constraint pd_reservations_requests_len_chk check (special_requests is null or char_length(special_requests) <= 1000),
  constraint pd_reservations_decline_len_chk check (decline_reason is null or char_length(decline_reason) <= 500),
  constraint pd_reservations_phone_len_chk check (char_length(contact_phone) between 4 and 32),
  constraint pd_reservations_name_len_chk check (char_length(contact_name) between 1 and 120)
);

create index if not exists pd_reservations_store_date_idx
  on public.private_dining_reservations (store_id, reservation_date);

create index if not exists pd_reservations_customer_idx
  on public.private_dining_reservations (customer_id, reservation_date desc);

create index if not exists pd_reservations_active_idx
  on public.private_dining_reservations (store_id, reservation_date, start_time, status)
  where status in ('pending', 'confirmed');

-- updated_at trigger so we don't have to remember to set it on every update.
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists pd_reservations_touch_updated_at on public.private_dining_reservations;
create trigger pd_reservations_touch_updated_at
  before update on public.private_dining_reservations
  for each row execute function public.touch_updated_at();

-- ─── RLS ──────────────────────────────────────────────────────────────────
alter table public.store_private_dining_slots enable row level security;
alter table public.store_private_dining_slots force row level security;

-- Slots are public reference data (so the marketplace can render availability
-- without a logged-in session). Writes are owner-only.
drop policy if exists store_pd_slots_select_public on public.store_private_dining_slots;
create policy store_pd_slots_select_public on public.store_private_dining_slots
  for select to anon, authenticated
  using (true);

drop policy if exists store_pd_slots_write_owner on public.store_private_dining_slots;
create policy store_pd_slots_write_owner on public.store_private_dining_slots
  for all to authenticated
  using (
    exists (
      select 1 from public.stores s
      where s.id = store_private_dining_slots.store_id
        and s.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.stores s
      where s.id = store_private_dining_slots.store_id
        and s.owner_id = auth.uid()
    )
  );

alter table public.private_dining_reservations enable row level security;
alter table public.private_dining_reservations force row level security;

-- Customer sees their own bookings; owner sees every booking against their
-- store. No anon SELECT — this is private contact info.
drop policy if exists pd_reservations_select_party on public.private_dining_reservations;
create policy pd_reservations_select_party on public.private_dining_reservations
  for select to authenticated
  using (
    customer_id = auth.uid()
    or exists (
      select 1 from public.stores s
      where s.id = private_dining_reservations.store_id
        and s.owner_id = auth.uid()
    )
  );

-- Customer creates a reservation for themselves. The store must have private
-- dining enabled — we enforce that here so a malformed client cannot insert
-- against a store that's turned the feature off. Also blocks self-booking.
drop policy if exists pd_reservations_insert_customer on public.private_dining_reservations;
create policy pd_reservations_insert_customer on public.private_dining_reservations
  for insert to authenticated
  with check (
    customer_id = auth.uid()
    and status = 'pending'
    and exists (
      select 1 from public.stores s
      where s.id = private_dining_reservations.store_id
        and s.private_dining_enabled = true
        and s.owner_id <> auth.uid()
        and s.deleted_at is null
    )
  );

-- Updates: customer can update their own row (used to cancel); owner can
-- update any row for their store (confirm / decline / mark completed).
-- We do NOT allow editing customer_id, store_id or reservation_date through
-- RLS — the app does not expose those edits. Tightening that further would
-- need a SECURITY DEFINER function; it's not worth the surface area today.
drop policy if exists pd_reservations_update_party on public.private_dining_reservations;
create policy pd_reservations_update_party on public.private_dining_reservations
  for update to authenticated
  using (
    customer_id = auth.uid()
    or exists (
      select 1 from public.stores s
      where s.id = private_dining_reservations.store_id
        and s.owner_id = auth.uid()
    )
  )
  with check (
    customer_id = auth.uid()
    or exists (
      select 1 from public.stores s
      where s.id = private_dining_reservations.store_id
        and s.owner_id = auth.uid()
    )
  );

-- No DELETE: reservations are history. Cancellations flip status.

-- ─── delete-account hardening ─────────────────────────────────────────────
-- When a seller deletes their account, the SECURITY DEFINER RPC strips their
-- store. Make sure private dining is also disabled and any future bookings
-- are auto-cancelled, otherwise customers would see a "phantom" private-dining
-- offering against a tombstoned store. We patch the existing function rather
-- than relying on a separate hook.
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

  update public.listings
  set deleted_at = now(),
      is_available = false,
      description = null,
      updated_at = now()
  where seller_id = target
    and deleted_at is null;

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
      private_dining_enabled = false,
      private_dining_description = null,
      updated_at = now()
  where owner_id = target
    and deleted_at is null;

  -- Auto-cancel any future private-dining reservations (as customer or
  -- against the deleted store). Past reservations are left as-is for history.
  update public.private_dining_reservations
  set status = 'cancelled',
      updated_at = now()
  where status in ('pending', 'confirmed')
    and (
      customer_id = target
      or store_id in (select id from public.stores where owner_id = target)
    );

  delete from public.saved_listings where user_id = target;
  delete from public.saved_sellers  where user_id = target or seller_id = target;

  update public.family_members
  set profile_id = null
  where profile_id = target;
end;
$$;

revoke all on function public.delete_account_data(uuid) from public, anon;
grant execute on function public.delete_account_data(uuid) to authenticated;
