import { Ionicons } from '@expo/vector-icons';
import { Box, HStack, Pressable, ScrollView, Spinner, Text, VStack } from '@gluestack-ui/themed';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import type { ImageRef } from 'expo-image';
import * as Location from 'expo-location';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { InteractionManager, Keyboard, Platform, Pressable as RNPressable, Text as RNText, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ListingMapPinImageLoader } from '@/components/ListingMapPinImageLoader';
import { StoreMapDetailSheet } from '@/components/StoreMapDetailSheet';
import { MutedText, PrimaryButton, Screen, SectionLabel } from '@/components/ui';
import { AppTextInput } from '@/components/ui/Fields';
import { ui } from '@/components/ui/theme';
import { screenEdgesForIosHeaderlessTabRoot, TAB_BAR_SCROLL_END_PADDING } from '@/constants/Navigation';
import { fetchStoreMapPins } from '@/lib/api';
import { fetchDrivingRoute, type LatLng } from '@/lib/drivingRoute';
import { googleDirectionsApiKey, googlePlacesApiKey, isSupabaseConfigured } from '@/lib/env';
import {
    fetchPlaceLatLng,
    fetchPlacePredictions,
    newPlacesSessionToken,
    type PlacePrediction,
} from '@/lib/placesAutocomplete';
import type { StoreMapPin } from '@/lib/types';

/** Default map center (Singapore) when no pins yet. */
const DEFAULT_COORDS = { latitude: 1.3521, longitude: 103.8198 };
const MAP_ZOOM = 14;

