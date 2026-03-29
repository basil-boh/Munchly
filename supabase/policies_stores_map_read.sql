-- Map tab needs to read `stores` via PostgREST embed from listings.
-- If pins never show, add a SELECT policy on `public.stores` for `anon` / `authenticated`.
-- Merge with your existing store policies; do not lock out sellers from INSERT/UPDATE.

-- ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;  -- only if you use RLS on this table

-- DROP POLICY IF EXISTS "stores_select_for_map" ON public.stores;
-- CREATE POLICY "stores_select_for_map"
--   ON public.stores
--   FOR SELECT
--   TO anon, authenticated
--   USING (true);
