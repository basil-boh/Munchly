-- Stripe webhook idempotency table.
--
-- Stripe re-delivers webhooks if our handler doesn't 2xx within ~10s — the
-- same `event_id` can land twice (or more) due to network blips, deploys, or
-- explicit Stripe retries. Without dedup, side effects like transfer creation
-- and order updates run multiple times.
--
-- Pattern: try INSERT; UNIQUE on event_id makes a duplicate fire a 23505
-- conflict, which the handler catches as "already processed → 200 OK".
--
-- Status field lets ops triage stuck events (status = 'failed' rows are the
-- candidates for manual replay).

create table if not exists public.processed_stripe_events (
  event_id text primary key,
  type text not null,
  status text not null default 'completed' check (status in ('processing', 'completed', 'failed')),
  error_message text,
  received_at timestamptz not null default now(),
  completed_at timestamptz
);

-- Operational queries: filter by status to surface stuck/failed events; sort
-- by received_at to walk recent activity.
create index if not exists processed_stripe_events_status_idx
  on public.processed_stripe_events (status, received_at desc);
create index if not exists processed_stripe_events_received_at_idx
  on public.processed_stripe_events (received_at desc);

-- RLS: only the service role (server) reads/writes this. Lock down with the
-- standard "no client access" stance — no policies, RLS enabled, force on.
alter table public.processed_stripe_events enable row level security;
alter table public.processed_stripe_events force row level security;

comment on table public.processed_stripe_events is
  'Tracks Stripe webhook events the server has handled. A duplicate event_id ' ||
  'is silently skipped to keep webhook handling idempotent. Status=failed rows ' ||
  'indicate handler errors that may need manual replay.';