type ExpoMapsModule = typeof import('expo-maps');
type AppleMapsViewRef = import('expo-maps').AppleMaps.MapView;
type GoogleMapsViewRef = import('expo-maps').GoogleMaps.MapView;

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
  const router = useRouter();
  const mapRef = useRef<AppleMapsViewRef | null>(null);
  const googleMapRef = useRef<GoogleMapsViewRef | null>(null);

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

  const [storePins, setStorePins] = useState<StoreMapPin[]>([]);
  const [storeIconRefs, setStoreIconRefs] = useState<Record<string, ImageRef | null>>({});
  const [selectedPin, setSelectedPin] = useState<StoreMapPin | null>(null);

  /** Tapping a store marker opens the form-sheet preview for that store. */
  const onStoreMarkerPress = useCallback((markerId: string | undefined) => {
    if (!markerId?.startsWith('store-')) return;
    const storeId = markerId.slice('store-'.length);
    const pin = storePins.find((p) => p.id === storeId);
    if (pin) setSelectedPin(pin);
  }, [storePins]);

  /** MapKit / Google Maps don't re-fire the selection event for the same id;
   *  clear after dismissing the sheet so a second tap on the same pin works. */
  const clearNativeMapPinSelection = useCallback(() => {
    if (Platform.OS === 'ios') {
      mapRef.current?.selectAnnotation?.(undefined, { moveCamera: false });
      return;
    }
    void googleMapRef.current?.selectMarker?.(undefined, { moveCamera: false });
  }, []);

  const dismissStoreSheet = useCallback(() => {
    setSelectedPin(null);
    InteractionManager.runAfterInteractions(() => {
      clearNativeMapPinSelection();
      setTimeout(clearNativeMapPinSelection, 280);
    });
  }, [clearNativeMapPinSelection]);

  const handleOpenStore = useCallback(
    (storeId: string) => {
      router.push({ pathname: '/store/[id]', params: { id: storeId } });
    },
    [router],
  );

  const handleOpenListing = useCallback(
    (listingId: string) => {
      dismissStoreSheet();
      router.push({ pathname: '/listing/[id]', params: { id: listingId } });
    },
    [router, dismissStoreSheet],
  );

  const onStorePinImageRef = useCallback((storeId: string, ref: ImageRef | null) => {
    setStoreIconRefs((prev) => {
      if (ref == null) {
        if (!(storeId in prev)) return prev;
        const { [storeId]: _, ...rest } = prev;
        return rest;
      }
      if (prev[storeId] === ref) return prev;
      return { ...prev, [storeId]: ref };
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === 'web' || !isSupabaseConfigured) {
        setStorePins([]);
        return;
      }
      let cancelled = false;
      void fetchStoreMapPins()
        .then((pins) => {
          if (!cancelled) setStorePins(pins);
        })
        .catch(() => {
          if (!cancelled) setStorePins([]);
        });
      return () => {
        cancelled = true;
      };
    }, [])
  );

  useEffect(() => {
    if (navError) setNavExpanded(true);
  }, [navError]);

  const storeCoords = useMemo(
    () => storePins.map((p) => ({ latitude: p.latitude, longitude: p.longitude }) satisfies LatLng),
    [storePins]
  );

  const cameraPosition = useMemo(() => {
    if (routePoints && routePoints.length > 0) {
      return cameraForRoute(routePoints, destination ?? origin ?? DEFAULT_COORDS);
    }
    if (storeCoords.length > 0) {
      return cameraForRoute(storeCoords, storeCoords[0] ?? DEFAULT_COORDS);
    }
    const coords = destination ?? origin ?? DEFAULT_COORDS;
    return {
      coordinates: coords,
      zoom: destination || origin ? MAP_ZOOM : 11,
    };
  }, [destination, origin, routePoints, storeCoords]);

  const storeAnnotationsIos = useMemo(() => {
    if (Platform.OS !== 'ios') return [];
    return storePins
      .filter((p) => storeIconRefs[p.id] != null)
      .map((p) => ({
        id: `store-${p.id}`,
        coordinates: { latitude: p.latitude, longitude: p.longitude },
        title: p.name,
        icon: storeIconRefs[p.id]!,
      }));
  }, [storePins, storeIconRefs]);

  const storeMarkersAndroid = useMemo(() => {
    if (Platform.OS !== 'android') return [];
    return storePins
      .filter((p) => storeIconRefs[p.id] != null)
      .map((p) => ({
        id: `store-${p.id}`,
        coordinates: { latitude: p.latitude, longitude: p.longitude },
        title: p.name,
        snippet: p.location ?? undefined,
        icon: storeIconRefs[p.id]!,
        anchor: { x: 0.5, y: 1 },
      }));
  }, [storePins, storeIconRefs]);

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
    if (Platform.OS !== 'ios' || !expoMaps) return;
    const ref = mapRef.current as { setCameraPosition?: (c: { coordinates: LatLng; zoom: number }) => void } | null;
    if (routePoints && routePoints.length > 0) {
      const { coordinates, zoom } = cameraForRoute(routePoints, destination ?? DEFAULT_COORDS);
      ref?.setCameraPosition?.({ coordinates, zoom });
      return;
    }
    if (storeCoords.length > 0) {
      const { coordinates, zoom } = cameraForRoute(storeCoords, storeCoords[0]);
      ref?.setCameraPosition?.({ coordinates, zoom });
    }
  }, [routePoints, destination, storeCoords, expoMaps]);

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

  const handleGetDirections = useCallback(
    (coords: { latitude: number; longitude: number }) => {
      const pin = selectedPin;
      dismissStoreSheet();
      setDestinationQuery(pin?.location ?? pin?.name ?? 'Store');
      setNavExpanded(false);
      void runRouteToDestination(coords);
    },
    [selectedPin, dismissStoreSheet, runRouteToDestination],
  );

  const cancelNavigation = useCallback(() => {
    setRoutePoints(null);
    setDestination(null);
    setDestinationQuery('');
    setNavError(null);
    setNavExpanded(true);
  }, []);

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
    <VStack space="md" width="100%">
      {storePins.length > 0 && Platform.OS !== 'web' ? (
        <MutedText fontSize="$xs" lineHeight="$sm">
          {storePins.length} store{storePins.length === 1 ? '' : 's'} on the map. Tap a marker to open the store.
        </MutedText>
      ) : null}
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
      <PrimaryButton
        loading={navigating}
        onPress={() => void handleNavigate()}
        borderRadius={12}
        size="md"
        minHeight={52}
        py="$3.5"
        px="$6"
        w="$full">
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
          {isSupabaseConfigured ? (
            <MutedText fontSize="$xs" mb="$3" lineHeight="$sm">
              In the native app, listings with a seller store pin appear on the map with dish photos.
            </MutedText>
          ) : null}
          {navigationCard}
        </ScrollView>
      </Screen>
    );
  }

  if (!expoMaps) {
    return (
      <Screen variant="market" safeAreaEdges={[]} flex={1}>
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
        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.navCardScrollContent}>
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

  const navMarkers = [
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
    <Screen variant="market" safeAreaEdges={[]} flex={1}>
      <View style={styles.mapFill}>
        {storePins.map((p) => (
          <ListingMapPinImageLoader
            key={p.id}
            listingId={p.id}
            imageUrl={p.image_url}
            onImageRef={onStorePinImageRef}
          />
        ))}
        {Platform.OS === 'ios' ? (
          <AppleMaps.View
            ref={mapRef}
            style={styles.fill}
            colorScheme={AppleMaps.MapColorScheme.LIGHT}
            cameraPosition={cameraPosition}
            markers={navMarkers}
            annotations={storeAnnotationsIos}
            polylines={polylinesIos}
            properties={{
              isMyLocationEnabled: permission === Location.PermissionStatus.GRANTED,
            }}
            uiSettings={{
              compassEnabled: true,
              myLocationButtonEnabled: true,
              scaleBarEnabled: true,
            }}
            onAnnotationClick={(e) => onStoreMarkerPress(e.id)}
          />
        ) : (
          <GoogleMaps.View
            ref={googleMapRef}
            style={styles.fill}
            cameraPosition={cameraPosition}
            colorScheme={GoogleMaps.MapColorScheme.LIGHT}
            markers={[...navMarkers, ...storeMarkersAndroid]}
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
            onMarkerClick={(e) => onStoreMarkerPress(e.id)}
          />
        )}

        {useMapNavLiquidGlass ? (
          <GlassView
            glassEffectStyle="regular"
            isInteractive
            colorScheme="light"
            tintColor="#ffffff"
            style={[styles.navCardGlass, { top: insets.top + 8 }]}>
            <Box px="$3" pt="$3" pb="$4" bg="transparent">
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
            pt="$3"
            pb="$4"
            borderRadius="$xl"
            borderWidth={1}
            borderColor={ui.border}>
            {mapNavCardContent}
          </Box>
        )}

        {routePoints && routePoints.length > 0 ? (
          <RNPressable
            style={({ pressed }) => [
              styles.cancelNavBtn,
              { bottom: TAB_BAR_SCROLL_END_PADDING + insets.bottom },
              pressed && styles.cancelNavBtnPressed,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Cancel navigation"
            onPress={cancelNavigation}>
            <Ionicons name="close-circle" size={20} color="#FFFFFF" />
            <RNText style={styles.cancelNavBtnText}>Cancel</RNText>
          </RNPressable>
        ) : null}
      </View>
      <StoreMapDetailSheet
        pin={selectedPin}
        onClose={dismissStoreSheet}
        onOpenStore={handleOpenStore}
        onOpenListing={handleOpenListing}
        onGetDirections={handleGetDirections}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  /** Full-bleed under status bar + tab bar; overlays use insets. */
  mapFill: {
    ...StyleSheet.absoluteFillObject,
  },
  navCardGlass: {
    position: 'absolute',
    left: 12,
    right: 12,
    maxHeight: '55%',
    borderRadius: 16,
    overflow: 'hidden',
  },
  /** Space below last control so pill CTA isn’t clipped by card + overflow:hidden */
  navCardScrollContent: {
    paddingBottom: 20,
    flexGrow: 1,
  },
  cancelNavBtn: {
    position: 'absolute',
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    paddingVertical: 10,
    paddingHorizontal: 18,
    borderRadius: 24,
  },
  cancelNavBtnPressed: {
    opacity: 0.8,
  },
  cancelNavBtnText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
