"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useMapsLibrary } from "@vis.gl/react-google-maps";
import { Input } from "@/components/ui/input";
import { googleMapsKey } from "@/lib/maps";
import type { PlaceResult } from "@/lib/places";
import { MapPin } from "lucide-react";

type Prediction = {
  placeId: string;
  mainText: string;
  secondaryText: string;
  text: string;
  placePrediction: google.maps.places.PlacePrediction;
};

type PlacesAutocompleteProps = {
  value: string;
  onChange: (value: string) => void;
  onPlaceSelected: (place: PlaceResult | null) => void;
  placeholder?: string;
  country?: string;
  id?: string;
};

export function PlacesAutocomplete({
  value,
  onChange,
  onPlaceSelected,
  placeholder = "Search for a place...",
  country = "sg",
  id,
}: PlacesAutocompleteProps) {
  const placesLib = useMapsLibrary("places");
  const [predictions, setPredictions] = useState<Prediction[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const skipFetchRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const requestIdRef = useRef(0);
  const sessionTokenRef = useRef<
    google.maps.places.AutocompleteSessionToken | null
  >(null);

  useEffect(() => {
    if (placesLib && !sessionTokenRef.current) {
      sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
    }
  }, [placesLib]);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  const fetchPredictions = useCallback(
    async (input: string) => {
      const query = input.trim();
      const requestId = ++requestIdRef.current;

      if (!placesLib || query.length < 2) {
        setLoading(false);
        setPredictions([]);
        setOpen(false);
        return;
      }

      setLoading(true);

      try {
        const { suggestions } =
          await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: query,
            includedRegionCodes: country ? [country.toUpperCase()] : undefined,
            region: country || undefined,
            sessionToken: sessionTokenRef.current ?? undefined,
          });

        if (requestId !== requestIdRef.current) return;

        const mapped = suggestions
          .map((suggestion) => {
            const placePrediction = suggestion.placePrediction;
            if (!placePrediction) return null;

            return {
              placeId: placePrediction.placeId,
              mainText:
                placePrediction.mainText?.text ?? placePrediction.text.text,
              secondaryText: placePrediction.secondaryText?.text ?? "",
              text: placePrediction.text.text,
              placePrediction,
            };
          })
          .filter((item): item is Prediction => item != null);

        setPredictions(mapped);
        setOpen(mapped.length > 0);
      } catch {
        if (requestId !== requestIdRef.current) return;
        setPredictions([]);
        setOpen(false);
      } finally {
        if (requestId === requestIdRef.current) {
          setLoading(false);
        }
      }
    },
    [placesLib, country]
  );

  const handleInputChange = useCallback(
    (text: string) => {
      onChange(text);
      onPlaceSelected(null);

      if (skipFetchRef.current) {
        skipFetchRef.current = false;
        return;
      }

      if (debounceRef.current) clearTimeout(debounceRef.current);

      if (text.trim().length < 2) {
        requestIdRef.current += 1;
        setLoading(false);
        setPredictions([]);
        setOpen(false);
        return;
      }

      debounceRef.current = setTimeout(() => {
        void fetchPredictions(text);
      }, 350);
    },
    [fetchPredictions, onChange, onPlaceSelected]
  );

  const handleSelect = useCallback(
    async (prediction: Prediction) => {
      if (!placesLib) return;

      setOpen(false);
      setPredictions([]);
      setLoading(true);
      skipFetchRef.current = true;

      try {
        const place = prediction.placePrediction.toPlace();
        await place.fetchFields({
          fields: ["formattedAddress", "location"],
        });

        const loc = place.location;
        if (!loc) {
          throw new Error("Missing place coordinates");
        }

        const formatted = place.formattedAddress ?? prediction.text;
        onChange(formatted);
        onPlaceSelected({
          formattedAddress: formatted,
          lat: loc.lat(),
          lng: loc.lng(),
          placeId: prediction.placeId,
        });

        sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
      } catch {
        onChange(prediction.text);
        onPlaceSelected(null);
      } finally {
        setLoading(false);
      }
    },
    [onChange, onPlaceSelected, placesLib]
  );

  if (!googleMapsKey) {
    return (
      <Input
        id={id}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          onPlaceSelected(null);
        }}
        placeholder={placeholder}
      />
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <Input
        id={id}
        value={value}
        onChange={(e) => handleInputChange(e.target.value)}
        onFocus={() => (predictions.length > 0 || loading) && setOpen(true)}
        placeholder={placeholder}
        autoComplete="off"
      />

      {open && (predictions.length > 0 || loading) && (
        <div className="absolute z-50 mt-1 w-full overflow-hidden rounded-lg border border-border bg-popover shadow-lg">
          {predictions.map((p) => (
            <button
              key={p.placeId}
              type="button"
              className="flex w-full cursor-pointer items-start gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-accent"
              onClick={() => void handleSelect(p)}
            >
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{p.mainText}</p>
                {p.secondaryText && (
                  <p className="truncate text-xs text-muted">
                    {p.secondaryText}
                  </p>
                )}
              </div>
            </button>
          ))}
          {loading && (
            <div className="px-3 py-2 text-xs text-muted">Searching...</div>
          )}
        </div>
      )}
    </div>
  );
}
