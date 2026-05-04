-- Private dining: support one-off "specific date" slots in addition to the
-- existing weekly recurring windows.
--
-- A row in `store_private_dining_slots` now represents EITHER:
--   * a weekly recurring window (day_of_week set, specific_date null)
--   * a one-off date            (day_of_week null, specific_date set)
--
-- Existing rows (all recurring) are unaffected — `day_of_week` becomes nullable
-- but every existing row keeps its value, and the CHECK below allows the
-- "recurring" branch.
--
-- Apply with: `supabase db push`. Idempotent.

alter table public.store_private_dining_slots
  alter column day_of_week drop not null;

alter table public.store_private_dining_slots
  add column if not exists specific_date date;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'store_pd_slots_kind_chk'
  ) then
    alter table public.store_private_dining_slots
      add constraint store_pd_slots_kind_chk
      check (
        (day_of_week is not null and specific_date is null)
        or (day_of_week is null and specific_date is not null)
      );
  end if;
end$$;

-- Index for the buyer-side query that asks "is this date open?" — equality
-- lookup on (store_id, specific_date) when specific_date is not null.
create index if not exists store_pd_slots_specific_date_idx
  on public.store_private_dining_slots (store_id, specific_date)
  where specific_date is not null;
