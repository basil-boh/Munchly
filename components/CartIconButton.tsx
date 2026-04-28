import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
} from 'react-native-reanimated';

import { useCart } from '@/contexts/CartContext';

const BADGE_RED = '#DC2626';

type Props = {
  onPress: () => void;
  /** Color of the cart icon glyph. */
  color?: string;
  /** Icon size in points. Defaults to 22. */
  size?: number;
};

/**
 * Cart icon with a count badge that briefly bumps on every increment. Listens
 * directly to CartContext so no parent wiring is needed.
 */
export function CartIconButton({ onPress, color = '#1C1917', size = 22 }: Props) {
  const { itemCount } = useCart();
  const prevCount = useRef(itemCount);
  const scale = useSharedValue(1);

  useEffect(() => {
    if (itemCount > prevCount.current) {
      scale.value = withSequence(
        withSpring(1.25, { damping: 8, stiffness: 280, mass: 0.6 }),
        withSpring(1, { damping: 14, stiffness: 240 }),
      );
    }
    prevCount.current = itemCount;
  }, [itemCount, scale]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`Shopping cart${itemCount > 0 ? `, ${itemCount} items` : ''}`}
      hitSlop={8}
      style={styles.pressable}>
      <View style={styles.iconWrap}>
        <Ionicons name="cart-outline" size={size} color={color} />
        {itemCount > 0 ? (
          <Animated.View style={[styles.badge, animatedStyle]}>
            <Text style={styles.badgeText} numberOfLines={1}>
              {itemCount > 99 ? '99+' : String(itemCount)}
            </Text>
          </Animated.View>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressable: {
    padding: 4,
  },
  iconWrap: {
    position: 'relative',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 15,
    height: 15,
    paddingHorizontal: 4,
    borderRadius: 7.5,
    backgroundColor: BADGE_RED,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.2,
    lineHeight: 11,
    textAlign: 'center',
    includeFontPadding: false,
  },
});
