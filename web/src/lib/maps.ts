export const googleMapsKey =
  process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY || "";

export const isGoogleMapsConfigured = !!googleMapsKey;

export const DEFAULT_CENTER = { lat: 1.3521, lng: 103.8198 }; // Singapore
export const DEFAULT_ZOOM = 12;
