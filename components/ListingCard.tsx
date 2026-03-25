import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { Box, Text, VStack } from '@gluestack-ui/themed';
import { Pressable } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { ui } from '@/components/ui/theme';
import type { Listing } from '@/lib/types';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

function formatPrice(cents: number) {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

export function ListingCard({ listing, onPress }: { listing: Listing; onPress?: () => void }) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  return (
    <AnimatedPressable
      accessibilityRole="button"
      onPressIn={() => {
        scale.value = withSpring(0.98);
        void Haptics.selectionAsync();
      }}
      onPressOut={() => {
        scale.value = withSpring(1);
      }}
      onPress={onPress}
      style={animatedStyle}>
      <Box bg={ui.screenBg} rounded="$2xl" overflow="hidden" mb="$3.5" borderWidth={1} borderColor={ui.border}>
        <Image source={{ uri: listing.image_url }} style={{ width: '100%', height: 180 }} contentFit="cover" />
        <VStack p="$3" space="xs">
          <Text color={ui.text} fontSize="$lg" fontWeight="$bold" numberOfLines={2}>
            {listing.title}
          </Text>
          {listing.description ? (
            <Text color={ui.textMuted} fontSize="$sm" numberOfLines={2}>
              {listing.description}
            </Text>
          ) : null}
          <Text color={ui.accent} fontWeight="$bold" fontSize="$md" mt="$1">
            {formatPrice(listing.price_cents)}
          </Text>
        </VStack>
      </Box>
    </AnimatedPressable>
  );
}
