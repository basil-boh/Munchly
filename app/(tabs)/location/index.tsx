import * as Location from 'expo-location';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { Box, HStack, Pressable, ScrollView, Spinner, Text, VStack } from '@gluestack-ui/themed';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Keyboard, Platform, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppTextInput } from '@/components/ui/Fields';
import { PrimaryButton, Screen, MutedText, SectionLabel } from '@/components/ui';
import { screenEdgesForIosHeaderlessTabRoot } from '@/constants/Navigation';
import { ui } from '@/components/ui/theme';
import { fetchDrivingRoute, type LatLng } from '@/lib/drivingRoute';
import { googleDirectionsApiKey, googlePlacesApiKey } from '@/lib/env';
import {
  fetchPlaceLatLng,
  fetchPlacePredictions,
  newPlacesSessionToken,
  type PlacePrediction,
} from '@/lib/placesAutocomplete';

/** Default map center (Singapore) when no pins yet. */
const DEFAULT_COORDS = { latitude: 1.3521, longitude: 103.8198 };
const MAP_ZOOM = 14;

type ExpoMapsModule = typeof import('expo-maps');
type AppleMapsViewRef = import('expo-maps').AppleMaps.MapView;

function cameraForRoute(points: LatLng[], fallback: LatLng): { coordinates: LatLng; zoom: number } {
  if (points.length === 0) return { coordinates: fallback, zoom: MAP_ZOOM };
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLng = Infinity;
  let maxLng = -Infinity;
  for (const p of points) {
    minLat = Math.min(minLat, p.latitude);
    maxLat = Math.max(maxLat, p.latitude);
    minLng = Math.min(minLng, p.longitude);
    maxLng = Math.max(maxLng, p.longitude);
  }
  const center = { latitude: (minLat + maxLat) / 2, longitude: (minLng + maxLng) / 2 };
  const span = Math.max(maxLat - minLat, maxLng - minLng);
  let zoom = 14;
  if (span > 0.4) zoom = 10;
  else if (span > 0.2) zoom = 11;
  else if (span > 0.1) zoom = 12;
  else if (span > 0.05) zoom = 13;
  return { coordinates: center, zoom };
}

