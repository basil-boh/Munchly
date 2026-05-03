import { Ionicons } from '@expo/vector-icons';
import { Box, HStack, Text, VStack } from '@gluestack-ui/themed';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { Platform, Pressable, Text as RNText, StyleSheet, View } from 'react-native';
import Animated, {
  FadeInUp,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

import { ui } from '@/components/ui/theme';
import { formatDistanceKm } from '@/lib/distance';
import { marketplaceSellerInitial, marketplaceSellerLabel } from '@/lib/marketplaceSeller';
import type { Listing } from '@/lib/types';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Design width / hero image height from Figma. */
const IMAGE_ASPECT = 342 / 213.75;
const FAV_SIZE = 40;
/** Small circular seller avatar beside title (fixed diameter). */
const SELLER_AVATAR_SIZE = 40;
const AVATAR_RING = 1.5;

function formatPrice(cents: number) {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

const HEART_FILL = ui.accent;

function ListingFavBadge({ saved, onPress }: { saved: boolean; onPress: () => void }) {
  const useGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable();

  // Heart pulse: scale 1 → 1.3 → 1 with a spring kick on every tap.
  const heartScale = useSharedValue(1);
  // Crossfade between outline and filled icons stacked on top of each other.
  const filledOpacity = useSharedValue(saved ? 1 : 0);
  const outlineOpacity = useSharedValue(saved ? 0 : 1);

  const heartAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: heartScale.value }],
  }));
  const filledStyle = useAnimatedStyle(() => ({ opacity: filledOpacity.value }));
  const outlineStyle = useAnimatedStyle(() => ({ opacity: outlineOpacity.value }));

  function handlePress() {
    heartScale.value = withSequence(
      withSpring(1.3, { damping: 6, stiffness: 260, mass: 0.6 }),
      withSpring(1, { damping: 14, stiffness: 240 }),
    );
    // Drive the crossfade from the *next* saved state — the parent will flip
    // `saved` shortly after, so we anticipate it here for an instant response.
    const nextSaved = !saved;
    filledOpacity.value = withTiming(nextSaved ? 1 : 0, { duration: 180 });
    outlineOpacity.value = withTiming(nextSaved ? 0 : 1, { duration: 180 });
    onPress();
  }

  const inner = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={saved ? 'Unsave listing' : 'Save listing'}
      onPress={handlePress}
      style={({ pressed }) => [styles.favPress, { opacity: pressed ? 0.85 : 1 }]}>
      <Animated.View style={[styles.heartIconWrap, heartAnimStyle]}>
        <Animated.View style={[StyleSheet.absoluteFillObject, styles.heartIconCenter, outlineStyle]}>
          <Ionicons name="heart-outline" size={20} color={ui.brandInk} />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFillObject, styles.heartIconCenter, filledStyle]}>
          <Ionicons name="heart" size={20} color={HEART_FILL} />
        </Animated.View>
      </Animated.View>
    </Pressable>
  );

  if (useGlass) {
    // Wrap GlassView in a View that has the same fallback chrome. If iOS
    // composites the blur, GlassView covers the wrapper and you see the
    // liquid-glass effect. If not (happens in some non-FlatList scroll
    // contexts), the wrapper's translucent fill shows through so the heart
    // is never rendered as bare icons on top of the image.
    return (
      <View style={styles.favGlassWrap}>
        <GlassView
          glassEffectStyle="regular"
          isInteractive
          colorScheme="light"
          tintColor="#ffffff"
          style={StyleSheet.absoluteFill}
        />
        {inner}
      </View>
    );
  }

  return <View style={styles.favFallback}>{inner}</View>;
}

/** Circular store image; top-aligned beside title block. Uses store image, falls back to initial. */
function SellerDisplayThumb({ listing }: { listing: Listing }) {
  const r = SELLER_AVATAR_SIZE / 2;
  if (listing.seller?.store?.image_url) {
    return (
      <Box
        width={SELLER_AVATAR_SIZE}
        height={SELLER_AVATAR_SIZE}
        borderRadius={r}
        overflow="hidden"
        borderWidth={AVATAR_RING}
        borderColor={ui.screenBg}
        bg={ui.surface2}>
        <Image
          source={{ uri: listing.seller.store.image_url }}
          style={StyleSheet.absoluteFillObject}
          contentFit="cover"
        />
      </Box>
    );
  }
  return (
    <Box
      width={SELLER_AVATAR_SIZE}
      height={SELLER_AVATAR_SIZE}
      borderRadius={r}
      borderWidth={AVATAR_RING}
      borderColor={ui.screenBg}
      bg={ui.brandPeachMist}
      alignItems="center"
      justifyContent="center">
      <Text color={ui.brandEmberRed} fontWeight="$bold" fontSize="$sm">
        {marketplaceSellerInitial(listing)}
      </Text>
    </Box>
  );
}

