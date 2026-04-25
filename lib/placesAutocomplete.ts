import type { LatLng } from '@/lib/drivingRoute';

export type PlacePrediction = {
  placeId: string;
  description: string;
  mainText: string;
  secondaryText: string;
};

/** Session token for Autocomplete + Details billing group (Google Places). */
export function newPlacesSessionToken(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * User-visible copy when Places REST returns an error. The app calls the **legacy** Places Web Service
 * from the device (`place/autocomplete/json`). That is not a browser: “website” key restrictions and
 * wrong API restrictions both return REQUEST_DENIED even when “Places API” is enabled on the project.
 */
export function userFacingPlacesError(err: unknown): string {
  const m = err instanceof Error ? err.message : String(err);
  if (/referrer|referer|HTTP referr|website not allowed/i.test(m)) {
    return 'This Google API key is restricted to websites. The app cannot send a web referrer. In Google Cloud → Credentials → your key → Application restrictions: choose iOS (bundle id) + Android (package + SHA-1), or None for testing—not “HTTP referrers”.';
  }
  if (/IP address|This IP/i.test(m)) {
    return 'This Google API key is restricted to server IP addresses. Use a different key for the app: Application restrictions = iOS + Android, or None for testing.';
  }
  if (/REQUEST_DENIED|not valid|API key|not enabled|The provided API key|API key not valid/i.test(m)) {
    return 'Google blocked address lookup for this key. In Credentials: (1) API restrictions must include “Places API” (legacy web service, not only “Places API (New)”). (2) Application restrictions must not be “HTTP referrers” for mobile—use iOS + Android, or None. (3) Confirm EXPO_PUBLIC_GOOGLE_MAPS_API_KEY in EAS is the key you edited.';
  }
  if (/OVER_QUERY|over_query|RESOURCE_EXHAUSTED|quota/i.test(m)) {
    return 'Too many address lookups. Try again in a moment.';
  }
  return 'Could not load address suggestions. Check your connection and try again.';
}

type AutocompleteResponse = {
  status: string;
  predictions?: {
    place_id: string;
    description: string;
    structured_formatting?: { main_text: string; secondary_text: string };
  }[];
  error_message?: string;
};

/**
 * Google Places Autocomplete (legacy JSON).
 * @see https://developers.google.com/maps/documentation/places/web-service/autocomplete
 */
export async function fetchPlacePredictions(
  input: string,
  apiKey: string,
  sessionToken: string,
  options?: { origin?: LatLng; country?: string }
): Promise<PlacePrediction[]> {
  const trimmed = input.trim();
  if (trimmed.length < 2) return [];

  const params = new URLSearchParams({
    input: trimmed,
    key: apiKey,
    sessiontoken: sessionToken,
  });
  if (options?.country) {
    params.set('components', `country:${options.country}`);
  }
  if (options?.origin) {
    params.set('location', `${options.origin.latitude},${options.origin.longitude}`);
    params.set('radius', '50000');
  }

  const res = await fetch(
    `https://maps.googleapis.com/maps/api/place/autocomplete/json?${params.toString()}`
  );
  const data = (await res.json()) as AutocompleteResponse;
  if (data.status !== 'OK' && data.status !== 'ZERO_RESULTS') {
    throw new Error(data.error_message || data.status);
  }
  return (data.predictions ?? []).map((p) => ({
    placeId: p.place_id,
    description: p.description,
    mainText: p.structured_formatting?.main_text ?? p.description,
    secondaryText: p.structured_formatting?.secondary_text ?? '',
  }));
}

type DetailsResponse = {
  status: string;
  result?: {
    geometry?: { location: { lat: number; lng: number } };
    formatted_address?: string;
  };
  error_message?: string;
};

/**
 * Resolve a place to coordinates (closes the autocomplete session when called after predictions).
 */
export async function fetchPlaceLatLng(
  placeId: string,
  apiKey: string,
  sessionToken: string
): Promise<{ latLng: LatLng; formattedAddress?: string }> {
  const params = new URLSearchParams({
    place_id: placeId,
    key: apiKey,
    sessiontoken: sessionToken,
    fields: 'geometry/location,formatted_address',
  });
  const res = await fetch(`https://maps.googleapis.com/maps/api/place/details/json?${params.toString()}`);
  const data = (await res.json()) as DetailsResponse;
  if (data.status !== 'OK' || !data.result?.geometry?.location) {
    throw new Error(data.error_message || data.status || 'Place details failed');
  }
  const loc = data.result.geometry.location;
  return {
    latLng: { latitude: loc.lat, longitude: loc.lng },
    formattedAddress: data.result.formatted_address,
  };
}
