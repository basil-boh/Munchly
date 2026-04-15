"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  fetchStoreById,
  fetchListingsByStoreOwnerId,
  fetchStoreReviews,
  fetchSellerCombinedRatingStats,
} from "@/lib/api";
import type { Listing, Store, StoreReview } from "@/lib/types";
import { formatCents, formatDate } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import {
  Star,
  MapPin,
  ArrowLeft,
  ExternalLink,
  Smartphone,
} from "lucide-react";

export default function StorePublicPage() {
  const params = useParams();
  const storeId = params.id as string;
  const [store, setStore] = useState<Store | null>(null);
  const [listings, setListings] = useState<Listing[]>([]);
  const [reviews, setReviews] = useState<StoreReview[]>([]);
  const [ratingStats, setRatingStats] = useState<{
    avg_rating: number | null;
    review_count: number;
  }>({ avg_rating: null, review_count: 0 });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const s = await fetchStoreById(storeId);
      if (!s) {
        setLoading(false);
        return;
      }
      setStore(s);

      const [l, r, stats] = await Promise.all([
        fetchListingsByStoreOwnerId(s.owner_id),
        fetchStoreReviews(storeId),
        fetchSellerCombinedRatingStats(s.owner_id, storeId),
      ]);
      setListings(l);
      setReviews(r);
      setRatingStats(stats);
      setLoading(false);
    }
    load();
  }, [storeId]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-muted text-sm">Loading store...</p>
      </div>
    );
  }

  if (!store) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-12 text-center">
        <p className="text-muted mb-4">Store not found</p>
        <Link href="/marketplace">
          <Button variant="outline">
            <ArrowLeft className="h-4 w-4 mr-1" />
            Back to Marketplace
          </Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-6 py-8">
      <Link
        href="/marketplace"
        className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground mb-6 transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Marketplace
      </Link>

      {/* Store header */}
      <div className="mb-8">
        {store.banner_url && (
          <div className="h-48 rounded-xl overflow-hidden mb-4">
            <img
              src={store.banner_url}
              alt={`${store.name} banner`}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        <div className="flex items-start gap-4">
          {store.image_url ? (
            <img
              src={store.image_url}
              alt={store.name}
              className="h-16 w-16 rounded-xl object-cover border border-border"
            />
          ) : (
            <div className="h-16 w-16 rounded-xl bg-accent flex items-center justify-center">
              <span className="text-2xl font-bold text-primary">
                {store.name[0]}
              </span>
            </div>
          )}
          <div className="flex-1">
            <h1 className="text-2xl font-bold text-foreground">
              {store.name}
            </h1>
            {store.location && (
              <p className="text-sm text-muted flex items-center gap-1 mt-1">
                <MapPin className="h-3.5 w-3.5" />
                {store.location}
              </p>
            )}
            {ratingStats.avg_rating != null && (
              <div className="flex items-center gap-1 mt-1">
                <Star className="h-4 w-4 text-star fill-star" />
                <span className="text-sm font-medium">
                  {ratingStats.avg_rating.toFixed(1)}
                </span>
                <span className="text-xs text-muted">
                  ({ratingStats.review_count} reviews)
                </span>
              </div>
            )}
          </div>
        </div>

        {store.description && (
          <p className="text-sm text-muted mt-4 leading-relaxed">
            {store.description}
          </p>
        )}

        {/* Social links */}
        {(store.instagram_url || store.tiktok_url || store.meta_url) && (
          <div className="flex gap-3 mt-3">
            {store.instagram_url && (
              <a
                href={store.instagram_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-muted hover:text-foreground flex items-center gap-1 transition-colors"
              >
                Instagram
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {store.tiktok_url && (
              <a
                href={store.tiktok_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-muted hover:text-foreground flex items-center gap-1 transition-colors"
              >
                TikTok
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            {store.meta_url && (
              <a
                href={store.meta_url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-muted hover:text-foreground flex items-center gap-1 transition-colors"
              >
                Facebook
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>
        )}
      </div>

      <Separator className="mb-8" />

      {/* Listings */}
      <div className="mb-12">
        <h2 className="text-lg font-bold mb-4">
          Listings ({listings.length})
        </h2>
        {listings.length === 0 ? (
          <p className="text-sm text-muted">No listings available</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {listings.map((listing) => (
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
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-semibold text-sm line-clamp-1">
                        {listing.title}
                      </h3>
                      <span className="text-sm font-bold text-primary shrink-0">
                        {formatCents(listing.price_cents)}
                      </span>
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
            ))}
          </div>
        )}
      </div>

      {/* Download CTA */}
      <div className="bg-accent rounded-xl p-6 mb-8 text-center">
        <Smartphone className="h-8 w-8 text-primary mx-auto mb-2" />
        <p className="font-medium">
          Download the Ember app to order from this store
        </p>
        <p className="text-sm text-muted mt-1">
          Cart, checkout, pickup coordination, and more
        </p>
      </div>

      {/* Reviews */}
      {reviews.length > 0 && (
        <div>
          <Separator className="mb-8" />
          <h2 className="text-lg font-bold mb-4">
            Store Reviews ({reviews.length})
          </h2>
          <div className="grid gap-4 md:grid-cols-2">
            {reviews.map((review) => (
              <Card key={review.id}>
                <CardContent className="p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <Avatar className="h-7 w-7">
                      {review.reviewer?.avatar_url && (
                        <AvatarImage src={review.reviewer.avatar_url} />
                      )}
                      <AvatarFallback className="text-xs">
                        {(
                          review.reviewer?.display_name || "?"
                        )[0].toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <span className="text-sm font-medium">
                      {review.reviewer?.display_name || "Anonymous"}
                    </span>
                    <div className="flex ml-auto">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={`h-3 w-3 ${
                            s <= review.rating
                              ? "text-star fill-star"
                              : "text-border"
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                  {review.comment && (
                    <p className="text-sm text-muted">{review.comment}</p>
                  )}
                  <p className="text-xs text-muted/60 mt-2">
                    {formatDate(review.created_at)}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
