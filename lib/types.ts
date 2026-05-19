export type ListingType = 'active' | 'preorder';

export type PickupSlot = {
  id: string;
  listing_id: string;
  pickup_date: string;
  start_time: string;
  end_time: string;
};

export type Listing = {
  id: string;
  seller_id: string;
  title: string;
  description: string | null;
  price_cents: number;
  /** Optional units/portion count shown to buyers; null = unset. */
  quantity: number | null;
  /** Cover / first image — kept in sync with image_urls[0]. */
  image_url: string;
  /** Full gallery in display order; always includes at least image_url. */
  image_urls: string[];
  category: string;
  is_available: boolean;
  listing_type: ListingType;
  created_at: string;
  pickup_slots?: PickupSlot[];
  /** Aggregate review stats; populated by marketplace fetch helpers. */
  avg_rating?: number | null;
  review_count?: number | null;
  seller?: {
    display_name: string | null;
    avatar_url: string | null;
    username: string | null;
    /** Seller’s store (owner_id = seller_id); used for marketplace location filter. */
    store?: {
      id: string;
      name: string;
      location: string | null;
      location_lat: number | null;
      location_lng: number | null;
      image_url: string | null;
      tiktok_url: string | null;
      instagram_url: string | null;
      meta_url: string | null;
    } | null;
  } | null;
};

export type Review = {
  id: string;
  listing_id: string;
  reviewer_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
  updated_at: string;
  reviewer?: {
    display_name: string | null;
    avatar_url: string | null;
  } | null;
};

export type Profile = {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  username: string | null;
};

export type Family = {
  id: string;
  name: string;
  created_by: string;
  created_at: string;
};

export type FamilyMember = {
  id: string;
  family_id: string;
  profile_id: string | null;
  display_name: string;
};

export type FamilyDish = {
  id: string;
  family_id: string;
  name: string;
  notes: string | null;
  image_url: string | null;
};

export type DishReaction = {
  member_id: string;
  dish_id: string;
  reaction: 'like' | 'neutral' | 'dislike';
};

export type FamilyMenuNight = {
  id: string;
  family_id: string;
  night_date: string;
  created_by: string;
  notes: string | null;
};

/** Store pin for map (one per store with coordinates + profile image). */
export type StoreMapPin = {
  id: string;
  name: string;
  /** Store profile image — used as the circular marker thumbnail. */
  image_url: string;
  latitude: number;
  longitude: number;
  /** Display address / area label, surfaced on tap. */
  location: string | null;
};

/** Active listing pin for map (seller store must have coordinates). */
export type ListingMapPin = {
  id: string;
  title: string;
  image_url: string;
  latitude: number;
  longitude: number;
  storeLocationLabel: string | null;
  storeName: string | null;
  sellerLabel: string | null;
  price_cents: number;
  description: string | null;
  category: string;
};

export type Store = {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  /** Display address or area (from Google Places or free text). */
  location: string | null;
  location_lat: number | null;
  location_lng: number | null;
  location_place_id: string | null;
  /** Stripe Connect account ID for this seller (set during onboarding). */
  stripe_account_id: string | null;
  /** Store profile image (square logo/avatar). */
  image_url: string | null;
  /** Store banner image (wide hero). */
  banner_url: string | null;
  /** Optional TikTok profile URL. */
  tiktok_url: string | null;
  /** Optional Instagram profile URL. */
  instagram_url: string | null;
  /** Optional Meta/Facebook profile URL. */
  meta_url: string | null;
  /** Store contact phone; shown on buyer order progress to enable tel: call. */
  phone: string | null;
  /** Private dining opt-in. When true, the marketplace shows a "Private dining" badge. */
  private_dining_enabled: boolean;
  /** Owner-authored copy describing the private dining experience. */
  private_dining_description: string | null;
  /** Min/max party size (null = no constraint). */
  private_dining_min_party_size: number | null;
  private_dining_max_party_size: number | null;
  /** Min lead time in hours (e.g. 24 = no same-day bookings). */
  private_dining_min_lead_hours: number;
  /** How far ahead a customer can book (days). */
  private_dining_max_advance_days: number;
  created_at: string;
  updated_at: string;
};

