import { createClient } from "@/lib/supabase/client";
import type {
  Conversation,
  Listing,
  ListingMapPin,
  ListingType,
  Message,
  Order,
  OrderItem,
  OrderStatus,
  PickupSlot,
  Review,
  Store,
  StoreReview,
  DeliveryMethod,
} from "@/lib/types";

function getSupabase() {
  return createClient();
}

export async function requireAuthedUserId(): Promise<{
  id: string;
  email: string | undefined;
}> {
  const supabase = getSupabase();
  const {
    data: { session },
    error,
  } = await supabase.auth.getSession();
  if (error) throw error;
  if (!session?.user?.id) {
    throw new Error("Sign in required.");
  }
  return { id: session.user.id, email: session.user.email ?? undefined };
}

const LISTING_SELLER_EMBED = `
  *,
  seller:profiles!listings_seller_id_fkey (
    display_name,
    avatar_url,
    username,
    store:stores!stores_owner_id_fkey (
      id, name, location, location_lat, location_lng,
      image_url, tiktok_url, instagram_url, meta_url
    )
  ),
  listing_images!listing_images_listing_id_fkey ( id, image_url, position ),
  listing_pickup_slots (*)
`;

function listingImageUrlsFromRow(row: Record<string, unknown>): string[] {
  const raw = row.listing_images;
  const fallbackUrl =
    typeof row.image_url === "string" && row.image_url.trim()
      ? row.image_url.trim()
      : "";
  const fallback = fallbackUrl ? [fallbackUrl] : [];
  if (!Array.isArray(raw) || raw.length === 0) return fallback;
  const rows = raw
    .map((r) => {
      if (!r || typeof r !== "object") return null;
      const o = r as Record<string, unknown>;
      const pos = typeof o.position === "number" ? o.position : Number(o.position);
      const url = typeof o.image_url === "string" ? o.image_url.trim() : "";
      return { pos: Number.isFinite(pos) ? pos : 0, url };
    })
    .filter((x): x is { pos: number; url: string } => x != null && x.url.length > 0)
    .sort((a, b) => a.pos - b.pos);
  const urls = rows.map((r) => r.url);
  return urls.length > 0 ? urls : fallback;
}

function normalizeListingSeller(row: Record<string, unknown>): Listing {
  const {
    seller: rawSeller,
    listing_pickup_slots: rawSlots,
    listing_images: _li,
    ...rest
  } = row;
  const pickup_slots: PickupSlot[] = Array.isArray(rawSlots)
    ? (rawSlots as PickupSlot[])
    : [];
  let seller: Listing["seller"] = null;
  if (rawSeller != null) {
    const raw = Array.isArray(rawSeller) ? rawSeller[0] : rawSeller;
    if (raw && typeof raw === "object") {
      const s = raw as Record<string, unknown>;
      const { store: rawStore, ...sellerFields } = s;
      let store: NonNullable<Listing["seller"]>["store"] = null;
      if (rawStore != null) {
        const st = Array.isArray(rawStore) ? rawStore[0] : rawStore;
        if (st && typeof st === "object") {
          const o = st as Record<string, unknown>;
          const lat = typeof o.location_lat === "number" ? o.location_lat : null;
          const lng = typeof o.location_lng === "number" ? o.location_lng : null;
          store = {
            id: String(o.id ?? ""),
            name: String(o.name ?? ""),
            location: (o.location as string | null) ?? null,
            location_lat: lat,
            location_lng: lng,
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
  const qty = row.quantity;
  const quantity =
    qty === null || qty === undefined
      ? null
      : typeof qty === "number"
        ? qty
        : Number(qty);
  return {
    ...(rest as Listing),
    seller,
    pickup_slots,
    image_urls,
    quantity: quantity != null && Number.isFinite(quantity) ? Math.floor(quantity) : null,
  };
}

export async function fetchListings(): Promise<Listing[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("listings")
    .select(LISTING_SELLER_EMBED)
    .eq("is_available", true)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) =>
    normalizeListingSeller(r as Record<string, unknown>)
  );
}

export async function fetchListingById(id: string): Promise<Listing | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("listings")
    .select(LISTING_SELLER_EMBED)
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return normalizeListingSeller(data as Record<string, unknown>);
}

export async function fetchMyActiveListings(
  sellerId: string
): Promise<Listing[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("listings")
    .select(LISTING_SELLER_EMBED)
    .eq("seller_id", sellerId)
    .eq("is_available", true)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) =>
    normalizeListingSeller(r as Record<string, unknown>)
  );
}

