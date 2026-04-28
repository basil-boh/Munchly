import { Ionicons } from '@expo/vector-icons';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Animated,
  Dimensions,
  FlatList,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type View as RNView,
  type ViewStyle,
} from 'react-native';
import RAnimated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { emitFly } from '@/components/FlyToCart';
import { RatingStarsDisplay, RatingStarsPicker } from '@/components/RatingStars';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useCart } from '@/contexts/CartContext';
import { ensureUserProfile, isListingSaved, saveListing, unsaveListing } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import { marketplaceSellerInitial } from '@/lib/marketplaceSeller';
import { toast } from '@/lib/toast';
import type { Listing, Review } from '@/lib/types';

/** Design: hero height / screen width (matches listing detail screen). */
export const LISTING_DETAIL_HERO_HEIGHT_RATIO = 487.5 / 390;

const TOAST_SUCCESS = '#22C55E';

const GLASS_CHROME_SIZE = 44;
const GLASS_CHROME_RADIUS = GLASS_CHROME_SIZE / 2;

export function formatListingPrice(cents: number): string {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

/** Store name only for listing detail (no user display name). */
function sellerStoreName(listing: Listing): string {
  const store = listing.seller?.store?.name?.trim();
  if (store) return store;
  return 'Home cook';
}

/** Brand icon tints — same as store profile (`app/(tabs)/(marketplace)/store/[id].tsx`). */
const SOCIAL_BRAND_ICON_COLOR = {
  tiktok: '#000000',
  instagram: '#E4405F',
  meta: '#1877F2',
} as const;

function ChromeGlass({ children, style }: { children: ReactNode; style?: ViewStyle | ViewStyle[] }) {
  const useNativeGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable();
  if (useNativeGlass) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive style={style}>
        {children}
      </GlassView>
    );
  }
  return <View style={[style, chromeStyles.fallback]}>{children}</View>;
}

const chromeStyles = StyleSheet.create({
  fallback: {
    backgroundColor: 'rgba(255, 255, 255, 0.82)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.06)',
  },
});

export type ListingDetailContentVariant = 'screen' | 'sheet';

export function ListingSheetDismiss({ onPress }: { onPress: () => void }) {
  return (
    <View style={styles.sheetHeaderRow}>
      <View style={{ width: GLASS_CHROME_SIZE }} />
      <ChromeGlass style={styles.sheetChromeBtn}>
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel="Close"
          hitSlop={12}
          style={styles.sheetChromeHit}>
          <Ionicons name="close" size={24} color={ui.listingAccent} />
        </Pressable>
      </ChromeGlass>
    </View>
  );
}

export type CartToastData = {
  title: string;
  quantity: number;
  cartCount: number;
  imageUrl: string | null;
};

export function useCartAddedToast(options: {
  variant: ListingDetailContentVariant;
  onCloseSheet?: () => void;
}) {
  const router = useRouter();
  const [data, setData] = useState<CartToastData | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(12)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const dismiss = useCallback(() => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    Animated.parallel([
      Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 12, duration: 180, useNativeDriver: true }),
    ]).start(({ finished }) => { if (finished) setData(null); });
  }, [opacity, translateY]);

  const show = useCallback((next: CartToastData) => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    setData(next);
    opacity.setValue(0);
    translateY.setValue(12);
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.timing(translateY, { toValue: 0, duration: 220, useNativeDriver: true }),
    ]).start();
    timer.current = setTimeout(dismiss, 3000);
  }, [dismiss, opacity, translateY]);

  const viewCart = useCallback(() => {
    dismiss();
    if (options.variant === 'sheet' && options.onCloseSheet) options.onCloseSheet();
    router.push('/cart');
  }, [dismiss, options.variant, options.onCloseSheet, router]);

  const toastElement = data ? (
    <View style={toastStyles.overlay} pointerEvents="box-none">
      <Animated.View style={[toastStyles.card, { opacity, transform: [{ translateY }] }]}>
        <View style={toastStyles.topRow}>
          {data.imageUrl ? (
            <View style={toastStyles.thumbWrap}>
              <Image source={{ uri: data.imageUrl }} style={toastStyles.thumb} contentFit="cover" />
              <View style={toastStyles.thumbBadge} accessibilityElementsHidden>
                <Ionicons name="checkmark" size={11} color="#FFFFFF" />
              </View>
            </View>
          ) : (
            <View style={toastStyles.icon}>
              <Ionicons name="bag-check-outline" size={24} color="#FFFFFF" />
            </View>
          )}
          <View style={toastStyles.textCol}>
            <Text style={toastStyles.eyebrow}>Added to cart</Text>
            <Text style={toastStyles.itemTitle} numberOfLines={2}>{data.title}</Text>
            <Text style={toastStyles.meta}>
              {data.quantity > 1 ? `Available Stock: ${data.quantity} · ` : ''}
              {data.cartCount} {data.cartCount === 1 ? 'item' : 'items'} in your cart
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss"
            hitSlop={10}
            onPress={dismiss}
            style={({ pressed }) => [toastStyles.dismissBtn, pressed && toastStyles.dismissBtnPressed]}>
            <Ionicons name="close" size={18} color="#9CA3AF" />
          </Pressable>
        </View>
        <View style={toastStyles.actions}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="View cart"
            onPress={viewCart}
            style={({ pressed }) => [toastStyles.primaryBtn, pressed && toastStyles.primaryBtnPressed]}>
            <Text style={toastStyles.primaryBtnText}>View cart</Text>
            <Ionicons name="chevron-forward" size={18} color="#FFFFFF" style={toastStyles.primaryChevron} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Continue shopping"
            onPress={dismiss}
            style={({ pressed }) => [toastStyles.secondaryBtn, pressed && toastStyles.secondaryBtnPressed]}>
            <Text style={toastStyles.secondaryBtnText}>Continue</Text>
          </Pressable>
        </View>
      </Animated.View>
    </View>
  ) : null;

  return { showCartToast: show, toastElement };
}

