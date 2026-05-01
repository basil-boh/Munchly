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
import { ReportButton } from "@/components/marketplace/report-button";
import { Star, MapPin, ArrowLeft } from "lucide-react";

function normalizeSocialUrl(raw: string | null | undefined): string | null {
  const t = raw?.trim();
  if (!t) return null;
  if (/^https?:\/\//i.test(t)) return t;
  return `https://${t}`;
}

function StoreSocialLinks({
  instagram_url,
  tiktok_url,
  meta_url,
}: {
  instagram_url: string | null;
  tiktok_url: string | null;
  meta_url: string | null;
}) {
  const ig = normalizeSocialUrl(instagram_url);
  const tt = normalizeSocialUrl(tiktok_url);
  const fb = normalizeSocialUrl(meta_url);
  if (!ig && !tt && !fb) return null;

  const iconBtn =
    "inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-card text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

  return (
    <div className="flex flex-wrap items-center gap-2 shrink-0">
      {ig ? (
        <a
          href={ig}
          target="_blank"
          rel="noopener noreferrer"
          className={iconBtn}
          aria-label="Instagram"
        >
          <svg
            className="h-[18px] w-[18px]"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden
          >
            <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zM12 0C8.741 0 8.333.014 7.053.072 2.695.272.273 2.69.073 7.052.014 8.333 0 8.741 0 12c0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98C15.667.014 15.259 0 12 0zm0 5.838a6.162 6.162 0 100 12.324 6.162 6.162 0 000-12.324zM12 16a4 4 0 110-8 4 4 0 010 8zm6.406-11.845a1.44 1.44 0 11-2.881 0 1.44 1.44 0 012.881 0z" />
          </svg>
        </a>
      ) : null}
      {tt ? (
        <a
          href={tt}
          target="_blank"
          rel="noopener noreferrer"
          className={iconBtn}
          aria-label="TikTok"
        >
          <svg
            className="h-[18px] w-[18px]"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden
          >
            <path d="M19.59 6.69a4.83 4.83 0 01-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 01-5.2 1.74 2.89 2.89 0 012.31-4.64 2.93 2.93 0 01.88.13V9.4a6.84 6.84 0 00-1-.05A6.33 6.33 0 005 20.1a6.34 6.34 0 0010.86-4.43v-7a8.16 8.16 0 004.77 1.52v-3.4a4.85 4.85 0 01-1-.1z" />
          </svg>
        </a>
      ) : null}
      {fb ? (
        <a
          href={fb}
          target="_blank"
          rel="noopener noreferrer"
          className={iconBtn}
          aria-label="Facebook"
        >
          <svg
            className="h-[18px] w-[18px]"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden
          >
            <path d="M24 12.073C24 5.446 18.627.073 12 .073S0 5.446 0 12.073c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
          </svg>
        </a>
      ) : null}
    </div>
  );
}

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
              className="h-16 w-16 rounded-xl object-cover border border-border shrink-0"
            />
          ) : (
            <div className="h-16 w-16 rounded-xl bg-accent flex items-center justify-center shrink-0">
              <span className="text-2xl font-bold text-primary">
                {store.name[0]}
              </span>
            </div>
          )}
          <div className="flex-1 min-w-0">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h1 className="text-2xl font-bold text-foreground">
                  {store.name}
                </h1>
                {store.location && (
                  <p className="text-sm text-muted flex items-center gap-1 mt-1">
                    <MapPin className="h-3.5 w-3.5 shrink-0" />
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
              <StoreSocialLinks
                instagram_url={store.instagram_url}
                tiktok_url={store.tiktok_url}
                meta_url={store.meta_url}
              />
            </div>
          </div>
        </div>

        {store.description && (
          <p className="text-sm text-muted mt-4 leading-relaxed">
            {store.description}
          </p>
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

      {/* spacer removed — ordering is now available on web */}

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

      <div className="mt-10 flex justify-center">
        <ReportButton targetType="store" targetId={store.id} />
      </div>
    </div>
  );
}
