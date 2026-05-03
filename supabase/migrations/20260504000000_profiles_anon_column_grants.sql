-- ════════════════════════════════════════════════════════════════════════════
-- profiles: hide admin/suspension columns from anonymous (logged-out) users
-- ════════════════════════════════════════════════════════════════════════════
--
-- The 2026-05-03 public_marketplace_browse migration broadened the SELECT
-- policy on profiles to include the `anon` role, so logged-out browsers can
-- see seller display_name + avatar without first signing in. That migration
-- explicitly noted is_admin would also be visible to anon and judged it
-- acceptable.
--
-- A subsequent prod-readiness audit pushed back: even though is_admin isn't
-- a credential, exposing the staff-flag to unauthenticated users gives an
-- attacker a clean way to enumerate admin accounts for spear-phishing or
-- targeted credential-stuffing. Same argument for suspended_at /
-- suspension_reason — those are private operational state, not public info.
--
-- RLS only filters rows; column-level grants are how Postgres restricts
-- which columns a role sees. We REVOKE the three sensitive columns from
-- anon. authenticated keeps full SELECT (the admin dashboard, signed in
-- as a regular user, still needs to read its own is_admin and surface it
-- in the UI). The is_admin() helper function is SECURITY DEFINER, so it
-- continues to work for RLS predicates regardless of caller role.
--
-- Re-runnable: column-level REVOKE is idempotent (no error if already
-- revoked), but we wrap in a DO block so a missing column (e.g. running
-- against an older schema) doesn't break the migration.

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name in ('is_admin', 'suspended_at', 'suspension_reason')
  ) then
    revoke select (is_admin, suspended_at, suspension_reason)
      on public.profiles
      from anon;
  end if;
end$$;

-- Sanity comment for future readers and SQL log readers.
comment on column public.profiles.is_admin is
  'Internal admin flag. Readable only by authenticated role + SECURITY DEFINER helpers; never by anon.';
