"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  APIProvider,
  Map,
  AdvancedMarker,
  Pin,
  InfoWindow,
} from "@vis.gl/react-google-maps";
import { fetchListingMapPins } from "@/lib/api";
import type { ListingMapPin } from "@/lib/types";
import { googleMapsKey, isGoogleMapsConfigured, DEFAULT_CENTER, DEFAULT_ZOOM } from "@/lib/maps";
import { formatCents } from "@/lib/utils";
import { PlacesAutocomplete } from "@/components/ui/places-autocomplete";
import type { PlaceResult } from "@/lib/places";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  MapPin,
  Navigation,
  X,
  Search,
  Star,
  ExternalLink,
  ShoppingBag,
} from "lucide-react";

export default function MapPage() {
  const [pins, setPins] = useState<ListingMapPin[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedPin, setSelectedPin] = useState<ListingMapPin | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [mapCenter, setMapCenter] = useState(DEFAULT_CENTER);
  const [mapZoom, setMapZoom] = useState(DEFAULT_ZOOM);

  useEffect(() => {
    async function load() {
      try {
        const data = await fetchListingMapPins();
        setPins(data);
        if (data.length > 0) {
          const avgLat =
            data.reduce((s, p) => s + p.latitude, 0) / data.length;
          const avgLng =
            data.reduce((s, p) => s + p.longitude, 0) / data.length;
          setMapCenter({ lat: avgLat, lng: avgLng });
        }
      } catch {
        // Silently fail
      }
      setLoading(false);
    }
    load();
  }, []);

  function handlePlaceSelected(place: PlaceResult | null) {
    if (place) {
      setMapCenter({ lat: place.lat, lng: place.lng });
      setMapZoom(15);
      setSelectedPin(null);
    }
  }

  function handleGetDirections(pin: ListingMapPin) {
    const url = `https://www.google.com/maps/dir/?api=1&destination=${pin.latitude},${pin.longitude}`;
    window.open(url, "_blank");
  }

  if (!isGoogleMapsConfigured) {
    return (
      <div className="max-w-4xl mx-auto px-6 py-16 text-center">
        <MapPin className="h-12 w-12 text-muted mx-auto mb-4" />
        <h1 className="text-2xl font-bold mb-2">Map Not Available</h1>
        <p className="text-muted mb-4">
          Google Maps API key is not configured.
        </p>
        <Link href="/marketplace">
          <Button variant="outline">Back to Marketplace</Button>
        </Link>
      </div>
    );
  }

  return (
    <APIProvider apiKey={googleMapsKey}>
      <div className="flex flex-col h-[calc(100vh-64px)]">
        {/* Search bar */}
        <div className="absolute top-[80px] left-1/2 -translate-x-1/2 z-10 w-full max-w-md px-4">
          <div className="bg-card rounded-xl shadow-lg border border-border p-2">
            <div className="flex items-center gap-2">
              <Search className="h-4 w-4 text-muted shrink-0 ml-2" />
              <div className="flex-1">
                <PlacesAutocomplete
                  value={searchQuery}
                  onChange={setSearchQuery}
                  onPlaceSelected={handlePlaceSelected}
                  placeholder="Search locations..."
                />
              </div>
            </div>
          </div>
        </div>

        {/* Map */}
        <div className="flex-1 relative">
          {loading ? (
            <div className="flex items-center justify-center h-full">
              <p className="text-muted text-sm">Loading map...</p>
            </div>
          ) : (
            <Map
              defaultCenter={mapCenter}
              defaultZoom={mapZoom}
              center={mapCenter}
              zoom={mapZoom}
              onCenterChanged={(e) => setMapCenter(e.detail.center)}
              onZoomChanged={(e) => setMapZoom(e.detail.zoom)}
              gestureHandling="greedy"
              disableDefaultUI={false}
              mapId="munchly-listings-map"
              className="w-full h-full"
            >
              {pins.map((pin) => (
                <AdvancedMarker
                  key={pin.id}
                  position={{ lat: pin.latitude, lng: pin.longitude }}
                  title={pin.title}
                  onClick={() => setSelectedPin(pin)}
                >
                  <div className="flex flex-col items-center">
                    <div className="bg-white rounded-lg shadow-md border border-border overflow-hidden w-10 h-10">
                      <img
                        src={pin.image_url}
                        alt={pin.title}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="w-0 h-0 border-l-[6px] border-r-[6px] border-t-[6px] border-l-transparent border-r-transparent border-t-white -mt-px" />
                  </div>
                </AdvancedMarker>
              ))}

              {selectedPin && (
                <InfoWindow
                  position={{
                    lat: selectedPin.latitude,
                    lng: selectedPin.longitude,
                  }}
                  onCloseClick={() => setSelectedPin(null)}
                  pixelOffset={[0, -50]}
                >
                  <div className="max-w-[280px] p-1">
                    <div className="flex gap-3">
                      <img
                        src={selectedPin.image_url}
                        alt={selectedPin.title}
                        className="w-20 h-20 rounded-lg object-cover shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <h3 className="font-semibold text-sm line-clamp-2 text-gray-900">
                          {selectedPin.title}
                        </h3>
                        <p className="text-sm font-bold text-orange-600 mt-0.5">
                          {formatCents(selectedPin.price_cents)}
                        </p>
                        {selectedPin.sellerLabel && (
                          <p className="text-xs text-gray-500 mt-0.5">
                            by {selectedPin.sellerLabel}
                          </p>
                        )}
                        {selectedPin.storeName && (
                          <p className="text-xs text-gray-500">
                            {selectedPin.storeName}
                          </p>
                        )}
                      </div>
                    </div>

                    {selectedPin.storeLocationLabel && (
                      <p className="text-xs text-gray-400 mt-2 flex items-center gap-1">
                        <span>📍</span>
                        {selectedPin.storeLocationLabel}
                      </p>
                    )}

                    <div className="flex gap-2 mt-3">
                      <a
                        href={`/marketplace/listing/${selectedPin.id}`}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-md bg-orange-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-orange-700 transition-colors"
                      >
                        <ShoppingBag className="h-3 w-3" />
                        View Listing
                      </a>
                      <button
                        onClick={() => handleGetDirections(selectedPin)}
                        className="inline-flex items-center justify-center gap-1 rounded-md border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer"
                      >
                        <Navigation className="h-3 w-3" />
                        Directions
                      </button>
                    </div>
                  </div>
                </InfoWindow>
              )}
            </Map>
          )}
        </div>

        {/* Listing count badge */}
        <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-10">
          <div className="bg-card rounded-full shadow-lg border border-border px-4 py-2 flex items-center gap-2">
            <MapPin className="h-4 w-4 text-primary" />
            <span className="text-sm font-medium">
              {pins.length} listing{pins.length !== 1 ? "s" : ""} on map
            </span>
          </div>
        </div>
      </div>
    </APIProvider>
  );
}