type Props = {
  listing: Listing;
  variant: ListingDetailContentVariant;
  heroHeight: number;
  /** Sheet only: dismiss control in the top-right. */
  onCloseSheet?: () => void;
  onAddedToCart?: (data: CartToastData) => void;
  /** Fires when user taps "Get Directions" — caller draws the route on the in-app map. */
  onGetDirections?: () => void;
  reviews?: Review[];
  ratingStats?: { avg_rating: number | null; review_count: number } | null;
  /** Whether the current user has purchased this listing (gates review form). */
  hasPurchased?: boolean;
  /** Called after a review is submitted or deleted so the parent can reload. */
  onReviewChanged?: () => void;
  /** Optional shared scroll offset from the parent — drives hero parallax + fade. */
  scrollY?: SharedValue<number>;
};

/**
 * Shared listing body: hero + main panel (matches marketplace listing detail, without “more from seller”).
 */
export function ListingDetailContent({
  listing,
  variant,
  heroHeight,
  onCloseSheet,
  onAddedToCart,
  onGetDirections,
  reviews,
  ratingStats,
  hasPurchased,
  onReviewChanged,
  scrollY,
}: Props) {
  const router = useRouter();
  const { width: windowWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { addItem, items: cartItems, itemCount } = useCart();
  const [saved, setSaved] = useState(false);

  const [reviewFormVisible, setReviewFormVisible] = useState(false);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewComment, setReviewComment] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  const existingReview = reviews?.find((r) => r.reviewer_id === user?.id) ?? null;
  const isOwnListing = user?.id === listing.seller_id;
  const canReview = !isOwnListing && hasPurchased === true;

  // Parallax: when the parent passes a scrollY, the hero translates DOWN at
  // half the scroll rate (so it appears to drift up at half speed) and fades
  // out as the user scrolls past it. No-op when scrollY is undefined.
  const heroParallaxStyle = useAnimatedStyle(() => {
    if (!scrollY) return {};
    const y = scrollY.value;
    return {
      transform: [
        { translateY: y * 0.5 },
        {
          scale: interpolate(y, [-heroHeight, 0], [1.25, 1], {
            extrapolateLeft: Extrapolation.EXTEND,
            extrapolateRight: Extrapolation.CLAMP,
          }),
        },
      ],
      opacity: interpolate(y, [0, heroHeight * 0.8], [1, 0], {
        extrapolateLeft: Extrapolation.CLAMP,
        extrapolateRight: Extrapolation.CLAMP,
      }),
    };
  }, [heroHeight]);

  const galleryUrls = useMemo(
    () => (listing.image_urls?.length ? listing.image_urls : [listing.image_url]),
    [listing.image_urls, listing.image_url],
  );

  const storeSocialLinks = useMemo(() => {
    const s = listing.seller?.store;
    if (!s) {
      return [] as {
        url: string;
        key: keyof typeof SOCIAL_BRAND_ICON_COLOR;
        icon: 'logo-tiktok' | 'logo-instagram' | 'logo-facebook';
        label: string;
      }[];
    }
    const links: {
      url: string;
      key: keyof typeof SOCIAL_BRAND_ICON_COLOR;
      icon: 'logo-tiktok' | 'logo-instagram' | 'logo-facebook';
      label: string;
    }[] = [];
    if (s.tiktok_url) links.push({ url: s.tiktok_url, key: 'tiktok', icon: 'logo-tiktok', label: 'TikTok' });
    if (s.instagram_url) links.push({ url: s.instagram_url, key: 'instagram', icon: 'logo-instagram', label: 'Instagram' });
    if (s.meta_url) links.push({ url: s.meta_url, key: 'meta', icon: 'logo-facebook', label: 'Facebook' });
    return links;
  }, [listing.seller?.store]);
  const [heroIndex, setHeroIndex] = useState(0);
  useEffect(() => {
    setHeroIndex(0);
  }, [listing.id]);

  useEffect(() => {
    if (existingReview) {
      setReviewRating(existingReview.rating);
      setReviewComment(existingReview.comment ?? '');
    }
  }, [existingReview?.id]);

  const handleSubmitReview = useCallback(async () => {
    if (!user?.id || reviewRating < 1) return;
    setReviewSubmitting(true);
    try {
      const { submitListingReview } = await import('@/lib/api');
      await submitListingReview(listing.id, user.id, reviewRating, reviewComment);
      setReviewFormVisible(false);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      onReviewChanged?.();
    } catch (e) {
      toast.error({ title: 'Could not submit review', message: e instanceof Error ? e.message : 'Try again.' });
    } finally {
      setReviewSubmitting(false);
    }
  }, [user?.id, listing.id, reviewRating, reviewComment, onReviewChanged]);

  const handleDeleteReview = useCallback(async () => {
    if (!existingReview) return;
    Alert.alert('Delete your review?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            const { deleteListingReview } = await import('@/lib/api');
            await deleteListingReview(existingReview.id);
            setReviewRating(0);
            setReviewComment('');
            setReviewFormVisible(false);
            onReviewChanged?.();
          } catch (e) {
            toast.error({ title: 'Could not delete', message: e instanceof Error ? e.message : 'Try again.' });
          }
        },
      },
    ]);
  }, [existingReview, onReviewChanged]);

  useEffect(() => {
    if (!user?.id || !listing?.id || !isSupabaseConfigured) return;
    let cancelled = false;
    void isListingSaved(user.id, listing.id)
      .then((v) => {
        if (!cancelled) setSaved(v);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user?.id, listing?.id]);

  const toggleSave = useCallback(async () => {
    if (!user) {
      Alert.alert('Sign in required', 'Sign in to save this listing.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign in', onPress: () => router.push('/login') },
      ]);
      return;
    }
    if (listing.seller_id === user.id) {
      toast.info({ title: 'Your listing', message: 'You can’t save your own listing.' });
      return;
    }
    try {
      const fallbackName = user.email?.split('@')[0]?.trim() || 'You';
      await ensureUserProfile(user.id, fallbackName);
      if (saved) {
        await unsaveListing(user.id, listing.id);
        setSaved(false);
      } else {
        await saveListing(user.id, listing.id);
        setSaved(true);
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      toast.error({ title: 'Could not save', message: e instanceof Error ? e.message : 'Try again.' });
    }
  }, [user, listing, saved, router]);

  const addToCartBtnRef = useRef<RNView>(null);
  const addToCart = useCallback(() => {
    if (user?.id && listing.seller_id === user.id) {
      toast.info({ title: 'Your listing', message: 'You can’t purchase your own listing.' });
      return;
    }
    addItem(listing);
    const newQty = (cartItems.find((i) => i.listingId === listing.id)?.quantity ?? 0) + 1;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onAddedToCart?.({
      title: listing.title,
      quantity: newQty,
      cartCount: itemCount + 1,
      imageUrl: galleryUrls[0] ?? listing.image_url ?? null,
    });

    // Fly-to-cart: arc a thumbnail of the dish from the Add to cart button up
    // toward the cart icon in the page header. Target = cart icon center, which
    // sits at (screenW - rightInset - receiptBtn(44) - gap(6) - cartHalf(22))
    // horizontally and (insets.top + heroBandPad(6) + glassHalf(22)) vertically.
    const heroImg = galleryUrls[0] ?? listing.image_url;
    if (heroImg) {
      addToCartBtnRef.current?.measureInWindow((x, y, width) => {
        const screenW = Dimensions.get('window').width;
        const startSize = 64;
        const cartCenterX = screenW - Math.max(insets.right, 8) - 72;
        const cartCenterY = insets.top + 28;
        emitFly({
          imageUrl: heroImg,
          startX: x + width / 2 - startSize / 2,
          startY: y - startSize / 2,
          startSize,
          endX: cartCenterX - startSize / 2,
          endY: cartCenterY - startSize / 2,
        });
      });
    }
  }, [addItem, listing, cartItems, itemCount, onAddedToCart, user?.id, galleryUrls]);

  return (
    <View style={styles.toastRoot}>
      {variant === 'sheet' && onCloseSheet ? <ListingSheetDismiss onPress={onCloseSheet} /> : null}

      <RAnimated.View style={[styles.heroWrap, { height: heroHeight, backgroundColor: ui.listingHeroBg }, heroParallaxStyle]}>
        <FlatList
          data={galleryUrls}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          keyExtractor={(uri, index) => `${listing.id}-gallery-${index}-${uri.slice(-12)}`}
          onMomentumScrollEnd={(e) => {
            const x = e.nativeEvent.contentOffset.x;
            const page = Math.round(x / Math.max(1, windowWidth));
            setHeroIndex(Math.min(Math.max(0, page), galleryUrls.length - 1));
          }}
          renderItem={({ item: uri }) => (
            <Image
              source={{ uri }}
              style={{ width: windowWidth, height: heroHeight }}
              contentFit="cover"
            />
          )}
          getItemLayout={(_, index) => ({
            length: windowWidth,
            offset: windowWidth * index,
            index,
          })}
        />
        {galleryUrls.length > 1 ? (
          <View style={styles.heroDots} pointerEvents="none">
            {galleryUrls.map((_, i) => (
              <View key={`dot-${i}`} style={[styles.heroDot, i === heroIndex && styles.heroDotActive]} />
            ))}
          </View>
        ) : null}
      </RAnimated.View>

      <View style={styles.panel}>
        <View style={styles.panelTopRow}>
          <View style={styles.categoryPill}>
            <Text style={styles.categoryPillText}>LOCAL PICKUP</Text>
          </View>
          <View style={styles.actionCol}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={saved ? 'Unsave listing' : 'Save listing'}
              style={({ pressed }) => [styles.iconHit, pressed && styles.iconHitPressed]}
              hitSlop={8}
              onPress={() => void toggleSave()}>
              <Ionicons name={saved ? 'heart' : 'heart-outline'} size={22} color={saved ? '#DC2626' : ui.listingAccent} />
            </Pressable>
            {onGetDirections ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Get directions to store"
                style={({ pressed }) => [styles.iconHit, pressed && styles.iconHitPressed]}
                hitSlop={8}
                onPress={onGetDirections}>
                <Ionicons name="navigate-outline" size={22} color={ui.listingAccent} />
              </Pressable>
            ) : null}
          </View>
        </View>

        <Text style={styles.bodyTitle}>{listing.title}</Text>

        <View style={styles.ratingRow}>
          {ratingStats?.avg_rating != null && ratingStats.review_count > 0 ? (
            <>
              <View style={styles.ratingBadge}>
                <Text style={styles.ratingBadgeText}>{ratingStats.avg_rating.toFixed(1)}</Text>
              </View>
              <RatingStarsDisplay
                rating={ratingStats.avg_rating!}
                size={17}
                color={ui.marketCardStar}
                gap={4}
              />
              <Text style={styles.reviewHint}>
                {ratingStats.review_count} {ratingStats.review_count === 1 ? 'review' : 'reviews'}
              </Text>
            </>
          ) : (
            <>
              <RatingStarsDisplay rating={0} size={17} color={ui.marketCardStar} gap={4} />
              <Text style={styles.reviewHint}>No reviews yet</Text>
            </>
          )}
        </View>

        <Text
          style={[
            styles.price,
            listing.quantity == null ? styles.priceMbAfter : styles.priceMbBeforeQty,
          ]}>
          {formatListingPrice(listing.price_cents)}
        </Text>
        {listing.quantity != null ? (
          <Text
            style={[
              styles.quantityAvailable,
              listing.quantity === 0 && styles.quantitySoldOut,
            ]}>
            {listing.quantity === 0 ? 'Sold out' : `Available Stock: ${listing.quantity}`}
          </Text>
        ) : null}

        {listing.listing_type === 'preorder' && (
          <View style={styles.preorderSection}>
            <View style={styles.preorderBadgeRow}>
              <Ionicons name="time-outline" size={16} color={ui.listingAccent} />
              <Text style={styles.preorderBadgeLabel}>Pre-order</Text>
            </View>
            {listing.pickup_slots && listing.pickup_slots.length > 0 && (
              <View style={styles.preorderSlotsList}>
                <Text style={styles.preorderSlotsTitle}>Available pickup dates:</Text>
                {listing.pickup_slots.map((slot) => (
                  <View key={slot.id} style={styles.preorderSlotRow}>
                    <Ionicons name="calendar-outline" size={14} color={ui.listingAccent} />
                    <Text style={styles.preorderSlotText}>
                      {new Date(slot.pickup_date + 'T00:00:00').toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short' })}
                      {' · '}
                      {slot.start_time.slice(0, 5)} – {slot.end_time.slice(0, 5)}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        )}

        {isOwnListing ? (
          <View
            style={styles.addToCartBtnOwn}
            accessibilityRole="text"
            accessibilityLabel="Your listing — you cannot add your own listing to the cart">
            <Ionicons name="storefront-outline" size={20} color={ui.listingBody} />
            <Text style={styles.addToCartTextOwn}>Your listing</Text>
          </View>
        ) : (
          <Pressable
            ref={addToCartBtnRef}
            style={({ pressed }) => [styles.addToCartBtn, pressed && styles.addToCartBtnPressed]}
            accessibilityRole="button"
            accessibilityLabel="Add to cart"
            onPress={addToCart}>
            <Ionicons name="cart-outline" size={20} color="#FFFFFF" />
            <Text style={styles.addToCartText}>Add to cart</Text>
          </Pressable>
        )}

        <Pressable
          style={({ pressed }) => [styles.sellerRow, pressed && { opacity: 0.8 }]}
          onPress={listing.seller?.store?.id ? () => router.push({ pathname: '/store/[id]', params: { id: listing.seller!.store!.id } }) : undefined}
          accessibilityRole={listing.seller?.store?.id ? 'button' : 'text'}
          accessibilityLabel={listing.seller?.store?.id ? `View ${sellerStoreName(listing)} store` : undefined}>
          {listing.seller?.store?.image_url ? (
            <Image source={{ uri: listing.seller.store.image_url }} style={styles.sellerAvatar} contentFit="cover" />
          ) : (
            <View style={[styles.sellerAvatar, styles.sellerAvatarPlaceholder]}>
              <Text style={styles.sellerAvatarInitial}>{marketplaceSellerInitial(listing)}</Text>
            </View>
          )}
          <View style={styles.sellerTextCol}>
            <Text style={styles.sellerName}>{sellerStoreName(listing)}</Text>
          </View>
          {listing.seller?.store?.id ? (
            <Ionicons name="chevron-forward" size={18} color={ui.listingBody} />
          ) : null}
        </Pressable>

        {/* Social links — match store profile pills + brand icon colors */}
        {storeSocialLinks.length > 0 ? (
          <View style={styles.socialLinksRow}>
            {storeSocialLinks.map((item) => (
              <Pressable
                key={item.key}
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  void Linking.openURL(item.url);
                }}
                style={({ pressed }) => [styles.socialLinkBtn, pressed && { opacity: 0.7 }]}
                accessibilityRole="link"
                accessibilityLabel={`Open ${item.label}`}>
                <Ionicons name={item.icon} size={20} color={SOCIAL_BRAND_ICON_COLOR[item.key]} />
                <Text style={styles.socialLinkText}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {listing.description ? (
          <Text style={styles.description}>{listing.description}</Text>
        ) : (
          <Text style={styles.descriptionMuted}>No description provided.</Text>
        )}

        <View style={styles.metaBlock}>
          <View style={styles.metaLine}>
            <Ionicons name="location-outline" size={17} color={ui.listingAccent} style={styles.metaIcon} />
            <Text style={styles.metaText}>Pickup in your area</Text>
          </View>
          <View style={styles.metaLine}>
            <Ionicons name="time-outline" size={17} color={ui.listingAccent} style={styles.metaIcon} />
            <Text style={styles.metaText}>Made fresh to order</Text>
          </View>
        </View>

        {/* ── Reviews Section ── */}
        <View style={reviewStyles.section}>
          <View style={reviewStyles.headerRow}>
            <Text style={reviewStyles.heading}>Reviews</Text>
            {!isOwnListing && user ? (
              <Pressable
                onPress={() => {
                  if (!canReview) {
                    toast.info({
                      title: 'Purchase required',
                      message: 'You need to purchase this item before you can write a review.',
                    });
                    return;
                  }
                  setReviewFormVisible((v) => !v);
                }}
                accessibilityRole="button"
                accessibilityLabel={existingReview ? 'Edit your review' : 'Write a review'}
                style={({ pressed }) => [
                  reviewStyles.writeBtn,
                  !canReview && reviewStyles.writeBtnDisabled,
                  pressed && { opacity: 0.8 },
                ]}>
                <Ionicons name={existingReview ? 'create-outline' : 'add'} size={18} color="#FFFFFF" />
                <Text style={reviewStyles.writeBtnText}>
                  {existingReview ? 'Edit review' : 'Write a review'}
                </Text>
              </Pressable>
            ) : null}
          </View>

          {reviewFormVisible && canReview ? (
            <View style={reviewStyles.form}>
              <Text style={reviewStyles.formLabel}>Your rating</Text>
              <View style={reviewStyles.starPicker}>
                <RatingStarsPicker
                  value={reviewRating}
                  onChange={setReviewRating}
                  size={32}
                  color={ui.marketCardStar}
                  gap={8}
                />
              </View>
              <Text style={reviewStyles.formLabel}>Comment (optional)</Text>
              <TextInput
                value={reviewComment}
                onChangeText={setReviewComment}
                placeholder="Share your experience..."
                placeholderTextColor={ui.textMuted}
                multiline
                style={reviewStyles.textInput}
                maxLength={500}
              />
              <View style={reviewStyles.formActions}>
                <Pressable
                  onPress={handleSubmitReview}
                  disabled={reviewRating < 1 || reviewSubmitting}
                  style={({ pressed }) => [
                    reviewStyles.submitBtn,
                    (reviewRating < 1 || reviewSubmitting) && { opacity: 0.5 },
                    pressed && { opacity: 0.85 },
                  ]}
                  accessibilityRole="button">
                  {reviewSubmitting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={reviewStyles.submitBtnText}>
                      {existingReview ? 'Update review' : 'Submit review'}
                    </Text>
                  )}
                </Pressable>
                {existingReview ? (
                  <Pressable
                    onPress={handleDeleteReview}
                    accessibilityRole="button"
                    accessibilityLabel="Delete your review"
                    style={({ pressed }) => [reviewStyles.deleteBtn, pressed && { opacity: 0.8 }]}>
                    <Ionicons name="trash-outline" size={16} color={ui.danger} />
                    <Text style={reviewStyles.deleteBtnText}>Delete</Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ) : null}

          {reviews && reviews.length > 0 ? (
            <View style={reviewStyles.list}>
              {reviews.map((rev) => (
                <View key={rev.id} style={reviewStyles.card}>
                  <View style={reviewStyles.cardHeader}>
                    {rev.reviewer?.avatar_url ? (
                      <Image source={{ uri: rev.reviewer.avatar_url }} style={reviewStyles.avatar} contentFit="cover" />
                    ) : (
                      <View style={[reviewStyles.avatar, reviewStyles.avatarPlaceholder]}>
                        <Text style={reviewStyles.avatarInitial}>
                          {(rev.reviewer?.display_name?.[0] ?? '?').toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <View style={reviewStyles.cardHeaderText}>
                      <Text style={reviewStyles.reviewerName} numberOfLines={1}>
                        {rev.reviewer?.display_name?.trim() || 'Anonymous'}
                      </Text>
                      <View style={reviewStyles.cardStars}>
                        <RatingStarsDisplay
                          rating={rev.rating}
                          size={13}
                          color={ui.marketCardStar}
                          gap={3}
                        />
                        <Text style={reviewStyles.dateText}>
                          {new Date(rev.created_at).toLocaleDateString('en-SG', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })}
                        </Text>
                      </View>
                    </View>
                  </View>
                  {rev.comment ? (
                    <Text style={reviewStyles.commentText}>{rev.comment}</Text>
                  ) : null}
                </View>
              ))}
            </View>
          ) : !reviewFormVisible ? (
            <Text style={reviewStyles.emptyText}>No reviews yet. Be the first!</Text>
          ) : null}
        </View>
      </View>

    </View>
  );
}

export function ListingDetailLoading({ heroHeight }: { heroHeight: number }) {
  return (
    <View
      style={[
        styles.heroWrap,
        { height: heroHeight, justifyContent: 'center', alignItems: 'center', backgroundColor: ui.listingHeroBg },
      ]}>
      <ActivityIndicator size="large" color={ui.listingAccent} />
    </View>
  );
}

const styles = StyleSheet.create({
  toastRoot: { position: 'relative', zIndex: 50 },
  sheetHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 4,
  },
  sheetChromeBtn: {
    width: GLASS_CHROME_SIZE,
    height: GLASS_CHROME_SIZE,
    borderRadius: GLASS_CHROME_RADIUS,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sheetChromeHit: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroWrap: {
    width: '100%',
    position: 'relative',
    overflow: 'hidden',
    borderBottomLeftRadius: 0,
    borderBottomRightRadius: 0,
  },
  heroDots: {
    position: 'absolute',
    bottom: 14,
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
  },
  heroDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.4)',
  },
  heroDotActive: {
    backgroundColor: '#FFFFFF',
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  panel: {
    marginTop: -14,
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 12,
    backgroundColor: 'transparent',
  },
  panelTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  categoryPill: {
    backgroundColor: ui.listingCategoryPillBg,
    paddingVertical: 4,
    paddingHorizontal: 12,
    borderRadius: 9999,
    alignSelf: 'flex-start',
  },
  categoryPillText: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.55,
    textTransform: 'uppercase',
    color: ui.listingCategoryPillText,
  },
  bodyTitle: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '800',
    color: ui.listingTitle,
    marginBottom: 14,
    letterSpacing: -0.4,
  },
  actionCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  iconHit: {
    padding: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconHitPressed: {
    opacity: 0.65,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 18,
  },
  ratingBadge: {
    backgroundColor: ui.sellerDashboardAccent,
    paddingVertical: 6,
    paddingHorizontal: 11,
    borderRadius: 10,
  },
  ratingBadgeText: {
    fontSize: 15,
    lineHeight: 18,
    fontWeight: '800',
    color: ui.accentText,
  },
  reviewHint: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: ui.textMuted,
    flexShrink: 1,
  },
  price: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: '800',
    letterSpacing: -1.2,
    color: ui.sellerDashboardAccent,
  },
  priceMbAfter: {
    marginBottom: 18,
  },
  priceMbBeforeQty: {
    marginBottom: 6,
  },
  quantityAvailable: {
    fontSize: 15,
    fontWeight: '600',
    color: ui.sellerDashboardAccent,
    marginBottom: 18,
  },
  quantitySoldOut: {
    color: ui.sellerDashboardAccent,
  },
  preorderSection: {
    marginBottom: 18,
    gap: 10,
  },
  preorderBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(198, 40, 40, 0.08)',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  preorderBadgeLabel: {
    fontSize: 14,
    fontWeight: '800',
    color: ui.listingAccent,
    letterSpacing: 0.3,
  },
  preorderSlotsList: {
    gap: 6,
    paddingLeft: 4,
  },
  preorderSlotsTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: ui.listingTitle,
    marginBottom: 2,
  },
  preorderSlotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  preorderSlotText: {
    fontSize: 14,
    color: ui.listingBody,
    fontWeight: '500',
  },
  addToCartBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: ui.listingCta,
    borderRadius: 14,
    paddingVertical: 15,
    paddingHorizontal: 22,
    marginBottom: 28,
  },
  addToCartBtnPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.99 }],
  },
  addToCartBtnOwn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: ui.surface2,
    borderRadius: 14,
    paddingVertical: 15,
    paddingHorizontal: 22,
    marginBottom: 28,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: ui.listingDivider,
  },
  addToCartTextOwn: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    color: ui.listingBody,
  },
  addToCartText: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  sellerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingTop: 22,
    marginTop: 8,
    marginBottom: 22,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: ui.listingDivider,
  },
  sellerAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: ui.surface2,
  },
  sellerAvatarPlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: ui.border,
  },
  sellerAvatarInitial: {
    fontSize: 18,
    fontWeight: '700',
    color: ui.listingBody,
  },
  sellerTextCol: {
    flex: 1,
    minWidth: 0,
  },
  sellerName: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '700',
    color: ui.listingTitle,
  },
  /** Same layout as store profile `socialSection` — single centered row (no wrap). Panel is 24px; -4 horizontal margin matches store’s 20px inset. */
  socialLinksRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: -4,
    marginTop: -10,
    paddingTop: 0,
    marginBottom: 32,
  },
  socialLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: ui.border,
    backgroundColor: ui.surface,
  },
  socialLinkText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#000000',
  },
  description: {
    fontSize: 15,
    lineHeight: 24,
    color: ui.listingBody,
    marginBottom: 20,
  },
  descriptionMuted: {
    fontSize: 15,
    lineHeight: 24,
    color: ui.textMuted,
    fontStyle: 'italic',
    marginBottom: 20,
  },
  metaBlock: {
    gap: 12,
    paddingTop: 4,
  },
  metaLine: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  metaIcon: {
    marginTop: 2,
  },
  metaText: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: ui.listingBody,
    flex: 1,
  },
});

