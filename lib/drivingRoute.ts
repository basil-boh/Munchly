import polyline from '@mapbox/polyline';

export type LatLng = { latitude: number; longitude: number };

type GoogleDirectionsResponse = {
  status: string;
  routes?: { overview_polyline: { points: string } }[];
  error_message?: string;
};

/**
 * Driving route as coordinates along roads (Google Directions when a key is set, otherwise OSRM).
 */
export async function fetchDrivingRoute(
  origin: LatLng,
  destination: LatLng,
  googleApiKey: string | undefined
): Promise<LatLng[]> {
  const key = googleApiKey?.trim();
  if (key) {
    try {
      const pts = await fetchGoogleDrivingRoute(origin, destination, key);
      if (pts.length > 0) return pts;
    } catch {
      /* fall through to OSRM */
    }
  }
  return fetchOsrmDrivingRoute(origin, destination);
}

async function fetchGoogleDrivingRoute(origin: LatLng, destination: LatLng, apiKey: string): Promise<LatLng[]> {
  const params = new URLSearchParams({
    origin: `${origin.latitude},${origin.longitude}`,
    destination: `${destination.latitude},${destination.longitude}`,
    key: apiKey,
    mode: 'driving',
  });
  const res = await fetch(`https://maps.googleapis.com/maps/api/directions/json?${params}`);
  const data = (await res.json()) as GoogleDirectionsResponse;
  if (data.status !== 'OK' || !data.routes?.[0]?.overview_polyline?.points) {
    throw new Error(data.error_message || data.status || 'Directions failed');
  }
  const decoded = polyline.decode(data.routes[0].overview_polyline.points);
  return decoded.map(([latitude, longitude]) => ({ latitude, longitude }));
}

type OsrmResponse = {
  routes?: { geometry: { coordinates: [number, number][] } }[];
};

/** Public OSRM demo — fine for dev; use Google + your own key for production. */
async function fetchOsrmDrivingRoute(origin: LatLng, destination: LatLng): Promise<LatLng[]> {
  const path = `${origin.longitude},${origin.latitude};${destination.longitude},${destination.latitude}`;
  const url = `https://router.project-osrm.org/route/v1/driving/${path}?overview=full&geometries=geojson`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Route service unavailable');
  const data = (await res.json()) as OsrmResponse;
  const coords = data.routes?.[0]?.geometry?.coordinates;
  if (!coords?.length) throw new Error('No route found');
  return coords.map(([longitude, latitude]) => ({ latitude, longitude }));
}