export async function fetchAllSellerListings(
  sellerId: string
): Promise<Listing[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("listings")
    .select(LISTING_SELLER_EMBED)
    .eq("seller_id", sellerId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) =>
    normalizeListingSeller(r as Record<string, unknown>)
  );
}

export const MAX_LISTING_IMAGES = 10;

async function replaceListingImages(
  listingId: string,
  urls: string[]
): Promise<void> {
  const supabase = getSupabase();
  const { error: delErr } = await supabase
    .from("listing_images")
    .delete()
    .eq("listing_id", listingId);
  if (delErr) throw delErr;
  if (urls.length === 0) return;
  const rows = urls.map((image_url, position) => ({
    listing_id: listingId,
    image_url,
    position,
  }));
  const { error: insErr } = await supabase.from("listing_images").insert(rows);
  if (insErr) throw insErr;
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
  const supabase = getSupabase();
  if (!input.image_urls?.length) throw new Error("At least one image is required.");
  if (input.image_urls.length > MAX_LISTING_IMAGES)
    throw new Error(`At most ${MAX_LISTING_IMAGES} images per listing.`);

  const cover = input.image_urls[0];
  const { data, error } = await supabase
    .from("listings")
    .insert({
      title: input.title,
      description: input.description || null,
      price_cents: input.price_cents,
      image_url: cover,
      seller_id: input.seller_id,
      category: input.category || "Meals",
      listing_type: input.listing_type || "active",
      quantity: input.quantity ?? null,
    })
    .select("*")
    .single();
  if (error) throw error;

  await replaceListingImages(data.id as string, input.image_urls);

  if (
    input.listing_type === "preorder" &&
    input.pickup_slots &&
    input.pickup_slots.length > 0
  ) {
    const slotRows = input.pickup_slots.map((s) => ({
      listing_id: data.id,
      pickup_date: s.pickup_date,
      start_time: s.start_time,
      end_time: s.end_time,
    }));
    const { error: slotErr } = await supabase
      .from("listing_pickup_slots")
      .insert(slotRows);
    if (slotErr) throw slotErr;
  }

  const full = await fetchListingById(data.id as string);
  if (full) return full;
  return { ...data, image_urls: input.image_urls } as Listing;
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
    pickup_slots?: {
      pickup_date: string;
      start_time: string;
      end_time: string;
    }[];
  }
): Promise<Listing> {
  const supabase = getSupabase();
  if (!input.image_urls?.length) throw new Error("At least one image is required.");
  if (input.image_urls.length > MAX_LISTING_IMAGES)
    throw new Error(`At most ${MAX_LISTING_IMAGES} images per listing.`);

  const cover = input.image_urls[0];
  const { error } = await supabase
    .from("listings")
    .update({
      title: input.title,
      description: input.description,
      price_cents: input.price_cents,
      image_url: cover,
      quantity: input.quantity ?? null,
      ...(input.listing_type ? { listing_type: input.listing_type } : {}),
    })
    .eq("id", listingId);
  if (error) throw error;

  await replaceListingImages(listingId, input.image_urls);

  if (input.listing_type != null) {
    await supabase
      .from("listing_pickup_slots")
      .delete()
      .eq("listing_id", listingId);
    if (
      input.listing_type === "preorder" &&
      input.pickup_slots &&
      input.pickup_slots.length > 0
    ) {
      const slotRows = input.pickup_slots.map((s) => ({
        listing_id: listingId,
        pickup_date: s.pickup_date,
        start_time: s.start_time,
        end_time: s.end_time,
      }));
      const { error: slotErr } = await supabase
        .from("listing_pickup_slots")
        .insert(slotRows);
      if (slotErr) throw slotErr;
    }
  }

  const updated = await fetchListingById(listingId);
  if (!updated) throw new Error("Listing not found after update.");
  return updated;
}

export async function deactivateListing(listingId: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase
    .from("listings")
    .update({ is_available: false })
    .eq("id", listingId);
  if (error) throw error;
}