const toastStyles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  card: {
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.08)',
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.1,
    shadowRadius: 24,
    elevation: 8,
  },
  topRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'flex-start',
  },
  thumbWrap: {
    width: 48,
    height: 48,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: ui.surface2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.06)',
  },
  thumb: {
    width: '100%',
    height: '100%',
  },
  thumbBadge: {
    position: 'absolute',
    right: 3,
    bottom: 3,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: TOAST_SUCCESS,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: TOAST_SUCCESS,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: { flex: 1, minWidth: 0, gap: 3, paddingTop: 1 },
  eyebrow: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '800',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
    color: TOAST_SUCCESS,
  },
  itemTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    color: ui.listingTitle,
  },
  meta: {
    fontSize: 12,
    lineHeight: 16,
    color: ui.textMuted,
    fontWeight: '600',
  },
  dismissBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    marginTop: -2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.04)',
  },
  dismissBtnPressed: { opacity: 0.75 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 14 },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: ui.listingCta,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  primaryBtnPressed: { opacity: 0.92, transform: [{ scale: 0.99 }] },
  primaryBtnText: { fontSize: 15, lineHeight: 20, fontWeight: '800', color: '#FFFFFF' },
  primaryChevron: { marginLeft: 2, opacity: 0.95 },
  secondaryBtn: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.12)',
    backgroundColor: 'rgba(0, 0, 0, 0.03)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnPressed: { opacity: 0.9, transform: [{ scale: 0.99 }] },
  secondaryBtnText: { fontSize: 15, lineHeight: 20, fontWeight: '800', color: ui.textMuted },
});

