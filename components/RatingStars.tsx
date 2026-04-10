import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useCallback, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

/** Visual state for one star position (1–5). */
export function starSlotState(rating: number, index1Based: number): 'full' | 'half' | 'empty' {
  if (rating >= index1Based) return 'full';
  if (rating >= index1Based - 0.5) return 'half';
  return 'empty';
}

function StarSlot({
  state,
  size,
  color,
}: {
  state: 'full' | 'half' | 'empty';
  size: number;
  color: string;
}) {
  if (state === 'empty') {
    return (
      <Ionicons name="star-outline" size={size} color={color} pointerEvents="none" />
    );
  }
  if (state === 'full') {
    return <Ionicons name="star" size={size} color={color} pointerEvents="none" />;
  }
  return (
    <View style={{ width: size, height: size, position: 'relative' }} pointerEvents="none">
      <Ionicons
        name="star-outline"
        size={size}
        color={color}
        style={{ position: 'absolute', left: 0, top: 0 }}
        pointerEvents="none"
      />
      <View
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: size / 2,
          height: size,
          overflow: 'hidden',
        }}
        pointerEvents="none">
        <Ionicons name="star" size={size} color={color} />
      </View>
    </View>
  );
}

/** Read-only row (supports fractional averages, e.g. 4.3). */
export function RatingStarsDisplay({
  rating,
  size = 16,
  color,
  gap = 2,
}: {
  rating: number;
  size?: number;
  color: string;
  gap?: number;
}) {
  return (
    <View style={[styles.row, { gap }]}>
      {[1, 2, 3, 4, 5].map((i) => (
        <StarSlot key={i} state={starSlotState(rating, i)} size={size} color={color} />
      ))}
    </View>
  );
}

/** Map horizontal position in the row to 1–5 in 0.5 steps. */
function xToRating(localX: number, width: number): number {
  if (width <= 0) return 1;
  const t = Math.max(0, Math.min(1, localX / width));
  const continuous = 1 + t * 4;
  const snapped = Math.round(continuous * 2) / 2;
  return Math.max(1, Math.min(5, snapped));
}

/**
 * Interactive row: tap anywhere on the strip, or drag horizontally.
 * Tap uses RNGH Tap so it works reliably alongside scroll; Pan keeps swipe-to-rate.
 */
export function RatingStarsPicker({
  value,
  onChange,
  size = 32,
  color,
  gap = 4,
}: {
  value: number;
  onChange: (n: number) => void;
  size?: number;
  color: string;
  gap?: number;
}) {
  const rowWidthRef = useRef(0);
  const lastEmittedRef = useRef<number | null>(null);

  const applyX = useCallback(
    (localX: number) => {
      const w = rowWidthRef.current;
      if (w <= 0) return;
      const next = xToRating(localX, w);
      if (lastEmittedRef.current === next) return;
      lastEmittedRef.current = next;
      void Haptics.selectionAsync();
      onChange(next);
    },
    [onChange],
  );

  const resetDedupe = useCallback(() => {
    lastEmittedRef.current = null;
  }, []);

  const composedGesture = useMemo(
    () =>
      Gesture.Simultaneous(
        Gesture.Tap()
          .runOnJS(true)
          .onEnd((e) => {
            applyX(e.x);
            resetDedupe();
          }),
        Gesture.Pan()
          .minDistance(0)
          .failOffsetY([-22, 22])
          .runOnJS(true)
          .onStart((e) => {
            applyX(e.x);
          })
          .onUpdate((e) => {
            applyX(e.x);
          })
          .onFinalize(() => {
            resetDedupe();
          }),
      ),
    [applyX, resetDedupe],
  );

  return (
    <GestureDetector gesture={composedGesture}>
      <View
        onLayout={(e) => {
          rowWidthRef.current = e.nativeEvent.layout.width;
        }}
        style={[styles.pickerRow, { gap }]}
        accessibilityRole="adjustable"
        accessibilityLabel="Star rating"
        accessibilityHint="Tap or drag horizontally across the stars"
        accessibilityValue={
          value > 0 ? { text: `${value} out of 5` } : { text: 'Not set' }
        }>
        {[1, 2, 3, 4, 5].map((i) => (
          <View key={i} style={{ width: size, height: size }} pointerEvents="none">
            <StarSlot state={starSlotState(value, i)} size={size} color={color} />
          </View>
        ))}
      </View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: 2,
  },
});
