import type { Listing } from '@/lib/types';

/** Primary label for seller on marketplace (store name over profile handle). */
export function marketplaceSellerLabel(listing: Listing, fallback = 'Local cook'): string {
  const store = listing.seller?.store?.name?.trim();
  if (store) return store;
  if (listing.seller?.display_name?.trim()) return listing.seller.display_name;
  if (listing.seller?.username?.trim()) return `@${listing.seller.username}`;
  return fallback;
}

/** Initial for avatar fallback when no profile photo. */
export function marketplaceSellerInitial(listing: Listing): string {
  const store = listing.seller?.store?.name?.trim();
  if (store) return store.slice(0, 1).toUpperCase();
  const u = listing.seller?.username?.trim();
  if (u) return u.slice(0, 1).toUpperCase();
  const name = listing.seller?.display_name?.trim();
  if (name) return name.slice(0, 1).toUpperCase();
  return '?';
}
