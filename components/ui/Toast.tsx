import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

export type ToastKind = 'success' | 'error' | 'info';
export type ToastPayload = {
  kind: ToastKind;
  title: string;
  message?: string;
  duration: number;
};

let listener: ((payload: ToastPayload) => void) | null = null;

export function emitToast(payload: ToastPayload) {
  listener?.(payload);
}

const SUCCESS_GREEN = '#15803D';
const ERROR_RED = '#DC2626';
const INK = '#201A18';
const BODY = '#58423A';

export function ToastHost() {
  const [current, setCurrent] = useState<ToastPayload | null>(null);
  const opacity = useSharedValue(0);
  const scale = useSharedValue(0.9);
  const dismissTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    listener = (payload) => {
      if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
      setCurrent(payload);
    };
    return () => {
      listener = null;
    };
  }, []);

  useEffect(() => {
    if (!current) return;
    opacity.value = withTiming(1, { duration: 160 });
    scale.value = withSpring(1, { damping: 18, stiffness: 240, mass: 0.7 });
    dismissTimerRef.current = setTimeout(() => {
      opacity.value = withTiming(0, { duration: 180 }, (finished) => {
        if (finished) runOnJS(setCurrent)(null);
      });
      scale.value = withTiming(0.94, { duration: 180 });
    }, current.duration * 1000);
    return () => {
      if (dismissTimerRef.current) clearTimeout(dismissTimerRef.current);
    };
  }, [current, opacity, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  if (!current) return null;

  const iconName: keyof typeof Ionicons.glyphMap =
    current.kind === 'success'
      ? 'checkmark-circle'
      : current.kind === 'error'
        ? 'close-circle'
        : 'information-circle';
  const iconColor =
    current.kind === 'success' ? SUCCESS_GREEN : current.kind === 'error' ? ERROR_RED : INK;

  return (
    <View pointerEvents="none" style={styles.host}>
      <Animated.View style={[styles.card, animatedStyle]}>
        <Ionicons name={iconName} size={64} color={iconColor} style={styles.icon} />
        <Text style={styles.title} numberOfLines={2}>
          {current.title}
        </Text>
        {current.message ? (
          <Text style={styles.message} numberOfLines={3}>
            {current.message}
          </Text>
        ) : null}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    alignItems: 'center',
    paddingVertical: 22,
    paddingHorizontal: 24,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    minWidth: 220,
    maxWidth: 280,
    shadowColor: INK,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 28,
    elevation: 12,
  },
  icon: {
    marginBottom: 10,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: INK,
    letterSpacing: -0.2,
    textAlign: 'center',
  },
  message: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '400',
    color: BODY,
    lineHeight: 18,
    textAlign: 'center',
  },
});