export async function reactivateListing(listingId: string): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase
    .from("listings")
    .update({ is_available: true })
    .eq("id", listingId);
  if (error) throw error;
}

export async function uploadListingImage(
  userId: string,
  file: File
): Promise<string> {
  const supabase = getSupabase();
  const ext = file.name.split(".").pop() || "jpg";
  const path = `${userId}/${Date.now()}.${ext}`;
  const { error } = await supabase.storage
    .from("listing-images")
    .upload(path, file, { contentType: file.type, upsert: true });
  if (error) throw error;
  const { data } = supabase.storage.from("listing-images").getPublicUrl(path);
  return data.publicUrl;
}

export async function uploadStoreImage(
  userId: string,
  file: File,
  bucket: "store-images" = "store-images"
): Promise<string> {
  const supabase = getSupabase();
  const ext = file.name.split(".").pop() || "jpg";
  const path = `${userId}/${Date.now()}.${ext}`;
  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, file, { contentType: file.type, upsert: true });
  if (error) throw error;
  const { data } = supabase.storage.from(bucket).getPublicUrl(path);
  return data.publicUrl;
}

// ─── Profile ─────────────────────────────────────────

export async function fetchMyProfile(userId: string) {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("profiles")
    .select("display_name, avatar_url, username")
    .eq("id", userId)
    .single();
  if (error) throw error;
  return {
    display_name: (data?.display_name as string | null) ?? null,
    avatar_url: (data?.avatar_url as string | null) ?? null,
    username: (data?.username as string | null) ?? null,
  };
}

export async function updateMyDisplayName(
  userId: string,
  raw: string
): Promise<void> {
  const supabase = getSupabase();
  const trimmed = raw.trim();
  const { error } = await supabase
    .from("profiles")
    .update({ display_name: trimmed.length > 0 ? trimmed : null })
    .eq("id", userId);
  if (error) throw error;
}

export async function updateMyUsername(
  userId: string,
  rawInput: string
): Promise<void> {
  const supabase = getSupabase();
  const normalized = rawInput.trim().toLowerCase();
  if (normalized === "") {
    const { error } = await supabase
      .from("profiles")
      .update({ username: null })
      .eq("id", userId);
    if (error) throw error;
    return;
  }
  if (!/^[a-z0-9_]{3,30}$/.test(normalized))
    throw new Error("Use lowercase letters, numbers, and underscores (3-30 chars).");

  const { data: taken } = await supabase
    .from("profiles")
    .select("id")
    .eq("username", normalized)
    .neq("id", userId)
    .maybeSingle();
  if (taken) throw new Error("That username is already taken");

  const { error } = await supabase
    .from("profiles")
    .update({ username: normalized })
    .eq("id", userId);
  if (error) throw error;
}

export async function uploadProfileAvatar(
  userId: string,
  file: File
): Promise<string> {
  const supabase = getSupabase();
  const path = `${userId}/avatar`;
  const { error } = await supabase.storage
    .from("profile")
    .upload(path, file, { contentType: file.type, upsert: true });
  if (error) throw error;
  const { data } = supabase.storage.from("profile").getPublicUrl(path);
  const publicUrl = data.publicUrl;
  const { error: profileErr } = await supabase
    .from("profiles")
    .update({ avatar_url: publicUrl })
    .eq("id", userId);
  if (profileErr) throw profileErr;
  return publicUrl;
}

// ─── Store ─────────────────────────────────────────

export async function fetchMyStore(ownerId: string): Promise<Store | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("stores")
    .select("*")
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (error) throw error;
  return (data as Store) ?? null;
}

export async function fetchStoreById(storeId: string): Promise<Store | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("stores")
    .select("*")
    .eq("id", storeId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return (data as Store) ?? null;
}

/** All stores for the marketplace "Stores" view (ordered by name). */
export async function fetchAllStores(): Promise<Store[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("stores")
    .select("*")
    .is("deleted_at", null)
    .order("name", { ascending: true });
  if (error) throw error;
  return (data ?? []) as Store[];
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
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("stores")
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
    .select("*")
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
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("stores")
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
    .eq("id", storeId)
    .select("*")
    .single();
  if (error) throw error;
  return data as Store;
}

