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
