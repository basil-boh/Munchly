import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ListingCard } from '@/components/ListingCard';
import { RatingStarsDisplay, RatingStarsPicker } from '@/components/RatingStars';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import {
  deleteStoreReview,
  ensureUserProfile,
  fetchListingsByStoreOwnerId,
  fetchSavedListingIds,
  fetchSellerCombinedRatingStats,
  fetchStoreById,
  fetchStoreReviews,
  hasPurchasedFromStore,
  saveListing,
  unsaveListing,
  upsertStoreReview,
} from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import { toast } from '@/lib/toast';
import type { Listing, Store, StoreReview } from '@/lib/types';

const BANNER_ASPECT = 16 / 7;
const AVATAR_SIZE = 80;
const AVATAR_BORDER = 3;

const GLASS_BACK_SIZE = 44;
const GLASS_BACK_RADIUS = GLASS_BACK_SIZE / 2;

/** Same chrome as marketplace listing detail (`listing/[id].tsx`). */
function BackButtonChrome({ children, style }: { children: ReactNode; style?: ViewStyle | ViewStyle[] }) {
  const useNativeGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable();
  if (useNativeGlass) {
    return (
      <GlassView glassEffectStyle="regular" isInteractive style={style}>
        {children}
      </GlassView>
    );
  }
  return <View style={[style, s.backGlassFallback]}>{children}</View>;
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleDateString('en-SG', { day: 'numeric', month: 'short', year: 'numeric' });
}

type SocialPlatform = { key: string; icon: 'logo-tiktok' | 'logo-instagram' | 'logo-facebook'; label: string };
const SOCIALS: SocialPlatform[] = [
  { key: 'tiktok', icon: 'logo-tiktok', label: 'TikTok' },
  { key: 'instagram', icon: 'logo-instagram', label: 'Instagram' },
  { key: 'meta', icon: 'logo-facebook', label: 'Facebook' },
];

/** Brand-aligned icon tints (Ionicons logos are single-color). */
const SOCIAL_BRAND_ICON_COLOR: Record<string, string> = {
  tiktok: '#000000',
  instagram: '#E4405F',
  meta: '#1877F2',
};

function SocialButton({ url, platform }: { url: string; platform: SocialPlatform }) {
  const iconColor = SOCIAL_BRAND_ICON_COLOR[platform.key] ?? '#000000';
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`Open ${platform.label}`}
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        void Linking.openURL(url);
      }}
      style={({ pressed }) => [s.socialBtn, pressed && { opacity: 0.7 }]}>
      <Ionicons name={platform.icon} size={20} color={iconColor} />
      <Text style={s.socialBtnText}>{platform.label}</Text>
    </Pressable>
  );
}

