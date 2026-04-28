import { Ionicons } from '@expo/vector-icons';
import { useEffect, type ReactNode } from 'react';
import { StyleSheet, View, type ScrollViewProps } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedReaction,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

import { ui } from '@/components/ui/theme';

const PULL_THRESHOLD = 70;

type Props = {
  refreshing: boolean;
  onRefresh: () => void;
  children: ReactNode;
} & Omit<ScrollViewProps, 'refreshControl' | 'children' | 'onScroll'>;

/**
 * Custom pull-to-refresh that swaps the native spinner for the Munchly mascot.
 * As the user pulls down at the top, the mascot fades in and rotates with the
 * pull distance. Releasing past the threshold calls onRefresh; while
 * `refreshing` is true the mascot continuously spins.
 *
 * Wraps Reanimated's Animated.ScrollView. For FlatList, native RefreshControl
 * is the cleaner fit — see seller-dashboard for a working example here.
 */
export function MascotPullRefresh({
  refreshing,
  onRefresh,
  children,
  contentContainerStyle,
  ...rest
}: Props) {
  // JS-state mirrored to a shared value so the scroll worklet can read it.
  const refreshingShared = useSharedValue(refreshing);
  useEffect(() => {
    refreshingShared.value = refreshing;
  }, [refreshing, refreshingShared]);

  const pullY = useSharedValue(0);
  const rotation = useSharedValue(0);
  const triggered = useSharedValue(false);

  // While refreshing, spin continuously; on release, ease back to 0.
  useEffect(() => {
    if (refreshing) {
      rotation.value = withRepeat(
        withTiming(360, { duration: 700, easing: Easing.linear }),
        -1,
        false,
      );
    } else {
      cancelAnimation(rotation);
      rotation.value = withTiming(0, { duration: 220 });
    }
  }, [refreshing, rotation]);

  // Map raw pull distance → rotation (only when not refreshing).
  useAnimatedReaction(
    () => pullY.value,
    (y) => {
      if (!refreshingShared.value && y < 0) {
        rotation.value = (-y / PULL_THRESHOLD) * 360;
      }
    },
  );

  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (e) => {
      pullY.value = e.contentOffset.y;
    },
    onEndDrag: (e) => {
      const y = e.contentOffset.y;
      if (!refreshingShared.value && y < -PULL_THRESHOLD && !triggered.value) {
        triggered.value = true;
        runOnJS(onRefresh)();
      }
    },
    onMomentumEnd: () => {
      triggered.value = false;
    },
  });

  const mascotStyle = useAnimatedStyle(() => {
    const overscroll = -Math.min(pullY.value, 0);
    const opacity = refreshingShared.value ? 1 : Math.min(1, overscroll / 24);
    const baseTranslate = refreshingShared.value ? 28 : Math.min(overscroll * 0.55, 56);
    return {
      opacity,
      transform: [{ translateY: baseTranslate }, { rotate: `${rotation.value}deg` }],
    };
  });

  return (
    <View style={styles.flex}>
      <View pointerEvents="none" style={styles.mascotWrap}>
        <Animated.View style={[styles.mascot, mascotStyle]}>
          <Ionicons name="restaurant" size={26} color="#FFFFFF" />
        </Animated.View>
      </View>
      <Animated.ScrollView
        {...rest}
        contentContainerStyle={contentContainerStyle}
        onScroll={scrollHandler}
        scrollEventThrottle={16}
        bounces>
        {children}
      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  mascotWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingTop: 8,
    zIndex: 10,
  },
  mascot: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: ui.accent,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.18,
    shadowRadius: 6,
    elevation: 4,
  },
});
