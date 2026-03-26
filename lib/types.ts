export type Listing = {
  id: string;
  seller_id: string;
  title: string;
  description: string | null;
  price_cents: number;
  image_url: string;
  is_available: boolean;
  created_at: string;
  /** From `profiles` embed when fetching listings (seller may be missing if RLS blocks). */
  seller?: {
    display_name: string | null;
    avatar_url: string | null;
    username: string | null;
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
