import * as FileSystem from 'expo-file-system/legacy';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

import { supabase } from '@/lib/supabase';
import { BUYER_ORDER_HISTORY_STATUSES } from '@/lib/types';
import type {
  Conversation,
  DishReaction,
  Family,
  FamilyDish,
  FamilyMember,
  FamilyMenuNight,
  Listing,
  ListingMapPin,
  ListingType,
  Message,
  Order,
  OrderItem,
  OrderStatus,
  PickupSlot,
  PrivateDiningReservation,
  PrivateDiningReservationStatus,
  PrivateDiningSlot,
  Review,
  SavedListing,
  Store,
  StoreMapPin,
  StoreReview,
} from '@/lib/types';

/**
 * Use the session Supabase actually sends on REST calls. Fixes RLS (e.g. families insert) when
 * React auth state and AsyncStorage session are briefly out of sync — auth.uid() must match created_by.
 */
export async function requireAuthedUserId(): Promise<{ id: string; email: string | undefined }> {
  let { data: sessionData, error } = await supabase.auth.getSession();
  if (error) throw error;
  let session = sessionData.session;
  if (!session) {
    const refreshed = await supabase.auth.refreshSession();
    if (refreshed.error) throw refreshed.error;
    session = refreshed.data.session ?? null;
  }
  if (!session?.user?.id) {
    throw new Error('Sign in again — your session is not available to the server.');
  }
  return { id: session.user.id, email: session.user.email ?? undefined };
}

/** Ensures public.profiles exists (families.created_by FK; trigger on auth.users may not have run). */
export async function ensureUserProfile(userId: string, displayNameFallback: string) {
  const { data, error: selErr } = await supabase.from('profiles').select('id').eq('id', userId).maybeSingle();
  if (selErr) throw selErr;
  if (data) return;
  const { error } = await supabase.from('profiles').insert({
    id: userId,
    display_name: displayNameFallback.trim() || 'You',
  });
  if (error) throw error;
}

function coerceListingQuantity(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.floor(n);
}

export type ListingStockRow = {
  id: string;
  quantity: number | null;
  is_available: boolean;
  title: string;
};

/** Lightweight stock check for checkout (id, quantity, availability). */
export async function fetchListingStockRows(listingIds: string[]): Promise<ListingStockRow[]> {
  if (listingIds.length === 0) return [];
  const { data, error } = await supabase
    .from('listings')
    .select('id, quantity, is_available, title')
    .in('id', listingIds)
    .is('deleted_at', null);
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id as string,
    quantity: coerceListingQuantity((r as { quantity?: unknown }).quantity),
    is_available: (r as { is_available?: boolean }).is_available === true,
    title: typeof (r as { title?: unknown }).title === 'string' ? (r as { title: string }).title : '',
  }));
}

/** Max photos per listing (publish + edit). */
export const MAX_LISTING_IMAGES = 10;

function listingImageUrlsFromRow(row: Record<string, unknown>): string[] {
  const raw = row.listing_images;
  const fallbackUrl =
    typeof row.image_url === 'string' && row.image_url.trim() ? row.image_url.trim() : '';
  const fallback = fallbackUrl ? [fallbackUrl] : [];
  if (!Array.isArray(raw) || raw.length === 0) return fallback;
  const rows = raw
    .map((r) => {
      if (!r || typeof r !== 'object') return null;
      const o = r as Record<string, unknown>;
      const posRaw = o.position;
      const pos = typeof posRaw === 'number' ? posRaw : Number(posRaw);
      const url = typeof o.image_url === 'string' ? o.image_url.trim() : '';
      return { pos: Number.isFinite(pos) ? pos : 0, url };
    })
    .filter((x): x is { pos: number; url: string } => x != null && x.url.length > 0)
    .sort((a, b) => a.pos - b.pos);
  const urls = rows.map((r) => r.url);
  return urls.length > 0 ? urls : fallback;
}

async function replaceListingImages(listingId: string, urls: string[]): Promise<void> {
  const { error: delErr } = await supabase.from('listing_images').delete().eq('listing_id', listingId);
  if (delErr) throw delErr;
  if (urls.length === 0) return;
  const rows = urls.map((image_url, position) => ({ listing_id: listingId, image_url, position }));
  const { error: insErr } = await supabase.from('listing_images').insert(rows);
  if (insErr) throw insErr;
}

function normalizeListingSeller(row: Record<string, unknown>): Listing {
  const { seller: rawSeller, listing_pickup_slots: rawSlots, listing_images: _listingImages, ...rest } =
    row;
  const pickup_slots: PickupSlot[] = Array.isArray(rawSlots) ? (rawSlots as PickupSlot[]) : [];
  let seller: Listing['seller'] = null;
  if (rawSeller != null) {
    const raw = Array.isArray(rawSeller) ? rawSeller[0] : rawSeller;
    if (raw && typeof raw === 'object') {
      const s = raw as Record<string, unknown>;
      const { store: rawStore, ...sellerFields } = s;
      let store: NonNullable<Listing['seller']>['store'] = null;
      if (rawStore != null) {
        const st = Array.isArray(rawStore) ? rawStore[0] : rawStore;
        if (st && typeof st === 'object') {
          const o = st as Record<string, unknown>;
          const latRaw = o.location_lat;
          const lngRaw = o.location_lng;
          const lat =
            latRaw === null || latRaw === undefined
              ? null
              : typeof latRaw === 'number'
                ? latRaw
                : Number(latRaw);
          const lng =
            lngRaw === null || lngRaw === undefined
              ? null
              : typeof lngRaw === 'number'
                ? lngRaw
                : Number(lngRaw);
          store = {
            id: typeof o.id === 'string' ? o.id : String(o.id ?? ''),
            name: typeof o.name === 'string' ? o.name : String(o.name ?? ''),
            location:
              o.location === null || o.location === undefined
                ? null
                : typeof o.location === 'string'
                  ? o.location
                  : String(o.location),
            location_lat: lat != null && Number.isFinite(lat) ? lat : null,
            location_lng: lng != null && Number.isFinite(lng) ? lng : null,
            image_url: (o.image_url as string | null) ?? null,
            tiktok_url: (o.tiktok_url as string | null) ?? null,
            instagram_url: (o.instagram_url as string | null) ?? null,
            meta_url: (o.meta_url as string | null) ?? null,
          };
        }
      }
      seller = {
        display_name: (sellerFields.display_name as string | null) ?? null,
        avatar_url: (sellerFields.avatar_url as string | null) ?? null,
        username: (sellerFields.username as string | null) ?? null,
        store,
      };
    }
  }
  const image_urls = listingImageUrlsFromRow(row);
  const base = { ...(rest as Listing), seller, pickup_slots, image_urls };
  return { ...base, quantity: coerceListingQuantity((row as Record<string, unknown>).quantity) };
}

/** PostgREST / Auth errors for UI; works when `instanceof Error` is false (e.g. some RN throws). */
export function formatSupabaseError(e: unknown, fallback = 'Something went wrong'): string {
  if (typeof e === 'string' && e.trim()) return e;
  if (e && typeof e === 'object') {
    const o = e as Record<string, unknown>;
    const message = typeof o.message === 'string' ? o.message : '';
    const code = typeof o.code === 'string' ? o.code : '';
    const details = typeof o.details === 'string' ? o.details : '';
    const hint = typeof o.hint === 'string' ? o.hint : '';
    const parts: string[] = [];
    if (message) parts.push(message);
    if (code) parts.push(`code: ${code}`);
    if (details) parts.push(details);
    if (hint) parts.push(hint);
    if (parts.length) return parts.join(' · ');
  }
  if (e instanceof Error && e.message) return e.message;
  return fallback;
}

/**
 * Select embed: FK hints for listings↔profiles and profiles↔stores (store address = `location`).
 */
const LISTING_SELLER_EMBED = `
      *,
      seller:profiles!listings_seller_id_fkey (
        display_name,
        avatar_url,
        username,
        store:stores!stores_owner_id_fkey (
          id,
          name,
          location,
          location_lat,
          location_lng,
          image_url,
          tiktok_url,
          instagram_url,
          meta_url
        )
      ),
      listing_images!listing_images_listing_id_fkey ( id, image_url, position ),
      listing_pickup_slots (*)
    `;

/** Same seller+store shape for saved_listings → listing embed. */
const SAVED_LISTING_SELLER_EMBED = `
        *,
        seller:profiles!listings_seller_id_fkey (
          display_name,
          avatar_url,
          username,
          store:stores!stores_owner_id_fkey (
            id,
            name,
            location,
            location_lat,
            location_lng,
            image_url,
            tiktok_url,
            instagram_url,
            meta_url
          )
        ),
        listing_images!listing_images_listing_id_fkey ( id, image_url, position )
      `;

/** Default page size for marketplace lists. Without a limit, the query is
 *  unbounded — fine at 10 listings, an OOM risk at 10k. Override only when
 *  the caller genuinely needs more (e.g. an admin export). */
export const FETCH_LISTINGS_DEFAULT_LIMIT = 50;

export type FetchListingsOptions = {
  limit?: number;
  /** ISO `created_at` of the last item from the previous page; loads older rows. */
  cursor?: string;
};

export async function fetchListings(
  opts: FetchListingsOptions = {},
): Promise<Listing[]> {
  const limit = opts.limit ?? FETCH_LISTINGS_DEFAULT_LIMIT;
  let q = supabase
    .from('listings')
    .select(LISTING_SELLER_EMBED)
    .eq('is_available', true)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (opts.cursor) q = q.lt('created_at', opts.cursor);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []).map((row) => normalizeListingSeller(row as Record<string, unknown>));
}

export async function fetchListingById(id: string): Promise<Listing | null> {
  const { data, error } = await supabase
    .from('listings')
    .select(LISTING_SELLER_EMBED)
    .eq('id', id)
    .is('deleted_at', null)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return normalizeListingSeller(data as Record<string, unknown>);
}

