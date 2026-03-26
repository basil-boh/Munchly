import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { Box, HStack, Text, VStack } from '@gluestack-ui/themed';
import { Pressable } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { ui } from '@/components/ui/theme';
import type { Listing } from '@/lib/types';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const AVATAR_SIZE = 40;
/** Room for @username under avatar (truncates with ellipsis). */
const SELLER_COL_WIDTH = 104;

function formatPrice(cents: number) {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

function sellerInitial(listing: Listing): string {
  const u = listing.seller?.username?.trim();
  if (u) return u.slice(0, 1).toUpperCase();
  const name = listing.seller?.display_name?.trim();
  if (name) return name.slice(0, 1).toUpperCase();
  return '?';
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
        <VStack pt="$3" pb="$3" pr="$3" pl={0} style={{ marginLeft: -16 }}>
          <HStack alignItems="flex-start" space="xs">
            <VStack alignItems="center" width={SELLER_COL_WIDTH} flexShrink={0}>
              {listing.seller?.avatar_url ? (
                <Image
                  source={{ uri: listing.seller.avatar_url }}
                  style={{
                    width: AVATAR_SIZE,
                    height: AVATAR_SIZE,
                    borderRadius: AVATAR_SIZE / 2,
                    backgroundColor: ui.surface2,
                  }}
                  contentFit="cover"
                />
              ) : (
                <Box
                  width={AVATAR_SIZE}
                  height={AVATAR_SIZE}
                  borderRadius={AVATAR_SIZE / 2}
                  bg={ui.surface2}
                  borderWidth={1}
                  borderColor={ui.border}
                  alignItems="center"
                  justifyContent="center">
                  <Text color={ui.textMuted} fontWeight="$bold" fontSize="$sm">
                    {sellerInitial(listing)}
                  </Text>
                </Box>
              )}
              {listing.seller?.username ? (
                <Text
                  color={ui.textMuted}
                  fontSize="$xs"
                  fontWeight="$medium"
                  mt="$1"
                  numberOfLines={1}
                  maxWidth={SELLER_COL_WIDTH}
                  textAlign="center">
                  @{listing.seller.username}
                </Text>
              ) : null}
            </VStack>

            <VStack flex={1} minWidth={0} justifyContent="flex-start">
              <VStack space="xs" alignItems="flex-start" style={{ marginLeft: -15 }}>
                <Text color={ui.text} fontSize="$lg" fontWeight="$bold" numberOfLines={2} textAlign="left">
                  {listing.title}
                </Text>
                {listing.description ? (
                  <Text color={ui.textMuted} fontSize="$sm" numberOfLines={3} textAlign="left">
                    {listing.description}
                  </Text>
                ) : null}
              </VStack>
              <HStack justifyContent="flex-end" mt="$1" width="100%">
                <Text color={ui.accent} fontWeight="$bold" fontSize="$md">
                  {formatPrice(listing.price_cents)}
                </Text>
              </HStack>
            </VStack>
          </HStack>
        </VStack>
      </Box>
    </AnimatedPressable>
  );
}
