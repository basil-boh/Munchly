"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { fetchListingById, fetchListingReviews } from "@/lib/api";
import type { Listing, Review } from "@/lib/types";
import { formatCents, formatDate, formatTime } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Separator } from "@/components/ui/separator";
import { ReportButton } from "@/components/marketplace/report-button";
import { useCart } from "@/contexts/cart-context";
import {
  Star,
  MapPin,
  Clock,
  ArrowLeft,
  ShoppingBag,
  Check,
  Store as StoreIcon,
  Minus,
  Plus,
} from "lucide-react";

export default function ListingDetailPage() {
  const params = useParams();
  const id = params.id as string;
  const [listing, setListing] = useState<Listing | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedImage, setSelectedImage] = useState(0);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  const { addItem, items } = useCart();

  const inCart = items.find((i) => i.listingId === id);

  useEffect(() => {
    async function load() {
      const [l, r] = await Promise.all([
        fetchListingById(id),
        fetchListingReviews(id),
      ]);
      setListing(l);
      setReviews(r);
      setLoading(false);
    }
    load();
  }, [id]);

  function handleAddToCart() {
    if (!listing) return;
    addItem(listing, qty);
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-muted text-sm">Loading...</p>
      </div>
    );
  }

  if (!listing) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-12 text-center">
        <p className="text-muted mb-4">Listing not found</p>
        <Link href="/marketplace">
          <Button variant="outline">
            <ArrowLeft className="h-4 w-4 mr-1" />
            Back to Marketplace
          </Button>
        </Link>
      </div>
    );
  }

  const avgRating =
    reviews.length > 0
      ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length
      : null;

  return (
    <div className="max-w-5xl mx-auto px-6 py-8">
      <Link
        href="/marketplace"
        className="inline-flex items-center gap-1 text-sm text-muted hover:text-foreground mb-6 transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Marketplace
      </Link>

      <div className="grid lg:grid-cols-2 gap-8">
        {/* Images */}
        <div className="space-y-3">
          <div className="aspect-square rounded-xl overflow-hidden bg-surface2">
            <img
              src={listing.image_urls[selectedImage] || listing.image_url}
              alt={listing.title}
              className="w-full h-full object-cover"
            />
          </div>
          {listing.image_urls.length > 1 && (
            <div className="flex gap-2 overflow-x-auto">
              {listing.image_urls.map((url, i) => (
                <button
                  key={i}
                  onClick={() => setSelectedImage(i)}
                  className={`shrink-0 w-16 h-16 rounded-lg overflow-hidden border-2 transition-colors cursor-pointer ${
                    i === selectedImage
                      ? "border-primary"
                      : "border-transparent"
                  }`}
                >
                  <img
                    src={url}
                    alt={`Photo ${i + 1}`}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Details */}
        <div className="space-y-5">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Badge variant="secondary">{listing.category}</Badge>
              {listing.listing_type === "preorder" && (
                <Badge variant="warning">Pre-order</Badge>
              )}
            </div>
            <h1 className="text-2xl font-bold text-foreground">
              {listing.title}
            </h1>
            <p className="text-2xl font-bold text-primary mt-2">
              {formatCents(listing.price_cents)}
            </p>
          </div>

          {avgRating != null && (
            <div className="flex items-center gap-2">
              <div className="flex">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    className={`h-4 w-4 ${
                      s <= Math.round(avgRating)
                        ? "text-star fill-star"
                        : "text-border"
                    }`}
                  />
                ))}
              </div>
              <span className="text-sm text-muted">
                {avgRating.toFixed(1)} ({reviews.length} review
                {reviews.length !== 1 ? "s" : ""})
              </span>
            </div>
          )}

          {listing.description && (
            <p className="text-sm text-muted leading-relaxed">
              {listing.description}
            </p>
          )}

          {listing.quantity != null && (
            <p className="text-sm text-muted">
              <strong>{listing.quantity}</strong> available
            </p>
          )}

          {listing.pickup_slots && listing.pickup_slots.length > 0 && (
            <div>
              <h3 className="text-sm font-medium mb-2 flex items-center gap-1">
                <Clock className="h-4 w-4" />
                Pickup Slots
              </h3>
              <div className="space-y-1">
                {listing.pickup_slots.map((slot) => (
                  <p key={slot.id} className="text-sm text-muted">
                    {formatDate(slot.pickup_date)},{" "}
                    {formatTime(slot.start_time)} -{" "}
                    {formatTime(slot.end_time)}
                  </p>
                ))}
              </div>
            </div>
          )}

          {/* Seller info */}
          {listing.seller && (
            <Card>
              <CardContent className="p-4">
                <div className="flex items-center gap-3">
                  <Avatar>
                    {listing.seller.avatar_url && (
                      <AvatarImage src={listing.seller.avatar_url} />
                    )}
                    <AvatarFallback>
                      {(listing.seller.display_name || "S")[0].toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div className="flex-1">
                    <p className="font-medium text-sm">
                      {listing.seller.display_name || "Seller"}
                    </p>
                    {listing.seller.store && (
                      <Link
                        href={`/marketplace/store/${listing.seller.store.id}`}
                        className="text-xs text-primary hover:underline flex items-center gap-1"
                      >
                        <StoreIcon className="h-3 w-3" />
                        {listing.seller.store.name}
                      </Link>
                    )}
                    {listing.seller.store?.location && (
                      <p className="text-xs text-muted flex items-center gap-1 mt-0.5">
                        <MapPin className="h-3 w-3" />
                        {listing.seller.store.location}
                      </p>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Add to cart */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium">Quantity</span>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setQty(Math.max(1, qty - 1))}
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted hover:text-foreground transition-colors cursor-pointer"
                >
                  <Minus className="h-3.5 w-3.5" />
                </button>
                <span className="w-8 text-center text-sm font-medium">
                  {qty}
                </span>
                <button
                  onClick={() => setQty(qty + 1)}
                  className="flex h-8 w-8 items-center justify-center rounded-md border border-border text-muted hover:text-foreground transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <Button
              className="w-full h-12 text-base"
              onClick={handleAddToCart}
              disabled={added}
            >
              {added ? (
                <>
                  <Check className="h-5 w-5 mr-2" />
                  Added to Cart
                </>
              ) : (
                <>
                  <ShoppingBag className="h-5 w-5 mr-2" />
                  Add to Cart — {formatCents(listing.price_cents * qty)}
                </>
              )}
            </Button>

            {inCart && !added && (
              <p className="text-xs text-muted text-center">
                {inCart.quantity} already in your{" "}
                <Link
                  href="/marketplace/cart"
                  className="text-primary hover:underline"
                >
                  cart
                </Link>
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="mt-10 flex justify-center">
        <ReportButton targetType="listing" targetId={listing.id} />
      </div>

      {/* Reviews */}
      {reviews.length > 0 && (
        <div className="mt-12">
          <Separator className="mb-8" />
          <h2 className="text-lg font-bold mb-4">
            Reviews ({reviews.length})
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