function ReviewCard({
  review,
  onEdit,
  onDelete,
  deleting,
}: {
  review: StoreReview;
  onEdit?: () => void;
  onDelete?: () => void;
  deleting?: boolean;
}) {
  const showActions = !!onEdit || !!onDelete;
  return (
    <View style={s.reviewCard}>
      <View style={s.reviewHeader}>
        {review.reviewer?.avatar_url ? (
          <Image source={{ uri: review.reviewer.avatar_url }} style={s.reviewAvatar} contentFit="cover" />
        ) : (
          <View style={[s.reviewAvatar, s.reviewAvatarPlaceholder]}>
            <Text style={s.reviewAvatarInitial}>
              {(review.reviewer?.display_name ?? '?')[0].toUpperCase()}
            </Text>
          </View>
        )}
        <View style={s.reviewHeaderText}>
          <Text style={s.reviewerName} numberOfLines={1}>
            {review.reviewer?.display_name ?? 'Anonymous'}
          </Text>
          <Text style={s.reviewDate}>{formatDate(review.created_at)}</Text>
        </View>
        <View style={s.reviewRightCol}>
          <RatingStarsDisplay rating={review.rating} size={14} color={ui.listingStar} gap={2} />
          {showActions ? (
            <View style={s.reviewActionsRow}>
              {onEdit ? (
                <Pressable
                  onPress={onEdit}
                  disabled={deleting}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Edit your review"
                  style={({ pressed }) => [s.reviewActionIcon, pressed && { opacity: 0.6 }]}>
                  <Ionicons name="create-outline" size={16} color={ui.accent} />
                </Pressable>
              ) : null}
              {onDelete ? (
                <Pressable
                  onPress={onDelete}
                  disabled={deleting}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel="Delete your review"
                  style={({ pressed }) => [s.reviewActionIcon, deleting && { opacity: 0.5 }, pressed && { opacity: 0.6 }]}>
                  {deleting ? (
                    <ActivityIndicator color={ui.danger} size="small" />
                  ) : (
                    <Ionicons name="trash-outline" size={16} color={ui.danger} />
                  )}
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      </View>
      {review.comment ? <Text style={s.reviewComment}>{review.comment}</Text> : null}
    </View>
  );
}

export default function StoreScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const { user } = useAuth();

  const [store, setStore] = useState<Store | null>(null);
  const [loading, setLoading] = useState(true);
  const [listings, setListings] = useState<Listing[]>([]);
  const [ratingStats, setRatingStats] = useState<{ avg_rating: number | null; review_count: number }>({
    avg_rating: null,
    review_count: 0,
  });
  const [reviews, setReviews] = useState<StoreReview[]>([]);
  const [canReview, setCanReview] = useState(false);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewComment, setReviewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [deletingReview, setDeletingReview] = useState(false);
  /** When the user already has a review, the form stays collapsed behind a
   *  compact summary card; setting this true reveals the editor. */
  const [editingMyReview, setEditingMyReview] = useState(false);
  const [savedListingIds, setSavedListingIds] = useState<Set<string>>(() => new Set());

  const bannerHeight = screenWidth / BANNER_ASPECT;

  const loadSavedListingIds = useCallback(async () => {
    if (!user?.id || !isSupabaseConfigured) {
      setSavedListingIds(new Set());
      return;
    }
    try {
      const ids = await fetchSavedListingIds(user.id);
      setSavedListingIds(ids);
    } catch {
      setSavedListingIds(new Set());
    }
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      void loadSavedListingIds();
    }, [loadSavedListingIds]),
  );

  const handleToggleListingSave = useCallback(
    async (listing: Listing) => {
      if (!isSupabaseConfigured) return;
      if (!user) {
        Alert.alert('Sign in required', 'Sign in to save listings to your list.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Sign in', onPress: () => router.push('/login') },
        ]);
        return;
      }
      if (listing.seller_id === user.id) {
        toast.info({ title: 'Your listing', message: 'You can’t save your own listing.' });
        return;
      }
      const isSaved = savedListingIds.has(listing.id);
      try {
        const fallbackName = user.email?.split('@')[0]?.trim() || 'You';
        await ensureUserProfile(user.id, fallbackName);
        if (isSaved) {
          await unsaveListing(user.id, listing.id);
          setSavedListingIds((prev) => {
            const next = new Set(prev);
            next.delete(listing.id);
            return next;
          });
        } else {
          await saveListing(user.id, listing.id);
          setSavedListingIds((prev) => new Set(prev).add(listing.id));
        }
      } catch (e) {
        toast.error({ title: 'Could not save', message: e instanceof Error ? e.message : 'Try again.' });
      }
    },
    [user, savedListingIds, router],
  );

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const s = await fetchStoreById(id);
      setStore(s);
      if (!s) return;
      const [listingsRes, statsRes, reviewsRes] = await Promise.all([
        fetchListingsByStoreOwnerId(s.owner_id),
        fetchSellerCombinedRatingStats(s.owner_id, s.id),
        fetchStoreReviews(s.id),
      ]);
      setListings(listingsRes);
      setRatingStats(statsRes);
      setReviews(reviewsRes);

      if (user?.id && user.id !== s.owner_id) {
        const purchased = await hasPurchasedFromStore(user.id, s.owner_id);
        setCanReview(purchased);
        const existing = reviewsRes.find((r) => r.reviewer_id === user.id);
        if (existing) {
          setReviewRating(existing.rating);
          setReviewComment(existing.comment ?? '');
        }
      }
    } catch (e) {
      console.warn('[StoreScreen] load error:', e);
    } finally {
      setLoading(false);
    }
  }, [id, user?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const socialLinks = useMemo(() => {
    if (!store) return [];
    const urls: { platform: SocialPlatform; url: string }[] = [];
    if (store.tiktok_url) urls.push({ platform: SOCIALS[0], url: store.tiktok_url });
    if (store.instagram_url) urls.push({ platform: SOCIALS[1], url: store.instagram_url });
    if (store.meta_url) urls.push({ platform: SOCIALS[2], url: store.meta_url });
    return urls;
  }, [store]);

  const isOwnStore = user?.id === store?.owner_id;

  const existingStoreReview = useMemo(
    () => (user?.id ? reviews.find((r) => r.reviewer_id === user.id) ?? null : null),
    [reviews, user?.id],
  );

  /** Purchasers can add a review; anyone with an existing row can edit or delete. */
  const showReviewForm = Boolean(user && !isOwnStore && (canReview || existingStoreReview));

  const onBackFallback = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)/(marketplace)' as const);
  }, [router]);

  async function submitReview() {
    if (!user?.id || !store) return;
    if (reviewRating < 1) {
      toast.error({ title: 'Rating required', message: 'Tap the stars to rate this store.' });
      return;
    }
    setSubmittingReview(true);
    try {
      await upsertStoreReview({
        store_id: store.id,
        reviewer_id: user.id,
        rating: reviewRating,
        comment: reviewComment.trim() || null,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      const [statsRes, reviewsRes] = await Promise.all([
        fetchSellerCombinedRatingStats(store.owner_id, store.id),
        fetchStoreReviews(store.id),
      ]);
      setRatingStats(statsRes);
      setReviews(reviewsRes);
      setEditingMyReview(false);
    } catch (e) {
      toast.error({ title: 'Could not submit review', message: e instanceof Error ? e.message : 'Try again.' });
    } finally {
      setSubmittingReview(false);
    }
  }

  const handleDeleteStoreReview = useCallback(() => {
    if (!existingStoreReview || !store || !user?.id) return;
    Alert.alert('Delete your review?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setDeletingReview(true);
          try {
            await deleteStoreReview(existingStoreReview.id, user.id);
            setReviewRating(0);
            setReviewComment('');
            const [statsRes, reviewsRes] = await Promise.all([
              fetchSellerCombinedRatingStats(store.owner_id, store.id),
              fetchStoreReviews(store.id),
            ]);
            setRatingStats(statsRes);
            setReviews(reviewsRes);
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          } catch (e) {
            toast.error({ title: 'Could not delete', message: e instanceof Error ? e.message : 'Try again.' });
          } finally {
            setDeletingReview(false);
          }
        },
      },
    ]);
  }, [existingStoreReview, store, user?.id]);

  if (loading) {
    return (
      <View style={[s.center, { paddingTop: insets.top + 60 }]}>
        <ActivityIndicator size="large" color={ui.accent} />
      </View>
    );
  }

  if (!store) {
    return (
      <View style={[s.center, { paddingTop: insets.top + 60 }]}>
        <Ionicons name="storefront-outline" size={48} color={ui.textMuted} />
        <Text style={s.emptyText}>Store not found</Text>
        <Pressable onPress={onBackFallback} style={({ pressed }) => [s.backLink, pressed && { opacity: 0.7 }]}>
          <Text style={s.backLinkText}>Go back</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={[s.root, { paddingBottom: insets.bottom }]}>
      <ScrollView
        contentContainerStyle={s.scrollContent}
        showsVerticalScrollIndicator={false}>

        {/* Banner */}
        <View style={[s.bannerWrap, { height: bannerHeight }]}>
          {store.banner_url ? (
            <Image source={{ uri: store.banner_url }} style={StyleSheet.absoluteFillObject} contentFit="cover" />
          ) : (
            <LinearGradient
              colors={[ui.marketHeroFrom, ui.marketHeroTo]}
              style={StyleSheet.absoluteFillObject}
            />
          )}
          <LinearGradient
            colors={['rgba(0,0,0,0.35)', 'transparent']}
            style={[StyleSheet.absoluteFillObject, { height: insets.top + 56 }]}
          />
        </View>

        {/* Back button — same glass + accent chevron as marketplace listing detail */}
        <View style={[s.backBtnWrap, { top: insets.top + 6, left: Math.max(insets.left, 8) }]}>
          <BackButtonChrome style={s.glassBackButton}>
            <Pressable
              onPress={onBackFallback}
              accessibilityRole="button"
              accessibilityLabel="Back"
              hitSlop={12}
              style={s.backHit}>
              <Ionicons name="chevron-back" size={26} color={ui.listingAccent} />
            </Pressable>
          </BackButtonChrome>
        </View>

        {/* Store header — avatar overlaps banner */}
        <View style={[s.headerSection, { marginTop: -AVATAR_SIZE / 2 }]}>
          <View style={s.avatarOuter}>
            {store.image_url ? (
              <Image source={{ uri: store.image_url }} style={s.avatarImg} contentFit="cover" />
            ) : (
              <View style={[s.avatarImg, s.avatarPlaceholder]}>
                <Text style={s.avatarInitial}>{store.name[0]?.toUpperCase() ?? '?'}</Text>
              </View>
            )}
          </View>
          <Text style={s.storeName}>{store.name}</Text>
          {store.location ? (
            <View style={s.locationRow}>
              <Ionicons name="location-outline" size={14} color={ui.textMuted} />
              <Text style={s.locationText}>{store.location}</Text>
            </View>
          ) : null}
          <View style={s.ratingRow}>
            {ratingStats.avg_rating != null ? (
              <>
                <RatingStarsDisplay rating={ratingStats.avg_rating} size={16} color={ui.listingStar} />
                <Text style={s.ratingText}>
                  {ratingStats.avg_rating.toFixed(1)} ({ratingStats.review_count})
                </Text>
              </>
            ) : (
              <Text style={s.ratingText}>No reviews yet</Text>
            )}
          </View>
        </View>

        {/* Social links */}
        {socialLinks.length > 0 ? (
          <View style={s.socialSection}>
            {socialLinks.map(({ platform, url }) => (
              <SocialButton key={platform.key} url={url} platform={platform} />
            ))}
          </View>
        ) : null}

        {/* Description */}
        {store.description ? (
          <View style={s.descriptionSection}>
            <Text style={s.sectionTitle}>About</Text>
            <Text style={s.descriptionText}>{store.description}</Text>
          </View>
        ) : null}

        {/* Private dining */}
        {store.private_dining_enabled && !isOwnStore ? (
          <View style={s.privateDiningSection}>
            <View style={s.privateDiningCard}>
              <View style={s.privateDiningHeader}>
                <View style={s.privateDiningIcon}>
                  <Ionicons name="wine-outline" size={22} color={ui.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.privateDiningTitle}>Private dining</Text>
                  <Text style={s.privateDiningSub}>
                    {store.private_dining_min_party_size != null && store.private_dining_max_party_size != null
                      ? `Parties of ${store.private_dining_min_party_size}–${store.private_dining_max_party_size}`
                      : store.private_dining_min_party_size != null
                        ? `Min party of ${store.private_dining_min_party_size}`
                        : store.private_dining_max_party_size != null
                          ? `Up to ${store.private_dining_max_party_size} guests`
                          : 'Bookable for special occasions'}
                  </Text>
                </View>
              </View>
              {store.private_dining_description ? (
                <Text style={s.privateDiningBody}>{store.private_dining_description}</Text>
              ) : null}
              <Pressable
                onPress={() => {
                  if (!user) {
                    Alert.alert('Sign in required', 'Sign in to make a reservation.', [
                      { text: 'Cancel', style: 'cancel' },
                      { text: 'Sign in', onPress: () => router.push('/login') },
                    ]);
                    return;
                  }
                  router.push(`/reserve/${store.id}` as never);
                }}
                accessibilityRole="button"
                accessibilityLabel="Reserve private dining"
                style={({ pressed }) => [s.privateDiningCta, pressed && { opacity: 0.9 }]}>
                <Text style={s.privateDiningCtaText}>Reserve a date</Text>
                <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* Products */}
        <View style={s.productsSection}>
          <Text style={s.sectionTitle}>Products ({listings.length})</Text>
          {listings.length === 0 ? (
            <Text style={s.emptyProducts}>No products available right now.</Text>
          ) : (
            listings.map((listing) => (
              <ListingCard
                key={listing.id}
                listing={listing}
                listingSaved={savedListingIds.has(listing.id)}
                onToggleListingSave={isSupabaseConfigured ? handleToggleListingSave : undefined}
                onPress={() => router.push(`/listing/${listing.id}`)}
              />
            ))
          )}
        </View>

        {/* Reviews */}
        <View style={s.reviewsSection}>
          <Text style={s.sectionTitle}>Store reviews ({reviews.length})</Text>

          {/* Editor — shown only when adding a new review or after the user
              taps Edit on their own card. */}
          {showReviewForm && (!existingStoreReview || editingMyReview) ? (
            <View style={s.reviewForm}>
              <Text style={s.reviewFormTitle}>
                {existingStoreReview ? 'Update your review' : 'Rate this store'}
              </Text>
              <RatingStarsPicker
                value={reviewRating}
                onChange={setReviewRating}
                size={26}
                color={ui.listingStar}
              />
              <TextInput
                value={reviewComment}
                onChangeText={setReviewComment}
                placeholder="Share your experience (optional)"
                placeholderTextColor={ui.textMuted}
                style={s.reviewInput}
                multiline
                textAlignVertical="top"
              />
              <View style={s.reviewFormActions}>
                {existingStoreReview ? (
                  <Pressable
                    onPress={() => {
                      setEditingMyReview(false);
                      setReviewRating(existingStoreReview.rating);
                      setReviewComment(existingStoreReview.comment ?? '');
                    }}
                    disabled={submittingReview}
                    accessibilityRole="button"
                    accessibilityLabel="Cancel"
                    style={({ pressed }) => [s.reviewCancelBtn, pressed && { opacity: 0.8 }]}>
                    <Text style={s.reviewCancelBtnText}>Cancel</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => void submitReview()}
                  disabled={submittingReview || deletingReview || reviewRating < 1}
                  style={({ pressed }) => [
                    s.reviewSubmitBtn,
                    s.reviewSubmitBtnFlex,
                    (submittingReview || deletingReview || reviewRating < 1) && { opacity: 0.5 },
                    pressed && { opacity: 0.85 },
                  ]}>
                  {submittingReview ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={s.reviewSubmitBtnText}>
                      {existingStoreReview ? 'Update' : 'Submit review'}
                    </Text>
                  )}
                </Pressable>
              </View>
            </View>
          ) : null}

          {reviews.length === 0 ? (
            <Text style={s.emptyProducts}>No reviews yet.</Text>
          ) : (
            <>
              {/* User's own review pinned at the top with edit/delete icons. */}
              {existingStoreReview && !editingMyReview ? (
                <ReviewCard
                  review={existingStoreReview}
                  onEdit={() => {
                    setReviewRating(existingStoreReview.rating);
                    setReviewComment(existingStoreReview.comment ?? '');
                    setEditingMyReview(true);
                  }}
                  onDelete={handleDeleteStoreReview}
                  deleting={deletingReview}
                />
              ) : null}
              {reviews
                .filter((r) => r.reviewer_id !== user?.id)
                .map((r) => (
                  <ReviewCard key={r.id} review={r} />
                ))}
            </>
          )}
        </View>

        {/* Report */}
        {user?.id && store.owner_id !== user.id ? (
          <View style={s.reportSection}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Report this store"
              onPress={() =>
                router.push({
                  pathname: '/report',
                  params: { target_type: 'store', target_id: store.id },
                })
              }
              style={({ pressed }) => [s.reportLink, pressed && { opacity: 0.7 }]}>
              <Ionicons name="flag-outline" size={14} color={ui.textMuted} />
              <Text style={s.reportLinkText}>Report this store</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: ui.screenBg,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ui.screenBg,
    gap: 12,
  },
  scrollContent: {
    paddingBottom: 40,
  },
  bannerWrap: {
    width: '100%',
    backgroundColor: ui.surface2,
    overflow: 'hidden',
  },
  backBtnWrap: {
    position: 'absolute',
    zIndex: 10,
  },
  glassBackButton: {
    width: GLASS_BACK_SIZE,
    height: GLASS_BACK_SIZE,
    borderRadius: GLASS_BACK_RADIUS,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  backGlassFallback: {
    backgroundColor: 'rgba(255, 255, 255, 0.82)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0, 0, 0, 0.06)',
  },
  backHit: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerSection: {
    alignItems: 'center',
    paddingHorizontal: 20,
    zIndex: 5,
  },
  avatarOuter: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    borderWidth: AVATAR_BORDER,
    borderColor: ui.screenBg,
    overflow: 'hidden',
    backgroundColor: ui.surface2,
  },
  avatarImg: {
    width: '100%',
    height: '100%',
    borderRadius: AVATAR_SIZE / 2,
  },
  avatarPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ui.surface2,
  },
  avatarInitial: {
    fontSize: 28,
    fontWeight: '700',
    color: ui.textMuted,
  },
  storeName: {
    fontSize: 22,
    fontWeight: '700',
    color: ui.text,
    marginTop: 8,
    textAlign: 'center',
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  locationText: {
    fontSize: 14,
    color: ui.textMuted,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
  },
  ratingText: {
    fontSize: 14,
    fontWeight: '600',
    color: ui.text,
  },
  socialSection: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 16,
  },
  socialBtn: {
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
  socialBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#000000',
  },
  descriptionSection: {
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: ui.text,
    marginBottom: 10,
  },
  descriptionText: {
    fontSize: 15,
    lineHeight: 22,
    color: ui.listingBody,
  },
  privateDiningSection: {
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  privateDiningCard: {
    borderRadius: 18,
    backgroundColor: ui.brandSand,
    borderWidth: 1,
    borderColor: 'rgba(234, 88, 12, 0.18)',
    padding: 16,
    gap: 10,
  },
  privateDiningHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  privateDiningIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  privateDiningTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: ui.text,
    letterSpacing: -0.2,
  },
  privateDiningSub: {
    marginTop: 2,
    fontSize: 13,
    color: ui.textMuted,
  },
  privateDiningBody: {
    fontSize: 14,
    color: ui.listingBody,
    lineHeight: 20,
  },
  privateDiningCta: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 44,
    borderRadius: 12,
    backgroundColor: ui.accent,
  },
  privateDiningCtaText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  productsSection: {
    paddingHorizontal: 16,
    paddingTop: 24,
  },
  emptyProducts: {
    fontSize: 14,
    color: ui.textMuted,
    textAlign: 'center',
    paddingVertical: 20,
  },
  reviewsSection: {
    paddingHorizontal: 16,
    paddingTop: 24,
  },
  reportSection: {
    alignItems: 'center',
    paddingVertical: 28,
  },
  reportLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  reportLinkText: {
    fontSize: 13,
    fontWeight: '600',
    color: ui.textMuted,
  },
  reviewForm: {
    backgroundColor: ui.surface,
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    gap: 10,
  },
  reviewFormTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: ui.text,
    letterSpacing: 0.1,
  },
  reviewInput: {
    borderWidth: 1,
    borderColor: ui.border,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    lineHeight: 18,
    color: ui.text,
    minHeight: 56,
    backgroundColor: ui.screenBg,
  },
  reviewFormActions: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
  },
  reviewCancelBtn: {
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: ui.border,
    backgroundColor: ui.screenBg,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 38,
  },
  reviewCancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: ui.textMuted,
  },
  reviewSubmitBtn: {
    backgroundColor: ui.accent,
    borderRadius: 10,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 38,
  },
  reviewSubmitBtnFlex: {
    flex: 1,
  },
  reviewSubmitBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  /* === Right column on review cards: stars on top, then optional edit/delete icons === */
  reviewRightCol: {
    alignItems: 'flex-end',
    gap: 6,
  },
  reviewActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  reviewActionIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.04)',
  },
  reviewCard: {
    backgroundColor: ui.surface,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
  },
  reviewHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
  },
  reviewAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: 'hidden',
  },
  reviewAvatarPlaceholder: {
    backgroundColor: ui.surface2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewAvatarInitial: {
    fontSize: 14,
    fontWeight: '700',
    color: ui.textMuted,
  },
  reviewHeaderText: {
    flex: 1,
  },
  reviewerName: {
    fontSize: 14,
    fontWeight: '600',
    color: ui.text,
  },
  reviewDate: {
    fontSize: 12,
    color: ui.textMuted,
  },
  reviewComment: {
    fontSize: 14,
    lineHeight: 20,
    color: ui.listingBody,
    marginTop: 8,
  },
  emptyText: {
    fontSize: 16,
    color: ui.textMuted,
    fontWeight: '500',
  },
  backLink: {
    marginTop: 8,
  },
  backLinkText: {
    fontSize: 15,
    fontWeight: '600',
    color: ui.accent,
  },
});