export async function updateStoreStripeAccountId(
  storeId: string,
  stripeAccountId: string
): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase
    .from("stores")
    .update({ stripe_account_id: stripeAccountId })
    .eq("id", storeId);
  if (error) throw error;
}

// ─── Orders ─────────────────────────────────────────

const ORDER_SELECT = `
  *,
  buyer:profiles!orders_buyer_id_fkey(display_name, avatar_url, username),
  seller:profiles!orders_seller_id_fkey(
    display_name, avatar_url,
    store:stores!stores_owner_id_fkey(name, location, phone)
  ),
  order_items(*)
`;

function normalizeOrderSeller(raw: unknown): Order["seller"] {
  if (raw == null) return null;
  const r = Array.isArray(raw) ? raw[0] : raw;
  if (!r || typeof r !== "object") return null;
  const s = r as Record<string, unknown>;
  const { store: rawStore, ...sellerFields } = s;
  let store: { name: string; location: string | null; phone: string | null } | null = null;
  if (rawStore != null) {
    const st = Array.isArray(rawStore) ? rawStore[0] : rawStore;
    if (st && typeof st === "object") {
      const o = st as Record<string, unknown>;
      store = {
        name: typeof o.name === "string" ? o.name : String(o.name ?? ""),
        location: (o.location as string | null) ?? null,
        phone: (o.phone as string | null) ?? null,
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
  const { buyer: rawBuyer, seller: rawSeller, order_items: rawItems, ...rest } =
    row;
  const buyerRaw = rawBuyer == null ? null : Array.isArray(rawBuyer) ? rawBuyer[0] : rawBuyer;
  return {
    ...(rest as Order),
    buyer: buyerRaw as Order["buyer"],
    seller: normalizeOrderSeller(rawSeller),
    items: Array.isArray(rawItems) ? (rawItems as OrderItem[]) : undefined,
  };
}

export async function fetchSellerOrders(
  sellerId: string,
  opts: { status?: OrderStatus[]; limit?: number } = {}
): Promise<Order[]> {
  const supabase = getSupabase();
  let q = supabase.from("orders").select(ORDER_SELECT).eq("seller_id", sellerId);
  if (opts.status && opts.status.length > 0) {
    q = q.in("status", opts.status);
  }
  const { data, error } = await q
    .order("created_at", { ascending: false })
    .limit(opts.limit ?? 50);
  if (error) throw error;
  return (data ?? []).map((r) => normalizeOrder(r as Record<string, unknown>));
}

export async function updateOrderStatus(
  orderId: string,
  status: OrderStatus
): Promise<Order> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("orders")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", orderId)
    .select("*")
    .single();
  if (error) throw error;
  return data as Order;
}

export async function fetchSellerStats(sellerId: string) {
  const supabase = getSupabase();
  const [ordersRes, completedRes, listingsRes] = await Promise.all([
    supabase
      .from("orders")
      .select("*", { count: "exact", head: true })
      .eq("seller_id", sellerId),
    supabase
      .from("orders")
      .select("total_cents")
      .eq("seller_id", sellerId)
      .in("status", ["completed", "picked_up"]),
    supabase
      .from("listings")
      .select("*", { count: "exact", head: true })
      .eq("seller_id", sellerId)
      .eq("is_available", true),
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

function estimateSellerPayoutCentsFromOrderTotalCents(
  totalCents: number
): number {
  const stripeFeeCents = Math.round(totalCents * 0.034 + 50);
  const platformCommissionCents = Math.round(totalCents * 0.1);
  const applicationFeeCents = stripeFeeCents + platformCommissionCents;
  return Math.max(0, totalCents - applicationFeeCents);
}

export async function fetchSellerDashboardPayoutStats(sellerId: string) {
  const supabase = getSupabase();
  const completedStatuses: OrderStatus[] = ["completed", "picked_up"];
  const upcomingStatuses: OrderStatus[] = ["confirmed", "preparing", "ready"];

  const [ordersRes, completedRes, upcomingRes, listingsRes] = await Promise.all(
    [
      supabase
        .from("orders")
        .select("*", { count: "exact", head: true })
        .eq("seller_id", sellerId),
      supabase
        .from("orders")
        .select("total_cents")
        .eq("seller_id", sellerId)
        .in("status", completedStatuses),
      supabase
        .from("orders")
        .select("total_cents")
        .eq("seller_id", sellerId)
        .in("status", upcomingStatuses),
      supabase
        .from("listings")
        .select("*", { count: "exact", head: true })
        .eq("seller_id", sellerId)
        .eq("is_available", true),
    ]
  );
  if (ordersRes.error) throw ordersRes.error;
  if (completedRes.error) throw completedRes.error;
  if (upcomingRes.error) throw upcomingRes.error;
  if (listingsRes.error) throw listingsRes.error;

  const completedRows = completedRes.data ?? [];
  const upcomingRows = upcomingRes.data ?? [];
  const totalRevenueCents = completedRows.reduce(
    (sum, r) => sum + (r.total_cents ?? 0),
    0
  );
  const totalPayoutCents = completedRows.reduce(
    (sum, r) =>
      sum +
      estimateSellerPayoutCentsFromOrderTotalCents(
        (r.total_cents as number | null) ?? 0
      ),
    0
  );
  const upcomingPayoutCents = upcomingRows.reduce(
    (sum, r) =>
      sum +
      estimateSellerPayoutCentsFromOrderTotalCents(
        (r.total_cents as number | null) ?? 0
      ),
    0
  );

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

function localDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export async function fetchSellerDailyRevenue(
  sellerId: string,
  days: number
): Promise<{ date: string; revenueCents: number; unitsSold: number }[]> {
  const supabase = getSupabase();
  const end = new Date();
  const windowStart = new Date(
    end.getFullYear(),
    end.getMonth(),
    end.getDate() - (days - 1)
  );
  windowStart.setHours(0, 0, 0, 0);
  const since = windowStart.toISOString();

  const { data: orders, error } = await supabase
    .from("orders")
    .select("id, created_at, total_cents")
    .eq("seller_id", sellerId)
    .in("status", ["completed", "picked_up"])
    .gte("created_at", since)
    .order("created_at", { ascending: true });
  if (error) throw error;

  const orderIds = (orders ?? []).map((o) => o.id as string);
  const unitsByOrderId = new Map<string, number>();
  if (orderIds.length > 0) {
    const { data: items, error: itemsErr } = await supabase
      .from("order_items")
      .select("order_id, quantity")
      .in("order_id", orderIds);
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

  const result: { date: string; revenueCents: number; unitsSold: number }[] =
    [];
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

export async function fetchSellerListingPurchaseCounts(
  sellerId: string
): Promise<Map<string, number>> {
  const supabase = getSupabase();
  const { data: orders, error: ordersErr } = await supabase
    .from("orders")
    .select("id")
    .eq("seller_id", sellerId)
    .in("status", ["completed", "picked_up"]);
  if (ordersErr) throw ordersErr;
  const orderIds = (orders ?? []).map((o) => o.id as string);
  if (orderIds.length === 0) return new Map();
  const { data: items, error: itemsErr } = await supabase
    .from("order_items")
    .select("listing_id, quantity")
    .in("order_id", orderIds);
  if (itemsErr) throw itemsErr;
  const counts = new Map<string, number>();
  for (const item of items ?? []) {
    const lid = item.listing_id as string;
    const qty = (item.quantity as number) ?? 1;
    counts.set(lid, (counts.get(lid) ?? 0) + qty);
  }
  return counts;
}

export async function fetchSellerActiveOrderCount(
  sellerId: string
): Promise<number> {
  const supabase = getSupabase();
  const { count, error } = await supabase
    .from("orders")
    .select("id", { count: "exact", head: true })
    .eq("seller_id", sellerId)
    .in("status", ["pending", "confirmed", "preparing", "ready"]);
  if (error) throw error;
  return count ?? 0;
}

// ─── Reviews ─────────────────────────────────────────

export async function fetchSellerCombinedRatingStats(
  sellerId: string,
  storeIdHint?: string | null
) {
  const supabase = getSupabase();
  let storeId = storeIdHint ?? null;
  if (!storeId) {
    const { data: storeRow } = await supabase
      .from("stores")
      .select("id")
      .eq("owner_id", sellerId)
      .maybeSingle();
    storeId = (storeRow?.id as string) ?? null;
  }

  const { data: listings } = await supabase
    .from("listings")
    .select("id")
    .eq("seller_id", sellerId);
  const listingIds = (listings ?? []).map((l) => l.id as string);

  const [listingRevRes, storeRevRes] = await Promise.all([
    listingIds.length > 0
      ? supabase
          .from("listing_reviews")
          .select("rating")
          .in("listing_id", listingIds)
      : Promise.resolve({
          data: [] as { rating: unknown }[],
          error: null,
        }),
    storeId
      ? supabase
          .from("store_reviews")
          .select("rating")
          .eq("store_id", storeId)
      : Promise.resolve({
          data: [] as { rating: unknown }[],
          error: null,
        }),
  ]);

  const ratings: number[] = [
    ...((listingRevRes.data ?? []) as { rating: unknown }[]).map(
      (r) => Number(r.rating) || 0
    ),
    ...((storeRevRes.data ?? []) as { rating: unknown }[]).map(
      (r) => Number(r.rating) || 0
    ),
  ];
  if (ratings.length === 0) return { avg_rating: null, review_count: 0 };
  const sum = ratings.reduce((s, x) => s + x, 0);
  return {
    avg_rating: Math.round((sum / ratings.length) * 10) / 10,
    review_count: ratings.length,
  };
}

export async function fetchListingReviews(listingId: string): Promise<Review[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("listing_reviews")
    .select(`*, reviewer:profiles!listing_reviews_reviewer_id_fkey (display_name, avatar_url)`)
    .eq("listing_id", listingId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row) => {
    const { reviewer: rawReviewer, ...rest } = row as Record<string, unknown>;
    let reviewer: Review["reviewer"] = null;
    if (rawReviewer != null) {
      const r = Array.isArray(rawReviewer) ? rawReviewer[0] : rawReviewer;
      if (r && typeof r === "object") {
        const o = r as Record<string, unknown>;
        reviewer = {
          display_name: (o.display_name as string | null) ?? null,
          avatar_url: (o.avatar_url as string | null) ?? null,
        };
      }
    }
    return { ...(rest as Omit<Review, "reviewer">), reviewer } as Review;
  });
}

export async function fetchStoreReviews(storeId: string): Promise<StoreReview[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("store_reviews")
    .select(`*, reviewer:profiles!store_reviews_reviewer_id_fkey (display_name, avatar_url)`)
    .eq("store_id", storeId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) => {
    const row = r as Record<string, unknown>;
    const reviewer = row.reviewer as {
      display_name: string | null;
      avatar_url: string | null;
    } | null;
    return { ...row, reviewer } as StoreReview;
  });
}

export async function fetchListingsByStoreOwnerId(
  sellerId: string
): Promise<Listing[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("listings")
    .select(LISTING_SELLER_EMBED)
    .eq("seller_id", sellerId)
    .eq("is_available", true)
    .is("deleted_at", null)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((r) =>
    normalizeListingSeller(r as Record<string, unknown>)
  );
}

export async function fetchAllListingRatingStats(): Promise<
  Map<string, { avg_rating: number; review_count: number }>
> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("listing_reviews")
    .select("listing_id, rating");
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
  const result = new Map<
    string,
    { avg_rating: number; review_count: number }
  >();
  for (const [lid, { sum, count }] of agg) {
    result.set(lid, {
      avg_rating: Math.round((sum / count) * 10) / 10,
      review_count: count,
    });
  }
  return result;
}

// ─── Buyer-side helpers ─────────────────────────────

export type ListingStockRow = {
  id: string;
  quantity: number | null;
  is_available: boolean;
  title: string;
};

export async function fetchListingStockRows(
  listingIds: string[]
): Promise<ListingStockRow[]> {
  if (listingIds.length === 0) return [];
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("listings")
    .select("id, quantity, is_available, title")
    .in("id", listingIds)
    .is("deleted_at", null);
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id as string,
    quantity:
      r.quantity === null || r.quantity === undefined
        ? null
        : Math.floor(Number(r.quantity)),
    is_available: (r as { is_available?: boolean }).is_available === true,
    title:
      typeof (r as { title?: unknown }).title === "string"
        ? (r as { title: string }).title
        : "",
  }));
}

export async function fetchPickupSlotsForListing(
  listingId: string
): Promise<PickupSlot[]> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("listing_pickup_slots")
    .select("*")
    .eq("listing_id", listingId)
    .order("pickup_date", { ascending: true })
    .order("start_time", { ascending: true });
  if (error) throw error;
  return (data ?? []) as PickupSlot[];
}

export async function fetchStoreByOwnerId(
  ownerId: string
): Promise<Store | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("stores")
    .select("*")
    .eq("owner_id", ownerId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return (data as Store) ?? null;
}

export async function createOrder(input: {
  buyer_id: string;
  seller_id: string;
  delivery_method: DeliveryMethod;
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
  items: {
    listing_id: string;
    title: string;
    quantity: number;
    unit_price_cents: number;
    image_url: string | null;
  }[];
}): Promise<Order> {
  const supabase = getSupabase();
  if (input.buyer_id === input.seller_id) {
    throw new Error("You cannot purchase your own listing.");
  }

  const { data: order, error } = await supabase
    .from("orders")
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
      ...(input.pickup_start_time
        ? { pickup_start_time: input.pickup_start_time }
        : {}),
      ...(input.pickup_end_time
        ? { pickup_end_time: input.pickup_end_time }
        : {}),
    })
    .select("*")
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
    const { error: itemErr } = await supabase
      .from("order_items")
      .insert(itemRows);
    if (itemErr) throw itemErr;
  }

  return order as Order;
}

