"use client";

import {
  useState,
  useRef,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import { useMapsLibrary } from "@vis.gl/react-google-maps";
import { Input } from "@/components/ui/input";
import { googleMapsKey } from "@/lib/maps";
import type { PlaceResult } from "@/lib/places";
import { MapPin } from "lucide-react";

type Prediction = {
  placeId: string;
  mainText: string;
  secondaryText: string;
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
  const sessionTokenRef = useRef<
    google.maps.places.AutocompleteSessionToken | null
  >(null);

  const autocompleteService = useMemo(
    () => (placesLib ? new placesLib.AutocompleteService() : null),
    [placesLib]
  );

  const placesService = useMemo(() => {
    if (!placesLib || typeof document === "undefined") return null;
    return new placesLib.PlacesService(document.createElement("div"));
  }, [placesLib]);

  // Create a fresh session token whenever the library is ready
  useEffect(() => {
    if (placesLib && !sessionTokenRef.current) {
      sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
    }
  }, [placesLib]);

  // Close dropdown on outside click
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

  const fetchPredictions = useCallback(
    (input: string) => {
      if (!autocompleteService || input.trim().length < 2) {
        setPredictions([]);
        return;
      }
      setLoading(true);
      autocompleteService.getPlacePredictions(
        {
          input: input.trim(),
          sessionToken: sessionTokenRef.current ?? undefined,
          componentRestrictions: country ? { country } : undefined,
        },
        (results, status) => {
          setLoading(false);
          if (
            status !== google.maps.places.PlacesServiceStatus.OK ||
            !results
          ) {
            setPredictions([]);
            setOpen(false);
            return;
          }
          const mapped = results.map((r) => ({
            placeId: r.place_id,
            mainText: r.structured_formatting?.main_text ?? r.description,
            secondaryText: r.structured_formatting?.secondary_text ?? "",
          }));
          setPredictions(mapped);
          setOpen(mapped.length > 0);
        }
      );
    },
    [autocompleteService, country]
  );

  function handleInputChange(text: string) {
    onChange(text);
    onPlaceSelected(null);

    if (skipFetchRef.current) {
      skipFetchRef.current = false;
      return;
    }

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => fetchPredictions(text), 350);
  }

  function handleSelect(prediction: Prediction) {
    if (!placesService) return;
    setOpen(false);
    setPredictions([]);
    skipFetchRef.current = true;

    placesService.getDetails(
      {
        placeId: prediction.placeId,
        sessionToken: sessionTokenRef.current ?? undefined,
        fields: ["geometry.location", "formatted_address"],
      },
      (result, status) => {
        if (
          status !== google.maps.places.PlacesServiceStatus.OK ||
          !result?.geometry?.location
        ) {
          onChange(prediction.mainText);
          onPlaceSelected(null);
          return;
        }
        const loc = result.geometry.location;
        const formatted = result.formatted_address ?? prediction.mainText;
        onChange(formatted);
        onPlaceSelected({
          formattedAddress: formatted,
          lat: loc.lat(),
          lng: loc.lng(),
          placeId: prediction.placeId,
        });
        // Rotate session token after a selection (billing grouping)
        if (placesLib) {
          sessionTokenRef.current =
            new placesLib.AutocompleteSessionToken();
        }
      }
    );
  }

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
        onFocus={() => predictions.length > 0 && setOpen(true)}
        placeholder={placeholder}
        autoComplete="off"
      />

      {open && predictions.length > 0 && (
        <div className="absolute z-50 mt-1 w-full rounded-lg border border-border bg-popover shadow-lg overflow-hidden">
          {predictions.map((p) => (
            <button
              key={p.placeId}
              type="button"
              className="flex w-full items-start gap-2.5 px-3 py-2.5 text-left hover:bg-accent transition-colors cursor-pointer"
              onClick={() => handleSelect(p)}
            >
              <MapPin className="h-4 w-4 text-muted shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">
                  {p.mainText}
                </p>
                {p.secondaryText && (
                  <p className="text-xs text-muted truncate">
                    {p.secondaryText}
                  </p>
                )}
              </div>
            </button>
          ))}
          {loading && (
            <div className="px-3 py-2 text-xs text-muted">
              Searching...
            </div>
          )}
        </div>
      )}
    </div>
  );
}
