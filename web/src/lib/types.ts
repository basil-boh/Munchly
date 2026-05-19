export type ListingType = "active" | "preorder";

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
  quantity: number | null;
  image_url: string;
  image_urls: string[];
  category: string;
  is_available: boolean;
  listing_type: ListingType;
  created_at: string;
  pickup_slots?: PickupSlot[];
  avg_rating?: number | null;
  review_count?: number | null;
  seller?: {
    display_name: string | null;
    avatar_url: string | null;
    username: string | null;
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

export type Store = {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  location: string | null;
  location_lat: number | null;
  location_lng: number | null;
  location_place_id: string | null;
  stripe_account_id: string | null;
  image_url: string | null;
  banner_url: string | null;
  tiktok_url: string | null;
  instagram_url: string | null;
  meta_url: string | null;
  phone: string | null;
  created_at: string;
  updated_at: string;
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
  | "pending"
  | "confirmed"
  | "preparing"
  | "ready"
  | "picked_up"
  | "completed"
  | "cancelled";

export const BUYER_ORDER_HISTORY_STATUSES: OrderStatus[] = [
  "completed",
  "cancelled",
  "picked_up",
];

export type DeliveryMethod = "standard" | "pickup";

/** Refund lifecycle on an order (denormalised from refund_requests). */
export type RefundStatus = "none" | "requested" | "refunded" | "rejected";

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
  buyer?: {
    display_name: string | null;
    avatar_url: string | null;
    username: string | null;
  } | null;
  seller?: {
    display_name: string | null;
    avatar_url: string | null;
    store?: { name: string; location: string | null; phone: string | null } | null;
  } | null;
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

export type SavedListing = {
  user_id: string;
  listing_id: string;
  created_at: string;
  listing?: Listing | null;
};