/**
 * Availability window the store offers for private dining. A row is either:
 *   - recurring weekly (`day_of_week` set, `specific_date` null), or
 *   - a one-off date  (`day_of_week` null, `specific_date` set as YYYY-MM-DD).
 * Enforced by a DB CHECK; helpers should treat the two kinds separately.
 */
export type PrivateDiningSlot = {
  id: string;
  store_id: string;
  /** 0 = Sunday … 6 = Saturday. Null for one-off date slots. */
  day_of_week: number | null;
  /** YYYY-MM-DD for one-off slots. Null for recurring weekly. */
  specific_date: string | null;
  start_time: string;
  end_time: string;
  /** Number of independent reservations that can run in parallel in this window. */
  capacity: number;
  created_at: string;
};

export type PrivateDiningReservationStatus =
  | 'pending'
  | 'confirmed'
  | 'declined'
  | 'cancelled'
  | 'completed';

/**
 * Status the UI displays. A `confirmed` row whose end-time has already passed
 * is rendered as `completed` even though we never persist that flip — saves
 * us a chore for the seller and a cron job on the backend.
 */
export type EffectivePrivateDiningStatus = PrivateDiningReservationStatus;

export type PrivateDiningReservation = {
  id: string;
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
  status: PrivateDiningReservationStatus;
  decline_reason: string | null;
  created_at: string;
  updated_at: string;
  /** Joined for the owner inbox; populated by the seller-side fetch. */
  customer?: {
    display_name: string | null;
    avatar_url: string | null;
    username: string | null;
  } | null;
  /** Joined for the buyer-side list; populated by the customer fetch. */
  store?: {
    id: string;
    name: string;
    image_url: string | null;
    location: string | null;
    phone: string | null;
  } | null;
};

export type StoreReview = {
  id: string;
  store_id: string;
  reviewer_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
  updated_at: string;
  reviewer?: {
    display_name: string | null;
    avatar_url: string | null;
  } | null;
};

export type OrderStatus =
  | 'pending'
  | 'confirmed'
  | 'preparing'
  | 'ready'
  | 'picked_up'
  | 'completed'
  | 'cancelled';

/** Buyer-facing order history: terminal / archived rows (matches seller history tab). */
export const BUYER_ORDER_HISTORY_STATUSES: OrderStatus[] = ['completed', 'cancelled', 'picked_up'];

export type DeliveryMethod = 'standard' | 'pickup';

/** Refund lifecycle on an order (denormalised from refund_requests). */
export type RefundStatus = 'none' | 'requested' | 'refunded' | 'rejected';

export type Order = {
  id: string;
  order_number: number;
  buyer_id: string;
  seller_id: string;
  status: OrderStatus;
  delivery_method: DeliveryMethod;
  delivery_address: string | null;
  subtotal_cents: number;
  shipping_cents: number;
  tax_cents: number;
  total_cents: number;
  notes: string | null;
  pickup_date: string | null;
  pickup_start_time: string | null;
  pickup_end_time: string | null;
  created_at: string;
  updated_at: string;
  /** Refund bookkeeping — server-managed (see refund_requests migration). */
  refund_status?: RefundStatus;
  refunded_at?: string | null;
  refund_amount_cents?: number | null;
  items?: OrderItem[];
  buyer?: { display_name: string | null; avatar_url: string | null; username: string | null } | null;
  seller?: {
    display_name: string | null;
    avatar_url: string | null;
    store?: { name: string; location: string | null; phone: string | null } | null;
  } | null;
};

export type Conversation = {
  id: string;
  order_id: string;
  buyer_id: string;
  seller_id: string;
  locked: boolean;
  created_at: string;
  updated_at: string;
};

export type Message = {
  id: string;
  conversation_id: string;
  sender_id: string;
  body: string;
  created_at: string;
  read_at: string | null;
};

export type OrderItem = {
  id: string;
  order_id: string;
  listing_id: string;
  title: string;
  quantity: number;
  unit_price_cents: number;
  image_url: string | null;
};

/** User bookmark for a marketplace listing (`saved_listings` table). */
export type SavedListing = {
  user_id: string;
  listing_id: string;
  created_at: string;
  /** Joined listing; null if deleted or not visible under RLS. */
  listing?: Listing | null;
};
