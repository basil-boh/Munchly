"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import Link from "next/link";
import {
  fetchListings,
  fetchAllListingRatingStats,
  fetchAllStores,
  fetchSellerCombinedRatingStats,
} from "@/lib/api";
import type { Listing, Store } from "@/lib/types";
import { formatCents } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Search, Star, MapPin, Loader2 } from "lucide-react";

type ViewMode = "stores" | "listings";

function listingSellerLabel(listing: Listing): { prefix: string; name: string } {
  const s = listing.seller;
  if (!s) return { prefix: "by", name: "Seller" };
  const storeName = s.store?.name?.trim();
  if (storeName) return { prefix: "from", name: storeName };
  if (s.display_name?.trim()) return { prefix: "by", name: s.display_name.trim() };
  if (s.username) return { prefix: "by", name: `@${s.username}` };
  return { prefix: "by", name: "Seller" };
}

export default function MarketplacePage() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [ratingStats, setRatingStats] = useState<
    Map<string, { avg_rating: number; review_count: number }>
  >(new Map());
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [viewMode, setViewMode] = useState<ViewMode>("stores");
  const [allStores, setAllStores] = useState<Store[]>([]);
  const [storeRatings, setStoreRatings] = useState<
    Map<string, { avg_rating: number | null; review_count: number }>
  >(new Map());
  const [storesLoading, setStoresLoading] = useState(false);

  useEffect(() => {
    async function load() {
      const [data, stats] = await Promise.all([
        fetchListings(),
        fetchAllListingRatingStats(),
      ]);
      setListings(data);
      setRatingStats(stats);
      setLoading(false);
    }
    load();
  }, []);

  const loadStores = useCallback(async () => {
    setStoresLoading(true);
    try {
      const stores = await fetchAllStores();
      setAllStores(stores);
      const ratings = new Map<
        string,
        { avg_rating: number | null; review_count: number }
      >();
      await Promise.all(
        stores.map(async (store) => {
          const stats = await fetchSellerCombinedRatingStats(
            store.owner_id,
            store.id
          );
          ratings.set(store.id, stats);
        })
      );
      setStoreRatings(ratings);
    } finally {
      setStoresLoading(false);
    }
  }, []);

  useEffect(() => {
    if (viewMode !== "stores") return;
    void loadStores();
  }, [viewMode, loadStores]);

  const categories = [
    "All",
    "Meals",
    "Snacks",
    "Drinks",
    "Desserts",
    "Ingredients",
  ];

  const filteredListings = listings.filter((l) => {
    const matchesSearch =
      !search ||
      l.title.toLowerCase().includes(search.toLowerCase()) ||
      l.description?.toLowerCase().includes(search.toLowerCase());
    const matchesCategory =
      !category || category === "All" || l.category === category;
    return matchesSearch && matchesCategory;
  });

  const filteredStores = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allStores;
    return allStores.filter((s) => {
      const name = s.name.toLowerCase();
      const loc = (s.location ?? "").toLowerCase();
      return name.includes(q) || loc.includes(q);
    });
  }, [allStores, search]);

  const viewPillClass = (active: boolean) =>
    `px-3 py-1.5 rounded-full text-sm font-medium transition-colors cursor-pointer ${
      active
        ? "bg-primary text-white"
        : "bg-surface2 text-muted hover:text-foreground"
    }`;

  return (
    <div className="max-w-6xl mx-auto px-6 py-8">
      <div className="text-center mb-10">
        <h1 className="text-3xl font-bold text-foreground mb-2">
          Discover Home-Cooked Food
        </h1>
        <p className="text-muted max-w-lg mx-auto">
          Browse delicious homemade meals from talented home cooks in your
          neighbourhood
        </p>
      </div>

      <div className="flex flex-wrap gap-2 mb-4">
        <button
          type="button"
          onClick={() => setViewMode("stores")}
          className={viewPillClass(viewMode === "stores")}
        >
          Stores
        </button>
        <button
          type="button"
          onClick={() => setViewMode("listings")}
          className={viewPillClass(viewMode === "listings")}
        >
          Listings
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted" />
          <Input
            placeholder={
              viewMode === "stores"
                ? "Search stores by name or area…"
                : "Search listings…"
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        {viewMode === "listings" ? (
          <div className="flex gap-2 flex-wrap">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() =>
                  setCategory(cat === "All" ? null : cat)
                }
                className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors cursor-pointer ${
                  (cat === "All" && !category) || category === cat
                    ? "bg-primary text-white"
                    : "bg-surface2 text-muted hover:text-foreground"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {viewMode === "listings" ? (
        loading ? (
          <div className="flex items-center justify-center h-48 gap-2 text-muted text-sm">
            <Loader2 className="h-5 w-5 animate-spin" />
            Loading listings…
          </div>
        ) : filteredListings.length === 0 ? (
          <div className="flex items-center justify-center h-48">
            <p className="text-muted text-sm">No listings found</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {filteredListings.map((listing) => {
              const stats = ratingStats.get(listing.id);
              const { prefix, name } = listingSellerLabel(listing);
              return (
                <Link
                  key={listing.id}
                  href={`/marketplace/listing/${listing.id}`}
                >
                  <Card className="overflow-hidden hover:shadow-md transition-shadow group h-full">
                    <div className="aspect-[4/3] overflow-hidden">
                      <img
                        src={listing.image_url}
                        alt={listing.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    </div>
                    <div className="p-4">
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <h3 className="font-semibold text-sm line-clamp-1">
                          {listing.title}
                        </h3>
                        <span className="text-sm font-bold text-primary shrink-0">
                          {formatCents(listing.price_cents)}
                        </span>
                      </div>
                      {listing.seller && (
                        <p className="text-xs text-muted mb-2">
                          {prefix} {name}
                        </p>
                      )}
                      <div className="flex items-center gap-3 text-xs text-muted">
                        {stats && (
                          <span className="flex items-center gap-0.5">
                            <Star className="h-3 w-3 text-star fill-star" />
                            {stats.avg_rating.toFixed(1)}
                            <span className="text-muted/60">
                              ({stats.review_count})
                            </span>
                          </span>
                        )}
                        {listing.seller?.store?.location && (
                          <span className="flex items-center gap-0.5 truncate">
                            <MapPin className="h-3 w-3 shrink-0" />
                            <span className="truncate">
                              {listing.seller.store.location}
                            </span>
                          </span>
                        )}
                      </div>
                      <Badge
                        variant="secondary"
                        className="mt-2 text-[10px]"
                      >
                        {listing.category}
                      </Badge>
                    </div>
                  </Card>
                </Link>
              );
            })}
          </div>
        )
      ) : storesLoading ? (
        <div className="flex items-center justify-center h-48 gap-2 text-muted text-sm">
          <Loader2 className="h-5 w-5 animate-spin" />
          Loading stores…
        </div>
      ) : filteredStores.length === 0 ? (
        <div className="flex items-center justify-center h-48">
          <p className="text-muted text-sm">
            {allStores.length === 0
              ? "No stores yet"
              : "No stores match your search"}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filteredStores.map((store) => {
            const rating = storeRatings.get(store.id);
            const bannerSrc = store.banner_url || store.image_url;
            return (
              <Link key={store.id} href={`/marketplace/store/${store.id}`}>
                <Card className="overflow-hidden hover:shadow-md transition-shadow group h-full flex flex-col">
                  <div className="aspect-[16/9] overflow-hidden bg-muted/40 relative shrink-0">
                    {bannerSrc ? (
                      <img
                        src={bannerSrc}
                        alt=""
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-primary/15 to-muted/30" />
                    )}
                  </div>
                  <div className="p-4 flex-1 flex flex-col">
                    <div className="flex items-start gap-2 mb-1">
                      <h3 className="font-semibold text-sm line-clamp-2 flex-1 min-w-0">
                        {store.name}
                      </h3>
                      {store.image_url ? (
                        <img
                          src={store.image_url}
                          alt=""
                          className="h-9 w-9 rounded-full object-cover shrink-0 border border-border"
                        />
                      ) : null}
                    </div>
                    {store.location ? (
                      <p className="text-xs text-muted flex items-start gap-1 mb-2 line-clamp-2">
                        <MapPin className="h-3 w-3 shrink-0 mt-0.5" />
                        {store.location}
                      </p>
                    ) : null}
                    <div className="mt-auto pt-1 text-xs text-muted flex items-center gap-1">
                      {rating?.avg_rating != null ? (
                        <>
                          <Star className="h-3 w-3 text-star fill-star shrink-0" />
                          <span>
                            {rating.avg_rating.toFixed(1)} (
                            {rating.review_count})
                          </span>
                        </>
                      ) : (
                        <span className="text-muted/80">New store</span>
                      )}
                    </div>
                  </div>
                </Card>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
