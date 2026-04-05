-- Migration: Add preorder listing type, pickup slots table, and pickup fields on orders.
-- Run this in the Supabase SQL Editor.

-- 1. Add listing_type column to listings (default 'active' covers existing rows)
ALTER TABLE public.listings
  ADD COLUMN IF NOT EXISTS listing_type text NOT NULL DEFAULT 'active';

ALTER TABLE public.listings
  ADD CONSTRAINT listings_listing_type_check
  CHECK (listing_type IN ('active', 'preorder'));

-- 2. Create listing_pickup_slots table
CREATE TABLE IF NOT EXISTS public.listing_pickup_slots (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  listing_id uuid NOT NULL,
  pickup_date date NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT listing_pickup_slots_pkey PRIMARY KEY (id),
  CONSTRAINT listing_pickup_slots_listing_id_fkey
    FOREIGN KEY (listing_id) REFERENCES public.listings(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_listing_pickup_slots_listing_id
  ON public.listing_pickup_slots(listing_id);

-- 3. Add pickup date/time columns to orders (nullable — only populated for preorder items)
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS pickup_date date,
  ADD COLUMN IF NOT EXISTS pickup_start_time time,
  ADD COLUMN IF NOT EXISTS pickup_end_time time;

-- 4. RLS policies for listing_pickup_slots
ALTER TABLE public.listing_pickup_slots ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Anyone can read pickup slots"
  ON public.listing_pickup_slots
  FOR SELECT
  USING (true);

CREATE POLICY "Sellers can insert pickup slots for own listings"
  ON public.listing_pickup_slots
  FOR INSERT
  WITH CHECK (
    listing_id IN (
      SELECT id FROM public.listings WHERE seller_id = auth.uid()
    )
  );

CREATE POLICY "Sellers can update pickup slots for own listings"
  ON public.listing_pickup_slots
  FOR UPDATE
  USING (
    listing_id IN (
      SELECT id FROM public.listings WHERE seller_id = auth.uid()
    )
  );

CREATE POLICY "Sellers can delete pickup slots for own listings"
  ON public.listing_pickup_slots
  FOR DELETE
  USING (
    listing_id IN (
      SELECT id FROM public.listings WHERE seller_id = auth.uid()
    )
  );