export default function LocationTabScreen() {
  const insets = useSafeAreaInsets();
  const mapRef = useRef<AppleMapsViewRef | null>(null);

  const [expoMaps, setExpoMaps] = useState<ExpoMapsModule | null>(null);
  const [mapsLoadFailed, setMapsLoadFailed] = useState(false);
  const [navExpanded, setNavExpanded] = useState(true);

  const [permission, setPermission] = useState<Location.PermissionStatus | null>(null);
  const [origin, setOrigin] = useState<LatLng | null>(null);
  const [locError, setLocError] = useState<string | null>(null);

  const [destinationQuery, setDestinationQuery] = useState('');
  const [destination, setDestination] = useState<LatLng | null>(null);
  const [routePoints, setRoutePoints] = useState<LatLng[] | null>(null);
  const [navError, setNavError] = useState<string | null>(null);
  const [navigating, setNavigating] = useState(false);

  const [predictions, setPredictions] = useState<PlacePrediction[]>([]);
  const [predictionsLoading, setPredictionsLoading] = useState(false);
  const sessionTokenRef = useRef(newPlacesSessionToken());

  useEffect(() => {
    if (navError) setNavExpanded(true);
  }, [navError]);

  const cameraPosition = useMemo(() => {
    if (routePoints && routePoints.length > 0) {
      return cameraForRoute(routePoints, destination ?? origin ?? DEFAULT_COORDS);
    }
    const coords = destination ?? origin ?? DEFAULT_COORDS;
    return {
      coordinates: coords,
      zoom: destination || origin ? MAP_ZOOM : 11,
    };
  }, [destination, origin, routePoints]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let cancelled = false;
    void import('expo-maps')
      .then((mod) => {
        if (!cancelled) setExpoMaps(mod);
      })
      .catch(() => {
        if (!cancelled) setMapsLoadFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      setLocError(null);
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (cancelled) return;
        setPermission(status);
        if (status !== Location.PermissionStatus.GRANTED) return;

        const pos = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (cancelled) return;
        setOrigin({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        });
      } catch (e) {
        if (!cancelled) setLocError(e instanceof Error ? e.message : 'Location error');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!googlePlacesApiKey) {
      setPredictions([]);
      return;
    }
    const q = destinationQuery.trim();
    if (q.length < 2) {
      setPredictions([]);
      return;
    }
    const handle = setTimeout(() => {
      void (async () => {
        setPredictionsLoading(true);
        try {
          const preds = await fetchPlacePredictions(q, googlePlacesApiKey, sessionTokenRef.current, {
            origin: origin ?? undefined,
            country: 'sg',
          });
          setPredictions(preds);
        } catch {
          setPredictions([]);
        } finally {
          setPredictionsLoading(false);
        }
      })();
    }, 350);
    return () => clearTimeout(handle);
  }, [destinationQuery, googlePlacesApiKey, origin]);

  useEffect(() => {
    if (Platform.OS !== 'ios' || !expoMaps || !routePoints?.length) return;
    const ref = mapRef.current as { setCameraPosition?: (c: { coordinates: LatLng; zoom: number }) => void } | null;
    const { coordinates, zoom } = cameraForRoute(routePoints, destination ?? DEFAULT_COORDS);
    ref?.setCameraPosition?.({ coordinates, zoom });
  }, [routePoints, destination, expoMaps]);

  const runRouteToDestination = useCallback(
    async (dest: LatLng) => {
      setNavError(null);
      setNavigating(true);
      setRoutePoints(null);
      try {
        let perm = permission;
        if (perm !== Location.PermissionStatus.GRANTED) {
          const { status } = await Location.requestForegroundPermissionsAsync();
          perm = status;
          setPermission(status);
        }

        let start = origin;
        if (perm === Location.PermissionStatus.GRANTED && !start) {
          const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          start = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
          setOrigin(start);
        }

        if (!start) {
          setNavError('Allow location access to draw a driving route from where you are.');
          return;
        }

        setDestination(dest);
        const points = await fetchDrivingRoute(start, dest, googleDirectionsApiKey || undefined);
        setRoutePoints(points);
      } catch (e) {
        setNavError(e instanceof Error ? e.message : 'Could not load route.');
      } finally {
        setNavigating(false);
      }
    },
    [origin, permission]
  );

  const handleSelectPrediction = useCallback(
    async (pred: PlacePrediction) => {
      Keyboard.dismiss();
      if (!googlePlacesApiKey) return;
      setPredictions([]);
      setDestinationQuery(pred.description);
      setNavError(null);
      setRoutePoints(null);
      setNavExpanded(false);
      const token = sessionTokenRef.current;
      sessionTokenRef.current = newPlacesSessionToken();
      try {
        const { latLng } = await fetchPlaceLatLng(pred.placeId, googlePlacesApiKey, token);
        await runRouteToDestination(latLng);
      } catch (e) {
        setNavError(e instanceof Error ? e.message : 'Could not load place.');
      }
    },
    [googlePlacesApiKey, runRouteToDestination]
  );

  async function handleNavigate() {
    setPredictions([]);
    const q = destinationQuery.trim();
    if (!q) {
      setNavError('Enter a place or address.');
      return;
    }

    setNavExpanded(false);
    try {
      const results = await Location.geocodeAsync(q);
      if (!results?.length) {
        setNavError('Could not find that place. Try a different search.');
        return;
      }
      const first = results[0];
      await runRouteToDestination({
        latitude: first.latitude,
        longitude: first.longitude,
      });
    } catch (e) {
      setNavError(e instanceof Error ? e.message : 'Could not load route.');
    }
  }

  const navigationCard = (
    <VStack space="md" px="$1">
      <SectionLabel>Navigate</SectionLabel>
      <AppTextInput
        label="Where to?"
        placeholder="e.g. Tampines Mall, Singapore"
        value={destinationQuery}
        onChangeText={(t) => {
          setDestinationQuery(t);
          setNavError(null);
          setRoutePoints(null);
          setDestination(null);
          if (t.trim().length === 0) {
            sessionTokenRef.current = newPlacesSessionToken();
          }
        }}
        onSubmitEditing={() => void handleNavigate()}
        returnKeyType="go"
        hasError={!!navError}
      />
      {predictionsLoading ? (
        <Box py="$2" alignItems="center">
          <Spinner size="small" color={ui.accent} />
        </Box>
      ) : null}
      {predictions.length > 0 && googlePlacesApiKey ? (
        <Box
          borderWidth={1}
          borderColor={ui.border}
          borderRadius="$md"
          bg={ui.screenBg}
          overflow="hidden">
          {predictions.map((p, i) => (
            <Pressable
              key={p.placeId}
              onPress={() => void handleSelectPrediction(p)}
              py="$2.5"
              px="$3"
              borderBottomWidth={i < predictions.length - 1 ? 1 : 0}
              borderBottomColor={ui.border}
              accessibilityRole="button"
              accessibilityLabel={`${p.mainText}, ${p.secondaryText}`}>
              <Text fontWeight="$semibold" fontSize="$sm" color={ui.text} numberOfLines={2}>
                {p.mainText}
              </Text>
              {p.secondaryText ? (
                <MutedText fontSize="$xs" mt="$0.5" numberOfLines={2}>
                  {p.secondaryText}
                </MutedText>
              ) : null}
            </Pressable>
          ))}
        </Box>
      ) : null}
      {navError ? (
        <MutedText fontSize="$sm" color={ui.danger}>
          {navError}
        </MutedText>
      ) : null}
      <PrimaryButton loading={navigating} onPress={() => void handleNavigate()}>
        Show route
      </PrimaryButton>
      {permission !== Location.PermissionStatus.GRANTED && permission !== null ? (
        <MutedText fontSize="$xs">Allow location so the route can start from your position.</MutedText>
      ) : null}
      {locError ? (
        <MutedText fontSize="$xs" color={ui.danger}>
          {locError}
        </MutedText>
      ) : null}
    </VStack>
  );

  const fallbackCopy =
    Platform.OS === 'web'
      ? 'On a phone, use the native app for the in-app map and route line.'
      : mapsLoadFailed
        ? 'In-app map needs a development build (expo-maps). You can still plan a route below once a build is installed.'
        : null;

  if (Platform.OS === 'web' || mapsLoadFailed) {
    return (
      <Screen safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()}>
        <ScrollView
          flex={1}
          px="$4"
          pt="$4"
          pb="$8"
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled">
          <Text fontSize="$2xl" fontWeight="$extrabold" color={ui.text} mb="$2">
            Location
          </Text>
          {fallbackCopy ? (
            <MutedText fontSize="$sm" mb="$4" lineHeight="$md">
              {fallbackCopy}
            </MutedText>
          ) : null}
          {navigationCard}
        </ScrollView>
      </Screen>
    );
  }

  if (!expoMaps) {
    return (
      <Screen variant="market" safeAreaEdges={['bottom']} flex={1}>
        <Box flex={1} alignItems="center" justifyContent="center">
          <Spinner size="large" color={ui.accent} />
          <MutedText mt="$3" fontSize="$sm">
            Loading map…
          </MutedText>
        </Box>
      </Screen>
    );
  }

  const { AppleMaps, GoogleMaps } = expoMaps;

  const useMapNavLiquidGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable();

  const mapNavCardContent = (
    <>
      {navExpanded ? (
        <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {navigationCard}
        </ScrollView>
      ) : (
        <HStack justifyContent="space-between" alignItems="center">
          <VStack flex={1} mr="$3">
            <Text fontSize="$sm" color={ui.text} fontWeight="$semibold" numberOfLines={1}>
              {destinationQuery || 'Destination'}
            </Text>
            {navigating ? (
              <MutedText fontSize="$xs">Calculating route…</MutedText>
            ) : (
              <MutedText fontSize="$xs">Showing route</MutedText>
            )}
          </VStack>
          <Pressable
            onPress={() => setNavExpanded(true)}
            py="$1"
            px="$3"
            bg={ui.accentMuted}
            borderRadius="$sm">
            <Text color={ui.accent} fontSize="$sm" fontWeight="$bold">
              Edit
            </Text>
          </Pressable>
        </HStack>
      )}
    </>
  );

  const markers = [
    ...(origin
      ? [
          {
            id: 'origin',
            coordinates: origin,
            title: 'From here',
          },
        ]
      : []),
    ...(destination
      ? [
          {
            id: 'destination',
            coordinates: destination,
            title: 'Destination',
          },
        ]
      : []),
  ];

  const polylinesIos =
    routePoints && routePoints.length > 0
      ? [
          {
            id: 'route',
            coordinates: routePoints,
            color: ui.accent,
            width: 6,
            contourStyle: AppleMaps.ContourStyle.GEODESIC,
          },
        ]
      : [];

  const polylinesAndroid =
    routePoints && routePoints.length > 0
      ? [
          {
            id: 'route',
            coordinates: routePoints,
            color: ui.accent,
            width: 6,
            geodesic: true,
          },
        ]
      : [];

  return (
    <Screen variant="market" safeAreaEdges={['bottom']} flex={1}>
      <View style={styles.fill}>
        {Platform.OS === 'ios' ? (
          <AppleMaps.View
            ref={mapRef}
            style={styles.fill}
            colorScheme={AppleMaps.MapColorScheme.LIGHT}
            cameraPosition={cameraPosition}
            markers={markers}
            polylines={polylinesIos}
            properties={{
              isMyLocationEnabled: permission === Location.PermissionStatus.GRANTED,
            }}
            uiSettings={{
              compassEnabled: true,
              myLocationButtonEnabled: true,
              scaleBarEnabled: true,
            }}
          />
        ) : (
          <GoogleMaps.View
            style={styles.fill}
            cameraPosition={cameraPosition}
            colorScheme={GoogleMaps.MapColorScheme.LIGHT}
            markers={markers}
            polylines={polylinesAndroid}
            properties={{
              isMyLocationEnabled: permission === Location.PermissionStatus.GRANTED,
            }}
            uiSettings={{
              compassEnabled: true,
              myLocationButtonEnabled: true,
            }}
            userLocation={
              origin
                ? {
                    coordinates: origin,
                    followUserLocation: false,
                  }
                : undefined
            }
          />
        )}

        {useMapNavLiquidGlass ? (
          <GlassView
            glassEffectStyle="regular"
            isInteractive
            colorScheme="light"
            tintColor="#ffffff"
            style={[styles.navCardGlass, { top: insets.top + 8 }]}>
            <Box px="$3" py="$3" bg="transparent">
              {mapNavCardContent}
            </Box>
          </GlassView>
        ) : (
          <Box
            position="absolute"
            left={12}
            right={12}
            top={insets.top + 8}
            maxHeight="55%"
            bg={ui.screenBg}
            opacity={0.97}
            px="$3"
            py="$3"
            borderRadius="$xl"
            borderWidth={1}
            borderColor={ui.border}>
            {mapNavCardContent}
          </Box>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  navCardGlass: {
    position: 'absolute',
    left: 12,
    right: 12,
    maxHeight: '55%',
    borderRadius: 16,
    overflow: 'hidden',
  },
});
