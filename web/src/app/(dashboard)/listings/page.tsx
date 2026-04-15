"use client";

import { useEffect, useState, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import {
  fetchAllSellerListings,
  deactivateListing,
  reactivateListing,
} from "@/lib/api";
import type { Listing } from "@/lib/types";
import { formatCents, formatDate } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Plus, Pencil } from "lucide-react";
import { ListingForm } from "@/components/dashboard/listing-form";

export default function ListingsPage() {
  const searchParams = useSearchParams();
  const [userId, setUserId] = useState<string | null>(null);
  const [listings, setListings] = useState<Listing[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(
    searchParams.get("action") === "create"
  );
  const [editListing, setEditListing] = useState<Listing | null>(null);
  const [toggling, setToggling] = useState<Set<string>>(new Set());

  const loadListings = useCallback(async (sellerId: string) => {
    const data = await fetchAllSellerListings(sellerId);
    setListings(data);
  }, []);

  useEffect(() => {
    async function init() {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) return;
      setUserId(user.id);
      await loadListings(user.id);
      setLoading(false);
    }
    init();
  }, [loadListings]);

  async function handleToggle(listing: Listing) {
    setToggling((prev) => new Set(prev).add(listing.id));
    try {
      if (listing.is_available) {
        await deactivateListing(listing.id);
      } else {
        await reactivateListing(listing.id);
      }
      if (userId) await loadListings(userId);
    } catch {
      // Silently fail
    }
    setToggling((prev) => {
      const next = new Set(prev);
      next.delete(listing.id);
      return next;
    });
  }

  function handleSaved() {
    setShowCreate(false);
    setEditListing(null);
    if (userId) loadListings(userId);
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-muted text-sm">Loading listings...</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Listings</h1>
          <p className="text-sm text-muted mt-1">
            Manage your food listings
          </p>
        </div>
        <Button onClick={() => setShowCreate(true)}>
          <Plus className="h-4 w-4 mr-1" />
          New Listing
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {listings.length === 0 ? (
            <div className="p-12 text-center">
              <p className="text-muted mb-4">
                You haven&apos;t created any listings yet.
              </p>
              <Button onClick={() => setShowCreate(true)}>
                <Plus className="h-4 w-4 mr-1" />
                Create your first listing
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left">
                    <th className="p-4 font-medium text-muted">Listing</th>
                    <th className="p-4 font-medium text-muted">Price</th>
                    <th className="p-4 font-medium text-muted">Type</th>
                    <th className="p-4 font-medium text-muted">Stock</th>
                    <th className="p-4 font-medium text-muted">Created</th>
                    <th className="p-4 font-medium text-muted">Active</th>
                    <th className="p-4 font-medium text-muted"></th>
                  </tr>
                </thead>
                <tbody>
                  {listings.map((listing) => (
                    <tr
                      key={listing.id}
                      className="border-b border-border last:border-0 hover:bg-surface/50"
                    >
                      <td className="p-4">
                        <div className="flex items-center gap-3">
                          {listing.image_url && (
                            <img
                              src={listing.image_url}
                              alt={listing.title}
                              className="h-10 w-10 rounded-lg object-cover"
                            />
                          )}
                          <div>
                            <div className="font-medium">{listing.title}</div>
                            <div className="text-xs text-muted truncate max-w-[200px]">
                              {listing.category}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="p-4">
                        {formatCents(listing.price_cents)}
                      </td>
                      <td className="p-4">
                        <Badge variant="secondary">
                          {listing.listing_type === "preorder"
                            ? "Pre-order"
                            : "Active"}
                        </Badge>
                      </td>
                      <td className="p-4 text-muted">
                        {listing.quantity != null ? listing.quantity : "--"}
                      </td>
                      <td className="p-4 text-muted">
                        {formatDate(listing.created_at)}
                      </td>
                      <td className="p-4">
                        <Switch
                          checked={listing.is_available}
                          disabled={toggling.has(listing.id)}
                          onCheckedChange={() => handleToggle(listing)}
                        />
                      </td>
                      <td className="p-4">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setEditListing(listing)}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Create dialog */}
      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Listing</DialogTitle>
          </DialogHeader>
          {userId && (
            <ListingForm
              sellerId={userId}
              onSaved={handleSaved}
              onCancel={() => setShowCreate(false)}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Edit dialog */}
      <Dialog
        open={editListing !== null}
        onOpenChange={(open) => !open && setEditListing(null)}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit Listing</DialogTitle>
          </DialogHeader>
          {userId && editListing && (
            <ListingForm
              sellerId={userId}
              listing={editListing}
              onSaved={handleSaved}
              onCancel={() => setEditListing(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
