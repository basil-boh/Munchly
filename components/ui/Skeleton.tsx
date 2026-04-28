import { useEffect } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

const SKELETON_COLOR = '#E8E2DA';
const HAIRLINE = 'rgba(28, 25, 23, 0.08)';

type SkeletonProps = {
  width?: ViewStyle['width'];
  height?: number | `${number}%`;
  borderRadius?: number;
  style?: ViewStyle;
};

/** Base shimmer block. Pulses opacity 0.55 ↔ 1.0. */
export function Skeleton({ width = '100%', height = 14, borderRadius = 8, style }: SkeletonProps) {
  const opacity = useSharedValue(0.6);

  useEffect(() => {
    opacity.value = withRepeat(
      withTiming(1, { duration: 850, easing: Easing.inOut(Easing.quad) }),
      -1,
      true,
    );
  }, [opacity]);

  const animatedStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View
      style={[
        { width, height, borderRadius, backgroundColor: SKELETON_COLOR },
        animatedStyle,
        style,
      ]}
    />
  );
}

/** Mirrors ListingCard: image + title + meta + price row. Used in marketplace feed. */
export function ListingCardSkeleton() {
  return (
    <View style={styles.feedCard}>
      <Skeleton height={210} borderRadius={18} />
      <Skeleton width="72%" height={16} borderRadius={6} style={{ marginTop: 14 }} />
      <Skeleton width="38%" height={13} borderRadius={6} style={{ marginTop: 8 }} />
      <View style={styles.feedRow}>
        <Skeleton width={70} height={18} borderRadius={6} />
        <Skeleton width={56} height={14} borderRadius={6} />
      </View>
    </View>
  );
}

/** Stack of N feed-card skeletons. */
export function ListingFeedSkeleton({ count = 3 }: { count?: number }) {
  return (
    <View style={styles.feedRoot}>
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} style={i > 0 ? { marginTop: 18 } : null}>
          <ListingCardSkeleton />
        </View>
      ))}
    </View>
  );
}

/** Listing detail: hero image, title, price, body lines. */
export function ListingDetailSkeleton() {
  return (
    <View style={styles.detailRoot}>
      <Skeleton height={320} borderRadius={20} />
      <Skeleton width="64%" height={22} borderRadius={8} style={{ marginTop: 22 }} />
      <Skeleton width="40%" height={18} borderRadius={8} style={{ marginTop: 10 }} />
      <View style={{ marginTop: 24, gap: 8 }}>
        <Skeleton width="100%" height={13} borderRadius={6} />
        <Skeleton width="92%" height={13} borderRadius={6} />
        <Skeleton width="78%" height={13} borderRadius={6} />
        <Skeleton width="58%" height={13} borderRadius={6} />
      </View>
    </View>
  );
}

/** Single metric tile — small label + big number. */
export function MetricCardSkeleton() {
  return (
    <View style={styles.metricCard}>
      <Skeleton width="50%" height={11} borderRadius={4} />
      <Skeleton width="65%" height={26} borderRadius={6} style={{ marginTop: 14 }} />
    </View>
  );
}

/** Seller dashboard: action row + 2x2 metrics + section. */
export function DashboardSkeleton() {
  return (
    <View style={styles.dashRoot}>
      <View style={styles.dashRow}>
        <Skeleton width="48%" height={48} borderRadius={14} />
        <Skeleton width="48%" height={48} borderRadius={14} />
      </View>
      <View style={[styles.dashRow, { marginTop: 24 }]}>
        <View style={styles.dashCell}><MetricCardSkeleton /></View>
        <View style={styles.dashCell}><MetricCardSkeleton /></View>
      </View>
      <View style={[styles.dashRow, { marginTop: 12 }]}>
        <View style={styles.dashCell}><MetricCardSkeleton /></View>
        <View style={styles.dashCell}><MetricCardSkeleton /></View>
      </View>
      <Skeleton width="35%" height={12} borderRadius={4} style={{ marginTop: 28 }} />
      <View style={{ marginTop: 12, gap: 10 }}>
        <Skeleton height={64} borderRadius={14} />
        <Skeleton height={64} borderRadius={14} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  feedRoot: {
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  feedCard: {
    width: '100%',
  },
  feedRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
  },
  detailRoot: {
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  dashRoot: {
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  dashRow: {
    flexDirection: 'row',
    gap: 12,
  },
  dashCell: {
    flex: 1,
  },
  metricCard: {
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: HAIRLINE,
    minHeight: 88,
  },
});