/** Count of listings where `is_available` is true for a seller (Sell tab metrics). */
export async function fetchActiveListingCountForSeller(sellerId: string): Promise<number> {
  const { count, error } = await supabase
    .from('listings')
    .select('*', { count: 'exact', head: true })
    .eq('seller_id', sellerId)
    .eq('is_available', true);
  if (error) throw error;
  return count ?? 0;
}

/** Other available listings from the same seller (e.g. listing detail "More from" grid). */
export async function fetchListingsBySeller(
  sellerId: string,
  opts: { excludeListingId?: string; limit?: number } = {}
): Promise<Listing[]> {
  const limit = opts.limit ?? 4;
  let q = supabase
    .from('listings')
    .select(LISTING_SELLER_EMBED)
    .eq('seller_id', sellerId)
    .eq('is_available', true)
    .is('deleted_at', null);
  if (opts.excludeListingId) {
    q = q.neq('id', opts.excludeListingId);
  }
  const { data, error } = await q.order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  return (data ?? []).map((row) => normalizeListingSeller(row as Record<string, unknown>));
}

export async function createListing(input: {
  title: string;
  description: string;
  price_cents: number;
  image_urls: string[];
  seller_id: string;
  category?: string;
  listing_type?: ListingType;
  quantity?: number | null;
  pickup_slots?: { pickup_date: string; start_time: string; end_time: string }[];
}) {
  if (!input.image_urls?.length) {
    throw new Error('At least one image is required.');
  }
  if (input.image_urls.length > MAX_LISTING_IMAGES) {
    throw new Error(`At most ${MAX_LISTING_IMAGES} images per listing.`);
  }
  const cover = input.image_urls[0];
  const { data, error } = await supabase
    .from('listings')
    .insert({
      title: input.title,
      description: input.description || null,
      price_cents: input.price_cents,
      image_url: cover,
      seller_id: input.seller_id,
      category: input.category || 'Meals',
      listing_type: input.listing_type || 'active',
      quantity: input.quantity ?? null,
    })
    .select('*')
    .single();
  if (error) throw error;

  await replaceListingImages(data.id as string, input.image_urls);

  if (input.listing_type === 'preorder' && input.pickup_slots && input.pickup_slots.length > 0) {
    const slotRows = input.pickup_slots.map((s) => ({
      listing_id: data.id,
      pickup_date: s.pickup_date,
      start_time: s.start_time,
      end_time: s.end_time,
    }));
    const { error: slotErr } = await supabase.from('listing_pickup_slots').insert(slotRows);
    if (slotErr) throw slotErr;
  }

  const full = await fetchListingById(data.id as string);
  if (full) return full;
  return { ...data, image_urls: input.image_urls } as Listing;
}

/** Active (`is_available`) listings for the signed-in seller’s dashboard. */
export async function fetchMyActiveListings(sellerId: string): Promise<Listing[]> {
  const { data, error } = await supabase
    .from('listings')
    .select(LISTING_SELLER_EMBED)
    .eq('seller_id', sellerId)
    .eq('is_available', true)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeListingSeller(row as Record<string, unknown>));
}

export async function updateListing(
  listingId: string,
  input: {
    title: string;
    description: string | null;
    price_cents: number;
    image_urls: string[];
    listing_type?: ListingType;
    quantity?: number | null;
    pickup_slots?: { pickup_date: string; start_time: string; end_time: string }[];
  }
): Promise<Listing> {
  if (!input.image_urls?.length) {
    throw new Error('At least one image is required.');
  }
  if (input.image_urls.length > MAX_LISTING_IMAGES) {
    throw new Error(`At most ${MAX_LISTING_IMAGES} images per listing.`);
  }
  const cover = input.image_urls[0];
  const { error } = await supabase
    .from('listings')
    .update({
      title: input.title,
      description: input.description,
      price_cents: input.price_cents,
      image_url: cover,
      quantity: input.quantity ?? null,
      ...(input.listing_type ? { listing_type: input.listing_type } : {}),
    })
    .eq('id', listingId);
  if (error) throw error;

  await replaceListingImages(listingId, input.image_urls);

  if (input.listing_type != null) {
    await supabase.from('listing_pickup_slots').delete().eq('listing_id', listingId);
    if (input.listing_type === 'preorder' && input.pickup_slots && input.pickup_slots.length > 0) {
      const slotRows = input.pickup_slots.map((s) => ({
        listing_id: listingId,
        pickup_date: s.pickup_date,
        start_time: s.start_time,
        end_time: s.end_time,
      }));
      const { error: slotErr } = await supabase.from('listing_pickup_slots').insert(slotRows);
      if (slotErr) throw slotErr;
    }
  }

  const updated = await fetchListingById(listingId);
  if (!updated) throw new Error('Listing not found after update.');
  return updated;
}

/** Fetch pickup slots for a given listing (used in checkout for preorder items). */
export async function fetchPickupSlotsForListing(listingId: string): Promise<PickupSlot[]> {
  const { data, error } = await supabase
    .from('listing_pickup_slots')
    .select('*')
    .eq('listing_id', listingId)
    .order('pickup_date', { ascending: true })
    .order('start_time', { ascending: true });
  if (error) throw error;
  return (data ?? []) as PickupSlot[];
}

/** Removes listing from the marketplace (soft delete). */
export async function deactivateListing(listingId: string): Promise<void> {
  const { error } = await supabase.from('listings').update({ is_available: false }).eq('id', listingId);
  if (error) throw error;
}

function stripDataUrlBase64(input: string): string {
  const trimmed = input.trim();
  const comma = trimmed.indexOf('base64,');
  if (comma !== -1) return trimmed.slice(comma + 7);
  return trimmed;
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const payload = stripDataUrlBase64(base64);
  const binaryString = globalThis.atob(payload);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

/** Picker sometimes omits `mimeType`; align declared type with file extension when possible. */
function resolveImageContentType(mime: string | undefined | null, fileUri: string): string {
  const m = mime?.trim();
  if (m?.startsWith('image/')) return m;
  const lower = fileUri.split('?')[0].toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.heic') || lower.endsWith('.heif')) return 'image/heic';
  return 'image/jpeg';
}

function extensionForContentType(contentType: string): string {
  if (contentType.includes('png')) return 'png';
  if (contentType.includes('webp')) return 'webp';
  return 'jpg';
}

/**
 * PhotoKit / Assets Library URIs are not readable by `FileSystem.readAsStringAsync`.
 * Re-encode to a temp `file://` JPEG (matches `contentType` we upload).
 */
async function normalizePickerUriForRead(uri: string, mime: string | undefined | null): Promise<{ readUri: string; contentType: string }> {
  if (uri.startsWith('ph://') || uri.startsWith('assets-library://')) {
    const result = await manipulateAsync(uri, [], {
      compress: 0.9,
      format: SaveFormat.JPEG,
    });
    return { readUri: result.uri, contentType: 'image/jpeg' };
  }
  return { readUri: uri, contentType: resolveImageContentType(mime, uri) };
}

/**
 * Remote: `fetch` + `arrayBuffer`. Local: `expo-file-system/legacy` base64 (root `expo-file-system` throws on SDK 55).
 */
async function readUriAsArrayBuffer(uri: string): Promise<ArrayBuffer> {
  if (/^https?:\/\//.test(uri) || uri.startsWith('blob:')) {
    const res = await fetch(uri);
    if (!res.ok) {
      throw new Error(`Could not read image (HTTP ${res.status})`);
    }
    return res.arrayBuffer();
  }

  const base64 = await FileSystem.readAsStringAsync(uri, { encoding: 'base64' });
  const buffer = base64ToArrayBuffer(base64);
  if (buffer.byteLength === 0) {
    throw new Error('Image file is empty — try picking the photo again.');
  }
  return buffer;
}

/**
 * Always read bytes from `uri` (PhotoKit-safe via normalizePickerUriForRead).
 * Do not use the picker's inline base64 — it is often missing or wrong for library assets (same idea as Biohackk profile: FileSystem after pick).
 */
async function uploadFromUri(
  bucket: 'listing-images' | 'family-dish-images' | 'store-images',
  userId: string,
  uri: string,
  mime?: string | null
) {
  const isRemote = /^https?:\/\//.test(uri) || uri.startsWith('blob:');

  let bytes: ArrayBuffer;
  let contentType: string;
  if (isRemote) {
    contentType = resolveImageContentType(mime, uri);
    bytes = await readUriAsArrayBuffer(uri);
  } else {
    const normalized = await normalizePickerUriForRead(uri, mime);
    contentType = normalized.contentType;
    bytes = await readUriAsArrayBuffer(normalized.readUri);
  }

  if (bytes.byteLength === 0) {
    throw new Error('Image is empty — try picking again.');
  }

  const ext = extensionForContentType(contentType);
  const path = `${userId}/${Date.now()}.${ext}`;
  const { error } = await supabase.storage.from(bucket).upload(path, bytes, {
    contentType,
    upsert: true,
  });
  if (error) throw error;
  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
}

function contentTypeFromProfileDataUri(dataUri: string): string {
  if (dataUri.startsWith('data:image/png')) return 'image/png';
  return 'image/jpeg';
}

export async function uploadListingImage(userId: string, uri: string, mime?: string | null) {
  return uploadFromUri('listing-images', userId, uri, mime);
}

export async function uploadFamilyDishImage(userId: string, uri: string, mime?: string | null) {
  return uploadFromUri('family-dish-images', userId, uri, mime);
}

export async function uploadStoreImage(userId: string, uri: string, mime?: string | null) {
  return uploadFromUri('store-images', userId, uri, mime);
}

export async function fetchMyProfile(userId: string): Promise<{
  display_name: string | null;
  avatar_url: string | null;
  username: string | null;
}> {
  const { data, error } = await supabase
    .from('profiles')
    .select('display_name, avatar_url, username')
    .eq('id', userId)
    .single();
  if (error) throw error;
  return {
    display_name: (data?.display_name as string | null) ?? null,
    avatar_url: (data?.avatar_url as string | null) ?? null,
    username: (data?.username as string | null) ?? null,
  };
}

export async function updateMyDisplayName(userId: string, raw: string): Promise<void> {
  const trimmed = raw.trim();
  const { error } = await supabase
    .from('profiles')
    .update({ display_name: trimmed.length > 0 ? trimmed : null })
    .eq('id', userId);
  if (error) throw error;
}

const USERNAME_RE = /^[a-z0-9_]{3,30}$/;

/** Lowercase trimmed handle for storage and uniqueness checks. */
export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Returns a user-facing error string, or null if the format is valid (including empty = clear). */
export function usernameFormatError(normalized: string): string | null {
  if (normalized.length === 0) return null;
  if (normalized.length < 3) return 'At least 3 characters';
  if (normalized.length > 30) return 'At most 30 characters';
  if (!USERNAME_RE.test(normalized)) return 'Use lowercase letters, numbers, and underscores only';
  return null;
}

/** True if another profile already uses this username (case-insensitive: pass normalized). */
export async function isUsernameTakenByOther(username: string, currentUserId: string): Promise<boolean> {
  if (!username) return false;
  const { data, error } = await supabase
    .from('profiles')
    .select('id')
    .eq('username', username)
    .neq('id', currentUserId)
    .maybeSingle();
  if (error) throw error;
  return data != null;
}

/** Pass raw input; empty clears username. Throws on validation or unique violation. */
export async function updateMyUsername(userId: string, rawInput: string): Promise<void> {
  const normalized = normalizeUsername(rawInput);
  const fmt = usernameFormatError(normalized);
  if (fmt) throw new Error(fmt);

  if (normalized === '') {
    const { error } = await supabase.from('profiles').update({ username: null }).eq('id', userId);
    if (error) throw error;
    return;
  }

  const taken = await isUsernameTakenByOther(normalized, userId);
  if (taken) throw new Error('That username is already taken');

  const { error } = await supabase
    .from('profiles')
    .update({ username: normalized })
    .eq('id', userId);
  if (error) {
    if (error.code === '23505') throw new Error('That username is already taken');
    throw error;
  }
}

/**
 * Matches Biohackk backend: profile bucket, path `{userId}/avatar` (no extension), content-type on upload, then persist URL on profiles.
 */
export async function uploadProfileAvatar(userId: string, imageDataUri: string): Promise<string> {
  const trimmed = imageDataUri.trim();
  if (!trimmed) throw new Error('No image data');

  const mimeType = contentTypeFromProfileDataUri(trimmed);
  const bytes = base64ToArrayBuffer(trimmed);
  if (bytes.byteLength === 0) {
    throw new Error('Image is empty — try picking again.');
  }

  const path = `${userId}/avatar`;
  const { error } = await supabase.storage.from('profile').upload(path, bytes, {
    contentType: mimeType,
    upsert: true,
  });
  if (error) throw error;

  const { data } = supabase.storage.from('profile').getPublicUrl(path);
  const publicUrl = data.publicUrl;

  const { error: profileErr } = await supabase.from('profiles').update({ avatar_url: publicUrl }).eq('id', userId);
  if (profileErr) throw profileErr;

  return publicUrl;
}

export async function fetchMyFamilies(): Promise<Family[]> {
  const { data, error } = await supabase.from('families').select('*').order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []) as Family[];
}