const reviewStyles = StyleSheet.create({
  section: {
    marginTop: 28,
    paddingTop: 22,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: ui.listingDivider,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  heading: {
    fontSize: 20,
    fontWeight: '800',
    color: ui.listingTitle,
    letterSpacing: -0.3,
  },
  writeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: ui.listingCta,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 12,
  },
  writeBtnDisabled: {
    opacity: 0.45,
  },
  writeBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  gateHint: {
    fontSize: 13,
    fontWeight: '500',
    color: ui.textMuted,
    fontStyle: 'italic',
    marginBottom: 12,
  },
  form: {
    backgroundColor: 'rgba(0, 0, 0, 0.03)',
    borderRadius: 14,
    padding: 16,
    marginBottom: 18,
    gap: 10,
  },
  formLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: ui.listingTitle,
  },
  starPicker: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 4,
  },
  textInput: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.08)',
    padding: 12,
    fontSize: 14,
    lineHeight: 20,
    color: ui.listingTitle,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  formActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  submitBtn: {
    flex: 1,
    backgroundColor: ui.listingCta,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  deleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(220, 38, 38, 0.2)',
    backgroundColor: 'rgba(220, 38, 38, 0.06)',
  },
  deleteBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: ui.danger,
  },
  list: {
    gap: 12,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(0, 0, 0, 0.06)',
    padding: 14,
    gap: 10,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.04, shadowRadius: 4 },
      android: { elevation: 1 },
      default: {},
    }),
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: ui.surface2,
  },
  avatarPlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: ui.border,
  },
  avatarInitial: {
    fontSize: 14,
    fontWeight: '700',
    color: ui.listingBody,
  },
  cardHeaderText: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  reviewerName: {
    fontSize: 14,
    fontWeight: '700',
    color: ui.listingTitle,
  },
  cardStars: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
  },
  dateText: {
    fontSize: 12,
    fontWeight: '500',
    color: ui.textMuted,
    marginLeft: 6,
  },
  commentText: {
    fontSize: 14,
    lineHeight: 20,
    color: ui.listingBody,
    paddingLeft: 46,
  },
  emptyText: {
    fontSize: 14,
    fontWeight: '500',
    color: ui.textMuted,
    fontStyle: 'italic',
    textAlign: 'center',
    paddingVertical: 16,
  },
});
