export const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
export const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

const googleMapsPlatformKey =
  process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY ??
  process.env.EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY ??
  '';

/** Prefer a dedicated key with Directions API enabled; falls back to Android Maps key. */
export const googleDirectionsApiKey =
  process.env.EXPO_PUBLIC_GOOGLE_DIRECTIONS_API_KEY ?? googleMapsPlatformKey;

/**
 * Same key as Maps (`EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY`). Enable Places API on that credential for autocomplete.
 */
export const googlePlacesApiKey = googleMapsPlatformKey;

/** Base URL of the Stripe Connect backend (Express server). */
export const stripeApiUrl = process.env.EXPO_PUBLIC_STRIPE_API_URL ?? '';

export const isStripeConfigured = Boolean(stripeApiUrl);