export async function createFamily(name: string, userId: string) {
  const { data, error } = await supabase
    .from('families')
    .insert({ name, created_by: userId })
    .select('*')
    .single();
  if (error) throw error;
  return data as Family;
}

export async function fetchMembers(familyId: string): Promise<FamilyMember[]> {
  const { data, error } = await supabase
    .from('family_members')
    .select('*')
    .eq('family_id', familyId)
    .order('display_name');
  if (error) throw error;
  return (data ?? []) as FamilyMember[];
}

export async function addFamilyMember(familyId: string, displayName: string, profileId?: string | null) {
  const { data, error } = await supabase
    .from('family_members')
    .insert({
      family_id: familyId,
      display_name: displayName,
      profile_id: profileId ?? null,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as FamilyMember;
}

export async function deleteFamilyMember(memberId: string) {
  const { error } = await supabase.from('family_members').delete().eq('id', memberId);
  if (error) throw error;
}

export async function fetchDishes(familyId: string): Promise<FamilyDish[]> {
  const { data, error } = await supabase
    .from('family_dishes')
    .select('*')
    .eq('family_id', familyId)
    .order('name');
  if (error) throw error;
  return (data ?? []) as FamilyDish[];
}

export async function addFamilyDish(
  familyId: string,
  name: string,
  notes: string,
  imageUrl: string | null
) {
  const { data, error } = await supabase
    .from('family_dishes')
    .insert({
      family_id: familyId,
      name,
      notes: notes || null,
      image_url: imageUrl,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as FamilyDish;
}

export async function deleteFamilyDish(dishId: string) {
  const { error } = await supabase.from('family_dishes').delete().eq('id', dishId);
  if (error) throw error;
}

export async function updateFamilyDish(
  dishId: string,
  input: { name: string; notes: string; image_url: string | null }
) {
  const { data, error } = await supabase
    .from('family_dishes')
    .update({
      name: input.name,
      notes: input.notes.trim() ? input.notes.trim() : null,
      image_url: input.image_url,
    })
    .eq('id', dishId)
    .select('*')
    .single();
  if (error) throw error;
  return data as FamilyDish;
}

export async function fetchReactions(familyId: string): Promise<DishReaction[]> {
  const { data: dishes, error: dErr } = await supabase.from('family_dishes').select('id').eq('family_id', familyId);
  if (dErr) throw dErr;
  const ids = (dishes ?? []).map((d) => d.id as string);
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from('member_dish_reactions').select('*').in('dish_id', ids);
  if (error) throw error;
  return (data ?? []) as DishReaction[];
}

export async function upsertReaction(memberId: string, dishId: string, reaction: 'like' | 'neutral' | 'dislike') {
  const { error } = await supabase.from('member_dish_reactions').upsert(
    { member_id: memberId, dish_id: dishId, reaction },
    { onConflict: 'member_id,dish_id' }
  );
  if (error) throw error;
}

/** Removes explicit taste — missing row counts as neutral (okay) for recommendations. */
export async function deleteReaction(memberId: string, dishId: string) {
  const { error } = await supabase
    .from('member_dish_reactions')
    .delete()
    .eq('member_id', memberId)
    .eq('dish_id', dishId);
  if (error) throw error;
}

export async function getOrCreateMenuNight(familyId: string, nightDate: string, userId: string) {
  const { data: existing, error: selErr } = await supabase
    .from('family_menu_nights')
    .select('*')
    .eq('family_id', familyId)
    .eq('night_date', nightDate)
    .maybeSingle();
  if (selErr) throw selErr;
  if (existing) return existing as FamilyMenuNight;

  const { data, error } = await supabase
    .from('family_menu_nights')
    .insert({ family_id: familyId, night_date: nightDate, created_by: userId })
    .select('*')
    .single();
  if (error) throw error;
  return data as FamilyMenuNight;
}

export async function fetchAttendees(nightId: string): Promise<string[]> {
  const { data, error } = await supabase.from('menu_night_attendees').select('member_id').eq('night_id', nightId);
  if (error) throw error;
  return (data ?? []).map((r) => r.member_id as string);
}

export async function setAttendees(nightId: string, memberIds: string[]) {
  const { error: delErr } = await supabase.from('menu_night_attendees').delete().eq('night_id', nightId);
  if (delErr) throw delErr;
  if (memberIds.length === 0) return;
  const rows = memberIds.map((member_id) => ({ night_id: nightId, member_id }));
  const { error } = await supabase.from('menu_night_attendees').insert(rows);
  if (error) throw error;
}

// ─── Store ─────────────────────────────────────────

export async function fetchMyStore(ownerId: string): Promise<Store | null> {
  const { data, error } = await supabase
    .from('stores')
    .select('*')
    .eq('owner_id', ownerId)
    .maybeSingle();
  if (error) throw error;
  return (data as Store) ?? null;
}

export async function createStore(input: {
  owner_id: string;
  name: string;
  description: string;
  location: string | null;
  location_lat: number | null;
  location_lng: number | null;
  location_place_id: string | null;
  image_url?: string | null;
  banner_url?: string | null;
  tiktok_url?: string | null;
  instagram_url?: string | null;
  meta_url?: string | null;
  phone: string;
}): Promise<Store> {
  const { data, error } = await supabase
    .from('stores')
    .insert({
      owner_id: input.owner_id,
      name: input.name,
      description: input.description || null,
      location: input.location,
      location_lat: input.location_lat,
      location_lng: input.location_lng,
      location_place_id: input.location_place_id,
      image_url: input.image_url ?? null,
      banner_url: input.banner_url ?? null,
      tiktok_url: input.tiktok_url ?? null,
      instagram_url: input.instagram_url ?? null,
      meta_url: input.meta_url ?? null,
      phone: input.phone,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as Store;
}

export async function updateStore(
  storeId: string,
  input: {
    name: string;
    description: string | null;
    location: string | null;
    location_lat: number | null;
    location_lng: number | null;
    location_place_id: string | null;
    image_url?: string | null;
    banner_url?: string | null;
    tiktok_url?: string | null;
    instagram_url?: string | null;
    meta_url?: string | null;
    phone: string;
  }
): Promise<Store> {
  const { data, error } = await supabase
    .from('stores')
    .update({
      name: input.name,
      description: input.description,
      location: input.location,
      location_lat: input.location_lat,
      location_lng: input.location_lng,
      location_place_id: input.location_place_id,
      image_url: input.image_url ?? null,
      banner_url: input.banner_url ?? null,
      tiktok_url: input.tiktok_url ?? null,
      instagram_url: input.instagram_url ?? null,
      meta_url: input.meta_url ?? null,
      phone: input.phone,
      updated_at: new Date().toISOString(),
    })
    .eq('id', storeId)
    .select('*')
    .single();
  if (error) throw error;
  return data as Store;
}

/** Save the Stripe connected account ID onto a store record. */
export async function updateStoreStripeAccountId(
  storeId: string,
  stripeAccountId: string,
): Promise<void> {
  const { error } = await supabase
    .from('stores')
    .update({ stripe_account_id: stripeAccountId })
    .eq('id', storeId);
  if (error) throw error;
}

/** Look up a store by its owner (seller) profile ID. */
export async function fetchStoreByOwnerId(ownerId: string): Promise<Store | null> {
  const { data, error } = await supabase
    .from('stores')
    .select('*')
    .eq('owner_id', ownerId)
    .is('deleted_at', null)
    .maybeSingle();
  if (error) throw error;
  return (data as Store) ?? null;
}

/**
 * Marketplace listings whose seller has a store with saved map coordinates.
 * Used by the Location tab; listings without store lat/lng are omitted.
 */
/**
 * One pin per store (not per listing). Returns stores that have a profile
 * image and a geocoded location — these are the markers shown on the map tab.
 */
export async function fetchStoreMapPins(): Promise<StoreMapPin[]> {
  const { data, error } = await supabase
    .from('stores')
    .select('id, name, image_url, location, location_lat, location_lng')
    .is('deleted_at', null);
  if (error) throw error;
  const pins: StoreMapPin[] = [];
  for (const raw of (data ?? []) as Array<Record<string, unknown>>) {
    const lat = typeof raw.location_lat === 'number' ? raw.location_lat : null;
    const lng = typeof raw.location_lng === 'number' ? raw.location_lng : null;
    const img = typeof raw.image_url === 'string' ? raw.image_url.trim() : '';
    if (lat == null || lng == null || !img) continue;
    pins.push({
      id: raw.id as string,
      name: typeof raw.name === 'string' ? raw.name : '',
      image_url: img,
      latitude: lat,
      longitude: lng,
      location: typeof raw.location === 'string' ? raw.location : null,
    });
  }
  return pins;
}

export async function fetchListingMapPins(): Promise<ListingMapPin[]> {
  type Row = {
    id: string;
    title: string;
    image_url: string;
    price_cents: number;
    description: string | null;
    category: string;
    seller: unknown;
  };
  const { data, error } = await supabase
    .from('listings')
    .select(
      `
      id,
      title,
      image_url,
      price_cents,
      description,
      category,
      seller:profiles!listings_seller_id_fkey (
        display_name,
        username,
        store:stores!stores_owner_id_fkey (
          name,
          location_lat,
          location_lng,
          location
        )
      )
    `
    )
    .eq('is_available', true)
    .is('deleted_at', null);
  if (error) throw error;

  const pins: ListingMapPin[] = [];
  for (const raw of (data ?? []) as Row[]) {
    const sellerRaw = raw.seller;
    let sellerObj: Record<string, unknown> | null = null;
    if (sellerRaw != null && typeof sellerRaw === 'object') {
      sellerObj = Array.isArray(sellerRaw)
        ? ((sellerRaw[0] as Record<string, unknown>) ?? null)
        : (sellerRaw as Record<string, unknown>);
    }
    const storeRaw = sellerObj?.store;
    let store: {
      name?: unknown;
      location_lat?: unknown;
      location_lng?: unknown;
      location?: unknown;
    } | null = null;
    if (storeRaw != null && typeof storeRaw === 'object') {
      const s = Array.isArray(storeRaw) ? storeRaw[0] : storeRaw;
      if (s && typeof s === 'object')
        store = s as { name?: unknown; location_lat?: unknown; location_lng?: unknown; location?: unknown };
    }
    const lat = typeof store?.location_lat === 'number' ? store.location_lat : null;
    const lng = typeof store?.location_lng === 'number' ? store.location_lng : null;
    if (lat == null || lng == null) continue;
    if (!raw.image_url?.trim()) continue;

    const dn = typeof sellerObj?.display_name === 'string' ? sellerObj.display_name.trim() : '';
    const un = typeof sellerObj?.username === 'string' ? sellerObj.username.trim() : '';
    const sellerLabel = dn || (un ? `@${un}` : null);

    pins.push({
      id: raw.id,
      title: raw.title,
      image_url: raw.image_url,
      latitude: lat,
      longitude: lng,
      storeLocationLabel: typeof store?.location === 'string' ? store.location : null,
      storeName: typeof store?.name === 'string' ? store.name : null,
      sellerLabel,
      price_cents: raw.price_cents,
      description: raw.description,
      category: raw.category || 'Meals',
    });
  }
  return pins;
}

// ─── Orders ────────────────────────────────────────

export async function createOrder(input: {
  buyer_id: string;
  seller_id: string;
  delivery_method: 'standard' | 'pickup';
  delivery_address: string | null;
  subtotal_cents: number;
  shipping_cents: number;
  tax_cents: number;
  total_cents: number;
  notes: string | null;
  status?: OrderStatus;
  pickup_date?: string | null;
  pickup_start_time?: string | null;
  pickup_end_time?: string | null;
  items: { listing_id: string; title: string; quantity: number; unit_price_cents: number; image_url: string | null }[];
}): Promise<Order> {
  if (input.buyer_id === input.seller_id) {
    throw new Error('You cannot purchase your own listing.');
  }

  const { data: order, error } = await supabase
    .from('orders')
    .insert({
      buyer_id: input.buyer_id,
      seller_id: input.seller_id,
      delivery_method: input.delivery_method,
      delivery_address: input.delivery_address,
      subtotal_cents: input.subtotal_cents,
      shipping_cents: input.shipping_cents,
      tax_cents: input.tax_cents,
      total_cents: input.total_cents,
      notes: input.notes,
      ...(input.status ? { status: input.status } : {}),
      ...(input.pickup_date ? { pickup_date: input.pickup_date } : {}),
      ...(input.pickup_start_time ? { pickup_start_time: input.pickup_start_time } : {}),
      ...(input.pickup_end_time ? { pickup_end_time: input.pickup_end_time } : {}),
    })
    .select('*')
    .single();
  if (error) throw error;

  if (input.items.length > 0) {
    const itemRows = input.items.map((item) => ({
      order_id: order.id,
      listing_id: item.listing_id,
      title: item.title,
      quantity: item.quantity,
      unit_price_cents: item.unit_price_cents,
      image_url: item.image_url,
    }));
    const { error: itemErr } = await supabase.from('order_items').insert(itemRows);
    if (itemErr) {
      const msg = formatSupabaseError(itemErr, '');
      if (
        msg.toLowerCase().includes('insufficient_stock') ||
        (typeof itemErr === 'object' &&
          itemErr &&
          'message' in itemErr &&
          String((itemErr as { message?: string }).message).includes('insufficient_stock'))
      ) {
        throw new Error(
          'Not enough stock left for one or more items. Refresh your cart and try again.',
        );
      }
      throw itemErr;
    }
  }

  return order as Order;
}

function normalizeOrderRelation<T>(raw: unknown): T | null {
  if (raw == null) return null;
  if (Array.isArray(raw)) return (raw[0] ?? null) as T | null;
  return raw as T;
}

function normalizeOrderSeller(raw: unknown): Order['seller'] {
  if (raw == null) return null;
  const r = Array.isArray(raw) ? raw[0] : raw;
  if (!r || typeof r !== 'object') return null;
  const s = r as Record<string, unknown>;
  const { store: rawStore, ...sellerFields } = s;
  let store: { name: string; location: string | null; phone: string | null } | null = null;
  if (rawStore != null) {
    const st = Array.isArray(rawStore) ? rawStore[0] : rawStore;
    if (st && typeof st === 'object') {
      const o = st as Record<string, unknown>;
      store = {
        name: typeof o.name === 'string' ? o.name : String(o.name ?? ''),
        location:
          o.location === null || o.location === undefined
            ? null
            : typeof o.location === 'string'
              ? o.location
              : String(o.location),
        phone:
          o.phone === null || o.phone === undefined
            ? null
            : typeof o.phone === 'string'
              ? o.phone
              : String(o.phone),
      };
    }
  }
  return {
    display_name: (sellerFields.display_name as string | null) ?? null,
    avatar_url: (sellerFields.avatar_url as string | null) ?? null,
    store,
  };
}

function normalizeOrder(row: Record<string, unknown>): Order {
  const { buyer: rawBuyer, seller: rawSeller, order_items: rawItems, ...rest } = row;
  return {
    ...(rest as Order),
    buyer: normalizeOrderRelation(rawBuyer),
    seller: normalizeOrderSeller(rawSeller),
    items: Array.isArray(rawItems) ? (rawItems as OrderItem[]) : undefined,
  };
}

const ORDER_SELECT = `
  *,
  buyer:profiles!orders_buyer_id_fkey(display_name, avatar_url, username),
  seller:profiles!orders_seller_id_fkey(
    display_name,
    avatar_url,
    store:stores!stores_owner_id_fkey(name, location, phone)
  ),
  order_items(*)
`;

export async function fetchBuyerOrders(
  buyerId: string,
  opts: { status?: OrderStatus[]; limit?: number } = {}
): Promise<Order[]> {
  let q = supabase
    .from('orders')
    .select(ORDER_SELECT)
    .eq('buyer_id', buyerId);
  if (opts.status && opts.status.length > 0) {
    q = q.in('status', opts.status);
  }
  const { data, error } = await q
    .order('created_at', { ascending: false })
    .limit(opts.limit ?? 50);
  if (error) throw error;
  return (data ?? []).map((r) => normalizeOrder(r as Record<string, unknown>));
}

/** Count of orders shown in profile / order history (completed, cancelled, picked up). */
export async function fetchBuyerPastOrdersCount(buyerId: string): Promise<number> {
  const { count, error } = await supabase
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .eq('buyer_id', buyerId)
    .in('status', BUYER_ORDER_HISTORY_STATUSES);
  if (error) throw error;
  return count ?? 0;
}

export async function fetchSellerOrders(
  sellerId: string,
  opts: { status?: OrderStatus[]; limit?: number } = {}
): Promise<Order[]> {
  let q = supabase
    .from('orders')
    .select(ORDER_SELECT)
    .eq('seller_id', sellerId);
  if (opts.status && opts.status.length > 0) {
    q = q.in('status', opts.status);
  }
  const { data, error } = await q
    .order('created_at', { ascending: false })
    .limit(opts.limit ?? 50);
  if (error) throw error;
  return (data ?? []).map((r) => normalizeOrder(r as Record<string, unknown>));
}

/** Fetch a single order the current user can see (either buyer or seller; RLS-enforced). */
export async function fetchOrderById(orderId: string): Promise<Order | null> {
  const { data, error } = await supabase
    .from('orders')
    .select(ORDER_SELECT)
    .eq('id', orderId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return normalizeOrder(data as Record<string, unknown>);
}

/** Fetch one seller order by id (includes buyer + items payload). */
export async function fetchSellerOrderById(sellerId: string, orderId: string): Promise<Order | null> {
  const { data, error } = await supabase
    .from('orders')
    .select(ORDER_SELECT)
    .eq('seller_id', sellerId)
    .eq('id', orderId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return normalizeOrder(data as Record<string, unknown>);
}

/** Count of orders in actionable statuses (pending / confirmed / preparing / ready). */
export async function fetchSellerActiveOrderCount(sellerId: string): Promise<number> {
  const { count, error } = await supabase
    .from('orders')
    .select('id', { count: 'exact', head: true })
    .eq('seller_id', sellerId)
    .in('status', ['pending', 'confirmed', 'preparing', 'ready']);
  if (error) throw error;
  return count ?? 0;
}

export async function updateOrderStatus(orderId: string, status: OrderStatus): Promise<Order> {
  const { data, error } = await supabase
    .from('orders')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', orderId)
    .select('*')
    .single();
  if (error) throw error;
  return data as Order;
}

export async function fetchSellerStats(sellerId: string): Promise<{
  totalOrders: number;
  completedOrders: number;
  totalRevenueCents: number;
  activeListings: number;
}> {
  const [ordersRes, completedRes, listingsRes] = await Promise.all([
    supabase.from('orders').select('*', { count: 'exact', head: true }).eq('seller_id', sellerId),
    supabase
      .from('orders')
      .select('total_cents')
      .eq('seller_id', sellerId)
      .in('status', ['completed', 'picked_up']),
    supabase
      .from('listings')
      .select('*', { count: 'exact', head: true })
      .eq('seller_id', sellerId)
      .eq('is_available', true),
  ]);

  if (ordersRes.error) throw ordersRes.error;
  if (completedRes.error) throw completedRes.error;
  if (listingsRes.error) throw listingsRes.error;

  const totalRevenueCents = (completedRes.data ?? []).reduce(
    (sum, r) => sum + ((r as { total_cents: number }).total_cents ?? 0),
    0
  );

  return {
    totalOrders: ordersRes.count ?? 0,
    completedOrders: completedRes.data?.length ?? 0,
    totalRevenueCents,
    activeListings: listingsRes.count ?? 0,
  };
}

function estimateSellerPayoutCentsFromOrderTotalCents(totalCents: number): number {
  // Matches the Stripe Connect sample server's destination charge logic:
  // - Stripe processing fee: round(total * 0.034 + 50 cents)
  // - Platform commission: round(total * 0.1)
  // The connected account receives the remainder.
  const stripeFeeCents = Math.round(totalCents * 0.034 + 50);
  const platformCommissionCents = Math.round(totalCents * 0.1);
  const applicationFeeCents = stripeFeeCents + platformCommissionCents;
  return Math.max(0, totalCents - applicationFeeCents);
}

/**
 * Seller dashboard payout projection.
 *
 * - Completed: `completed`, `picked_up`
 * - Upcoming (future payout projection): `confirmed`, `preparing`, `ready`
 *
 * Payout is computed as gross order total minus:
 *  - platform commission (10%) and
 *  - estimated Stripe processing fee (same formula as the Stripe sample server).
 */
export async function fetchSellerDashboardPayoutStats(sellerId: string): Promise<{
  totalOrders: number;
  completedOrders: number;
  totalRevenueCents: number;
  totalPayoutCents: number;
  upcomingOrders: number;
  upcomingPayoutCents: number;
  activeListings: number;
}> {
  const completedStatuses: OrderStatus[] = ['completed', 'picked_up'];
  const upcomingStatuses: OrderStatus[] = ['confirmed', 'preparing', 'ready'];

  const [ordersRes, completedRes, upcomingRes, listingsRes] = await Promise.all([
    supabase.from('orders').select('*', { count: 'exact', head: true }).eq('seller_id', sellerId),
    supabase
      .from('orders')
      .select('total_cents')
      .eq('seller_id', sellerId)
      .in('status', completedStatuses),
    supabase
      .from('orders')
      .select('total_cents')
      .eq('seller_id', sellerId)
      .in('status', upcomingStatuses),
    supabase
      .from('listings')
      .select('*', { count: 'exact', head: true })
      .eq('seller_id', sellerId)
      .eq('is_available', true),
  ]);

  if (ordersRes.error) throw ordersRes.error;
  if (completedRes.error) throw completedRes.error;
  if (upcomingRes.error) throw upcomingRes.error;
  if (listingsRes.error) throw listingsRes.error;

  const completedRows = completedRes.data ?? [];
  const upcomingRows = upcomingRes.data ?? [];

  const totalRevenueCents = completedRows.reduce((sum, r) => sum + (r.total_cents ?? 0), 0);
  const totalPayoutCents = completedRows.reduce((sum, r) => {
    const gross = (r.total_cents as number | null) ?? 0;
    return sum + estimateSellerPayoutCentsFromOrderTotalCents(gross);
  }, 0);

  const upcomingPayoutCents = upcomingRows.reduce((sum, r) => {
    const gross = (r.total_cents as number | null) ?? 0;
    return sum + estimateSellerPayoutCentsFromOrderTotalCents(gross);
  }, 0);

  return {
    totalOrders: ordersRes.count ?? 0,
    completedOrders: completedRows.length,
    totalRevenueCents,
    totalPayoutCents,
    upcomingOrders: upcomingRows.length,
    upcomingPayoutCents,
    activeListings: listingsRes.count ?? 0,
  };
}

// ─── Saved listings (bookmarks) ────────────────────

function normalizeSavedListingRow(row: Record<string, unknown>): SavedListing {
  const { listing: raw, ...rest } = row;
  let listing: Listing | null = null;
  if (raw != null) {
    const obj = Array.isArray(raw) ? raw[0] : raw;
    if (obj && typeof obj === 'object') {
      listing = normalizeListingSeller(obj as Record<string, unknown>);
    }
  }
  return {
    ...(rest as Omit<SavedListing, 'listing'>),
    listing,
  };
}

export async function fetchSavedListings(userId: string): Promise<SavedListing[]> {
  const { data, error } = await supabase
    .from('saved_listings')
    .select(
      `
      user_id,
      listing_id,
      created_at,
      listing:listings!saved_listings_listing_id_fkey (
        ${SAVED_LISTING_SELLER_EMBED}
      )
    `
    )
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => normalizeSavedListingRow(r as Record<string, unknown>));
}

/** Listing IDs the signed-in user has saved (for marketplace hearts). */
export async function fetchSavedListingIds(userId: string): Promise<Set<string>> {
  const { data, error } = await supabase.from('saved_listings').select('listing_id').eq('user_id', userId);
  if (error) throw error;
  return new Set((data ?? []).map((r) => r.listing_id as string));
}

/** Insert-only bookmark; ignores duplicate key. */
export async function saveListing(userId: string, listingId: string): Promise<void> {
  const { error } = await supabase.from('saved_listings').insert({ user_id: userId, listing_id: listingId });
  if (error && error.code !== '23505') throw error;
}

export async function unsaveListing(userId: string, listingId: string): Promise<void> {
  const { error } = await supabase
    .from('saved_listings')
    .delete()
    .eq('user_id', userId)
    .eq('listing_id', listingId);
  if (error) throw error;
}

export async function isListingSaved(userId: string, listingId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('saved_listings')
    .select('user_id')
    .eq('user_id', userId)
    .eq('listing_id', listingId)
    .maybeSingle();
  if (error) throw error;
  return data != null;
}

export async function fetchStoreForSeller(sellerId: string): Promise<Store | null> {
  const { data, error } = await supabase
    .from('stores')
    .select('*')
    .eq('owner_id', sellerId)
    .maybeSingle();
  if (error) throw error;
  return (data as Store) ?? null;
}

// ─── Trending & Analytics ──────────────────────────

/**
 * Returns listing IDs ranked by total quantity purchased in the past `days` days.
 * Excludes cancelled orders. Used by the marketplace "Trending" filter.
 */
export async function fetchTrendingListingIds(
  days = 14,
): Promise<{ listing_id: string; total_purchased: number }[]> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  const { data: orders, error: ordersErr } = await supabase
    .from('orders')
    .select('id')
    .gte('created_at', since)
    .neq('status', 'cancelled');
  if (ordersErr) throw ordersErr;

  const orderIds = (orders ?? []).map((o) => o.id as string);
  if (orderIds.length === 0) return [];

  const { data: items, error: itemsErr } = await supabase
    .from('order_items')
    .select('listing_id, quantity')
    .in('order_id', orderIds);
  if (itemsErr) throw itemsErr;

  const counts = new Map<string, number>();
  for (const item of items ?? []) {
    const lid = item.listing_id as string;
    const qty = (item.quantity as number) ?? 1;
    counts.set(lid, (counts.get(lid) ?? 0) + qty);
  }

  return Array.from(counts.entries())
    .map(([listing_id, total_purchased]) => ({ listing_id, total_purchased }))
    .sort((a, b) => b.total_purchased - a.total_purchased);
}

/** YYYY-MM-DD in the runtime local timezone (matches chart “calendar days” including today). */
function localDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Daily revenue and units sold for a seller over the past `days` calendar days including today
 * (completed / picked-up orders).
 * Units = sum of `order_items.quantity` per order, rolled up by order `created_at` local date.
 * Returns one entry per calendar day, filling gaps with 0.
 */
export async function fetchSellerDailyRevenue(
  sellerId: string,
  days: number,
): Promise<{ date: string; revenueCents: number; unitsSold: number }[]> {
  const end = new Date();
  const windowStart = new Date(end.getFullYear(), end.getMonth(), end.getDate() - (days - 1));
  windowStart.setHours(0, 0, 0, 0);
  const since = windowStart.toISOString();

  const { data: orders, error } = await supabase
    .from('orders')
    .select('id, created_at, total_cents')
    .eq('seller_id', sellerId)
    .in('status', ['completed', 'picked_up'])
    .gte('created_at', since)
    .order('created_at', { ascending: true });
  if (error) throw error;

  const orderIds = (orders ?? []).map((o) => o.id as string);
  const unitsByOrderId = new Map<string, number>();
  if (orderIds.length > 0) {
    const { data: items, error: itemsErr } = await supabase
      .from('order_items')
      .select('order_id, quantity')
      .in('order_id', orderIds);
    if (itemsErr) throw itemsErr;
    for (const item of items ?? []) {
      const oid = item.order_id as string;
      const qty = (item.quantity as number) ?? 1;
      unitsByOrderId.set(oid, (unitsByOrderId.get(oid) ?? 0) + qty);
    }
  }

  const dailyRevenue = new Map<string, number>();
  const dailyUnits = new Map<string, number>();
  for (const row of orders ?? []) {
    const date = localDateKey(new Date(row.created_at as string));
    const cents = (row.total_cents as number) ?? 0;
    const oid = row.id as string;
    const units = unitsByOrderId.get(oid) ?? 0;
    dailyRevenue.set(date, (dailyRevenue.get(date) ?? 0) + cents);
    dailyUnits.set(date, (dailyUnits.get(date) ?? 0) + units);
  }

  const result: { date: string; revenueCents: number; unitsSold: number }[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const dateStr = localDateKey(d);
    result.push({
      date: dateStr,
      revenueCents: dailyRevenue.get(dateStr) ?? 0,
      unitsSold: dailyUnits.get(dateStr) ?? 0,
    });
  }

  return result;
}

/**
 * Per-listing purchase counts for a seller (completed / picked-up orders only).
 * Used to display "X sold" next to each listing in the seller dashboard.
 */
export async function fetchSellerListingPurchaseCounts(
  sellerId: string,
): Promise<Map<string, number>> {
  const { data: orders, error: ordersErr } = await supabase
    .from('orders')
    .select('id')
    .eq('seller_id', sellerId)
    .in('status', ['completed', 'picked_up']);
  if (ordersErr) throw ordersErr;

  const orderIds = (orders ?? []).map((o) => o.id as string);
  if (orderIds.length === 0) return new Map();

  const { data: items, error: itemsErr } = await supabase
    .from('order_items')
    .select('listing_id, quantity')
    .in('order_id', orderIds);
  if (itemsErr) throw itemsErr;

  const counts = new Map<string, number>();
  for (const item of items ?? []) {
    const lid = item.listing_id as string;
    const qty = (item.quantity as number) ?? 1;
    counts.set(lid, (counts.get(lid) ?? 0) + qty);
  }

  return counts;
}

// ─── Reviews & Ratings ─────────────────────────────

/** Clamp to 0.5 steps in [1, 5] for DB storage. */
export function normalizeReviewRating(rating: number): number {
  const n = Math.round(rating * 2) / 2;
  if (!Number.isFinite(n) || n < 1 || n > 5) {
    throw new Error('Rating must be between 1 and 5 stars (half-star steps).');
  }
  return n;
}

export async function fetchListingReviews(listingId: string): Promise<Review[]> {
  const { data, error } = await supabase
    .from('listing_reviews')
    .select(`
      *,
      reviewer:profiles!listing_reviews_reviewer_id_fkey (
        display_name,
        avatar_url
      )
    `)
    .eq('listing_id', listingId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => {
    const { reviewer: rawReviewer, ...rest } = row as Record<string, unknown>;
    let reviewer: Review['reviewer'] = null;
    if (rawReviewer != null) {
      const r = Array.isArray(rawReviewer) ? rawReviewer[0] : rawReviewer;
      if (r && typeof r === 'object') {
        const o = r as Record<string, unknown>;
        reviewer = {
          display_name: (o.display_name as string | null) ?? null,
          avatar_url: (o.avatar_url as string | null) ?? null,
        };
      }
    }
    return { ...(rest as Omit<Review, 'reviewer'>), reviewer } as Review;
  });
}

/**
 * All listing reviews across every listing the seller owns. Each row carries a
 * lightweight `listing` snippet (id/title/image_url) so the seller's reviews
 * page can show *which* dish each review is for without N+1 lookups.
 */
export async function fetchSellerListingReviews(
  sellerId: string,
): Promise<(Review & { listing: { id: string; title: string; image_url: string } | null })[]> {
  const { data: listings, error: listErr } = await supabase
    .from('listings')
    .select('id, title, image_url')
    .eq('seller_id', sellerId);
  if (listErr) throw listErr;
  const listingMap = new Map(
    (listings ?? []).map((l) => [
      l.id as string,
      { id: l.id as string, title: l.title as string, image_url: l.image_url as string },
    ]),
  );
  if (listingMap.size === 0) return [];

  const { data, error } = await supabase
    .from('listing_reviews')
    .select(`
      *,
      reviewer:profiles!listing_reviews_reviewer_id_fkey (
        display_name,
        avatar_url
      )
    `)
    .in('listing_id', Array.from(listingMap.keys()))
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => {
    const { reviewer: rawReviewer, ...rest } = row as Record<string, unknown>;
    let reviewer: Review['reviewer'] = null;
    if (rawReviewer != null) {
      const r = Array.isArray(rawReviewer) ? rawReviewer[0] : rawReviewer;
      if (r && typeof r === 'object') {
        const o = r as Record<string, unknown>;
        reviewer = {
          display_name: (o.display_name as string | null) ?? null,
          avatar_url: (o.avatar_url as string | null) ?? null,
        };
      }
    }
    const listing = listingMap.get((rest as { listing_id: string }).listing_id) ?? null;
    return { ...(rest as Omit<Review, 'reviewer'>), reviewer, listing } as Review & {
      listing: { id: string; title: string; image_url: string } | null;
    };
  });
}

export async function submitListingReview(
  listingId: string,
  reviewerId: string,
  ratingInput: number,
  comment?: string | null,
): Promise<Review> {
  const rating = normalizeReviewRating(ratingInput);
  const { data, error } = await supabase
    .from('listing_reviews')
    .upsert(
      {
        listing_id: listingId,
        reviewer_id: reviewerId,
        rating,
        comment: comment?.trim() || null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'listing_id,reviewer_id' },
    )
    .select('*')
    .single();
  if (error) throw error;
  return data as Review;
}

export async function deleteListingReview(reviewId: string): Promise<void> {
  const { error } = await supabase
    .from('listing_reviews')
    .delete()
    .eq('id', reviewId);
  if (error) throw error;
}

/**
 * True when the user has at least one completed/picked-up order containing this listing.
 */
export async function hasUserPurchasedListing(
  userId: string,
  listingId: string,
): Promise<boolean> {
  const { data: orders, error: ordersErr } = await supabase
    .from('orders')
    .select('id')
    .eq('buyer_id', userId)
    .in('status', ['completed', 'picked_up']);
  if (ordersErr) throw ordersErr;
  const orderIds = (orders ?? []).map((o) => o.id as string);
  if (orderIds.length === 0) return false;

  const { data: items, error: itemsErr } = await supabase
    .from('order_items')
    .select('id')
    .eq('listing_id', listingId)
    .in('order_id', orderIds)
    .limit(1);
  if (itemsErr) throw itemsErr;
  return (items ?? []).length > 0;
}

export async function fetchListingRatingStats(
  listingId: string,
): Promise<{ avg_rating: number | null; review_count: number }> {
  const { data, error } = await supabase
    .from('listing_reviews')
    .select('rating')
    .eq('listing_id', listingId);
  if (error) throw error;
  const rows = data ?? [];
  if (rows.length === 0) return { avg_rating: null, review_count: 0 };
  const sum = rows.reduce((s, r) => s + ((r.rating as number) ?? 0), 0);
  return {
    avg_rating: Math.round((sum / rows.length) * 10) / 10,
    review_count: rows.length,
  };
}

/**
 * Aggregate avg_rating + review_count for every listing that has at least one review.
 * Returns a map keyed by listing_id.
 */
export async function fetchAllListingRatingStats(): Promise<
  Map<string, { avg_rating: number; review_count: number }>
> {
  const { data, error } = await supabase
    .from('listing_reviews')
    .select('listing_id, rating');
  if (error) throw error;

  const agg = new Map<string, { sum: number; count: number }>();
  for (const row of data ?? []) {
    const lid = row.listing_id as string;
    const r = (row.rating as number) ?? 0;
    const prev = agg.get(lid);
    if (prev) {
      prev.sum += r;
      prev.count += 1;
    } else {
      agg.set(lid, { sum: r, count: 1 });
    }
  }

  const result = new Map<string, { avg_rating: number; review_count: number }>();
  for (const [lid, { sum, count }] of agg) {
    result.set(lid, {
      avg_rating: Math.round((sum / count) * 10) / 10,
      review_count: count,
    });
  }
  return result;
}

/**
 * Pooled average over every review: all `listing_reviews` on this seller’s listings
 * plus all `store_reviews` on their store (when `storeIdHint` resolves).
 * Pass `storeIdHint` when you already have the store row to skip an extra lookup.
 */
export async function fetchSellerCombinedRatingStats(
  sellerId: string,
  storeIdHint?: string | null,
): Promise<{ avg_rating: number | null; review_count: number }> {
  let storeId = storeIdHint ?? null;
  if (!storeId) {
    const { data: storeRow, error: storeErr } = await supabase
      .from('stores')
      .select('id')
      .eq('owner_id', sellerId)
      .maybeSingle();
    if (storeErr) throw storeErr;
    storeId = (storeRow?.id as string) ?? null;
  }

  const { data: listings, error: listErr } = await supabase
    .from('listings')
    .select('id')
    .eq('seller_id', sellerId);
  if (listErr) throw listErr;
  const listingIds = (listings ?? []).map((l) => l.id as string);

  const [listingRevRes, storeRevRes] = await Promise.all([
    listingIds.length > 0
      ? supabase.from('listing_reviews').select('rating').in('listing_id', listingIds)
      : Promise.resolve({ data: [] as { rating: unknown }[], error: null }),
    storeId
      ? supabase.from('store_reviews').select('rating').eq('store_id', storeId)
      : Promise.resolve({ data: [] as { rating: unknown }[], error: null }),
  ]);

  if (listingRevRes.error) throw listingRevRes.error;
  if (storeRevRes.error) throw storeRevRes.error;

  const ratings: number[] = [
    ...((listingRevRes.data ?? []) as { rating: unknown }[]).map((r) => Number(r.rating) || 0),
    ...((storeRevRes.data ?? []) as { rating: unknown }[]).map((r) => Number(r.rating) || 0),
  ];
  if (ratings.length === 0) return { avg_rating: null, review_count: 0 };
  const sum = ratings.reduce((s, x) => s + x, 0);
  const avg = sum / ratings.length;
  return {
    avg_rating: Math.round(avg * 10) / 10,
    review_count: ratings.length,
  };
}

/**
 * Same as {@link fetchSellerCombinedRatingStats}(sellerId, null) — resolves store id internally.
 */
export async function fetchSellerAverageRating(
  sellerId: string,
): Promise<{ avg_rating: number | null; review_count: number }> {
  return fetchSellerCombinedRatingStats(sellerId, null);
}

// ─── Store Page & Reviews ──────────────────────────

/** Load a single store by its primary key. */
export async function fetchStoreById(storeId: string): Promise<Store | null> {
  const { data, error } = await supabase
    .from('stores')
    .select('*')
    .eq('id', storeId)
    .is('deleted_at', null)
    .maybeSingle();
  if (error) throw error;
  return (data as Store) ?? null;
}

/** All stores for the marketplace "Stores" filter view. */
export async function fetchAllStores(): Promise<Store[]> {
  const { data, error } = await supabase
    .from('stores')
    .select('*')
    .is('deleted_at', null)
    .order('name', { ascending: true });
  if (error) throw error;
  return (data ?? []) as Store[];
}

/** Store-only aggregate (store_reviews). Prefer {@link fetchSellerCombinedRatingStats} for storefront / dashboard. */
export async function fetchStoreRatingStats(
  storeId: string,
): Promise<{ avg_rating: number | null; review_count: number }> {
  const { data, error } = await supabase
    .from('store_reviews')
    .select('rating')
    .eq('store_id', storeId);
  if (error) throw error;
  const rows = data ?? [];
  if (rows.length === 0) return { avg_rating: null, review_count: 0 };
  const sum = rows.reduce((s, r) => s + ((r.rating as number) ?? 0), 0);
  return {
    avg_rating: Math.round((sum / rows.length) * 10) / 10,
    review_count: rows.length,
  };
}

/** Fetch reviews for a store with reviewer profile info. */
export async function fetchStoreReviews(storeId: string): Promise<StoreReview[]> {
  const { data, error } = await supabase
    .from('store_reviews')
    .select(`
      *,
      reviewer:profiles!store_reviews_reviewer_id_fkey (
        display_name,
        avatar_url
      )
    `)
    .eq('store_id', storeId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => {
    const row = r as Record<string, unknown>;
    const reviewer = row.reviewer as { display_name: string | null; avatar_url: string | null } | null;
    return { ...row, reviewer } as StoreReview;
  });
}

/** Create or update (upsert) a store review — one per reviewer per store. */
export async function upsertStoreReview(input: {
  store_id: string;
  reviewer_id: string;
  rating: number;
  comment: string | null;
}): Promise<StoreReview> {
  const rating = normalizeReviewRating(input.rating);
  const { data, error } = await supabase
    .from('store_reviews')
    .upsert(
      {
        store_id: input.store_id,
        reviewer_id: input.reviewer_id,
        rating,
        comment: input.comment,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'store_id,reviewer_id' },
    )
    .select('*')
    .single();
  if (error) throw error;
  return data as StoreReview;
}

/**
 * Delete a store review. Requires RLS policy allowing DELETE where reviewer_id = auth.uid()
 * (see `supabase/migrations/20260210140000_store_reviews_delete_policy.sql`).
 */
export async function deleteStoreReview(reviewId: string, reviewerId: string): Promise<void> {
  const { data, error } = await supabase
    .from('store_reviews')
    .delete()
    .eq('id', reviewId)
    .eq('reviewer_id', reviewerId)
    .select('id');
  if (error) throw error;
  if (!data?.length) {
    throw new Error(
      'Could not delete your review. Make sure you are signed in; the project may need a database policy that allows reviewers to delete their own store reviews.',
    );
  }
}

/** Fetch all available listings for a seller (used by store page). */
export async function fetchListingsByStoreOwnerId(sellerId: string): Promise<Listing[]> {
  const { data, error } = await supabase
    .from('listings')
    .select(LISTING_SELLER_EMBED)
    .eq('seller_id', sellerId)
    .eq('is_available', true)
    .is('deleted_at', null)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeListingSeller(row as Record<string, unknown>));
}

/** Check if a buyer has purchased from a specific store (for review eligibility). */
export async function hasPurchasedFromStore(buyerId: string, sellerId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('orders')
    .select('id')
    .eq('buyer_id', buyerId)
    .eq('seller_id', sellerId)
    .neq('status', 'cancelled')
    .limit(1);
  if (error) throw error;
  return (data ?? []).length > 0;
}

// ===== Per-order messaging =====

/** Buyer↔seller chat is only open while the order is in an active state. */
export function isChatOpenForOrder(order: Pick<Order, 'status'>): boolean {
  return (
    order.status !== 'picked_up' &&
    order.status !== 'completed' &&
    order.status !== 'cancelled'
  );
}

/** Fetch the conversation row for an order, or null if none exists yet. */
export async function fetchConversationByOrder(orderId: string): Promise<Conversation | null> {
  const { data, error } = await supabase
    .from('conversations')
    .select('*')
    .eq('order_id', orderId)
    .maybeSingle();
  if (error) throw error;
  return (data as Conversation) ?? null;
}

/**
 * Get the conversation for an order, creating it on first access.
 * Uses the order's buyer_id / seller_id (which the caller must be one of, per RLS).
 */
export async function getOrCreateConversation(orderId: string): Promise<Conversation> {
  const existing = await fetchConversationByOrder(orderId);
  if (existing) return existing;

  const { data: orderRow, error: orderErr } = await supabase
    .from('orders')
    .select('id, buyer_id, seller_id, status')
    .eq('id', orderId)
    .single();
  if (orderErr) throw orderErr;
  const o = orderRow as { id: string; buyer_id: string; seller_id: string; status: OrderStatus };

  const locked = !isChatOpenForOrder({ status: o.status });

  const { data: inserted, error: insertErr } = await supabase
    .from('conversations')
    .insert({
      order_id: o.id,
      buyer_id: o.buyer_id,
      seller_id: o.seller_id,
      locked,
    })
    .select('*')
    .single();
  if (insertErr) {
    // Race: another participant created it first — refetch.
    const raced = await fetchConversationByOrder(orderId);
    if (raced) return raced;
    throw insertErr;
  }
  return inserted as Conversation;
}

/** Oldest → newest list of messages in a conversation. */
export async function fetchMessages(
  conversationId: string,
  opts: { limit?: number } = {}
): Promise<Message[]> {
  const limit = opts.limit ?? 50;
  const { data, error } = await supabase
    .from('messages')
    .select('*')
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  const rows = (data ?? []) as Message[];
  return rows.slice().reverse();
}

export async function sendMessage(
  conversationId: string,
  senderId: string,
  body: string
): Promise<Message> {
  const trimmed = body.trim();
  if (!trimmed) throw new Error('Message body is empty.');
  const { data, error } = await supabase
    .from('messages')
    .insert({
      conversation_id: conversationId,
      sender_id: senderId,
      body: trimmed,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as Message;
}

/** Subscribe to new messages + conversation lock changes; returns an unsubscribe fn. */
export function subscribeToConversation(
  conversationId: string,
  handlers: {
    onMessage?: (m: Message) => void;
    onConversationUpdate?: (c: Conversation) => void;
  }
): () => void {
  const channel = supabase
    .channel(`conversation:${conversationId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        const row = payload.new as Message | null;
        if (row && handlers.onMessage) handlers.onMessage(row);
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'conversations',
        filter: `id=eq.${conversationId}`,
      },
      (payload) => {
        const row = payload.new as Conversation | null;
        if (row && handlers.onConversationUpdate) handlers.onConversationUpdate(row);
      }
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

/**
 * Fetch unread message counts grouped by order_id for a viewer (buyer or seller).
 * A message is "unread" when it was sent by the counterparty and `read_at` is null.
 */
export async function fetchUnreadCountsByOrder(userId: string): Promise<Record<string, number>> {
  const { data, error } = await supabase
    .from('messages')
    .select('sender_id, read_at, conversation:conversations!inner(order_id, buyer_id, seller_id)')
    .is('read_at', null)
    .neq('sender_id', userId);
  if (error) throw error;
  const rows = (data ?? []) as unknown as Array<{
    sender_id: string;
    read_at: string | null;
    conversation:
      | { order_id: string; buyer_id: string; seller_id: string }
      | Array<{ order_id: string; buyer_id: string; seller_id: string }>
      | null;
  }>;
  const counts: Record<string, number> = {};
  for (const row of rows) {
    const rawC = row.conversation;
    const c = Array.isArray(rawC) ? rawC[0] : rawC;
    if (!c) continue;
    if (c.buyer_id !== userId && c.seller_id !== userId) continue;
    counts[c.order_id] = (counts[c.order_id] ?? 0) + 1;
  }
  return counts;
}

/** Mark all messages from the other participant as read (sets `read_at` = now). */
export async function markConversationRead(conversationId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from('messages')
    .update({ read_at: new Date().toISOString() })
    .eq('conversation_id', conversationId)
    .neq('sender_id', userId)
    .is('read_at', null);
  if (error) throw error;
}

/**
 * Subscribe to realtime events on `messages` the current user can read (RLS-scoped).
 * Fires `onChange` on any insert/update so callers can refetch unread counts.
 *
 * Each call gets its own uniquely-named channel — Supabase's realtime client
 * dedupes channels by name, so reusing a fixed name causes the second mount
 * (e.g. order-details on top of manage-orders) to throw
 * "cannot add postgres_changes callbacks after subscribe".
 */
let inboxChannelCounter = 0;

export function subscribeToUserInboxEvents(onChange: () => void): () => void {
  const channelName = `user-inbox-events:${++inboxChannelCounter}`;
  const channel = supabase
    .channel(channelName)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages' },
      () => onChange(),
    )
    .on(
      'postgres_changes',
      { event: 'UPDATE', schema: 'public', table: 'messages' },
      () => onChange(),
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

// ─── Feedback ────────────────────────────────────────

export type FeedbackCategory = 'general' | 'bug' | 'suggestion' | 'other';

export async function submitFeedback(input: {
  user_id: string | null;
  email: string | null;
  category: FeedbackCategory;
  message: string;
  app_version?: string | null;
  platform?: string | null;
}): Promise<void> {
  const { error } = await supabase.from('feedback').insert({
    user_id: input.user_id,
    email: input.email,
    category: input.category,
    message: input.message,
    app_version: input.app_version ?? null,
    platform: input.platform ?? null,
  });
  if (error) throw error;
}

// ─── Reports ─────────────────────────────────────────

export type ReportTargetType = 'profile' | 'listing' | 'store' | 'message' | 'order';

export async function submitReport(input: {
  reporter_id: string;
  target_type: ReportTargetType;
  target_id: string;
  reason: string;
}): Promise<void> {
  const reason = input.reason.trim();
  if (!reason) throw new Error('Please describe what is wrong.');
  const { error } = await supabase.from('reports').insert({
    reporter_id: input.reporter_id,
    target_type: input.target_type,
    target_id: input.target_id,
    reason: reason.slice(0, 2000),
  });
  if (error) throw error;
}

// ─── Private dining ──────────────────────────────────

export type PrivateDiningSettingsInput = {
  enabled: boolean;
  description: string | null;
  min_party_size: number | null;
  max_party_size: number | null;
  min_lead_hours: number;
  max_advance_days: number;
};

/** Update the store-level private dining configuration. */
export async function updateStorePrivateDiningSettings(
  storeId: string,
  input: PrivateDiningSettingsInput,
): Promise<Store> {
  const { data, error } = await supabase
    .from('stores')
    .update({
      private_dining_enabled: input.enabled,
      private_dining_description: input.description,
      private_dining_min_party_size: input.min_party_size,
      private_dining_max_party_size: input.max_party_size,
      private_dining_min_lead_hours: input.min_lead_hours,
      private_dining_max_advance_days: input.max_advance_days,
      updated_at: new Date().toISOString(),
    })
    .eq('id', storeId)
    .select('*')
    .single();
  if (error) throw error;
  return data as Store;
}

/** All weekly windows the store offers, ordered by day then start time. */
export async function fetchPrivateDiningSlots(storeId: string): Promise<PrivateDiningSlot[]> {
  const { data, error } = await supabase
    .from('store_private_dining_slots')
    .select('*')
    .eq('store_id', storeId)
    .order('day_of_week', { ascending: true })
    .order('start_time', { ascending: true });
  if (error) throw error;
  return (data ?? []) as PrivateDiningSlot[];
}

/**
 * Batch-create one or more availability windows. Each input row must be
 * either recurring (`day_of_week`) or one-off (`specific_date`) — never both.
 * Returns the inserted rows in the order Postgres returns them.
 */
export async function createPrivateDiningSlots(
  store_id: string,
  rows: Array<{
    day_of_week?: number | null;
    specific_date?: string | null;
    start_time: string;
    end_time: string;
    capacity: number;
  }>,
): Promise<PrivateDiningSlot[]> {
  if (rows.length === 0) return [];
  const payload = rows.map((r) => ({
    store_id,
    day_of_week: r.day_of_week ?? null,
    specific_date: r.specific_date ?? null,
    start_time: r.start_time,
    end_time: r.end_time,
    capacity: r.capacity,
  }));
  const { data, error } = await supabase
    .from('store_private_dining_slots')
    .insert(payload)
    .select('*');
  if (error) throw error;
  return (data ?? []) as PrivateDiningSlot[];
}

export async function deletePrivateDiningSlot(slotId: string): Promise<void> {
  const { error } = await supabase
    .from('store_private_dining_slots')
    .delete()
    .eq('id', slotId);
  if (error) throw error;
}

/**
 * Reservations within a date range that count against capacity (pending /
 * confirmed). Used by the booking screen to compute remaining slots.
 */
export async function fetchPrivateDiningCapacityUsage(input: {
  store_id: string;
  from_date: string;
  to_date: string;
}): Promise<Array<{ reservation_date: string; start_time: string; end_time: string }>> {
  const { data, error } = await supabase
    .from('private_dining_reservations')
    .select('reservation_date, start_time, end_time')
    .eq('store_id', input.store_id)
    .gte('reservation_date', input.from_date)
    .lte('reservation_date', input.to_date)
    .in('status', ['pending', 'confirmed']);
  if (error) throw error;
  return (data ?? []) as Array<{ reservation_date: string; start_time: string; end_time: string }>;
}

export async function createPrivateDiningReservation(input: {
  store_id: string;
  customer_id: string;
  reservation_date: string;
  start_time: string;
  end_time: string;
  party_size: number;
  occasion: string | null;
  special_requests: string | null;
  contact_name: string;
  contact_phone: string;
}): Promise<PrivateDiningReservation> {
  const { data, error } = await supabase
    .from('private_dining_reservations')
    .insert({
      store_id: input.store_id,
      customer_id: input.customer_id,
      reservation_date: input.reservation_date,
      start_time: input.start_time,
      end_time: input.end_time,
      party_size: input.party_size,
      occasion: input.occasion,
      special_requests: input.special_requests,
      contact_name: input.contact_name,
      contact_phone: input.contact_phone,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as PrivateDiningReservation;
}

export async function fetchMyPrivateDiningReservations(
  customerId: string,
): Promise<PrivateDiningReservation[]> {
  const { data, error } = await supabase
    .from('private_dining_reservations')
    .select(`
      *,
      store:stores!private_dining_reservations_store_id_fkey (
        id,
        name,
        image_url,
        location,
        phone
      )
    `)
    .eq('customer_id', customerId)
    .order('reservation_date', { ascending: false })
    .order('start_time', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => {
    const r = row as Record<string, unknown>;
    const storeRaw = r.store;
    let store: PrivateDiningReservation['store'] = null;
    if (storeRaw && typeof storeRaw === 'object') {
      const s = Array.isArray(storeRaw) ? storeRaw[0] : storeRaw;
      if (s && typeof s === 'object') {
        const so = s as Record<string, unknown>;
        store = {
          id: String(so.id ?? ''),
          name: typeof so.name === 'string' ? so.name : '',
          image_url: typeof so.image_url === 'string' ? so.image_url : null,
          location: typeof so.location === 'string' ? so.location : null,
          phone: typeof so.phone === 'string' ? so.phone : null,
        };
      }
    }
    return { ...(row as PrivateDiningReservation), store };
  });
}

export async function fetchStorePrivateDiningReservations(
  storeId: string,
): Promise<PrivateDiningReservation[]> {
  const { data, error } = await supabase
    .from('private_dining_reservations')
    .select(`
      *,
      customer:profiles!private_dining_reservations_customer_id_fkey (
        display_name,
        avatar_url,
        username
      )
    `)
    .eq('store_id', storeId)
    .order('reservation_date', { ascending: false })
    .order('start_time', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => {
    const r = row as Record<string, unknown>;
    const cRaw = r.customer;
    let customer: PrivateDiningReservation['customer'] = null;
    if (cRaw && typeof cRaw === 'object') {
      const c = Array.isArray(cRaw) ? cRaw[0] : cRaw;
      if (c && typeof c === 'object') {
        const co = c as Record<string, unknown>;
        customer = {
          display_name: typeof co.display_name === 'string' ? co.display_name : null,
          avatar_url: typeof co.avatar_url === 'string' ? co.avatar_url : null,
          username: typeof co.username === 'string' ? co.username : null,
        };
      }
    }
    return { ...(row as PrivateDiningReservation), customer };
  });
}

/**
 * Update the status of a reservation. RLS already gates this — owner can
 * confirm/decline/cancel/complete; customer can only cancel their own.
 *
 * The `decline_reason` column doubles as the host's note for a 'cancelled'
 * outcome (e.g. owner cancelling a confirmed booking) so the buyer can see
 * why their booking was called off.
 */
export async function updatePrivateDiningReservationStatus(input: {
  reservation_id: string;
  status: PrivateDiningReservationStatus;
  decline_reason?: string | null;
}): Promise<PrivateDiningReservation> {
  const patch: Record<string, unknown> = { status: input.status };
  if (input.status === 'declined' || input.status === 'cancelled') {
    patch.decline_reason = input.decline_reason?.trim() || null;
  }
  const { data, error } = await supabase
    .from('private_dining_reservations')
    .update(patch)
    .eq('id', input.reservation_id)
    .select('*')
    .single();
  if (error) throw error;
  return data as PrivateDiningReservation;
}
