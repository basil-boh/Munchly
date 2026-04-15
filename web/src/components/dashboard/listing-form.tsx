"use client";

import { useState, useRef } from "react";
import {
  createListing,
  updateListing,
  uploadListingImage,
} from "@/lib/api";
import type { Listing, ListingType } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { X, Upload, ImagePlus } from "lucide-react";

type ListingFormProps = {
  sellerId: string;
  listing?: Listing;
  onSaved: () => void;
  onCancel: () => void;
};

export function ListingForm({
  sellerId,
  listing,
  onSaved,
  onCancel,
}: ListingFormProps) {
  const [title, setTitle] = useState(listing?.title ?? "");
  const [description, setDescription] = useState(listing?.description ?? "");
  const [priceDollars, setPriceDollars] = useState(
    listing ? (listing.price_cents / 100).toFixed(2) : ""
  );
  const [category, setCategory] = useState(listing?.category ?? "Meals");
  const [listingType, setListingType] = useState<ListingType>(
    listing?.listing_type ?? "active"
  );
  const [quantity, setQuantity] = useState(
    listing?.quantity != null ? String(listing.quantity) : ""
  );
  const [imageUrls, setImageUrls] = useState<string[]>(
    listing?.image_urls ?? []
  );
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (!files?.length) return;
    setUploading(true);
    setError(null);
    try {
      const newUrls: string[] = [];
      for (const file of Array.from(files)) {
        const url = await uploadListingImage(sellerId, file);
        newUrls.push(url);
      }
      setImageUrls((prev) => [...prev, ...newUrls].slice(0, 10));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
  }

  function removeImage(index: number) {
    setImageUrls((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaving(true);

    const priceCents = Math.round(parseFloat(priceDollars) * 100);
    if (!priceCents || priceCents <= 0) {
      setError("Enter a valid price");
      setSaving(false);
      return;
    }

    try {
      if (listing) {
        await updateListing(listing.id, {
          title,
          description: description || null,
          price_cents: priceCents,
          image_urls: imageUrls,
          listing_type: listingType,
          quantity: quantity ? parseInt(quantity, 10) : null,
        });
      } else {
        await createListing({
          title,
          description,
          price_cents: priceCents,
          image_urls: imageUrls,
          seller_id: sellerId,
          category,
          listing_type: listingType,
          quantity: quantity ? parseInt(quantity, 10) : null,
        });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save listing");
    }
    setSaving(false);
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="space-y-2">
        <Label htmlFor="title">Title</Label>
        <Input
          id="title"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Homemade Nasi Lemak"
          required
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">Description</Label>
        <Textarea
          id="description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Describe your dish..."
          rows={3}
        />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="price">Price (SGD)</Label>
          <Input
            id="price"
            type="number"
            step="0.01"
            min="0.01"
            value={priceDollars}
            onChange={(e) => setPriceDollars(e.target.value)}
            placeholder="8.50"
            required
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="quantity">Quantity (optional)</Label>
          <Input
            id="quantity"
            type="number"
            min="0"
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
            placeholder="Leave blank for unlimited"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label>Category</Label>
          <Select value={category} onValueChange={setCategory}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Meals">Meals</SelectItem>
              <SelectItem value="Snacks">Snacks</SelectItem>
              <SelectItem value="Drinks">Drinks</SelectItem>
              <SelectItem value="Desserts">Desserts</SelectItem>
              <SelectItem value="Ingredients">Ingredients</SelectItem>
              <SelectItem value="Other">Other</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-2">
          <Label>Type</Label>
          <Select
            value={listingType}
            onValueChange={(v) => setListingType(v as ListingType)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="active">Active (buy now)</SelectItem>
              <SelectItem value="preorder">Pre-order</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Image upload */}
      <div className="space-y-2">
        <Label>Photos (up to 10)</Label>
        <div className="flex flex-wrap gap-3">
          {imageUrls.map((url, i) => (
            <div key={i} className="relative group">
              <img
                src={url}
                alt={`Photo ${i + 1}`}
                className="h-20 w-20 rounded-lg object-cover border border-border"
              />
              <button
                type="button"
                onClick={() => removeImage(i)}
                className="absolute -top-2 -right-2 h-5 w-5 rounded-full bg-destructive text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          ))}
          {imageUrls.length < 10 && (
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={uploading}
              className="h-20 w-20 rounded-lg border-2 border-dashed border-border flex flex-col items-center justify-center text-muted hover:border-primary hover:text-primary transition-colors cursor-pointer"
            >
              {uploading ? (
                <Upload className="h-5 w-5 animate-pulse" />
              ) : (
                <ImagePlus className="h-5 w-5" />
              )}
              <span className="text-[10px] mt-1">Add</span>
            </button>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={handleImageUpload}
        />
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex gap-3 justify-end pt-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving || imageUrls.length === 0}>
          {saving
            ? "Saving..."
            : listing
              ? "Update Listing"
              : "Create Listing"}
        </Button>
      </div>
    </form>
  );
}