export async function fetchBuyerOrders(
  buyerId: string,
  opts: { status?: OrderStatus[]; limit?: number } = {}
): Promise<Order[]> {
  const supabase = getSupabase();
  let q = supabase.from("orders").select(ORDER_SELECT).eq("buyer_id", buyerId);
  if (opts.status && opts.status.length > 0) {
    q = q.in("status", opts.status);
  }
  const { data, error } = await q
    .order("created_at", { ascending: false })
    .limit(opts.limit ?? 50);
  if (error) throw error;
  return (data ?? []).map((r) => normalizeOrder(r as Record<string, unknown>));
}

/** Buyer↔seller chat is only open while the order is in an active state. */
export function isChatOpenForOrder(order: Pick<Order, "status">): boolean {
  return (
    order.status !== "picked_up" &&
    order.status !== "completed" &&
    order.status !== "cancelled"
  );
}

/** Fetch a single order the current user can see (buyer or seller; RLS-enforced). */
export async function fetchOrderById(orderId: string): Promise<Order | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("orders")
    .select(ORDER_SELECT)
    .eq("id", orderId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return normalizeOrder(data as Record<string, unknown>);
}

export async function fetchConversationByOrder(
  orderId: string
): Promise<Conversation | null> {
  const supabase = getSupabase();
  const { data, error } = await supabase
    .from("conversations")
    .select("*")
    .eq("order_id", orderId)
    .maybeSingle();
  if (error) throw error;
  return (data as Conversation) ?? null;
}

