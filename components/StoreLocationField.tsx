import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  fetchPlaceLatLng,
  fetchPlacePredictions,
  newPlacesSessionToken,
  type PlacePrediction,
  userFacingPlacesError,
} from '@/lib/placesAutocomplete';

export type StoreLocationResolved = {
  formattedAddress: string;
  lat: number;
  lng: number;
  placeId: string;
};

type Colors = {
  placeholder: string;
  headline: string;
  border: string;
  muted: string;
  inputBg: string;
};

type Props = {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  /** Set when user picks a suggestion; null when they type (invalidates prior place). */
  onPlaceResolved: (place: StoreLocationResolved | null) => void;
  placeholder?: string;
  apiKey: string;
  colors: Colors;
};

export function StoreLocationField({
  label,
  value,
  onChangeText,
  onPlaceResolved,
  placeholder = 'Start typing an address or area',
  apiKey,
  colors,
}: Props) {
  const sessionTokenRef = useRef(newPlacesSessionToken());
  const skipPredictRef = useRef(false);
  const [predictions, setPredictions] = useState<PlacePrediction[]>([]);
  const [predicting, setPredicting] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [predictionError, setPredictionError] = useState<string | null>(null);

  const refreshSession = useCallback(() => {
    sessionTokenRef.current = newPlacesSessionToken();
  }, []);

  useEffect(() => {
    if (!apiKey) {
      setPredictions([]);
      setPredictionError(null);
      return;
    }
    if (skipPredictRef.current) {
      skipPredictRef.current = false;
      return;
    }

    const q = value.trim();
    if (q.length < 2) {
      setPredictions([]);
      setPredictionError(null);
      return;
    }

    const t = setTimeout(() => {
      void (async () => {
        setPredicting(true);
        try {
          const preds = await fetchPlacePredictions(q, apiKey, sessionTokenRef.current, { country: 'sg' });
          setPredictions(preds);
          setPredictionError(null);
        } catch (e) {
          setPredictions([]);
          setPredictionError(userFacingPlacesError(e));
          if (__DEV__) {
            console.warn('[StoreLocationField] Places autocomplete', e);
          }
        } finally {
          setPredicting(false);
        }
      })();
    }, 350);

    return () => clearTimeout(t);
  }, [value, apiKey]);

  const onPickPrediction = useCallback(
    async (p: PlacePrediction) => {
      if (!apiKey) return;
      setResolving(true);
      setPredictions([]);
      try {
        const { latLng, formattedAddress } = await fetchPlaceLatLng(
          p.placeId,
          apiKey,
          sessionTokenRef.current
        );
        const addr = formattedAddress ?? p.description;
        skipPredictRef.current = true;
        onChangeText(addr);
        onPlaceResolved({
          formattedAddress: addr,
          lat: latLng.latitude,
          lng: latLng.longitude,
          placeId: p.placeId,
        });
        refreshSession();
      } catch {
        skipPredictRef.current = true;
        onChangeText(p.description);
        onPlaceResolved(null);
      } finally {
        setResolving(false);
      }
    },
    [apiKey, onChangeText, onPlaceResolved, refreshSession]
  );

  const onType = useCallback(
    (t: string) => {
      onPlaceResolved(null);
      setPredictionError(null);
      onChangeText(t);
    },
    [onChangeText, onPlaceResolved]
  );

  const hasKey = Boolean(apiKey.trim());

  return (
    <View style={styles.block}>
      <Text style={[styles.label, { color: colors.headline }]} numberOfLines={1}>
        {label}
      </Text>
      <View style={[styles.inputWrap, { borderColor: colors.border, backgroundColor: colors.inputBg }]}>
        <Ionicons name="location-outline" size={16} color={colors.placeholder} style={styles.icon} />
        <TextInput
          value={value}
          onChangeText={onType}
          placeholder={placeholder}
          placeholderTextColor={colors.placeholder}
          style={[styles.input, { color: colors.headline }]}
          editable={!resolving}
          autoCorrect={false}
          autoCapitalize="words"
        />
        {predicting || resolving ? (
          <ActivityIndicator size="small" color={colors.placeholder} style={styles.spinner} />
        ) : null}
      </View>
      {!hasKey ? (
        <Text style={[styles.hint, { color: colors.muted }]}>
          Add EXPO_PUBLIC_GOOGLE_MAPS_API_KEY (Places enabled) for address suggestions.
        </Text>
      ) : null}
      {hasKey && predictionError ? (
        <Text style={[styles.hint, { color: colors.muted }]} accessibilityLiveRegion="polite">
          {predictionError}
        </Text>
      ) : null}
      {hasKey && predictions.length > 0 ? (
        <View style={[styles.dropdown, { borderColor: colors.border }]}>
          {predictions.map((item) => (
            <Pressable
              key={item.placeId}
              onPress={() => void onPickPrediction(item)}
              style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
              accessibilityRole="button"
              accessibilityLabel={item.description}>
              <Text style={[styles.rowMain, { color: colors.headline }]} numberOfLines={1}>
                {item.mainText}
              </Text>
              {item.secondaryText ? (
                <Text style={[styles.rowSub, { color: colors.muted }]} numberOfLines={2}>
                  {item.secondaryText}
                </Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  block: {
    alignSelf: 'stretch',
    gap: 8,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 12,
    minHeight: 48,
    paddingRight: 10,
  },
  icon: {
    marginLeft: 12,
    marginRight: 8,
  },
  input: {
    flex: 1,
    fontSize: 16,
    lineHeight: 22,
    paddingVertical: 12,
    paddingRight: 8,
  },
  spinner: {
    marginRight: 4,
  },
  hint: {
    fontSize: 12,
    lineHeight: 16,
  },
  dropdown: {
    borderWidth: 1,
    borderRadius: 12,
    overflow: 'hidden',
    maxHeight: 220,
    zIndex: 20,
    elevation: 6,
  },
  row: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(0,0,0,0.06)',
  },
  rowPressed: {
    backgroundColor: 'rgba(0,0,0,0.04)',
  },
  rowMain: {
    fontSize: 15,
    fontWeight: '600',
  },
  rowSub: {
    fontSize: 13,
    marginTop: 2,
  },
});
