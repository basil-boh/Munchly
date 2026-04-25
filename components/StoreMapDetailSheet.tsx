import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import {
  GlassContainer,
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from 'expo-glass-effect';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ListingSheetDismiss } from '@/components/ListingDetailContent';
import { RatingStarsDisplay } from '@/components/RatingStars';
import { ui } from '@/components/ui/theme';
import {
  fetchListingsByStoreOwnerId,
  fetchSellerCombinedRatingStats,
  fetchStoreById,
} from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import type { Listing, Store, StoreMapPin } from '@/lib/types';

const BANNER_ASPECT = 16 / 7;
const PROFILE_SIZE = 88;
const LISTING_THUMB = 132;

type Props = {
  pin: StoreMapPin | null;
  onClose: () => void;
  onOpenStore: (storeId: string) => void;
  onOpenListing?: (listingId: string) => void;
  onGetDirections?: (coords: { latitude: number; longitude: number }) => void;
};

function formatSgd(cents: number) {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

/**
 * Form sheet over the map for a store pin. Same iOS/Android presentation as
 * {@link ListingMapDetailSheet} — native form sheet on iOS, slide-up modal on
 * Android with a translucent backdrop.
 */
export function StoreMapDetailSheet({
  pin,
  onClose,
  onOpenStore,
  onOpenListing,
  onGetDirections,
}: Props) {
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const bannerHeight = winW / BANNER_ASPECT;

  const [store, setStore] = useState<Store | null>(null);
  const [listings, setListings] = useState<Listing[]>([]);
  const [stats, setStats] = useState<{ avg_rating: number | null; review_count: number }>({
    avg_rating: null,
    review_count: 0,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!pin?.id || !isSupabaseConfigured) {
      setStore(null);
      setListings([]);
      setStats({ avg_rating: null, review_count: 0 });
      setError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const s = await fetchStoreById(pin.id);
        if (cancelled) return;
        if (!s) {
          setStore(null);
          setLoading(false);
          return;
        }
        setStore(s);
        const [ls, st] = await Promise.all([
          fetchListingsByStoreOwnerId(s.owner_id),
          fetchSellerCombinedRatingStats(s.owner_id, s.id),
        ]);
        if (cancelled) return;
        setListings(ls);
        setStats(st);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pin?.id]);

  if (!pin) return null;

  const liquidGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();
  const nativeGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable();

  const ratingValue = stats.avg_rating ?? 0;
  const hasRating = stats.review_count > 0 && stats.avg_rating != null;

  const body = (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
      <View style={[styles.bannerWrap, { height: bannerHeight }]}>
        {store?.banner_url || pin.image_url ? (
          <Image
            source={{ uri: store?.banner_url ?? pin.image_url }}
            style={StyleSheet.absoluteFillObject}
            contentFit="cover"
          />
        ) : (
          <View style={[StyleSheet.absoluteFillObject, styles.bannerFallback]} />
        )}
        <ListingSheetDismiss onPress={onClose} />
      </View>

      <View style={styles.profileRow}>
        <View style={styles.profileImgWrap}>
          {pin.image_url ? (
            <Image source={{ uri: pin.image_url }} style={styles.profileImg} contentFit="cover" />
          ) : (
            <View style={[styles.profileImg, styles.profileImgFallback]}>
              <Text style={styles.profileImgInitial}>
                {(pin.name?.[0] ?? '?').toUpperCase()}
              </Text>
            </View>
          )}
        </View>
        <View style={styles.profileTextCol}>
          <Text style={styles.storeName} numberOfLines={2}>
            {pin.name || store?.name || 'Store'}
          </Text>
          {pin.location ? (
            <View style={styles.locationRow}>
              <Ionicons name="location-outline" size={13} color={ui.textMuted} />
              <Text style={styles.locationText} numberOfLines={1}>
                {pin.location}
              </Text>
            </View>
          ) : null}
          {hasRating ? (
            <View style={styles.ratingRow}>
              <RatingStarsDisplay rating={ratingValue} size={12} color={ui.marketCardStar} gap={2} />
              <Text style={styles.ratingText}>
                {ratingValue.toFixed(1)} · {stats.review_count}{' '}
                {stats.review_count === 1 ? 'review' : 'reviews'}
              </Text>
            </View>
          ) : null}
        </View>
      </View>

      {loading ? (
        <View style={styles.loadingBlock}>
          <ActivityIndicator color={ui.accent} />
        </View>
      ) : error ? (
        <View style={styles.errorBlock}>
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : (
        <>
          {store?.description ? (
            <Text style={styles.description}>{store.description}</Text>
          ) : null}

          {listings.length > 0 ? (
            <>
              <Text style={styles.sectionLabel}>
                {listings.length} {listings.length === 1 ? 'listing' : 'listings'}
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.listingRow}>
                {listings.slice(0, 8).map((l) => (
                  <Pressable
                    key={l.id}
                    onPress={() => onOpenListing?.(l.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`Open ${l.title}`}
                    style={({ pressed }) => [styles.listingCard, pressed && { opacity: 0.86 }]}>
                    <Image
                      source={{ uri: l.image_url }}
                      style={styles.listingThumb}
                      contentFit="cover"
                    />
                    <Text style={styles.listingTitle} numberOfLines={2}>
                      {l.title}
                    </Text>
                    <Text style={styles.listingPrice}>{formatSgd(l.price_cents)}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </>
          ) : null}

          <View style={styles.ctaRow}>
            <Pressable
              onPress={() => {
                onClose();
                onOpenStore(pin.id);
              }}
              accessibilityRole="button"
              accessibilityLabel="View full store"
              style={({ pressed }) => [styles.primaryCta, pressed && { opacity: 0.9 }]}>
              <Text style={styles.primaryCtaText}>View full store</Text>
              <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
            </Pressable>
            {onGetDirections ? (
              <Pressable
                onPress={() =>
                  onGetDirections({ latitude: pin.latitude, longitude: pin.longitude })
                }
                accessibilityRole="button"
                accessibilityLabel="Get directions"
                style={({ pressed }) => [styles.secondaryCta, pressed && { opacity: 0.86 }]}>
                <Ionicons name="navigate-outline" size={16} color={ui.accent} />
                <Text style={styles.secondaryCtaText}>Directions</Text>
              </Pressable>
            ) : null}
          </View>
        </>
      )}
    </ScrollView>
  );

  const iosBody = nativeGlass ? (
    <GlassContainer style={styles.flex} spacing={liquidGlass ? 12 : undefined}>
      <GlassView
        glassEffectStyle={liquidGlass ? 'clear' : 'regular'}
        isInteractive
        colorScheme="light"
        tintColor={liquidGlass ? 'rgba(255,255,255,0.4)' : '#ffffff'}
        style={styles.flex}>
        {body}
      </GlassView>
    </GlassContainer>
  ) : (
    <View style={[styles.flex, styles.iosFallbackBg]}>{body}</View>
  );

  const androidBody = (
    <BlurView intensity={55} tint="light" style={styles.flex}>
      <View style={styles.androidInner}>{body}</View>
    </BlurView>
  );

  return (
    <Modal
      visible
      animationType="slide"
      transparent={Platform.OS === 'android'}
      presentationStyle={Platform.OS === 'ios' ? 'formSheet' : 'fullScreen'}
      onRequestClose={onClose}>
      {Platform.OS === 'ios' ? (
        <View style={styles.iosRoot}>{iosBody}</View>
      ) : (
        <View style={styles.androidRoot}>
          <Pressable
            style={styles.androidBackdrop}
            onPress={onClose}
            accessibilityLabel="Dismiss sheet"
          />
          <View style={styles.androidCard}>{androidBody}</View>
        </View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  iosRoot: { flex: 1, backgroundColor: 'transparent' },
  iosFallbackBg: { backgroundColor: ui.screenBg },
  androidRoot: { flex: 1, justifyContent: 'flex-end' },
  androidBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  androidCard: {
    maxHeight: '92%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: 'hidden',
  },
  androidInner: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.78)',
  },
  bannerWrap: {
    width: '100%',
    backgroundColor: 'rgba(32,26,24,0.06)',
  },
  bannerFallback: {
    backgroundColor: 'rgba(32,26,24,0.08)',
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 20,
    marginTop: -PROFILE_SIZE / 2,
  },
  profileImgWrap: {
    width: PROFILE_SIZE,
    height: PROFILE_SIZE,
    borderRadius: PROFILE_SIZE / 2,
    backgroundColor: '#FFFFFF',
    padding: 3,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 0.12,
        shadowRadius: 8,
      },
      android: { elevation: 4 },
    }),
  },
  profileImg: {
    width: '100%',
    height: '100%',
    borderRadius: (PROFILE_SIZE - 6) / 2,
    backgroundColor: 'rgba(32,26,24,0.06)',
  },
  profileImgFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileImgInitial: {
    fontSize: 28,
    fontWeight: '800',
    color: ui.marketCardTitle,
  },
  profileTextCol: {
    flex: 1,
    minWidth: 0,
    paddingTop: PROFILE_SIZE / 2 - 4,
    gap: 4,
  },
  storeName: {
    fontSize: 20,
    fontWeight: '800',
    color: ui.marketCardTitle,
    letterSpacing: -0.3,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  locationText: {
    fontSize: 13,
    fontWeight: '500',
    color: ui.textMuted,
    flex: 1,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  ratingText: {
    fontSize: 12,
    fontWeight: '700',
    color: ui.marketCardTitle,
  },
  loadingBlock: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  errorBlock: {
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  errorText: {
    fontSize: 14,
    color: ui.textMuted,
    textAlign: 'center',
  },
  description: {
    marginTop: 18,
    paddingHorizontal: 20,
    fontSize: 14,
    lineHeight: 20,
    color: ui.listingBody,
    fontWeight: '500',
  },
  sectionLabel: {
    marginTop: 22,
    paddingHorizontal: 20,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    color: ui.textMuted,
  },
  listingRow: {
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 12,
  },
  listingCard: {
    width: LISTING_THUMB,
    gap: 6,
  },
  listingThumb: {
    width: LISTING_THUMB,
    height: LISTING_THUMB,
    borderRadius: 14,
    backgroundColor: 'rgba(32,26,24,0.06)',
  },
  listingTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: ui.marketCardTitle,
  },
  listingPrice: {
    fontSize: 13,
    fontWeight: '800',
    color: ui.marketCardPrice,
  },
  ctaRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 20,
    marginTop: 22,
  },
  primaryCta: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: ui.accent,
    paddingVertical: 14,
    borderRadius: 14,
  },
  primaryCtaText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  secondaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(234, 88, 12, 0.35)',
  },
  secondaryCtaText: {
    fontSize: 14,
    fontWeight: '700',
    color: ui.accent,
  },
});