export function ListingCard({
  listing,
  onPress,
  listingSaved = false,
  onToggleListingSave,
  onSellerPress,
  distanceKm,
  index = 0,
}: {
  listing: Listing;
  onPress?: () => void;
  /** Whether this listing id is in the user's `saved_listings`. */
  listingSaved?: boolean;
  /** Toggle bookmark for this listing in `saved_listings`. */
  onToggleListingSave?: (listing: Listing) => void;
  /** Navigate to the seller's store page. */
  onSellerPress?: () => void;
  /** Straight-line distance from buyer to store, in km (when location known). */
  distanceKm?: number | null;
  /** Position in the feed — used to stagger the entry animation (40ms per index). */
  index?: number;
}) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const storeName = listing.seller?.store?.name?.trim() ?? '';

  return (
    <Animated.View entering={FadeInUp.delay(Math.min(index, 8) * 40).duration(280)}>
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
      <Box mb="$6">
        {/* Image Card */}
        <Box
          bg={ui.screenBg}
          borderRadius={12}
          overflow="hidden"
          style={styles.cardShadow}>
          <View style={styles.imageWrap}>
            <View style={{ aspectRatio: IMAGE_ASPECT, width: '100%' }} />
            <Image
              source={{ uri: listing.image_url }}
              style={StyleSheet.absoluteFillObject}
              contentFit="cover"
            />

            <ListingFavBadge
              saved={listingSaved}
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onToggleListingSave?.(listing);
              }}
            />

            {listing.listing_type === 'preorder' && (
              <View style={styles.preorderBadge}>
                <Ionicons name="time-outline" size={12} color="#FFFFFF" />
                <RNText style={styles.preorderBadgeText}>Pre-order</RNText>
              </View>
            )}
          </View>
        </Box>

        {/* Text Body aligned with the image card boundaries */}
        <VStack pt="$3" space="md" alignItems="flex-start">
          <HStack alignItems="flex-start" alignSelf="stretch" space="md">
            {onSellerPress ? (
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  onSellerPress();
                }}
                accessibilityRole="button"
                accessibilityLabel="View store">
                <SellerDisplayThumb listing={listing} />
              </Pressable>
            ) : (
              <SellerDisplayThumb listing={listing} />
            )}
            <HStack flex={1} minWidth={0} alignItems="stretch" justifyContent="space-between" space="md">
              <VStack flex={1} space="xs" alignItems="flex-start" minWidth={0}>
                <Text
                  color={ui.marketCardTitle}
                  fontSize={18}
                  lineHeight={22}
                  fontWeight="$bold"
                  numberOfLines={2}>
                  {listing.title}
                </Text>
                {storeName ? (
                  <Text
                    color={ui.marketCardMuted}
                    fontSize={14}
                    lineHeight={20}
                    fontWeight="$medium"
                    numberOfLines={2}>
                    {storeName}
                  </Text>
                ) : null}
              </VStack>
              <VStack alignItems="flex-end" justifyContent="space-between" flexShrink={0}>
                <Text
                  color={ui.brandInk}
                  fontSize={18}
                  lineHeight={28}
                  fontWeight="$bold">
                  {formatPrice(listing.price_cents)}
                </Text>
                {distanceKm != null && Number.isFinite(distanceKm) ? (
                  <RNText
                    style={styles.distanceInline}
                    accessibilityLabel={`${formatDistanceKm(distanceKm)} away`}>
                    {formatDistanceKm(distanceKm)}
                  </RNText>
                ) : null}
              </VStack>
            </HStack>
          </HStack>

          <HStack alignItems="center" space="md" alignSelf="stretch" flexWrap="wrap" ml="$1.5">
            {listing.avg_rating != null && listing.review_count != null && listing.review_count > 0 ? (
              <HStack alignItems="center" space="xs">
                <Ionicons name="star" size={14} color={ui.marketCardStar} />
                <Text color={ui.marketCardTitle} fontSize={14} lineHeight={20} fontWeight="$bold">
                  {`${listing.avg_rating.toFixed(1)} (${listing.review_count})`}
                </Text>
              </HStack>
            ) : (
              <View style={styles.newPill}>
                <RNText style={styles.newPillText}>NEW</RNText>
              </View>
            )}
            {!storeName ? (
              <>
                <Box width={4} height={4} borderRadius={2} bg={ui.marketCardDot} />
                <Text
                  color={ui.marketCardMuted}
                  fontSize={14}
                  lineHeight={20}
                  fontWeight="$medium"
                  flexShrink={1}
                  numberOfLines={1}>
                  {marketplaceSellerLabel(listing)}
                </Text>
              </>
            ) : null}
            {listing.quantity != null ? (
              <>
                <Box width={4} height={4} borderRadius={2} bg={ui.marketCardDot} />
                <Text
                  color={listing.quantity === 0 ? ui.danger : ui.marketCardMuted}
                  fontSize={14}
                  lineHeight={20}
                  fontWeight="$semibold">
                  {listing.quantity === 0 ? 'Sold out' : `Available Stock: ${listing.quantity}`}
                </Text>
              </>
            ) : null}
          </HStack>
        </VStack>
      </Box>
    </AnimatedPressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  cardShadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  imageWrap: {
    position: 'relative',
    width: '100%',
  },
  favGlassWrap: {
    position: 'absolute',
    top: 16,
    right: 16,
    width: FAV_SIZE,
    height: FAV_SIZE,
    borderRadius: FAV_SIZE / 2,
    overflow: 'hidden',
    backgroundColor: ui.marketCardFavBg,
    zIndex: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  favGlass: {
    position: 'absolute',
    top: 16,
    right: 16,
    width: FAV_SIZE,
    height: FAV_SIZE,
    borderRadius: FAV_SIZE / 2,
    overflow: 'hidden',
    zIndex: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  favFallback: {
    position: 'absolute',
    top: 16,
    right: 16,
    width: FAV_SIZE,
    height: FAV_SIZE,
    borderRadius: FAV_SIZE / 2,
    overflow: 'hidden',
    backgroundColor: ui.marketCardFavBg,
    zIndex: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  favPress: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heartIconWrap: {
    width: 20,
    height: 20,
  },
  heartIconCenter: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  distanceInline: {
    color: ui.marketCardMuted,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.15,
  },
  preorderBadge: {
    position: 'absolute',
    top: 16,
    left: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: ui.listingAccent,
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 8,
    zIndex: 3,
  },
  preorderBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  newPill: {
    backgroundColor: ui.brandPeachMist,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 9999,
  },
  newPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: ui.brandEmberRed,
    letterSpacing: 0.6,
  },
});
