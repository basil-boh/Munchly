import { Ionicons } from '@expo/vector-icons';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    Animated,
    Platform,
    Pressable,
    StyleSheet,
    Text,
    View,
    type ViewStyle,
} from 'react-native';

import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useCart } from '@/contexts/CartContext';
import { ensureUserProfile, isListingSaved, saveListing, unsaveListing } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import { marketplaceSellerInitial, marketplaceSellerLabel } from '@/lib/marketplaceSeller';
import type { Listing } from '@/lib/types';

/** Design: hero height / screen width (matches listing detail screen). */
export const LISTING_DETAIL_HERO_HEIGHT_RATIO = 487.5 / 390;

const TOAST_SUCCESS = '#22C55E';

const GLASS_CHROME_SIZE = 44;
const GLASS_CHROME_RADIUS = GLASS_CHROME_SIZE / 2;

export function formatListingPrice(cents: number): string {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

function sellerDisplayName(listing: Listing): string {
  return marketplaceSellerLabel(listing, 'Home cook');
}

function sellerSubtitle(listing: Listing): string {
  if (listing.seller?.display_name?.trim()) return listing.seller.display_name;
  return 'Local seller';
}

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
              {data.quantity > 1 ? `Qty ${data.quantity} · ` : ''}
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
};

/**
 * Shared listing body: hero + main panel (matches marketplace listing detail, without “more from seller”).
 */
export function ListingDetailContent({ listing, variant, heroHeight, onCloseSheet, onAddedToCart, onGetDirections }: Props) {
  const router = useRouter();
  const { user } = useAuth();
  const { addItem, items: cartItems, itemCount } = useCart();
  const [saved, setSaved] = useState(false);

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
      Alert.alert('Your listing', 'You can’t save your own listing.');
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
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Try again.');
    }
  }, [user, listing, saved, router]);

  const addToCart = useCallback(() => {
    addItem(listing);
    const newQty = (cartItems.find((i) => i.listingId === listing.id)?.quantity ?? 0) + 1;
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    onAddedToCart?.({
      title: listing.title,
      quantity: newQty,
      cartCount: itemCount + 1,
      imageUrl: listing.image_url ?? null,
    });
  }, [addItem, listing, cartItems, itemCount, onAddedToCart]);

  return (
    <View style={styles.toastRoot}>
      {variant === 'sheet' && onCloseSheet ? <ListingSheetDismiss onPress={onCloseSheet} /> : null}

      <View style={[styles.heroWrap, { height: heroHeight, backgroundColor: ui.listingHeroBg }]}>
        <Image source={{ uri: listing.image_url }} style={StyleSheet.absoluteFillObject} contentFit="cover" />
      </View>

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
              <Ionicons name={saved ? 'heart' : 'heart-outline'} size={22} color={saved ? ui.listingStar : ui.listingAccent} />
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
          <View style={styles.ratingBadge}>
            <Text style={styles.ratingBadgeText}>5.0</Text>
          </View>
          <View style={styles.starsRow}>
            {[0, 1, 2, 3, 4].map((i) => (
              <Ionicons key={i} name="star" size={17} color={ui.marketCardStar} />
            ))}
          </View>
          <Text style={styles.reviewHint}>Reviews coming soon</Text>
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
            {listing.quantity === 0 ? 'Sold out' : `${listing.quantity} available`}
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

        <Pressable
          style={({ pressed }) => [styles.addToCartBtn, pressed && styles.addToCartBtnPressed]}
          accessibilityRole="button"
          accessibilityLabel="Add to cart"
          onPress={addToCart}>
          <Ionicons name="cart-outline" size={20} color="#FFFFFF" />
          <Text style={styles.addToCartText}>Add to cart</Text>
        </Pressable>

        <View style={styles.sellerRow}>
          {listing.seller?.avatar_url ? (
            <Image source={{ uri: listing.seller.avatar_url }} style={styles.sellerAvatar} contentFit="cover" />
          ) : (
            <View style={[styles.sellerAvatar, styles.sellerAvatarPlaceholder]}>
              <Text style={styles.sellerAvatarInitial}>{marketplaceSellerInitial(listing)}</Text>
            </View>
          )}
          <View style={styles.sellerTextCol}>
            <Text style={styles.sellerName}>{sellerDisplayName(listing)}</Text>
            <Text style={styles.sellerSub}>{sellerSubtitle(listing)}</Text>
          </View>
        </View>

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
    borderBottomLeftRadius: 20,
    borderBottomRightRadius: 20,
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
    backgroundColor: ui.listingPrice,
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
  starsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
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
    color: ui.listingPrice,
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
    color: ui.listingBody,
    marginBottom: 18,
  },
  quantitySoldOut: {
    color: ui.danger,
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
    ...Platform.select({
      ios: {
        shadowColor: ui.listingCta,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.28,
        shadowRadius: 12,
      },
      android: { elevation: 4 },
      default: {},
    }),
  },
  addToCartBtnPressed: {
    opacity: 0.92,
    transform: [{ scale: 0.99 }],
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
  sellerSub: {
    fontSize: 13,
    lineHeight: 18,
    color: ui.listingBody,
    marginTop: 2,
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
