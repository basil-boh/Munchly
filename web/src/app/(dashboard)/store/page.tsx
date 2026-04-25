"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import {
  fetchMyStore,
  createStore,
  updateStore,
  uploadStoreImage,
  updateStoreStripeAccountId,
} from "@/lib/api";
import {
  createStripeAccount,
  getStripeAccountStatus,
  createStripeAccountLink,
  type StripeAccountStatus,
} from "@/lib/stripe";
import type { Store } from "@/lib/types";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PlacesAutocomplete } from "@/components/ui/places-autocomplete";
import type { PlaceResult } from "@/lib/places";
import { APIProvider } from "@vis.gl/react-google-maps";
import { googleMapsKey, isGoogleMapsConfigured } from "@/lib/maps";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Store as StoreIcon,
  ImagePlus,
  CreditCard,
  ExternalLink,
  CheckCircle,
  AlertCircle,
  Loader2,
} from "lucide-react";

export default function StoreSettingsPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string>("");
  const [store, setStore] = useState<Store | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Form fields
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [locationLat, setLocationLat] = useState<number | null>(null);
  const [locationLng, setLocationLng] = useState<number | null>(null);
  const [locationPlaceId, setLocationPlaceId] = useState<string | null>(null);
  const [tiktokUrl, setTiktokUrl] = useState("");
  const [instagramUrl, setInstagramUrl] = useState("");
  const [metaUrl, setMetaUrl] = useState("");
  const [phone, setPhone] = useState("");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [bannerUrl, setBannerUrl] = useState<string | null>(null);

  // Stripe
  const [stripeStatus, setStripeStatus] = useState<StripeAccountStatus | null>(null);
  const [stripeLoading, setStripeLoading] = useState(false);

  useEffect(() => {
    async function init() {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);
      setUserEmail(user.email ?? "");

      const s = await fetchMyStore(user.id);
      if (s) {
        setStore(s);
        setName(s.name);
        setDescription(s.description ?? "");
        setLocation(s.location ?? "");
        setLocationLat(s.location_lat);
        setLocationLng(s.location_lng);
        setLocationPlaceId(s.location_place_id);
        setTiktokUrl(s.tiktok_url ?? "");
        setInstagramUrl(s.instagram_url ?? "");
        setMetaUrl(s.meta_url ?? "");
        setPhone(s.phone ?? "");
        setImageUrl(s.image_url);
        setBannerUrl(s.banner_url);

        if (s.stripe_account_id) {
          try {
            const status = await getStripeAccountStatus(s.stripe_account_id);
            setStripeStatus(status);
          } catch {
            // Stripe server may not be running
          }
        }
      }
      setLoading(false);
    }
    init();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!userId) return;
    setError(null);
    setSuccess(null);
    if (!phone.trim()) {
      setError("Phone number is required so buyers can reach you.");
      return;
    }
    setSaving(true);

    try {
      if (store) {
        const updated = await updateStore(store.id, {
          name,
          description: description || null,
          location: location || null,
          location_lat: locationLat,
          location_lng: locationLng,
          location_place_id: locationPlaceId,
          image_url: imageUrl,
          banner_url: bannerUrl,
          tiktok_url: tiktokUrl || null,
          instagram_url: instagramUrl || null,
          meta_url: metaUrl || null,
          phone: phone.trim(),
        });
        setStore(updated);
      } else {
        const created = await createStore({
          owner_id: userId,
          name,
          description,
          location: location || null,
          location_lat: locationLat,
          location_lng: locationLng,
          location_place_id: locationPlaceId,
          image_url: imageUrl,
          banner_url: bannerUrl,
          tiktok_url: tiktokUrl || null,
          instagram_url: instagramUrl || null,
          meta_url: metaUrl || null,
          phone: phone.trim(),
        });
        setStore(created);
      }
      setSuccess("Store saved successfully!");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save store");
    }
    setSaving(false);
  }

  async function handleImageUpload(
    e: React.ChangeEvent<HTMLInputElement>,
    type: "logo" | "banner"
  ) {
    const file = e.target.files?.[0];
    if (!file || !userId) return;
    try {
      const url = await uploadStoreImage(userId, file);
      if (type === "logo") setImageUrl(url);
      else setBannerUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    }
    e.target.value = "";
  }

  async function handleStripeSetup() {
    if (!userId || !store) return;
    setStripeLoading(true);
    setError(null);
    try {
      const { account } = await createStripeAccount(
        store.name,
        userEmail
      );
      await updateStoreStripeAccountId(store.id, account.id);
      setStore({ ...store, stripe_account_id: account.id });

      const { url } = await createStripeAccountLink(account.id);
      window.open(url, "_blank");

      const status = await getStripeAccountStatus(account.id);
      setStripeStatus(status);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Stripe setup failed"
      );
    }
    setStripeLoading(false);
  }

  async function handleStripeOnboard() {
    if (!store?.stripe_account_id) return;
    setStripeLoading(true);
    try {
      const { url } = await createStripeAccountLink(
        store.stripe_account_id
      );
      window.open(url, "_blank");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to open onboarding"
      );
    }
    setStripeLoading(false);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-muted text-sm">Loading store...</div>
      </div>
    );
  }

  const content = (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Store</h1>
        <p className="text-sm text-muted mt-1">
          {store ? "Manage your store details" : "Set up your store"}
        </p>
      </div>

      {/* Store form */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <StoreIcon className="h-5 w-5" />
            Store Details
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="storeName">Store Name</Label>
              <Input
                id="storeName"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your store name"
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="storeDesc">Description</Label>
              <Textarea
                id="storeDesc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Tell buyers about your store..."
                rows={3}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="storeLocation">Location / Address</Label>
              <PlacesAutocomplete
                id="storeLocation"
                value={location}
                onChange={setLocation}
                onPlaceSelected={(place: PlaceResult | null) => {
                  if (place) {
                    setLocationLat(place.lat);
                    setLocationLng(place.lng);
                    setLocationPlaceId(place.placeId);
                  } else {
                    setLocationLat(null);
                    setLocationLng(null);
                    setLocationPlaceId(null);
                  }
                }}
                placeholder="e.g. Toa Payoh, Singapore"
              />
              {locationLat != null && locationLng != null && (
                <p className="text-xs text-muted">
                  Coordinates: {locationLat.toFixed(5)}, {locationLng.toFixed(5)}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="storePhone">Phone</Label>
              <Input
                id="storePhone"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+65 9123 4567"
                required
              />
              <p className="text-xs text-muted">
                Buyers will see this on their order page so they can call you.
              </p>
            </div>

            {/* Images */}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Store Logo</Label>
                {imageUrl ? (
                  <div className="relative group w-24 h-24">
                    <img
                      src={imageUrl}
                      alt="Store logo"
                      className="h-24 w-24 rounded-xl object-cover border border-border"
                    />
                    <label className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer">
                      <ImagePlus className="h-5 w-5 text-white" />
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleImageUpload(e, "logo")}
                      />
                    </label>
                  </div>
                ) : (
                  <label className="flex h-24 w-24 items-center justify-center rounded-xl border-2 border-dashed border-border text-muted hover:border-primary hover:text-primary transition-colors cursor-pointer">
                    <ImagePlus className="h-6 w-6" />
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleImageUpload(e, "logo")}
                    />
                  </label>
                )}
              </div>

              <div className="space-y-2">
                <Label>Banner Image</Label>
                {bannerUrl ? (
                  <div className="relative group h-24">
                    <img
                      src={bannerUrl}
                      alt="Store banner"
                      className="h-24 w-full rounded-xl object-cover border border-border"
                    />
                    <label className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer">
                      <ImagePlus className="h-5 w-5 text-white" />
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => handleImageUpload(e, "banner")}
                      />
                    </label>
                  </div>
                ) : (
                  <label className="flex h-24 w-full items-center justify-center rounded-xl border-2 border-dashed border-border text-muted hover:border-primary hover:text-primary transition-colors cursor-pointer">
                    <ImagePlus className="h-6 w-6" />
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => handleImageUpload(e, "banner")}
                    />
                  </label>
                )}
              </div>
            </div>

            <Separator />

            {/* Social links */}
            <div className="space-y-4">
              <h4 className="text-sm font-medium">Social Links</h4>
              <div className="grid gap-3">
                <div className="space-y-1">
                  <Label htmlFor="instagram" className="text-xs">
                    Instagram
                  </Label>
                  <Input
                    id="instagram"
                    value={instagramUrl}
                    onChange={(e) => setInstagramUrl(e.target.value)}
                    placeholder="https://instagram.com/yourstore"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="tiktok" className="text-xs">
                    TikTok
                  </Label>
                  <Input
                    id="tiktok"
                    value={tiktokUrl}
                    onChange={(e) => setTiktokUrl(e.target.value)}
                    placeholder="https://tiktok.com/@yourstore"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="meta" className="text-xs">
                    Facebook
                  </Label>
                  <Input
                    id="meta"
                    value={metaUrl}
                    onChange={(e) => setMetaUrl(e.target.value)}
                    placeholder="https://facebook.com/yourstore"
                  />
                </div>
              </div>
            </div>

            {error && <p className="text-sm text-destructive">{error}</p>}
            {success && (
              <p className="text-sm text-success">{success}</p>
            )}

            <Button type="submit" disabled={saving}>
              {saving
                ? "Saving..."
                : store
                  ? "Update Store"
                  : "Create Store"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Stripe Connect */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="h-5 w-5" />
            Payments (Stripe Connect)
          </CardTitle>
          <CardDescription>
            Connect your Stripe account to receive payments from buyers
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!store ? (
            <p className="text-sm text-muted">
              Create your store first to set up payments.
            </p>
          ) : !store.stripe_account_id ? (
            <div className="space-y-3">
              <p className="text-sm text-muted">
                You need a Stripe account to accept payments. Click below to
                get started.
              </p>
              <Button
                onClick={handleStripeSetup}
                disabled={stripeLoading}
              >
                {stripeLoading && (
                  <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                )}
                Set Up Stripe Account
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="flex-1">
                  <div className="text-sm font-medium">
                    {stripeStatus?.displayName || store.name}
                  </div>
                  <div className="text-xs text-muted font-mono mt-0.5">
                    {store.stripe_account_id}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {stripeStatus?.readyToReceivePayments ? (
                    <Badge variant="success">
                      <CheckCircle className="h-3 w-3 mr-1" />
                      Active
                    </Badge>
                  ) : stripeStatus?.onboardingComplete ? (
                    <Badge variant="warning">
                      <AlertCircle className="h-3 w-3 mr-1" />
                      Pending
                    </Badge>
                  ) : (
                    <Badge variant="secondary">
                      <AlertCircle className="h-3 w-3 mr-1" />
                      Incomplete
                    </Badge>
                  )}
                </div>
              </div>

              {stripeStatus && !stripeStatus.onboardingComplete && (
                <Button
                  variant="outline"
                  onClick={handleStripeOnboard}
                  disabled={stripeLoading}
                >
                  {stripeLoading && (
                    <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                  )}
                  Complete Onboarding
                  <ExternalLink className="h-3 w-3 ml-1" />
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );

  if (!isGoogleMapsConfigured) {
    return content;
  }

  return (
    <APIProvider apiKey={googleMapsKey} libraries={["places"]}>
      {content}
    </APIProvider>
  );
}