/**
 * Conversation for an order, creating the row on first access.
 * Caller must be buyer or seller (enforced by RLS on orders / conversations).
 */
export async function getOrCreateConversation(
  orderId: string
): Promise<Conversation> {
  const supabase = getSupabase();
  const existing = await fetchConversationByOrder(orderId);
  if (existing) return existing;

  const { data: orderRow, error: orderErr } = await supabase
    .from("orders")
    .select("id, buyer_id, seller_id, status")
    .eq("id", orderId)
    .single();
  if (orderErr) throw orderErr;
  const o = orderRow as {
    id: string;
    buyer_id: string;
    seller_id: string;
    status: OrderStatus;
  };

  const locked = !isChatOpenForOrder({ status: o.status });

  const { data: inserted, error: insertErr } = await supabase
    .from("conversations")
    .insert({
      order_id: o.id,
      buyer_id: o.buyer_id,
      seller_id: o.seller_id,
      locked,
    })
    .select("*")
    .single();
  if (insertErr) {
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
  const supabase = getSupabase();
  const limit = opts.limit ?? 50;
  const { data, error } = await supabase
    .from("messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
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
  const supabase = getSupabase();
  const trimmed = body.trim();
  if (!trimmed) throw new Error("Message body is empty.");
  const { data, error } = await supabase
    .from("messages")
    .insert({
      conversation_id: conversationId,
      sender_id: senderId,
      body: trimmed,
    })
    .select("*")
    .single();
  if (error) throw error;
  return data as Message;
}

/** Realtime: new messages + conversation lock updates. Returns unsubscribe. */
export function subscribeToConversation(
  conversationId: string,
  handlers: {
    onMessage?: (m: Message) => void;
    onConversationUpdate?: (c: Conversation) => void;
  }
): () => void {
  const supabase = getSupabase();
  const channel = supabase
    .channel(`conversation:${conversationId}`)
    .on(
      "postgres_changes",
      {
        event: "INSERT",
        schema: "public",
        table: "messages",
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        const row = payload.new as Message | null;
        if (row && handlers.onMessage) handlers.onMessage(row);
      }
    )
    .on(
      "postgres_changes",
      {
        event: "UPDATE",
        schema: "public",
        table: "conversations",
        filter: `id=eq.${conversationId}`,
      },
      (payload) => {
        const row = payload.new as Conversation | null;
        if (row && handlers.onConversationUpdate)
          handlers.onConversationUpdate(row);
      }
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

/** Mark the other participant’s messages as read. */
export async function markConversationRead(
  conversationId: string,
  userId: string
): Promise<void> {
  const supabase = getSupabase();
  const { error } = await supabase
    .from("messages")
    .update({ read_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .neq("sender_id", userId)
    .is("read_at", null);
  if (error) throw error;
}

// ─── Map Pins ─────────────────────────────────────────

export async function fetchListingMapPins(): Promise<ListingMapPin[]> {
  const supabase = getSupabase();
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
    .from("listings")
    .select(
      `
      id, title, image_url, price_cents, description, category,
      seller:profiles!listings_seller_id_fkey (
        display_name, username,
        store:stores!stores_owner_id_fkey (
          name, location_lat, location_lng, location
        )
      )
    `
    )
    .eq("is_available", true)
    .is("deleted_at", null);
  if (error) throw error;

  const pins: ListingMapPin[] = [];
  for (const raw of (data ?? []) as Row[]) {
    const sellerRaw = raw.seller;
    let sellerObj: Record<string, unknown> | null = null;
    if (sellerRaw != null && typeof sellerRaw === "object") {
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
    if (storeRaw != null && typeof storeRaw === "object") {
      const s = Array.isArray(storeRaw) ? storeRaw[0] : storeRaw;
      if (s && typeof s === "object")
        store = s as {
          name?: unknown;
          location_lat?: unknown;
          location_lng?: unknown;
          location?: unknown;
        };
    }
    const lat =
      typeof store?.location_lat === "number" ? store.location_lat : null;
    const lng =
      typeof store?.location_lng === "number" ? store.location_lng : null;
    if (lat == null || lng == null) continue;
    if (!raw.image_url?.trim()) continue;

    const dn =
      typeof sellerObj?.display_name === "string"
        ? sellerObj.display_name.trim()
        : "";
    const un =
      typeof sellerObj?.username === "string"
        ? sellerObj.username.trim()
        : "";
    const sellerLabel = dn || (un ? `@${un}` : null);

    pins.push({
      id: raw.id,
      title: raw.title,
      image_url: raw.image_url,
      latitude: lat,
      longitude: lng,
      storeLocationLabel:
        typeof store?.location === "string" ? store.location : null,
      storeName: typeof store?.name === "string" ? store.name : null,
      sellerLabel,
      price_cents: raw.price_cents,
      description: raw.description,
      category: raw.category || "Meals",
    });
  }
  return pins;
}


// ─── Reports ─────────────────────────────────────────

export type ReportTargetType = "profile" | "listing" | "store" | "message" | "order";

export async function submitReport(input: {
  reporter_id: string;
  target_type: ReportTargetType;
  target_id: string;
  reason: string;
}): Promise<void> {
  const reason = input.reason.trim();
  if (!reason) throw new Error("Please describe what is wrong.");
  const supabase = getSupabase();
  const { error } = await supabase.from("reports").insert({
    reporter_id: input.reporter_id,
    target_type: input.target_type,
    target_id: input.target_id,
    reason: reason.slice(0, 2000),
  });
  if (error) throw error;
}
