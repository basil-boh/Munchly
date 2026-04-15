"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { fetchListings, fetchAllListingRatingStats } from "@/lib/api";
import type { Listing } from "@/lib/types";
import { formatCents } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Search, Star, MapPin, Smartphone } from "lucide-react";

export default function MarketplacePage() {
  const [listings, setListings] = useState<Listing[]>([]);
  const [ratingStats, setRatingStats] = useState<
    Map<string, { avg_rating: number; review_count: number }>
  >(new Map());
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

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

  const categories = [
    "All",
    "Meals",
    "Snacks",
    "Drinks",
    "Desserts",
    "Ingredients",
  ];

  const filtered = listings.filter((l) => {
    const matchesSearch =
      !search ||
      l.title.toLowerCase().includes(search.toLowerCase()) ||
      l.description?.toLowerCase().includes(search.toLowerCase());
    const matchesCategory =
      !category || category === "All" || l.category === category;
    return matchesSearch && matchesCategory;
  });

  return (
    <div className="max-w-6xl mx-auto px-6 py-8">
      {/* Hero */}
      <div className="text-center mb-10">
        <h1 className="text-3xl font-bold text-foreground mb-2">
          Discover Home-Cooked Food
        </h1>
        <p className="text-muted max-w-lg mx-auto">
          Browse delicious homemade meals from talented home cooks in your
          neighbourhood
        </p>
      </div>

      {/* App CTA */}
      <div className="bg-accent rounded-xl p-4 mb-8 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Smartphone className="h-5 w-5 text-primary" />
          <div>
            <p className="text-sm font-medium">
              Want to order? Download the Ember app
            </p>
            <p className="text-xs text-muted">
              Full ordering, location-based discovery, and pickup
              coordination
            </p>
          </div>
        </div>
        <Badge variant="default" className="shrink-0">
          Coming Soon
        </Badge>
      </div>

      {/* Search & filters */}
      <div className="flex flex-col sm:flex-row gap-4 mb-6">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted" />
          <Input
            placeholder="Search listings..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex gap-2 flex-wrap">
          {categories.map((cat) => (
            <button
              key={cat}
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
      </div>

      {/* Listings grid */}
      {loading ? (
        <div className="flex items-center justify-center h-48">
          <p className="text-muted text-sm">Loading listings...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex items-center justify-center h-48">
          <p className="text-muted text-sm">No listings found</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
          {filtered.map((listing) => {
            const stats = ratingStats.get(listing.id);
            return (
              <Link
                key={listing.id}
                href={`/marketplace/listing/${listing.id}`}
              >
                <Card className="overflow-hidden hover:shadow-md transition-shadow group">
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
                        by{" "}
                        {listing.seller.display_name ||
                          (listing.seller.username
                            ? `@${listing.seller.username}`
                            : "Seller")}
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
      )}
    </div>
  );
}
