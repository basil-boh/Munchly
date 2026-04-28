import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

export type FlyEvent = {
  imageUrl: string;
  startX: number;
  startY: number;
  startSize: number;
  endX: number;
  endY: number;
};

let listener: ((evt: FlyEvent) => void) | null = null;

export function emitFly(evt: FlyEvent) {
  listener?.(evt);
}

/**
 * Listens to fly-to-cart events and renders a single in-flight image overlay
 * that arcs from the source position to the cart icon, fading and shrinking
 * at the end. Mounted once at the root layout.
 */
export function FlyToCartHost() {
  const [evt, setEvt] = useState<FlyEvent | null>(null);
  const progress = useSharedValue(0);

  useEffect(() => {
    listener = (next) => {
      setEvt(next);
    };
    return () => {
      listener = null;
    };
  }, []);

  useEffect(() => {
    if (!evt) return;
    progress.value = 0;
    progress.value = withTiming(
      1,
      { duration: 600, easing: Easing.in(Easing.cubic) },
      (finished) => {
        if (finished) runOnJS(setEvt)(null);
      },
    );
  }, [evt, progress]);

  const animatedStyle = useAnimatedStyle(() => {
    if (!evt) return { opacity: 0 };
    const p = progress.value;
    const x = evt.startX + (evt.endX - evt.startX) * p;
    const peakHeight = 140;
    // parabolic arc: y goes start → end but bows upward by peakHeight at p=0.5
    const y = evt.startY + (evt.endY - evt.startY) * p - 4 * peakHeight * p * (1 - p);
    const scale = 1 - 0.6 * p;
    const opacity = p < 0.7 ? 1 : Math.max(0, 1 - (p - 0.7) / 0.3);
    return {
      opacity,
      transform: [{ translateX: x }, { translateY: y }, { scale }],
    };
  });

  if (!evt) return null;

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.host,
        { width: evt.startSize, height: evt.startSize },
        animatedStyle,
      ]}>
      <Image source={{ uri: evt.imageUrl }} style={styles.image} contentFit="cover" />
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    top: 0,
    left: 0,
    borderRadius: 16,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
  },
});
