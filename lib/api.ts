import * as FileSystem from 'expo-file-system/legacy';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

import { supabase } from '@/lib/supabase';
import type {
  DishReaction,
  Family,
  FamilyDish,
  FamilyMember,
  FamilyMenuNight,
  Listing,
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

function normalizeListingSeller(row: Record<string, unknown>): Listing {
  const { seller: raw, ...rest } = row;
  let seller: Listing['seller'];
  if (raw == null) seller = null;
  else if (Array.isArray(raw)) seller = (raw[0] ?? null) as Listing['seller'];
  else seller = raw as Listing['seller'];
  return { ...(rest as Listing), seller };
}

export async function fetchListings(): Promise<Listing[]> {
  const { data, error } = await supabase
    .from('listings')
    .select(
      `
      *,
      seller:profiles (
        display_name,
        avatar_url,
        username
      )
    `
    )
    .eq('is_available', true)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => normalizeListingSeller(row as Record<string, unknown>));
}

export async function fetchListingById(id: string): Promise<Listing | null> {
  const { data, error } = await supabase
    .from('listings')
    .select(
      `
      *,
      seller:profiles (
        display_name,
        avatar_url,
        username
      )
    `
    )
    .eq('id', id)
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
    .select(
      `
      *,
      seller:profiles (
        display_name,
        avatar_url,
        username
      )
    `
    )
    .eq('seller_id', sellerId)
    .eq('is_available', true);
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
  image_url: string;
  seller_id: string;
}) {
  const { data, error } = await supabase
    .from('listings')
    .insert({
      title: input.title,
      description: input.description || null,
      price_cents: input.price_cents,
      image_url: input.image_url,
      seller_id: input.seller_id,
    })
    .select('*')
    .single();
  if (error) throw error;
  return data as Listing;
}

/** Active (`is_available`) listings for the signed-in seller’s dashboard. */
export async function fetchMyActiveListings(sellerId: string): Promise<Listing[]> {
  const { data, error } = await supabase
    .from('listings')
    .select(
      `
      *,
      seller:profiles (
        display_name,
        avatar_url,
        username
      )
    `
    )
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
    image_url: string;
  }
): Promise<Listing> {
  const { data, error } = await supabase
    .from('listings')
    .update({
      title: input.title,
      description: input.description,
      price_cents: input.price_cents,
      image_url: input.image_url,
    })
    .eq('id', listingId)
    .select('*')
    .single();
  if (error) throw error;
  return data as Listing;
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
  bucket: 'listing-images' | 'family-dish-images',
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
