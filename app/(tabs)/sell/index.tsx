import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown } from 'react-native-reanimated';

import { TimeModalPicker } from '@/components/TimeModalPicker';
import { Ionicons } from '@expo/vector-icons';
import { Box, Text as GSText, ScrollView, VStack } from '@gluestack-ui/themed';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView as RNScrollView,
  Text as RNText,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Calendar, type DateData } from 'react-native-calendars';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AuthForm } from '@/components/AuthForm';
import { ConfigBanner } from '@/components/ConfigBanner';
import { StoreLocationField } from '@/components/StoreLocationField';
import { toast } from '@/lib/toast';
import {
  AppTextInput,
  PrimaryButton,
  Screen,
} from '@/components/ui';
import { ui } from '@/components/ui/theme';
import { tabScrollContentPaddingBottom } from '@/constants/Navigation';
import { useAuth } from '@/contexts/AuthContext';
import {
  createListing,
  createStore,
  fetchActiveListingCountForSeller,
  fetchMyStore,
  fetchSellerActiveOrderCount,
  fetchSellerStats,
  MAX_LISTING_IMAGES,
  updateStore,
  updateStoreStripeAccountId,
  uploadListingImage,
  uploadStoreImage,
} from '@/lib/api';
import { googlePlacesApiKey, isStripeConfigured, isSupabaseConfigured } from '@/lib/env';
import { parseOptionalListingQuantity } from '@/lib/listingQuantity';
import {
  dateForEndTimePicker,
  formatHm,
  formatHm12h,
  isPickupEndAfterStart,
} from '@/lib/pickupSlotTime';
import { listingFields } from '@/lib/prestoStyle';
import {
  createStripeAccount,
  createStripeAccountLink,
  getStripeAccountStatus,
  type StripeAccountStatus,
} from '@/lib/stripe';
import type { Store } from '@/lib/types';

/** Sell / onboarding — aligned with Figma (colors & radii). */
const sell = {
  border: '#E8E7E1',
  inputBg: '#EFEEE9',
  headline: '#303333',
  muted: '#5D605F',
  value: '#2D160E',
  primary: '#F26B38',
  placeholder: '#797B7A',
  tipBg: 'rgba(216, 250, 215, 0.2)',
  tipBorder: 'rgba(216, 250, 215, 0.3)',
  tipIcon: '#49664B',
  dot: 'rgba(176, 178, 177, 0.3)',
} as const;

const HERO_ASPECT = 342 / 149.63;
const CATEGORIES = ['Meals', 'Bakes', 'Snacks', 'Drinks', 'Other'] as const;

const SELL_HERO_IMAGE = require('../../../assets/images/sell_hero.png');
/** Matches dark top of hero art — iOS scroll bounce above the image. */
const SELL_HERO_OVERSCROLL_BG = '#000000';

/** Guest auth — same shell / gradient as profile (`(profile)/index.tsx`). */
const SELL_GUEST_PAGE_BG = ui.brandCream;
const SELL_GUEST_SHELL_GRADIENT = [ui.marketHeroFrom, ui.marketLightBg, ui.marketLightBg] as const;
/** Guest auth — peachy welcome gradient, mirrors `app/login.tsx`. */
const GUEST_PAGE_TOP = '#FFE2D5';
const GUEST_PAGE_BOT = ui.brandCream;

function SellGuestShell({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.sellGuestShell}>
      <LinearGradient
        colors={SELL_GUEST_SHELL_GRADIENT}
        locations={[0, 0.38, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={StyleSheet.absoluteFillObject}
        pointerEvents="none"
      />
      {children}
    </View>
  );
}

function formatSgd(cents: number) {
  return new Intl.NumberFormat('en-SG', { style: 'currency', currency: 'SGD' }).format(cents / 100);
}

type StoreLocationMeta = { lat: number; lng: number; placeId: string | null };

const LOCATION_FIELD_COLORS = {
  placeholder: sell.placeholder,
  headline: sell.headline,
  border: sell.border,
  muted: sell.muted,
  inputBg: sell.inputBg,
} as const;

function FieldLabel({ children }: { children: string }) {
  return (
    <GSText style={styles.fieldLabel} numberOfLines={1}>
      {children}
    </GSText>
  );
}

function StepHeader({ step, title }: { step: number; title: string }) {
  return (
    <View style={styles.stepHeaderRow}>
      <View style={styles.stepBadge}>
        <GSText style={styles.stepBadgeText}>{step}</GSText>
      </View>
      <GSText style={styles.stepTitle}>{title}</GSText>
    </View>
  );
}

type OnbStepStatus = 'pending' | 'current' | 'complete' | 'loading' | 'skipped';

type OnbStepCta = {
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  variant?: 'primary' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
};

function OnbStepCard({
  number,
  title,
  status,
  description,
  completeLabel,
  currentLabel,
  pendingLabel,
  cta,
  isLast,
}: {
  number: number;
  title: string;
  status: OnbStepStatus;
  description: string;
  completeLabel: string;
  currentLabel: string;
  pendingLabel: string;
  cta?: OnbStepCta | null;
  isLast?: boolean;
}) {
  const statusPill = (() => {
    switch (status) {
      case 'complete':
        return { label: completeLabel, style: styles.onbPillComplete, textStyle: styles.onbPillTextComplete };
      case 'current':
        return { label: currentLabel, style: styles.onbPillCurrent, textStyle: styles.onbPillTextCurrent };
      case 'loading':
        return { label: 'Checking…', style: styles.onbPillPending, textStyle: styles.onbPillTextPending };
      case 'skipped':
        return { label: 'Skipped', style: styles.onbPillPending, textStyle: styles.onbPillTextPending };
      default:
        return { label: pendingLabel, style: styles.onbPillPending, textStyle: styles.onbPillTextPending };
    }
  })();

  const numberCircleStyle = [
    styles.onbStepCircle,
    status === 'complete' && styles.onbStepCircleComplete,
    status === 'current' && styles.onbStepCircleCurrent,
    status === 'pending' && styles.onbStepCirclePending,
    status === 'loading' && styles.onbStepCirclePending,
    status === 'skipped' && styles.onbStepCirclePending,
  ];

  return (
    <View style={[styles.onbStepRow, isLast && styles.onbStepRowLast]}>
      <View style={styles.onbStepRail}>
        <View style={numberCircleStyle}>
          {status === 'complete' ? (
            <Ionicons name="checkmark" size={18} color="#FFFFFF" />
          ) : status === 'loading' ? (
            <ActivityIndicator size="small" color={sell.primary} />
          ) : status === 'skipped' ? (
            <Ionicons name="remove" size={16} color={sell.muted} />
          ) : (
            <GSText
              style={[
                styles.onbStepCircleNum,
                status === 'current' && styles.onbStepCircleNumCurrent,
              ]}>
              {number}
            </GSText>
          )}
        </View>
        {!isLast ? (
          <View
            style={[
              styles.onbStepConnector,
              status === 'complete' && styles.onbStepConnectorComplete,
            ]}
          />
        ) : null}
      </View>

      <View style={styles.onbStepBody}>
        <View style={styles.onbStepTitleRow}>
          <GSText
            style={[
              styles.onbStepTitle,
              (status === 'pending' || status === 'skipped') && styles.onbStepTitleMuted,
            ]}
            numberOfLines={1}>
            {title}
          </GSText>
          <View style={[styles.onbPill, statusPill.style]}>
            <GSText style={[styles.onbPillText, statusPill.textStyle]}>{statusPill.label}</GSText>
          </View>
        </View>
        <GSText style={styles.onbStepDescription}>{description}</GSText>
        {cta ? (
          <Pressable
            onPress={cta.onPress}
            disabled={cta.disabled}
            accessibilityRole="button"
            accessibilityLabel={cta.label}
            style={({ pressed }) => [
              styles.onbCtaBtn,
              cta.variant === 'ghost' ? styles.onbCtaBtnGhost : styles.onbCtaBtnPrimary,
              pressed && !cta.disabled && { opacity: 0.88 },
              cta.disabled && { opacity: 0.6 },
            ]}>
            {cta.loading ? (
              <ActivityIndicator size="small" color={cta.variant === 'ghost' ? sell.primary : '#FFFFFF'} />
            ) : null}
            <GSText
              style={[
                styles.onbCtaBtnText,
                cta.variant === 'ghost' ? styles.onbCtaBtnTextGhost : styles.onbCtaBtnTextPrimary,
              ]}>
              {cta.label}
            </GSText>
            {!cta.loading && cta.icon ? (
              <Ionicons
                name={cta.icon}
                size={16}
                color={cta.variant === 'ghost' ? sell.primary : '#FFFFFF'}
              />
            ) : null}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

export default function SellScreen() {
  const { user, configured } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();

  const [myStore, setMyStore] = useState<Store | null>(null);
  const [storeLoading, setStoreLoading] = useState(true);
  const [storeSaveSuccess, setStoreSaveSuccess] = useState(false);
  const [savingStore, setSavingStore] = useState(false);

  const [storeName, setStoreName] = useState('');
  const [storeDescription, setStoreDescription] = useState('');
  const [locationText, setLocationText] = useState('');
  const [locationMeta, setLocationMeta] = useState<StoreLocationMeta | null>(null);
  const [storeImagePick, setStoreImagePick] = useState<{ uri: string; mime: string } | null>(null);
  const [storeBannerPick, setStoreBannerPick] = useState<{ uri: string; mime: string } | null>(null);
  const [storeTiktok, setStoreTiktok] = useState('');
  const [storeInstagram, setStoreInstagram] = useState('');
  const [storeMeta, setStoreMeta] = useState('');
  const [storePhone, setStorePhone] = useState('');

  const [editStoreModal, setEditStoreModal] = useState(false);
  /**
   * Two-phase close so the slide-down exit animation has time to play before
   * the underlying RN Modal unmounts. Setting `editSheetClosing` removes the
   * Animated.View(s) from the tree, which fires reanimated's `exiting` anim;
   * the timeout below then unmounts the Modal once the animation completes.
   */
  const [editSheetClosing, setEditSheetClosing] = useState(false);
  const closeEditStoreSheet = useCallback(() => {
    if (editSheetClosing) return; // ignore double-tap during animation
    setEditSheetClosing(true);
    setTimeout(() => {
      setEditStoreModal(false);
      setEditSheetClosing(false);
    }, 220); // matches the 200ms slide-out plus a small buffer
  }, [editSheetClosing]);
  const [editStoreName, setEditStoreName] = useState('');
  const [editStoreDescription, setEditStoreDescription] = useState('');
  const [editLocationText, setEditLocationText] = useState('');
  const [editLocationMeta, setEditLocationMeta] = useState<StoreLocationMeta | null>(null);
  const [savingEditStore, setSavingEditStore] = useState(false);
  const [editStoreImagePick, setEditStoreImagePick] = useState<{ uri: string; mime: string } | null>(null);
  const [editStoreBannerPick, setEditStoreBannerPick] = useState<{ uri: string; mime: string } | null>(null);
  const [editStoreImageUrl, setEditStoreImageUrl] = useState<string | null>(null);
  const [editStoreBannerUrl, setEditStoreBannerUrl] = useState<string | null>(null);
  const [editStoreTiktok, setEditStoreTiktok] = useState('');
  const [editStoreInstagram, setEditStoreInstagram] = useState('');
  const [editStoreMeta, setEditStoreMeta] = useState('');
  const [editStorePhone, setEditStorePhone] = useState('');

  const [title, setTitle] = useState('');
  const [productDescription, setProductDescription] = useState('');
  const [price, setPrice] = useState('');
  const [quantity, setQuantity] = useState('');
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [pickedImages, setPickedImages] = useState<{ uri: string; mime: string }[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [categoryModal, setCategoryModal] = useState(false);
  const [listingType, setListingType] = useState<'active' | 'preorder'>('active');
  const [pickupSlots, setPickupSlots] = useState<{ pickup_date: string; start_time: string; end_time: string }[]>([]);
  const [showCalendar, setShowCalendar] = useState(false);
  const [pendingSlot, setPendingSlot] = useState<{ pickup_date: string; start_time: string; end_time: string } | null>(null);
  const [activeListingCount, setActiveListingCount] = useState<number | null>(null);
  const [totalRevenueCents, setTotalRevenueCents] = useState<number | null>(null);
  const [activeOrderCount, setActiveOrderCount] = useState<number>(0);

  // Stripe Connect state
  const [stripeStatus, setStripeStatus] = useState<StripeAccountStatus | null>(null);
  const [stripeLoading, setStripeLoading] = useState(false);
  const [stripeOnboarding, setStripeOnboarding] = useState(false);
  const [stripeAccountCreating, setStripeAccountCreating] = useState(false);
  useEffect(() => {
    if (!storeSaveSuccess) return;
    const t = setTimeout(() => setStoreSaveSuccess(false), 2500);
    return () => clearTimeout(t);
  }, [storeSaveSuccess]);

  useEffect(() => {
    if (!editStoreModal || !myStore) return;
    setEditStoreName(myStore.name);
    setEditStoreDescription(myStore.description ?? '');
    setEditLocationText(myStore.location ?? '');
    setEditLocationMeta(
      myStore.location_lat != null && myStore.location_lng != null
        ? {
            lat: myStore.location_lat,
            lng: myStore.location_lng,
            placeId: myStore.location_place_id,
          }
        : null
    );
    setEditStoreImageUrl(myStore.image_url ?? null);
    setEditStoreBannerUrl(myStore.banner_url ?? null);
    setEditStoreImagePick(null);
    setEditStoreBannerPick(null);
    setEditStoreTiktok(myStore.tiktok_url ?? '');
    setEditStoreInstagram(myStore.instagram_url ?? '');
    setEditStoreMeta(myStore.meta_url ?? '');
    setEditStorePhone(myStore.phone ?? '');
  }, [editStoreModal, myStore]);

  const loadActiveListingCount = useCallback(async () => {
    if (!user?.id || !isSupabaseConfigured) {
      setActiveListingCount(0);
      return;
    }
    try {
      const n = await fetchActiveListingCountForSeller(user.id);
      setActiveListingCount(n);
    } catch {
      setActiveListingCount(0);
    }
  }, [user?.id]);

  const loadTotalSales = useCallback(async () => {
    if (!user?.id || !isSupabaseConfigured) {
      setTotalRevenueCents(null);
      return;
    }
    try {
      const stats = await fetchSellerStats(user.id);
      setTotalRevenueCents(stats.totalRevenueCents);
    } catch {
      setTotalRevenueCents(null);
    }
  }, [user?.id]);

  const loadActiveOrderCount = useCallback(async () => {
    if (!user?.id || !isSupabaseConfigured) {
      setActiveOrderCount(0);
      return;
    }
    try {
      setActiveOrderCount(await fetchSellerActiveOrderCount(user.id));
    } catch {
      setActiveOrderCount(0);
    }
  }, [user?.id]);

  /**
   * Track the very first store fetch so subsequent focus reloads can refresh
   * silently. Without this, every tab return briefly hides the dashboard while
   * `storeLoading` flips true → false, which the user sees as a flicker.
   */
  const storeFetchedOnceRef = useRef(false);

  const loadStore = useCallback(async () => {
    if (!user?.id || !isSupabaseConfigured) {
      setMyStore(null);
      setStoreLoading(false);
      return;
    }
    const isFirstLoad = !storeFetchedOnceRef.current;
    if (isFirstLoad) setStoreLoading(true);
    try {
      const s = await fetchMyStore(user.id);
      setMyStore(s);
      storeFetchedOnceRef.current = true;
    } catch {
      setMyStore(null);
    } finally {
      if (isFirstLoad) setStoreLoading(false);
    }
  }, [user?.id]);

  const loadStripeStatus = useCallback(async (stripeAccountId: string | null | undefined) => {
    if (!stripeAccountId || !isStripeConfigured) {
      setStripeStatus(null);
      return;
    }
    setStripeLoading(true);
    try {
      const status = await getStripeAccountStatus(stripeAccountId);
      setStripeStatus(status);
    } catch {
      setStripeStatus(null);
    } finally {
      setStripeLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadStore();
      void loadActiveListingCount();
      void loadTotalSales();
      void loadActiveOrderCount();
    }, [loadStore, loadActiveListingCount, loadTotalSales, loadActiveOrderCount])
  );

  // Refresh Stripe status whenever the store loads/changes.
  useEffect(() => {
    void loadStripeStatus(myStore?.stripe_account_id);
  }, [myStore?.stripe_account_id, loadStripeStatus]);

  const paymentSetupComplete = stripeStatus?.readyToReceivePayments === true && stripeStatus?.onboardingComplete === true;
  const stripeStatusResolved = stripeStatus !== null || !myStore?.stripe_account_id;
  const needsPaymentSetup = stripeStatusResolved && !paymentSetupComplete;

  /** Active listing count drives Step 3 of the onboarding tracker. */
  const hasFirstListing = (activeListingCount ?? 0) > 0;
  /**
   * If `EXPO_PUBLIC_STRIPE_API_URL` isn't set we don't gate the seller on it, but we still
   * surface it as a step so the UI doesn't silently skip — it gets a "Skipped" sub-state.
   */
  const stripeStepDone = !isStripeConfigured ? true : paymentSetupComplete;
  const stepStoreDone = myStore !== null;
  const stepListingDone = stepStoreDone && hasFirstListing;
  const completedStepCount = (stepStoreDone ? 1 : 0) + (stripeStepDone ? 1 : 0) + (stepListingDone ? 1 : 0);
  const onboardingComplete = stepStoreDone && stripeStepDone && stepListingDone;
  /** First incomplete step in 1→3 order; used to highlight the active card. */
  const currentStepKey: 'store' | 'stripe' | 'listing' | null = !stepStoreDone
    ? 'store'
    : !stripeStepDone
      ? 'stripe'
      : !stepListingDone
        ? 'listing'
        : null;
  /**
   * Right after `Save store`, the Stripe Connect account is created in the background
   * (see saveStore). Until `myStore.stripe_account_id` is filled in, the user can't open
   * the onboarding link, so we show a loading state on Step 2 instead of a dead CTA.
   */
  const stripeAccountProvisioning = isStripeConfigured && stripeAccountCreating;
  const stripeStatusFetching =
    isStripeConfigured && !!myStore?.stripe_account_id && stripeLoading && !stripeStatus;

  const scrollViewRef = useRef<any>(null);
  const storeFormYRef = useRef(0);
  const listingFormYRef = useRef(0);

  const scrollToY = useCallback((y: number) => {
    scrollViewRef.current?.scrollTo?.({ y: Math.max(0, y - 16), animated: true });
  }, []);

  async function pickFromLibrary() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      toast.error({ title: 'Permission needed', message: 'Allow photo access to upload listing images.' });
      return;
    }
    const room = MAX_LISTING_IMAGES - pickedImages.length;
    if (room <= 0) {
      toast.error({ title: 'Photo limit', message: `You can add up to ${MAX_LISTING_IMAGES} photos per listing.` });
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
      allowsMultipleSelection: true,
      selectionLimit: room,
    });
    if (result.canceled || !result.assets?.length) return;
    const next = result.assets.map((a) => ({ uri: a.uri, mime: a.mimeType ?? 'image/jpeg' }));
    setPickedImages((prev) => [...prev, ...next].slice(0, MAX_LISTING_IMAGES));
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }

  function removePickedAt(index: number) {
    setPickedImages((prev) => prev.filter((_, i) => i !== index));
  }

  function pickCategory() {
    setCategoryModal(true);
  }

  /** Single-image pick with native crop UI (iOS/Android), like typical social apps. */
  async function pickSingleImage(
    onPick: (img: { uri: string; mime: string }) => void,
    crop?: { aspect: [number, number] },
  ) {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      toast.error({ title: 'Permission needed', message: 'Allow photo access to upload images.' });
      return;
    }
    const aspect = crop?.aspect ?? [1, 1];
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
      allowsMultipleSelection: false,
      allowsEditing: true,
      aspect,
    });
    if (result.canceled || !result.assets?.length) return;
    const a = result.assets[0];
    onPick({ uri: a.uri, mime: a.mimeType ?? 'image/jpeg' });
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }

  async function saveStore() {
    if (!user) {
      Alert.alert('Sign in required', 'Create an account to set up your store.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign in', onPress: () => router.push('/login') },
      ]);
      return;
    }
    if (!storeName.trim()) {
      toast.error({ title: 'Store name', message: 'Enter a name for your store.' });
      return;
    }
    if (!storePhone.trim()) {
      toast.error({ title: 'Phone required', message: 'Add a phone number buyers can reach you on.' });
      return;
    }
    setSavingStore(true);
    try {
      let imageUrl: string | null = null;
      let bannerUrl: string | null = null;
      if (storeImagePick) {
        imageUrl = await uploadStoreImage(user.id, storeImagePick.uri, storeImagePick.mime);
      }
      if (storeBannerPick) {
        bannerUrl = await uploadStoreImage(user.id, storeBannerPick.uri, storeBannerPick.mime);
      }

      const loc = locationText.trim();
      const created = await createStore({
        owner_id: user.id,
        name: storeName.trim(),
        description: storeDescription.trim(),
        location: loc || null,
        location_lat: locationMeta?.lat ?? null,
        location_lng: locationMeta?.lng ?? null,
        location_place_id: locationMeta?.placeId?.trim() ? locationMeta.placeId.trim() : null,
        image_url: imageUrl,
        banner_url: bannerUrl,
        tiktok_url: storeTiktok.trim() || null,
        instagram_url: storeInstagram.trim() || null,
        meta_url: storeMeta.trim() || null,
        phone: storePhone.trim(),
      });

      const nameForStripe = storeName.trim();
      const emailForStripe = user.email ?? 'seller@example.com';
      setMyStore(created);
      setStoreName('');
      setStoreDescription('');
      setLocationText('');
      setLocationMeta(null);
      setStoreImagePick(null);
      setStoreBannerPick(null);
      setStoreTiktok('');
      setStoreInstagram('');
      setStoreMeta('');
      setStorePhone('');
      setStoreSaveSuccess(true);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      // Do not block save-store UX on the Connect backend: if the Stripe API URL is wrong or
      // the request hangs, the user would otherwise spin forever even though the store row exists.
      if (isStripeConfigured) {
        void ensureStripeAccount(created);
      }
    } catch (e) {
      toast.error({ title: 'Could not create store', message: e instanceof Error ? e.message : 'Try again.' });
    } finally {
      setSavingStore(false);
    }
  }

  async function saveEditedStore() {
    if (!user || !myStore) return;
    if (!editStoreName.trim()) {
      toast.error({ title: 'Store name', message: 'Enter a name for your store.' });
      return;
    }
    if (!editStorePhone.trim()) {
      toast.error({ title: 'Phone required', message: 'Add a phone number buyers can reach you on.' });
      return;
    }
    setSavingEditStore(true);
    try {
      let imageUrl = editStoreImageUrl;
      let bannerUrl = editStoreBannerUrl;
      if (editStoreImagePick) {
        imageUrl = await uploadStoreImage(user.id, editStoreImagePick.uri, editStoreImagePick.mime);
      }
      if (editStoreBannerPick) {
        bannerUrl = await uploadStoreImage(user.id, editStoreBannerPick.uri, editStoreBannerPick.mime);
      }

      const loc = editLocationText.trim();
      const updated = await updateStore(myStore.id, {
        name: editStoreName.trim(),
        description: editStoreDescription.trim() ? editStoreDescription.trim() : null,
        location: loc || null,
        location_lat: editLocationMeta?.lat ?? null,
        location_lng: editLocationMeta?.lng ?? null,
        location_place_id: editLocationMeta?.placeId?.trim() ? editLocationMeta.placeId.trim() : null,
        image_url: imageUrl,
        banner_url: bannerUrl,
        tiktok_url: editStoreTiktok.trim() || null,
        instagram_url: editStoreInstagram.trim() || null,
        meta_url: editStoreMeta.trim() || null,
        phone: editStorePhone.trim(),
      });
      setMyStore(updated);
      closeEditStoreSheet();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      toast.error({ title: 'Could not update store', message: e instanceof Error ? e.message : 'Try again.' });
    } finally {
      setSavingEditStore(false);
    }
  }

  /** Background-only: silently provision a Connect account right after `saveStore`. */
  async function ensureStripeAccount(storeForAccount: Store) {
    if (!isStripeConfigured || !user || storeForAccount.stripe_account_id) return;
    setStripeAccountCreating(true);
    try {
      const { account } = await createStripeAccount(
        storeForAccount.name,
        user.email ?? 'seller@example.com',
      );
      await updateStoreStripeAccountId(storeForAccount.id, account.id);
      setMyStore((current) =>
        current?.id === storeForAccount.id
          ? { ...current, stripe_account_id: account.id }
          : current,
      );
    } catch (stripeErr) {
      console.warn('[Sell] Stripe account creation failed:', stripeErr);
    } finally {
      setStripeAccountCreating(false);
    }
  }

  async function startStripeOnboarding() {
    if (!myStore?.stripe_account_id) return;
    setStripeOnboarding(true);
    try {
      const { url } = await createStripeAccountLink(myStore.stripe_account_id);
      await WebBrowser.openBrowserAsync(url);
      // Refresh status after the user returns from onboarding.
      void loadStripeStatus(myStore.stripe_account_id);
    } catch (e) {
      toast.error({ title: 'Onboarding error', message: e instanceof Error ? e.message : 'Try again.' });
    } finally {
      setStripeOnboarding(false);
    }
  }

  /**
   * Click-path for the "Connect with Stripe" CTA. Linear flow: ensure an account
   * exists, fetch the onboarding link, open the in-app browser. Single try/catch —
   * any failure surfaces as an Alert. State writes are deferred to *after* the
   * browser opens so a mid-flow re-render can't disrupt the click handler.
   */
  async function connectStripe(storeForAccount: Store) {
    console.log('[connectStripe] tapped', {
      hasStripeUrl: isStripeConfigured,
      hasUser: !!user,
      storeId: storeForAccount.id,
      existingAccountId: storeForAccount.stripe_account_id,
    });
    if (!isStripeConfigured || !user) {
      toast.error({ title: 'Stripe unavailable', message: 'Payments are not configured for this build.' });
      return;
    }
    setStripeOnboarding(true);
    try {
      let accountId = storeForAccount.stripe_account_id;
      if (!accountId) {
        console.log('[connectStripe] creating account…');
        const { account } = await createStripeAccount(
          storeForAccount.name,
          user.email ?? 'seller@example.com',
        );
        accountId = account.id;
        console.log('[connectStripe] account created:', accountId);
        await updateStoreStripeAccountId(storeForAccount.id, accountId);
      }
      console.log('[connectStripe] requesting onboarding link for', accountId);
      const { url } = await createStripeAccountLink(accountId);
      console.log('[connectStripe] got URL:', url);
      if (!url) throw new Error('Stripe did not return an onboarding URL.');
      console.log('[connectStripe] opening browser…');
      const result = await WebBrowser.openBrowserAsync(url);
      console.log('[connectStripe] browser result:', result);
      const persistedAccountId = accountId;
      setMyStore((current) =>
        current?.id === storeForAccount.id && current.stripe_account_id !== persistedAccountId
          ? { ...current, stripe_account_id: persistedAccountId }
          : current,
      );
      void loadStripeStatus(persistedAccountId);
    } catch (e) {
      console.warn('[Sell] connectStripe failed:', e);
      toast.error({
        title: 'Could not open Stripe',
        message: e instanceof Error ? e.message : 'Try again.',
      });
    } finally {
      setStripeOnboarding(false);
    }
  }

  async function publish() {
    if (!user) {
      Alert.alert('Sign in required', 'Create an account to post a listing.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign in', onPress: () => router.push('/login') },
      ]);
      return;
    }
    if (!myStore) {
      toast.error({ title: 'Store required', message: 'Set up your store before publishing a listing.' });
      return;
    }
    if (pickedImages.length === 0) {
      toast.error({ title: listingFields.image.label, message: 'Add at least one photo of your dish.' });
      return;
    }
    const priceNum = Number.parseFloat(price);
    if (!title.trim() || Number.isNaN(priceNum) || priceNum < 0) {
      toast.error({ title: 'Check fields', message: 'Product name and a valid price are required.' });
      return;
    }
    const qtyParsed = parseOptionalListingQuantity(quantity);
    if (!qtyParsed.ok) {
      toast.error({ title: 'Quantity', message: qtyParsed.message });
      return;
    }
    if (listingType === 'preorder') {
      if (pickupSlots.length === 0) {
        toast.error({ title: 'Pickup dates required', message: 'Add at least one pickup date for pre-order listings.' });
        return;
      }
      const invalid = pickupSlots.some(
        (s) => !isPickupEndAfterStart(s.start_time, s.end_time),
      );
      if (invalid) {
        toast.error({
          title: 'Invalid pickup time',
          message: 'Each pickup slot needs an end time later than its start time.',
        });
        return;
      }
    }
    setSubmitting(true);
    try {
      const image_urls: string[] = [];
      for (const p of pickedImages) {
        image_urls.push(await uploadListingImage(user.id, p.uri, p.mime));
      }
      const cents = Math.round(priceNum * 100);
      const desc = productDescription.trim() || '—';
      await createListing({
        title: title.trim(),
        description: desc,
        price_cents: cents,
        image_urls,
        seller_id: user.id,
        category,
        listing_type: listingType,
        quantity: qtyParsed.value,
        pickup_slots: listingType === 'preorder' ? pickupSlots : undefined,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toast.success({ title: 'Listed!', message: 'Your dish is live on the marketplace.' });
      setTitle('');
      setProductDescription('');
      setPrice('');
      setQuantity('');
      setPickedImages([]);
      setListingType('active');
      setPickupSlots([]);
      void loadActiveListingCount();
    } catch (e) {
      toast.error({ title: 'Upload failed', message: e instanceof Error ? e.message : 'Try again.' });
    } finally {
      setSubmitting(false);
    }
  }

  if (!configured) {
    return (
      <Screen variant="market" safeAreaEdges={[]} bg={SELL_GUEST_PAGE_BG}>
        <SellGuestShell>
          <Box flex={1} justifyContent="center" px="$5" paddingTop={Math.max(insets.top, 12)}>
            <ConfigBanner />
          </Box>
        </SellGuestShell>
      </Screen>
    );
  }

  if (!user) {
    return (
      <View style={styles.sellGuestRoot}>
        <LinearGradient
          colors={[GUEST_PAGE_TOP, GUEST_PAGE_BOT]}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <KeyboardAvoidingView
          style={styles.sellGuestKeyboardAvoid}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <RNScrollView
            style={styles.sellGuestScroll}
            contentContainerStyle={[
              styles.sellGuestScrollContent,
              {
                paddingTop: Math.max(insets.top, 16),
                paddingBottom: tabScrollContentPaddingBottom(insets),
              },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}>
            <AuthForm
              tagline="Cook. Sell. Earn."
              signinSubtitle="Sign in to manage your store and orders."
              signupSubtitle="Create an account to photograph your food and sell from home."
            />
          </RNScrollView>
        </KeyboardAvoidingView>
      </View>
    );
  }

  const showListingFlow = !storeLoading && myStore !== null;
  const showStoreSetupOnly = !storeLoading && myStore === null;
  const heroHeight = windowWidth / HERO_ASPECT;

  return (
    <Screen variant="market" safeAreaEdges={['bottom']}>
      <Modal visible={categoryModal} transparent animationType="fade" onRequestClose={() => setCategoryModal(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={styles.modalBackdrop} onPress={() => setCategoryModal(false)} accessibilityLabel="Close" />
          <View style={styles.modalCenter} pointerEvents="box-none">
            <View style={styles.modalCard}>
              <GSText style={styles.modalTitle}>Category</GSText>
              {CATEGORIES.map((c) => (
                <Pressable
                  key={c}
                  style={styles.modalRow}
                  onPress={() => {
                    setCategory(c);
                    setCategoryModal(false);
                  }}>
                  <GSText style={[styles.modalRowText, c === category && styles.modalRowTextActive]}>{c}</GSText>
                  {c === category ? <Ionicons name="checkmark" size={20} color={sell.primary} /> : null}
                </Pressable>
              ))}
              <Pressable style={styles.modalCancel} onPress={() => setCategoryModal(false)}>
                <GSText style={styles.modalCancelText}>Cancel</GSText>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={editStoreModal}
        transparent
        animationType="none"
        onRequestClose={closeEditStoreSheet}
        statusBarTranslucent>
        <View style={styles.editSheetRoot}>
          {!editSheetClosing ? (
            <>
              <Animated.View
                entering={FadeIn.duration(200)}
                exiting={FadeOut.duration(220)}
                style={styles.editSheetBackdrop}>
                <Pressable
                  style={StyleSheet.absoluteFill}
                  onPress={closeEditStoreSheet}
                  accessibilityLabel="Close"
                />
              </Animated.View>
              <KeyboardAvoidingView
                pointerEvents="box-none"
                style={styles.editSheetKAV}
                behavior={Platform.OS === 'ios' ? 'padding' : undefined}
                keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}>
                <Animated.View
                  // Snappy but slightly overdamped: damping ratio ≈ 1.1, so it
                  // arrives quickly without overshooting the bottom edge.
                  entering={SlideInDown.springify().damping(22).stiffness(220).mass(0.5)}
                  exiting={SlideOutDown.duration(200)}
                  style={[
                    styles.editSheetCard,
                    // Push the Save button right against the screen edge.
                    // Most of the safe-area inset is eaten so the CTA sits
                    // next to the home indicator, leaving a tiny breathing
                    // gap so the indicator stays visually separate.
                    { paddingBottom: Math.max(insets.bottom - 22, 6) },
                  ]}>
                  <View style={styles.editSheetHandle} />
                  <View style={styles.editSheetHeaderRow}>
                    <View style={{ flex: 1 }}>
                      <GSText style={styles.editSheetTitle}>Edit store</GSText>
                      <GSText style={styles.editSheetSub}>
                        Update what guests see in the marketplace.
                      </GSText>
                    </View>
                    <Pressable
                      onPress={closeEditStoreSheet}
                      hitSlop={12}
                      accessibilityRole="button"
                      accessibilityLabel="Close"
                      style={styles.editSheetCloseBtn}>
                      <Ionicons name="close" size={22} color={sell.muted} />
                    </Pressable>
                  </View>

              <RNScrollView
                style={styles.editSheetScrollView}
                contentContainerStyle={styles.editSheetScrollContent}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                showsVerticalScrollIndicator={false}
                nestedScrollEnabled>

                {/* ── Basics ───────────────────────────── */}
                <GSText style={styles.editSectionLabel}>Basics</GSText>
                <View style={styles.editCardBlock}>
                  <View style={styles.editFieldBlock}>
                    <FieldLabel>Store name</FieldLabel>
                    <TextInput
                      value={editStoreName}
                      onChangeText={setEditStoreName}
                      placeholder="e.g. The Flourish Studio"
                      placeholderTextColor={sell.placeholder}
                      style={styles.textInput}
                    />
                  </View>
                  <View style={styles.editDivider} />
                  <View style={styles.editFieldBlock}>
                    <FieldLabel>Description</FieldLabel>
                    <TextInput
                      value={editStoreDescription}
                      onChangeText={setEditStoreDescription}
                      placeholder="Tell your community what makes your craft unique..."
                      placeholderTextColor={sell.placeholder}
                      style={[styles.textInput, styles.textArea]}
                      multiline
                      textAlignVertical="top"
                    />
                  </View>
                  <View style={styles.editDivider} />
                  <View style={styles.editFieldBlock}>
                    <FieldLabel>Phone</FieldLabel>
                    <TextInput
                      value={editStorePhone}
                      onChangeText={setEditStorePhone}
                      placeholder="+65 9123 4567"
                      placeholderTextColor={sell.placeholder}
                      style={styles.textInput}
                      keyboardType="phone-pad"
                      autoComplete="tel"
                      textContentType="telephoneNumber"
                    />
                  </View>
                </View>

                {/* ── Location ────────────────────────── */}
                <GSText style={styles.editSectionLabel}>Location</GSText>
                <View style={styles.editCardBlock}>
                  <StoreLocationField
                    label="Address or area"
                    value={editLocationText}
                    onChangeText={setEditLocationText}
                    onPlaceResolved={(p) =>
                      setEditLocationMeta(p ? { lat: p.lat, lng: p.lng, placeId: p.placeId } : null)
                    }
                    placeholder="Search address or area (Singapore)"
                    apiKey={googlePlacesApiKey}
                    colors={LOCATION_FIELD_COLORS}
                  />
                </View>

                {/* ── Imagery ─────────────────────────── */}
                <GSText style={styles.editSectionLabel}>Imagery</GSText>
                <View style={styles.editImageryRow}>
                  <Pressable
                    onPress={() => void pickSingleImage(setEditStoreImagePick, { aspect: [1, 1] })}
                    style={({ pressed }) => [styles.editAvatarTile, pressed && { opacity: 0.85 }]}
                    accessibilityRole="button"
                    accessibilityLabel="Change store profile image">
                    {editStoreImagePick ? (
                      <Image source={{ uri: editStoreImagePick.uri }} style={styles.editAvatarImg} contentFit="cover" />
                    ) : editStoreImageUrl ? (
                      <Image source={{ uri: editStoreImageUrl }} style={styles.editAvatarImg} contentFit="cover" />
                    ) : (
                      <View style={styles.editAvatarPlaceholder}>
                        <Ionicons name="person-circle-outline" size={28} color={sell.muted} />
                      </View>
                    )}
                    <View style={styles.editAvatarEditChip}>
                      <Ionicons name="camera-outline" size={12} color="#FFFFFF" />
                    </View>
                    <GSText style={styles.editTileLabel}>Profile</GSText>
                  </Pressable>

                  <Pressable
                    onPress={() => void pickSingleImage(setEditStoreBannerPick, { aspect: [8, 3] })}
                    style={({ pressed }) => [styles.editBannerTile, pressed && { opacity: 0.9 }]}
                    accessibilityRole="button"
                    accessibilityLabel="Change store banner image">
                    {editStoreBannerPick ? (
                      <Image source={{ uri: editStoreBannerPick.uri }} style={styles.editBannerImg} contentFit="cover" />
                    ) : editStoreBannerUrl ? (
                      <Image source={{ uri: editStoreBannerUrl }} style={styles.editBannerImg} contentFit="cover" />
                    ) : (
                      <View style={styles.editBannerPlaceholder}>
                        <Ionicons name="image-outline" size={26} color={sell.muted} />
                        <GSText style={styles.editBannerPlaceholderText}>Tap to add a banner</GSText>
                        <GSText style={styles.editBannerPlaceholderHint}>1600 × 600 px · 8:3</GSText>
                      </View>
                    )}
                    {(editStoreBannerPick || editStoreBannerUrl) ? (
                      <View style={styles.editBannerEditChip}>
                        <Ionicons name="camera-outline" size={12} color="#FFFFFF" />
                        <GSText style={styles.editBannerEditChipText}>Change</GSText>
                      </View>
                    ) : null}
                  </Pressable>
                </View>

                {/* ── Socials ─────────────────────────── */}
                <View style={styles.editSectionRowHeader}>
                  <GSText style={styles.editSectionLabel}>Social links</GSText>
                  <GSText style={styles.editSectionLabelOptional}>optional</GSText>
                </View>
                <View style={styles.editCardBlock}>
                  <View style={styles.editSocialRow}>
                    <View style={[styles.editSocialIconWrap, { backgroundColor: '#000000' }]}>
                      <Ionicons name="logo-tiktok" size={16} color="#FFFFFF" />
                    </View>
                    <TextInput
                      value={editStoreTiktok}
                      onChangeText={setEditStoreTiktok}
                      placeholder="tiktok.com/@yourname"
                      placeholderTextColor={sell.placeholder}
                      style={styles.editSocialInput}
                      autoCapitalize="none"
                      keyboardType="url"
                    />
                  </View>
                  <View style={styles.editDivider} />
                  <View style={styles.editSocialRow}>
                    <View style={[styles.editSocialIconWrap, { backgroundColor: '#E4405F' }]}>
                      <Ionicons name="logo-instagram" size={16} color="#FFFFFF" />
                    </View>
                    <TextInput
                      value={editStoreInstagram}
                      onChangeText={setEditStoreInstagram}
                      placeholder="instagram.com/yourname"
                      placeholderTextColor={sell.placeholder}
                      style={styles.editSocialInput}
                      autoCapitalize="none"
                      keyboardType="url"
                    />
                  </View>
                  <View style={styles.editDivider} />
                  <View style={styles.editSocialRow}>
                    <View style={[styles.editSocialIconWrap, { backgroundColor: '#1877F2' }]}>
                      <Ionicons name="logo-facebook" size={16} color="#FFFFFF" />
                    </View>
                    <TextInput
                      value={editStoreMeta}
                      onChangeText={setEditStoreMeta}
                      placeholder="facebook.com/yourpage"
                      placeholderTextColor={sell.placeholder}
                      style={styles.editSocialInput}
                      autoCapitalize="none"
                      keyboardType="url"
                    />
                  </View>
                </View>
              </RNScrollView>

                  <View style={styles.editSheetFooter}>
                    <Pressable
                      onPress={() => void saveEditedStore()}
                      disabled={savingEditStore}
                      accessibilityRole="button"
                      style={({ pressed }) => [
                        styles.editSheetSaveBtn,
                        pressed && !savingEditStore && { opacity: 0.9 },
                        savingEditStore && { opacity: 0.7 },
                      ]}>
                      {savingEditStore ? (
                        <ActivityIndicator color="#FFFFFF" />
                      ) : (
                        <GSText style={styles.editSheetSaveBtnText}>Save changes</GSText>
                      )}
                    </Pressable>
                  </View>
                </Animated.View>
              </KeyboardAvoidingView>
            </>
          ) : null}
        </View>
      </Modal>

      <View style={styles.sellScrollShell}>
        <View style={styles.sellOverscrollTop} pointerEvents="none" />
        <ScrollView
          ref={scrollViewRef as any}
          flex={1}
          style={styles.scrollRoot}
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior={Platform.OS === 'ios' ? 'automatic' : undefined}
          contentContainerStyle={styles.scrollContent}>
        {/* Hero — full screen width, extends into top safe area */}
        <View
          style={[
            styles.heroBleed,
            {
              width: windowWidth,
              marginTop: -insets.top,
              height: heroHeight + insets.top,
            },
          ]}>
          <Image source={SELL_HERO_IMAGE} style={StyleSheet.absoluteFillObject} contentFit="cover" />
          <LinearGradient
            colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.7)']}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={StyleSheet.absoluteFillObject}
          />
          <View style={[styles.heroTextWrap, { paddingBottom: 24, paddingHorizontal: 24 }]}>
            <GSText style={styles.heroHeadline}>
              Turn your passion{'\n'}into a curated{'\n'}business
            </GSText>
          </View>
        </View>

        <View style={styles.scrollInner}>
        {/* Hero earnings — anchors the section as the headline number */}
        <Pressable
          onPress={() => router.push('/sell/seller-dashboard')}
          accessibilityRole="button"
          accessibilityLabel="Open seller dashboard"
          style={({ pressed }) => [styles.salesHero, pressed && { opacity: 0.94 }]}>
          <View style={styles.salesHeroTopRow}>
            <GSText style={styles.salesHeroEyebrow}>TOTAL SALES · ALL TIME</GSText>
            <Ionicons name="trending-up" size={16} color="rgba(255,255,255,0.85)" />
          </View>
          <GSText style={styles.salesHeroValue}>
            {totalRevenueCents != null ? formatSgd(totalRevenueCents) : '$0.00'}
          </GSText>
          <View style={styles.salesHeroFoot}>
            <GSText style={styles.salesHeroLink}>View dashboard</GSText>
            <Ionicons name="arrow-forward" size={14} color="#FFFFFF" />
          </View>
        </Pressable>

        {/* Inline stats strip — quietly secondary to the hero */}
        <View style={styles.statsStrip}>
          <Pressable
            onPress={() => router.push('/sell/active-listings')}
            accessibilityRole="button"
            accessibilityLabel="View active listings"
            style={({ pressed }) => [styles.statsCol, pressed && { opacity: 0.7 }]}>
            <View style={styles.statsLabelRow}>
              <Ionicons
                name="storefront-outline"
                size={13}
                color={needsPaymentSetup ? '#DC2626' : sell.muted}
              />
              <GSText style={styles.statsLabel}>Active listings</GSText>
            </View>
            {activeListingCount === null ? (
              <View style={styles.statsValueSpinner} accessibilityLabel="Loading active listings count">
                <ActivityIndicator color={sell.primary} />
              </View>
            ) : (
              <GSText style={styles.statsValue}>{String(activeListingCount)}</GSText>
            )}
            <GSText
              style={[
                styles.statsFoot,
                needsPaymentSetup && styles.statsFootDanger,
              ]}>
              {needsPaymentSetup
                ? 'Payments needed'
                : activeListingCount !== null && activeListingCount > 0
                  ? 'Live now'
                  : 'None yet'}
            </GSText>
          </Pressable>

          <View style={styles.statsDivider} />

          <Pressable
            onPress={() => router.push('/sell/manage-orders')}
            accessibilityRole="button"
            accessibilityLabel={`Manage orders${activeOrderCount > 0 ? `, ${activeOrderCount} active` : ''}`}
            style={({ pressed }) => [styles.statsCol, pressed && { opacity: 0.7 }]}>
            <View style={styles.statsLabelRow}>
              <Ionicons name="receipt-outline" size={13} color={sell.muted} />
              <GSText style={styles.statsLabel}>Active orders</GSText>
            </View>
            <View style={styles.statsValueRow}>
              <GSText style={styles.statsValue}>{String(activeOrderCount)}</GSText>
              {activeOrderCount > 0 ? <View style={styles.statsPulse} /> : null}
            </View>
            <GSText style={styles.statsFoot}>
              {activeOrderCount > 0 ? 'Tap to manage' : 'No new orders'}
            </GSText>
          </Pressable>
        </View>

        <View style={styles.sectionGap} />

        {storeLoading ? (
          <View style={styles.storeLoadingWrap}>
            <ActivityIndicator size="large" color={sell.primary} />
          </View>
        ) : null}

        {storeSaveSuccess ? (
          <View style={styles.successBanner}>
            <Ionicons name="checkmark-circle" size={24} color="#15803D" />
            <View style={styles.successBannerTextCol}>
              <GSText style={styles.successBannerTitle}>Store saved successfully</GSText>
              <GSText style={styles.successBannerBody}>
                {isStripeConfigured
                  ? "Next: connect Stripe so buyers can check out."
                  : 'You can now publish your first listing below.'}
              </GSText>
            </View>
          </View>
        ) : null}

        {!storeLoading && stripeStatusResolved && !onboardingComplete ? (
          <View style={styles.onbCard}>
            <View style={styles.onbHeader}>
              <View style={styles.onbHeaderText}>
                <GSText style={styles.onbEyebrow}>GET SET UP</GSText>
                <GSText style={styles.onbTitle}>3 simple steps to start selling</GSText>
                <GSText style={styles.onbSubtitle}>
                  {completedStepCount === 0
                    ? "Let's open your storefront, take payments, and publish your first listing."
                    : completedStepCount === 3
                      ? "You're all set — happy selling!"
                      : `You're ${completedStepCount}/3 of the way there — keep going!`}
                </GSText>
              </View>
              <View style={styles.onbProgressPill}>
                <GSText style={styles.onbProgressPillText}>{completedStepCount}/3</GSText>
              </View>
            </View>

            <View style={styles.onbProgressTrack}>
              <View
                style={[
                  styles.onbProgressFill,
                  { width: `${Math.round((completedStepCount / 3) * 100)}%` },
                ]}
              />
            </View>

            {/* Step 1 — Store details */}
            <OnbStepCard
              number={1}
              title="Store details"
              status={stepStoreDone ? 'complete' : currentStepKey === 'store' ? 'current' : 'pending'}
              completeLabel="Storefront ready"
              currentLabel="Tell buyers about your craft"
              pendingLabel="Up next"
              description={
                stepStoreDone
                  ? `${myStore?.name ?? 'Your store'} is live${myStore?.location ? ` · ${myStore.location}` : ''}.`
                  : 'Add your name, photo, location and contact info so buyers know who they\'re ordering from.'
              }
              cta={
                stepStoreDone
                  ? {
                      label: 'Edit store',
                      icon: 'create-outline',
                      onPress: () => setEditStoreModal(true),
                      variant: 'ghost',
                    }
                  : currentStepKey === 'store'
                    ? {
                        label: 'Set up store',
                        icon: 'arrow-down',
                        onPress: () => scrollToY(storeFormYRef.current),
                        variant: 'primary',
                      }
                    : null
              }
            />

            {/* Step 2 — Stripe Setup */}
            <OnbStepCard
              number={2}
              title="Set up payments"
              status={
                !isStripeConfigured
                  ? 'skipped'
                  : !stepStoreDone
                    ? 'pending'
                    : paymentSetupComplete
                      ? 'complete'
                      : stripeAccountProvisioning || stripeStatusFetching
                        ? 'loading'
                        : currentStepKey === 'stripe'
                          ? 'current'
                          : 'pending'
              }
              completeLabel="Stripe connected"
              currentLabel={
                stripeAccountProvisioning
                  ? 'Setting up'
                  : stripeStatus?.onboardingComplete && !stripeStatus.readyToReceivePayments
                    ? 'Stripe is reviewing'
                    : 'Action needed'
              }
              pendingLabel={stepStoreDone ? 'Up next' : 'Locked'}
              description={
                !isStripeConfigured
                  ? 'Stripe is not configured for this build, so payouts will be skipped.'
                  : !stepStoreDone
                    ? 'Save your store details first to unlock payments.'
                    : stripeAccountProvisioning
                      ? 'Creating your Stripe Connect account in the background — this only takes a moment.'
                      : paymentSetupComplete
                        ? 'You can receive payouts directly to your bank.'
                        : stripeStatus?.onboardingComplete
                          ? "Stripe is reviewing your account — we'll notify you when it's ready."
                          : "Powered by Stripe Connect — buyers can't check out without it."
              }
              cta={
                isStripeConfigured && stepStoreDone && myStore && !paymentSetupComplete
                  ? stripeAccountProvisioning
                    ? {
                        label: 'Setting up Stripe…',
                        onPress: () => {},
                        variant: 'ghost',
                        loading: true,
                        disabled: true,
                      }
                    : !myStore.stripe_account_id
                      ? {
                          label: stripeOnboarding ? 'Opening Stripe…' : 'Connect with Stripe',
                          icon: 'arrow-forward',
                          onPress: () => void connectStripe(myStore),
                          variant: currentStepKey === 'stripe' ? 'primary' : 'ghost',
                          loading: stripeOnboarding,
                          disabled: stripeOnboarding,
                        }
                      : {
                          label: stripeOnboarding
                            ? 'Opening Stripe…'
                            : stripeStatus?.onboardingComplete
                              ? 'View Stripe dashboard'
                              : 'Continue Stripe setup',
                          icon: 'arrow-forward',
                          onPress: () => void startStripeOnboarding(),
                          variant: currentStepKey === 'stripe' ? 'primary' : 'ghost',
                          loading: stripeOnboarding,
                          disabled: stripeOnboarding,
                        }
                  : null
              }
            />

            {/* Step 3 — First listing */}
            <OnbStepCard
              number={3}
              title="Add your first listing"
              status={
                stepListingDone
                  ? 'complete'
                  : currentStepKey === 'listing'
                    ? 'current'
                    : 'pending'
              }
              completeLabel="First listing live"
              currentLabel="One last thing"
              pendingLabel={stepStoreDone && stripeStepDone ? 'Up next' : 'Locked'}
              description={
                stepListingDone
                  ? `${activeListingCount} active listing${(activeListingCount ?? 0) === 1 ? '' : 's'} on Munchly.`
                  : !stepStoreDone
                    ? 'Save your store details first to publish your first dish.'
                    : !stripeStepDone
                      ? 'Connect Stripe so buyers can check out — then publish your first dish.'
                      : 'Publish a dish so buyers can discover and order from you.'
              }
              isLast
              cta={
                stepStoreDone && stripeStepDone && !stepListingDone
                  ? {
                      label: 'Add a listing',
                      icon: 'arrow-down',
                      onPress: () => scrollToY(listingFormYRef.current),
                      variant: currentStepKey === 'listing' ? 'primary' : 'ghost',
                    }
                  : null
              }
            />
          </View>
        ) : null}

        {showListingFlow && myStore ? (
          <>
            <View style={styles.storeInfoCard}>
              <View style={styles.storeInfoInitialCircle}>
                <GSText style={styles.storeInfoInitialText}>
                  {myStore.name.trim().slice(0, 1).toUpperCase()}
                </GSText>
              </View>
              <View style={styles.storeInfoTextCol}>
                <GSText style={styles.storeInfoName} numberOfLines={2}>
                  {myStore.name}
                </GSText>
                {myStore.location ? (
                  <View style={styles.storeInfoLocRow}>
                    <Ionicons name="location-outline" size={14} color={sell.muted} />
                    <GSText style={styles.storeInfoLocation} numberOfLines={2}>
                      {myStore.location}
                    </GSText>
                  </View>
                ) : null}
              </View>
              <Pressable
                onPress={() => setEditStoreModal(true)}
                style={({ pressed }) => [styles.editStoreChip, pressed && { opacity: 0.88 }]}
                accessibilityRole="button"
                accessibilityLabel="Edit store details">
                <GSText style={styles.editStoreChipText}>Edit</GSText>
                <Ionicons name="create-outline" size={15} color={sell.primary} />
              </Pressable>
            </View>

            <Pressable
              onPress={() => router.push('/sell/private-dining' as never)}
              accessibilityRole="button"
              accessibilityLabel="Manage private dining"
              style={({ pressed }) => [styles.privateDiningRow, pressed && { opacity: 0.92 }]}>
              <View style={styles.privateDiningIconWrap}>
                <Ionicons name="wine-outline" size={20} color={sell.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.privateDiningTitleRow}>
                  <GSText style={styles.privateDiningTitle}>Private dining</GSText>
                  {myStore.private_dining_enabled ? (
                    <View style={styles.privateDiningLivePill}>
                      <View style={styles.privateDiningLiveDot} />
                      <GSText style={styles.privateDiningLiveText}>LIVE</GSText>
                    </View>
                  ) : null}
                </View>
                <GSText style={styles.privateDiningSub}>
                  {myStore.private_dining_enabled
                    ? 'Reservations enabled — manage availability and bookings.'
                    : 'Offer your space for special occasions. Tap to set up.'}
                </GSText>
              </View>
              <Ionicons name="chevron-forward" size={18} color={sell.muted} />
            </Pressable>
          </>
        ) : null}

        {showStoreSetupOnly ? (
          <View
            onLayout={(e) => {
              storeFormYRef.current = e.nativeEvent.layout.y;
            }}>
            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderTextCol}>
                <GSText style={styles.sectionEyebrow}>STEP 1 OF 3</GSText>
                <GSText style={styles.sectionHeading}>Store profile</GSText>
                <GSText style={styles.sectionSubheading}>
                  Tell buyers about your craft. You can edit any of this later.
                </GSText>
              </View>
            </View>
            <View style={styles.formCard}>
              <View style={styles.fieldBlock}>
                <FieldLabel>Store Name</FieldLabel>
                <TextInput
                  value={storeName}
                  onChangeText={setStoreName}
                  placeholder="e.g. The Flourish Studio"
                  placeholderTextColor={sell.placeholder}
                  style={styles.textInput}
                />
              </View>
              <View style={styles.fieldBlock}>
                <FieldLabel>Description</FieldLabel>
                <TextInput
                  value={storeDescription}
                  onChangeText={setStoreDescription}
                  placeholder="Tell your community what makes your craft unique..."
                  placeholderTextColor={sell.placeholder}
                  style={[styles.textInput, styles.textArea]}
                  multiline
                  textAlignVertical="top"
                />
              </View>
              <View style={styles.fieldBlock}>
                <StoreLocationField
                  label="Location"
                  value={locationText}
                  onChangeText={setLocationText}
                  onPlaceResolved={(p) =>
                    setLocationMeta(p ? { lat: p.lat, lng: p.lng, placeId: p.placeId } : null)
                  }
                  placeholder="Search address or area (Singapore)"
                  apiKey={googlePlacesApiKey}
                  colors={LOCATION_FIELD_COLORS}
                />
              </View>
              <View style={styles.fieldBlock}>
                <FieldLabel>Phone</FieldLabel>
                <TextInput
                  value={storePhone}
                  onChangeText={setStorePhone}
                  placeholder="+65 9123 4567"
                  placeholderTextColor={sell.placeholder}
                  style={styles.textInput}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  textContentType="telephoneNumber"
                />
              </View>
              <View style={styles.tipBox}>
                <Ionicons name="leaf-outline" size={20} color={sell.tipIcon} />
                <View style={styles.tipTextCol}>
                  <GSText style={styles.tipTitle}>Local pickup only</GSText>
                  <GSText style={styles.tipBody}>
                    Pick a suggested address when possible so buyers know where to meet. You can still type freely if
                    needed.
                  </GSText>
                </View>
              </View>

              {/* Store Image */}
              <View style={styles.fieldBlock}>
                <FieldLabel>Store Image</FieldLabel>
                <Pressable
                  onPress={() => void pickSingleImage(setStoreImagePick, { aspect: [1, 1] })}
                  style={({ pressed }) => [styles.storeImagePicker, pressed && { opacity: 0.8 }]}>
                  {storeImagePick ? (
                    <Image source={{ uri: storeImagePick.uri }} style={styles.storeImagePreview} contentFit="cover" />
                  ) : (
                    <View style={styles.storeImagePlaceholder}>
                      <Ionicons name="camera-outline" size={28} color={sell.muted} />
                      <GSText style={styles.storeImagePlaceholderText}>Tap to add</GSText>
                    </View>
                  )}
                </Pressable>
              </View>

              {/* Store Banner */}
              <View style={styles.fieldBlock}>
                <FieldLabel>Store Banner</FieldLabel>
                <GSText style={styles.bannerDimsHint}>
                  Recommended 1600 × 600 px · 8:3 aspect ratio
                </GSText>
                <Pressable
                  onPress={() => void pickSingleImage(setStoreBannerPick, { aspect: [8, 3] })}
                  style={({ pressed }) => [styles.storeBannerPicker, pressed && { opacity: 0.8 }]}>
                  {storeBannerPick ? (
                    <>
                      <Image source={{ uri: storeBannerPick.uri }} style={styles.storeBannerPreview} contentFit="cover" />
                      <View style={styles.storeBannerChangeBadge}>
                        <Ionicons name="camera-outline" size={14} color="#FFFFFF" />
                        <GSText style={styles.storeBannerChangeBadgeText}>Change</GSText>
                      </View>
                    </>
                  ) : (
                    <View style={styles.storeBannerPlaceholder}>
                      <Ionicons name="image-outline" size={32} color={sell.muted} />
                      <GSText style={styles.storeBannerPlaceholderTitle}>Tap to add a banner</GSText>
                      <GSText style={styles.storeBannerPlaceholderHint}>Recommended: 1600 x 600px</GSText>
                    </View>
                  )}
                </Pressable>
              </View>

              {/* Social Links */}
              <View style={styles.fieldBlock}>
                <FieldLabel>Social Links (optional)</FieldLabel>
                <View style={styles.socialRow}>
                  <View style={styles.socialIconCol}>
                    <Ionicons name="logo-tiktok" size={20} color={sell.muted} />
                  </View>
                  <TextInput
                    value={storeTiktok}
                    onChangeText={setStoreTiktok}
                    placeholder="https://www.tiktok.com/@yourname"
                    placeholderTextColor={sell.placeholder}
                    style={[styles.textInput, styles.socialInput]}
                    autoCapitalize="none"
                    keyboardType="url"
                    scrollEnabled
                  />
                </View>
                <View style={styles.socialRow}>
                  <View style={styles.socialIconCol}>
                    <Ionicons name="logo-instagram" size={20} color={sell.muted} />
                  </View>
                  <TextInput
                    value={storeInstagram}
                    onChangeText={setStoreInstagram}
                    placeholder="https://www.instagram.com/yourname"
                    placeholderTextColor={sell.placeholder}
                    style={[styles.textInput, styles.socialInput]}
                    autoCapitalize="none"
                    keyboardType="url"
                    scrollEnabled
                  />
                </View>
                <View style={styles.socialRow}>
                  <View style={styles.socialIconCol}>
                    <Ionicons name="logo-facebook" size={20} color={sell.muted} />
                  </View>
                  <TextInput
                    value={storeMeta}
                    onChangeText={setStoreMeta}
                    placeholder="https://www.facebook.com/yourpage"
                    placeholderTextColor={sell.placeholder}
                    style={[styles.textInput, styles.socialInput]}
                    autoCapitalize="none"
                    keyboardType="url"
                    scrollEnabled
                  />
                </View>
              </View>
            </View>

            <View style={styles.submitSection}>
              <Pressable
                onPress={() => void saveStore()}
                disabled={savingStore}
                style={({ pressed }) => [styles.submitBtn, pressed && !savingStore && { opacity: 0.9 }]}>
                {savingStore ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <GSText style={styles.submitBtnText}>Save store</GSText>
                )}
              </Pressable>
              <GSText style={styles.disclaimer}>
                You can edit your store details anytime from this screen after your store is created.
              </GSText>
            </View>
          </View>
        ) : null}

        {showListingFlow && stripeStepDone ? (
          <View
            onLayout={(e) => {
              listingFormYRef.current = e.nativeEvent.layout.y;
            }}>
            <View style={styles.sectionGap} />

            <View style={styles.sectionHeader}>
              <View style={styles.sectionHeaderTextCol}>
                <GSText style={styles.sectionEyebrow}>
                  {stepListingDone ? 'NEW LISTING' : 'STEP 3 OF 3'}
                </GSText>
                <GSText style={styles.sectionHeading}>Upload your product</GSText>
                <GSText style={styles.sectionSubheading}>
                  Add photos, set a price, and choose how buyers can pick it up.
                </GSText>
              </View>
            </View>
            <View style={styles.formCard}>
              <Pressable
                onPress={() => void pickFromLibrary()}
                style={({ pressed }) => [styles.uploadZone, pressed && styles.uploadZonePressed]}
                accessibilityRole="button"
                accessibilityLabel="Choose product photos from library">
                <View style={styles.uploadIconCircle}>
                  <Ionicons name="camera-outline" size={28} color={sell.primary} />
                </View>
                <View style={styles.uploadLabels}>
                  <GSText style={styles.uploadTitle}>Add photos</GSText>
                  <GSText style={styles.uploadSub}>
                    Up to {MAX_LISTING_IMAGES} photos — high quality shots sell better
                  </GSText>
                </View>
                <View style={styles.uploadBtnPill}>
                  <Ionicons name="add" size={18} color={sell.primary} />
                  <GSText style={styles.uploadBtnPillText}>Choose</GSText>
                </View>
              </Pressable>
              {pickedImages.length > 0 ? (
                <RNScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.pickedRow}>
                  {pickedImages.map((p, index) => (
                    <View key={`${p.uri}-${index}`} style={styles.pickedThumbWrap}>
                      <Image source={{ uri: p.uri }} style={styles.pickedThumb} contentFit="cover" />
                      <Pressable
                        onPress={() => removePickedAt(index)}
                        style={styles.pickedRemove}
                        hitSlop={6}
                        accessibilityRole="button"
                        accessibilityLabel="Remove photo">
                        <Ionicons name="close-circle" size={22} color="rgba(255,255,255,0.95)" />
                      </Pressable>
                    </View>
                  ))}
                </RNScrollView>
              ) : null}

              {/* Product name — borderless headline input */}
              <View style={styles.productTitleField}>
                <GSText style={styles.productTitleKicker}>WHAT ARE YOU SELLING?</GSText>
                <TextInput
                  value={title}
                  onChangeText={setTitle}
                  placeholder="e.g. Mum's chicken curry"
                  placeholderTextColor={`${sell.placeholder}99`}
                  style={styles.productTitleInput}
                />
                <View style={styles.productTitleUnderline} />
              </View>

              {/* Description — outlined card with character counter */}
              <View style={styles.descCard}>
                <View style={styles.descCardHeadRow}>
                  <Ionicons name="document-text-outline" size={13} color={sell.muted} />
                  <GSText style={styles.descCardLabel}>Description</GSText>
                  <GSText style={styles.descCardCount}>
                    {productDescription.length}/500
                  </GSText>
                </View>
                <TextInput
                  value={productDescription}
                  onChangeText={setProductDescription}
                  placeholder="Ingredients, pickup window, allergens, what makes it special…"
                  placeholderTextColor={sell.placeholder}
                  style={styles.descCardInput}
                  multiline
                  textAlignVertical="top"
                  maxLength={500}
                />
              </View>

              {/* Metadata strip — Price · Category · Stock as 3 compact tiles */}
              <View style={styles.metaStrip}>
                <View style={styles.metaTile}>
                  <View style={styles.metaTileHead}>
                    <Ionicons name="pricetag-outline" size={11} color={sell.muted} />
                    <GSText style={styles.metaTileLabel}>Price</GSText>
                  </View>
                  <View style={styles.metaPriceInputRow}>
                    <GSText style={styles.metaPricePrefix}>S$</GSText>
                    <TextInput
                      value={price}
                      onChangeText={setPrice}
                      placeholder="0.00"
                      placeholderTextColor={sell.placeholder}
                      keyboardType="decimal-pad"
                      style={styles.metaTileInput}
                    />
                  </View>
                </View>

                <View style={styles.metaTileDivider} />

                <Pressable onPress={pickCategory} style={styles.metaTile} accessibilityRole="button">
                  <View style={styles.metaTileHead}>
                    <Ionicons name="grid-outline" size={11} color={sell.muted} />
                    <GSText style={styles.metaTileLabel}>Category</GSText>
                  </View>
                  <View style={styles.metaCategoryRow}>
                    <GSText style={styles.metaTileValue} numberOfLines={1}>
                      {category}
                    </GSText>
                    <Ionicons name="chevron-down" size={13} color={sell.placeholder} />
                  </View>
                </Pressable>

                <View style={styles.metaTileDivider} />

                <View style={styles.metaTile}>
                  <View style={styles.metaTileHead}>
                    <Ionicons name="cube-outline" size={11} color={sell.muted} />
                    <GSText style={styles.metaTileLabel}>Stock</GSText>
                  </View>
                  <TextInput
                    value={quantity}
                    onChangeText={setQuantity}
                    placeholder="(Optional)"
                    placeholderTextColor={sell.placeholder}
                    keyboardType="number-pad"
                    style={styles.metaTileInput}
                  />
                </View>
              </View>

              <View style={styles.fieldBlock}>
                <FieldLabel>Listing Type</FieldLabel>
                <View style={styles.listingTypeRow}>
                  <Pressable
                    onPress={() => { setListingType('active'); setPickupSlots([]); }}
                    style={[styles.listingTypeBtn, listingType === 'active' && styles.listingTypeBtnActive]}
                    accessibilityRole="button">
                    <Ionicons name="flash-outline" size={16} color={listingType === 'active' ? '#FFFFFF' : sell.headline} />
                    <GSText style={[styles.listingTypeBtnText, listingType === 'active' && styles.listingTypeBtnTextActive]}>Active</GSText>
                  </Pressable>
                  <Pressable
                    onPress={() => setListingType('preorder')}
                    style={[styles.listingTypeBtn, listingType === 'preorder' && styles.listingTypeBtnActive]}
                    accessibilityRole="button">
                    <Ionicons name="time-outline" size={16} color={listingType === 'preorder' ? '#FFFFFF' : sell.headline} />
                    <GSText style={[styles.listingTypeBtnText, listingType === 'preorder' && styles.listingTypeBtnTextActive]}>Pre-order</GSText>
                  </Pressable>
                </View>
              </View>

              {listingType === 'preorder' && (
                <View style={styles.fieldBlock}>
                  <FieldLabel>Pickup Dates & Times</FieldLabel>
                  {pickupSlots.map((slot, idx) => (
                    <View key={idx} style={styles.pickupSlotCard}>
                      <View style={styles.pickupSlotRow}>
                        <Ionicons name="calendar-outline" size={16} color={sell.primary} />
                        <GSText style={styles.pickupSlotDate}>
                          {new Date(slot.pickup_date + 'T00:00:00').toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                        </GSText>
                        <Pressable onPress={() => setPickupSlots((prev) => prev.filter((_, i) => i !== idx))} hitSlop={8}>
                          <Ionicons name="close-circle" size={20} color={sell.muted} />
                        </Pressable>
                      </View>
                      <View style={styles.pickupSlotRow}>
                        <Ionicons name="time-outline" size={16} color={sell.primary} />
                        <TimeModalPicker
                          displayText={formatHm12h(slot.start_time)}
                          pickerValue={(() => {
                            const [h, m] = slot.start_time.split(':').map(Number);
                            const d = new Date();
                            d.setHours(h, m, 0, 0);
                            return d;
                          })()}
                          minuteInterval={15}
                          triggerStyle={styles.pickupSlotTimeTrigger}
                          triggerTextStyle={styles.pickupSlotTimeTriggerText}
                          onCommit={(date) => {
                            const newStart = formatHm(date);
                            setPickupSlots((prev) =>
                              prev.map((s, i) => {
                                if (i !== idx) return s;
                                if (s.end_time.trim() && !isPickupEndAfterStart(newStart, s.end_time)) {
                                  toast.error({
                                    title: 'Invalid time',
                                    message: 'End time must be later than start time. Choose a new end time after changing start.',
                                  });
                                  return { ...s, start_time: newStart, end_time: '' };
                                }
                                return { ...s, start_time: newStart };
                              }),
                            );
                          }}
                        />
                        <GSText style={styles.pickupSlotTimeSep}>to</GSText>
                        <TimeModalPicker
                          key={`slot-end-${idx}-${slot.end_time || 'unset'}`}
                          displayText={slot.end_time.trim() ? formatHm12h(slot.end_time) : '—'}
                          pickerValue={dateForEndTimePicker(slot.start_time, slot.end_time)}
                          minuteInterval={15}
                          triggerStyle={styles.pickupSlotTimeTrigger}
                          triggerTextStyle={[
                            styles.pickupSlotTimeTriggerText,
                            !slot.end_time.trim() && styles.pickupSlotTimeTriggerTextUnset,
                          ]}
                          onCommit={(date) => {
                            const newEnd = formatHm(date);
                            setPickupSlots((prev) =>
                              prev.map((s, i) => {
                                if (i !== idx) return s;
                                if (!isPickupEndAfterStart(s.start_time, newEnd)) {
                                  return { ...s, end_time: '' };
                                }
                                return { ...s, end_time: newEnd };
                              }),
                            );
                          }}
                        />
                      </View>
                    </View>
                  ))}

                  {!showCalendar && !pendingSlot && (
                    <Pressable
                      onPress={() => setShowCalendar(true)}
                      style={styles.addSlotBtn}
                      accessibilityRole="button">
                      <Ionicons name="add-circle-outline" size={20} color={sell.primary} />
                      <GSText style={styles.addSlotBtnText}>Add pickup date</GSText>
                    </Pressable>
                  )}

                  {showCalendar && (
                    <View style={styles.calendarWrap}>
                      <GSText style={styles.calendarTitle}>Select a date</GSText>
                      <Calendar
                        minDate={new Date().toISOString().split('T')[0]}
                        onDayPress={(day: DateData) => {
                          setPendingSlot({ pickup_date: day.dateString, start_time: '10:00', end_time: '14:00' });
                          setShowCalendar(false);
                        }}
                        theme={{
                          backgroundColor: '#FFFFFF',
                          calendarBackground: '#FFFFFF',
                          todayTextColor: sell.primary,
                          selectedDayBackgroundColor: sell.primary,
                          selectedDayTextColor: '#FFFFFF',
                          arrowColor: sell.primary,
                          monthTextColor: sell.headline,
                          textDayFontWeight: '500',
                          textMonthFontWeight: '700',
                          textDayHeaderFontWeight: '600',
                          textDayFontSize: 15,
                          textMonthFontSize: 16,
                          textDayHeaderFontSize: 13,
                        }}
                      />
                      <Pressable onPress={() => setShowCalendar(false)} style={styles.calendarCancel}>
                        <GSText style={styles.calendarCancelText}>Cancel</GSText>
                      </Pressable>
                    </View>
                  )}

                  {pendingSlot && (
                    <View style={styles.timePickerWrap}>
                      <GSText style={styles.timePickerTitle}>
                        {new Date(pendingSlot.pickup_date + 'T00:00:00').toLocaleDateString('en-SG', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}
                      </GSText>
                      <GSText style={styles.timePickerLabel}>Set pickup window</GSText>
                      <View style={styles.timeFieldsRow}>
                        <View style={styles.timeFieldCol}>
                          <GSText style={styles.timeFieldLabel}>Start</GSText>
                          <TimeModalPicker
                            displayText={formatHm12h(pendingSlot.start_time)}
                            pickerValue={(() => {
                              const [h, m] = pendingSlot.start_time.split(':').map(Number);
                              const d = new Date();
                              d.setHours(h, m, 0, 0);
                              return d;
                            })()}
                            minuteInterval={15}
                            triggerStyle={styles.timeFieldBtn}
                            triggerTextStyle={styles.timeFieldValue}
                            onCommit={(date) => {
                              const newStart = formatHm(date);
                              setPendingSlot((s) => {
                                if (!s) return s;
                                if (s.end_time.trim() && !isPickupEndAfterStart(newStart, s.end_time)) {
                                  toast.error({
                                    title: 'Invalid time',
                                    message: 'End time must be later than start time. Choose a new end time after changing start.',
                                  });
                                  return { ...s, start_time: newStart, end_time: '' };
                                }
                                return { ...s, start_time: newStart };
                              });
                            }}
                          />
                        </View>
                        <GSText style={styles.timeFieldSep}>to</GSText>
                        <View style={styles.timeFieldCol}>
                          <GSText style={styles.timeFieldLabel}>End</GSText>
                          <TimeModalPicker
                            key={`pending-end-${pendingSlot.end_time || 'unset'}`}
                            displayText={
                              pendingSlot.end_time.trim()
                                ? formatHm12h(pendingSlot.end_time)
                                : '—'
                            }
                            pickerValue={dateForEndTimePicker(
                              pendingSlot.start_time,
                              pendingSlot.end_time,
                            )}
                            minuteInterval={15}
                            triggerStyle={styles.timeFieldBtn}
                            triggerTextStyle={[
                              styles.timeFieldValue,
                              !pendingSlot.end_time.trim() && styles.pickupSlotTimeTriggerTextUnset,
                            ]}
                            onCommit={(date) => {
                              const newEnd = formatHm(date);
                              setPendingSlot((s) => {
                                if (!s) return s;
                                if (!isPickupEndAfterStart(s.start_time, newEnd)) {
                                  return { ...s, end_time: '' };
                                }
                                return { ...s, end_time: newEnd };
                              });
                            }}
                          />
                        </View>
                      </View>
                      <View style={styles.iosPickerActions}>
                        <Pressable
                          onPress={() => setPendingSlot(null)}
                          style={styles.iosPickerCancel}>
                          <GSText style={styles.iosPickerCancelText}>Cancel</GSText>
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            if (!isPickupEndAfterStart(pendingSlot.start_time, pendingSlot.end_time)) {
                              toast.error({
                                title: 'Invalid time',
                                message: 'Choose an end time later than the start time before adding this slot.',
                              });
                              return;
                            }
                            setPickupSlots((prev) => [...prev, pendingSlot]);
                            setPendingSlot(null);
                          }}
                          style={styles.iosPickerDone}>
                          <GSText style={styles.iosPickerDoneText}>Add slot</GSText>
                        </Pressable>
                      </View>
                    </View>
                  )}

                </View>
              )}
            </View>

            <View style={styles.submitSection}>
              <Pressable
                onPress={() => void publish()}
                disabled={submitting}
                style={({ pressed }) => [styles.submitBtn, pressed && !submitting && { opacity: 0.9 }]}>
                {submitting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <GSText style={styles.submitBtnText}>Publish listing</GSText>
                    <Ionicons name="rocket-outline" size={20} color="#FFFFFF" />
                  </>
                )}
              </Pressable>
              <GSText style={styles.disclaimer}>
                By publishing, you agree listings are accurate and comply with local food rules. You can edit or remove
                anytime.
              </GSText>
            </View>
          </View>
        ) : null}
        </View>
      </ScrollView>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  sellScrollShell: {
    flex: 1,
    backgroundColor: ui.marketLightBg,
  },
  /** Guest auth shell — matches profile `ProfileShell` */
  sellGuestShell: {
    flex: 1,
    backgroundColor: ui.marketLightBg,
  },
  sellGuestRoot: {
    flex: 1,
  },
  sellGuestKeyboardAvoid: {
    flex: 1,
  },
  sellGuestScroll: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  sellGuestScrollContent: {
    paddingHorizontal: 24,
    flexGrow: 1,
    justifyContent: 'center',
  },
  sellGuestHero: {
    alignItems: 'center',
    marginBottom: 24,
  },
  sellGuestBrandMark: {
    width: 132,
    height: 132,
  },
  sellGuestHeadline: {
    fontSize: 24,
    lineHeight: 28,
    fontWeight: '800',
    color: sell.headline,
    marginTop: 12,
    textAlign: 'center',
    letterSpacing: -0.4,
  },
  sellGuestTagline: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: '400',
    color: sell.muted,
    marginTop: 6,
    textAlign: 'center',
    maxWidth: 320,
  },
  sellAuthModeLinkWrap: {
    alignSelf: 'center',
    paddingVertical: 6,
    marginTop: 4,
  },
  sellOrDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginVertical: 20,
  },
  sellOrDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(32, 26, 24, 0.08)',
  },
  sellOrDividerText: {
    fontSize: 13,
    fontWeight: '600',
    color: sell.muted,
    textTransform: 'uppercase',
    letterSpacing: 1.5,
  },
  sellAuthModeLinkPressed: {
    opacity: 0.65,
  },
  sellAuthModeLinkText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '600',
    color: ui.accent,
    textAlign: 'center',
  },
  /** Dark band for top rubber-band only; shell fill is marketLightBg for bottom overscroll. */
  sellOverscrollTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 320,
    backgroundColor: SELL_HERO_OVERSCROLL_BG,
    zIndex: 0,
  },
  scrollRoot: {
    flex: 1,
    zIndex: 1,
    backgroundColor: 'transparent',
  },
  scrollContent: {
    paddingBottom: 48,
    alignItems: 'stretch',
    flexGrow: 1,
    backgroundColor: ui.marketLightBg,
  },
  scrollInner: {
    paddingHorizontal: 16,
    paddingTop: 16,
    alignSelf: 'stretch',
  },
  heroBleed: {
    alignSelf: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  heroTextWrap: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
  },
  heroHeadline: {
    fontSize: 30,
    lineHeight: 36,
    fontWeight: '800',
    letterSpacing: -0.5,
    color: '#FFFFFF',
    maxWidth: 300,
  },
  /* === Hero earnings card — headline number, dark fill === */
  salesHero: {
    marginTop: 16,
    alignSelf: 'stretch',
    backgroundColor: sell.primary,
    borderRadius: 22,
    paddingVertical: 22,
    paddingHorizontal: 22,
    gap: 10,
    overflow: 'hidden',
    shadowColor: sell.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 4,
  },
  salesHeroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  salesHeroEyebrow: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '800',
    letterSpacing: 1.4,
    color: 'rgba(255, 255, 255, 0.85)',
  },
  salesHeroValue: {
    fontSize: 38,
    lineHeight: 44,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -1,
  },
  salesHeroFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  salesHeroLink: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  /* === Inline stats strip — secondary stats, no card === */
  statsStrip: {
    flexDirection: 'row',
    alignItems: 'stretch',
    marginTop: 18,
    alignSelf: 'stretch',
    paddingHorizontal: 22,
  },
  statsCol: {
    flex: 1,
    paddingVertical: 4,
    gap: 6,
  },
  statsLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statsLabel: {
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    color: sell.muted,
    letterSpacing: 0.3,
  },
  statsValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statsValueSpinner: {
    height: 28,
    alignSelf: 'flex-start',
    justifyContent: 'center',
  },
  statsValue: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '800',
    color: sell.value,
  },
  statsPulse: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#DC2626',
  },
  statsFoot: {
    fontSize: 11,
    lineHeight: 14,
    color: sell.muted,
  },
  statsFootDanger: {
    color: '#DC2626',
    fontWeight: '700',
  },
  statsDivider: {
    width: StyleSheet.hairlineWidth,
    backgroundColor: sell.border,
    marginHorizontal: 14,
  },
  sectionGap: {
    height: 32,
  },
  /* === Onboarding tracker (3 simple steps to start selling) === */
  onbCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: sell.border,
    borderRadius: 24,
    padding: 22,
    marginBottom: 28,
    gap: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
    elevation: 3,
    alignSelf: 'stretch',
  },
  onbHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  onbHeaderText: {
    flex: 1,
    gap: 4,
  },
  onbEyebrow: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '800',
    letterSpacing: 1.4,
    color: sell.primary,
  },
  onbTitle: {
    fontSize: 19,
    lineHeight: 25,
    fontWeight: '800',
    letterSpacing: -0.4,
    color: sell.headline,
  },
  onbSubtitle: {
    fontSize: 13,
    lineHeight: 19,
    color: sell.muted,
    marginTop: 2,
  },
  onbProgressPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(242, 107, 56, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(242, 107, 56, 0.18)',
  },
  onbProgressPillText: {
    fontSize: 12,
    fontWeight: '800',
    color: sell.primary,
    letterSpacing: 0.3,
  },
  onbProgressTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(242, 107, 56, 0.12)',
    overflow: 'hidden',
  },
  onbProgressFill: {
    height: '100%',
    backgroundColor: sell.primary,
    borderRadius: 999,
  },
  onbStepRow: {
    flexDirection: 'row',
    gap: 14,
  },
  onbStepRowLast: {
    paddingBottom: 0,
  },
  onbStepRail: {
    alignItems: 'center',
    width: 32,
  },
  onbStepCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  onbStepCircleComplete: {
    backgroundColor: '#15803D',
    borderColor: '#15803D',
  },
  onbStepCircleCurrent: {
    backgroundColor: 'rgba(242, 107, 56, 0.12)',
    borderColor: sell.primary,
  },
  onbStepCirclePending: {
    backgroundColor: '#FFFFFF',
    borderColor: sell.border,
  },
  onbStepCircleNum: {
    fontSize: 13,
    fontWeight: '800',
    color: sell.muted,
    lineHeight: 16,
  },
  onbStepCircleNumCurrent: {
    color: sell.primary,
  },
  onbStepConnector: {
    flex: 1,
    width: 2,
    backgroundColor: sell.border,
    marginTop: 4,
    marginBottom: -4,
    minHeight: 24,
    borderRadius: 1,
  },
  onbStepConnectorComplete: {
    backgroundColor: 'rgba(21, 128, 61, 0.45)',
  },
  onbStepBody: {
    flex: 1,
    gap: 6,
    paddingBottom: 8,
  },
  onbStepTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 32,
  },
  onbStepTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: sell.headline,
    flex: 1,
    minWidth: 0,
  },
  onbStepTitleMuted: {
    color: sell.muted,
  },
  onbPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
  },
  onbPillText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    lineHeight: 13,
  },
  onbPillComplete: {
    backgroundColor: 'rgba(21, 128, 61, 0.1)',
    borderColor: 'rgba(21, 128, 61, 0.25)',
  },
  onbPillTextComplete: {
    color: '#15803D',
  },
  onbPillCurrent: {
    backgroundColor: 'rgba(242, 107, 56, 0.1)',
    borderColor: 'rgba(242, 107, 56, 0.25)',
  },
  onbPillTextCurrent: {
    color: sell.primary,
  },
  onbPillPending: {
    backgroundColor: 'rgba(125, 128, 127, 0.08)',
    borderColor: 'rgba(125, 128, 127, 0.2)',
  },
  onbPillTextPending: {
    color: sell.muted,
  },
  onbStepDescription: {
    fontSize: 13,
    lineHeight: 19,
    color: sell.muted,
  },
  onbCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    minHeight: 40,
  },
  onbCtaBtnPrimary: {
    backgroundColor: sell.primary,
    shadowColor: sell.primary,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 3,
  },
  onbCtaBtnGhost: {
    backgroundColor: 'rgba(242, 107, 56, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(242, 107, 56, 0.2)',
  },
  onbCtaBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  onbCtaBtnTextPrimary: {
    color: '#FFFFFF',
  },
  onbCtaBtnTextGhost: {
    color: sell.primary,
  },
  /* === Section heading used for the Store and Listing forms === */
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginBottom: 16,
  },
  sectionHeaderTextCol: {
    flex: 1,
    gap: 4,
  },
  sectionEyebrow: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '800',
    letterSpacing: 1.4,
    color: sell.primary,
  },
  sectionHeading: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
    color: sell.headline,
  },
  sectionSubheading: {
    fontSize: 13,
    lineHeight: 19,
    color: sell.muted,
    marginTop: 2,
  },
  stepHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 20,
  },
  stepBadge: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: sell.primary,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: sell.primary,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
  stepBadgeText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  stepTitle: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
    color: sell.headline,
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: sell.border,
    borderRadius: 24,
    padding: 28,
    gap: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.07,
    shadowRadius: 12,
    elevation: 3,
    alignSelf: 'stretch',
  },
  fieldBlock: {
    gap: 8,
    alignSelf: 'stretch',
  },
  fieldLabel: {
    fontSize: 10,
    lineHeight: 15,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: sell.muted,
  },
  textInput: {
    backgroundColor: sell.inputBg,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 13,
    fontSize: 15,
    lineHeight: 20,
    color: sell.headline,
    minHeight: 48,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  textArea: {
    minHeight: 104,
    paddingTop: 14,
  },
  tipBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 16,
    padding: 16,
    backgroundColor: sell.tipBg,
    borderWidth: 1,
    borderColor: sell.tipBorder,
    borderRadius: 12,
  },
  tipTextCol: {
    flex: 1,
    gap: 4,
  },
  tipTitle: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    color: sell.headline,
  },
  tipBody: {
    fontSize: 11,
    lineHeight: 18,
    color: sell.muted,
  },
  uploadZone: {
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: 'rgba(242, 107, 56, 0.25)',
    borderRadius: 20,
    backgroundColor: 'rgba(242, 107, 56, 0.04)',
    paddingVertical: 36,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  uploadZonePressed: {
    backgroundColor: 'rgba(242, 107, 56, 0.08)',
    borderColor: 'rgba(242, 107, 56, 0.4)',
  },
  uploadIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: sell.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    elevation: 2,
  },
  uploadLabels: {
    alignItems: 'center',
    gap: 4,
  },
  uploadTitle: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
    color: sell.headline,
  },
  uploadSub: {
    fontSize: 12,
    lineHeight: 17,
    color: sell.muted,
    textAlign: 'center',
    maxWidth: 280,
  },
  uploadBtnPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 9999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(242, 107, 56, 0.3)',
    marginTop: 4,
  },
  uploadBtnPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: sell.primary,
  },
  pickedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
    marginBottom: 4,
    paddingVertical: 4,
  },
  pickedThumbWrap: {
    width: 88,
    height: 88,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: sell.inputBg,
  },
  pickedThumb: {
    width: '100%',
    height: '100%',
  },
  pickedRemove: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: 'rgba(0,0,0,0.45)',
    borderRadius: 14,
  },
  previewImage: {
    width: '100%',
    height: 200,
    borderRadius: 16,
    marginTop: -8,
  },
  priceRow: {
    flexDirection: 'row',
    gap: 16,
    alignSelf: 'stretch',
  },
  priceCol: {
    flex: 1,
    gap: 8,
  },
  /* === Upload-product redesigned fields === */
  productTitleField: {
    alignSelf: 'stretch',
    paddingTop: 4,
    paddingBottom: 4,
  },
  productTitleKicker: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.4,
    color: sell.muted,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  productTitleInput: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: '700',
    color: sell.value,
    letterSpacing: -0.2,
    paddingVertical: 6,
    paddingHorizontal: 0,
  },
  productTitleUnderline: {
    height: 1,
    backgroundColor: sell.border,
    marginTop: 6,
  },
  descCard: {
    alignSelf: 'stretch',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: sell.border,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 12,
    gap: 8,
  },
  descCardHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  descCardLabel: {
    flex: 1,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: sell.muted,
  },
  descCardCount: {
    fontSize: 11,
    fontWeight: '600',
    color: sell.placeholder,
  },
  descCardInput: {
    minHeight: 96,
    fontSize: 14,
    lineHeight: 20,
    color: sell.value,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  metaStrip: {
    flexDirection: 'row',
    alignItems: 'stretch',
    alignSelf: 'stretch',
    backgroundColor: sell.inputBg,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  metaTile: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  metaTileHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaTileLabel: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    color: sell.muted,
  },
  metaTileInput: {
    fontSize: 14,
    lineHeight: 22,
    fontWeight: '700',
    color: sell.value,
    paddingHorizontal: 0,
    paddingVertical: 0,
    minHeight: 22,
  },
  metaTileValue: {
    flex: 1,
    fontSize: 14,
    lineHeight: 22,
    fontWeight: '700',
    color: sell.value,
  },
  metaTileDivider: {
    width: StyleSheet.hairlineWidth,
    backgroundColor: sell.border,
    marginHorizontal: 12,
  },
  metaPriceInputRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  metaPricePrefix: {
    fontSize: 14,
    fontWeight: '700',
    color: sell.muted,
  },
  metaCategoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  selectInput: {
    backgroundColor: sell.inputBg,
    borderRadius: 14,
    minHeight: 48,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  selectText: {
    fontSize: 14,
    lineHeight: 20,
    color: sell.headline,
  },
  listingTypeRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  listingTypeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: sell.inputBg,
    borderWidth: 1.5,
    borderColor: sell.border,
  },
  listingTypeBtnActive: {
    backgroundColor: sell.primary,
    borderColor: sell.primary,
    shadowColor: sell.primary,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 3,
  },
  listingTypeBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: sell.headline,
  },
  listingTypeBtnTextActive: {
    color: '#FFFFFF',
  },
  pickupSlotCard: {
    marginTop: 10,
    backgroundColor: sell.inputBg,
    borderRadius: 12,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: sell.border,
  },
  pickupSlotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pickupSlotDate: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: sell.headline,
  },
  pickupSlotTimeTrigger: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    overflow: 'hidden',
  },
  pickupSlotTimeTriggerText: {
    fontSize: 14,
    fontWeight: '700',
    color: sell.primary,
  },
  pickupSlotTimeTriggerTextUnset: {
    color: sell.muted,
  },
  pickupSlotTimeSep: {
    fontSize: 13,
    color: sell.muted,
  },
  addSlotBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 12,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: sell.primary,
    borderStyle: 'dashed',
  },
  addSlotBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: sell.primary,
  },
  calendarWrap: {
    marginTop: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 8,
    borderWidth: 1,
    borderColor: sell.border,
    overflow: 'hidden',
  },
  calendarTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: sell.headline,
    textAlign: 'center',
    paddingTop: 8,
    paddingBottom: 4,
  },
  calendarCancel: {
    alignItems: 'center',
    paddingVertical: 12,
    marginTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: sell.border,
  },
  calendarCancelText: {
    fontSize: 15,
    fontWeight: '600',
    color: sell.muted,
  },
  timePickerWrap: {
    marginTop: 12,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 12,
    borderWidth: 1,
    borderColor: sell.border,
  },
  timePickerTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: sell.headline,
    textAlign: 'center',
    marginBottom: 4,
  },
  timePickerLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: sell.primary,
    textAlign: 'center',
    marginBottom: 4,
  },
  timePicker: {
    height: 150,
  },
  timeFieldsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 12,
    marginTop: 8,
    marginBottom: 4,
  },
  timeFieldCol: {
    alignItems: 'center',
    gap: 6,
  },
  timeFieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: sell.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  timeFieldBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 16,
    backgroundColor: sell.inputBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: sell.border,
  },
  timeFieldValue: {
    fontSize: 18,
    fontWeight: '700',
    color: sell.headline,
  },
  timeFieldSep: {
    fontSize: 14,
    color: sell.muted,
    paddingBottom: 12,
  },
  iosPickerActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: sell.border,
  },
  iosPickerCancel: {
    paddingVertical: 10,
    paddingHorizontal: 16,
  },
  iosPickerCancelText: {
    fontSize: 15,
    fontWeight: '600',
    color: sell.muted,
  },
  iosPickerDone: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    backgroundColor: sell.primary,
    borderRadius: 10,
  },
  iosPickerDoneText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  submitSection: {
    paddingTop: 20,
    paddingBottom: 28,
    alignItems: 'center',
    gap: 20,
    alignSelf: 'stretch',
  },
  submitBtn: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: sell.primary,
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 36,
    alignSelf: 'center',
    width: '78%',
    maxWidth: 320,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 50,
    shadowColor: sell.primary,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 8,
  },
  submitBtnText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  disclaimer: {
    fontSize: 11,
    lineHeight: 18,
    color: sell.muted,
    textAlign: 'center',
    maxWidth: 320,
    paddingHorizontal: 8,
  },
  modalRoot: {
    flex: 1,
  },
  modalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  modalCenter: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: sell.border,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: sell.headline,
    marginBottom: 12,
  },
  modalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: sell.border,
  },
  modalRowText: {
    fontSize: 16,
    color: sell.headline,
  },
  modalRowTextActive: {
    fontWeight: '600',
    color: sell.primary,
  },
  modalCancel: {
    marginTop: 8,
    paddingVertical: 12,
    alignItems: 'center',
  },
  modalCancelText: {
    fontSize: 16,
    color: sell.muted,
    fontWeight: '600',
  },
  storeLoadingWrap: {
    paddingVertical: 32,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
  },
  successBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    padding: 16,
    marginBottom: 24,
    backgroundColor: 'rgba(216, 250, 215, 0.35)',
    borderWidth: 1,
    borderColor: 'rgba(21, 128, 61, 0.25)',
    borderRadius: 16,
    alignSelf: 'stretch',
  },
  successBannerTextCol: {
    flex: 1,
    gap: 4,
  },
  successBannerTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    color: sell.headline,
  },
  successBannerBody: {
    fontSize: 13,
    lineHeight: 18,
    color: sell.muted,
  },
  storeInfoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    marginBottom: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: sell.border,
    borderRadius: 20,
    alignSelf: 'stretch',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  storeInfoInitialCircle: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: 'rgba(242, 107, 56, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  storeInfoInitialText: {
    fontSize: 20,
    fontWeight: '800',
    color: sell.primary,
  },
  storeInfoTextCol: {
    flex: 1,
    gap: 4,
    minWidth: 0,
  },
  storeInfoName: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    color: sell.headline,
  },
  storeInfoLocRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  storeInfoLocation: {
    fontSize: 13,
    lineHeight: 18,
    color: sell.muted,
    flex: 1,
  },
  editStoreChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(242, 107, 56, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(242, 107, 56, 0.2)',
  },
  editStoreChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: sell.primary,
  },
  privateDiningRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    marginTop: -16,
    marginBottom: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: sell.border,
    borderRadius: 16,
    alignSelf: 'stretch',
  },
  privateDiningIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: 'rgba(242, 107, 56, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  privateDiningTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  privateDiningTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: sell.headline,
  },
  privateDiningSub: {
    marginTop: 2,
    fontSize: 12,
    color: sell.muted,
    lineHeight: 16,
  },
  privateDiningLivePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(21, 128, 61, 0.12)',
  },
  privateDiningLiveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#15803D',
  },
  privateDiningLiveText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: '#15803D',
  },
  stripeCard: {
    padding: 18,
    marginBottom: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: sell.border,
    borderRadius: 20,
    alignSelf: 'stretch',
    gap: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  stripeCardActive: {
    borderColor: 'rgba(21, 128, 61, 0.2)',
    backgroundColor: '#FAFFF9',
  },
  stripeCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stripeIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: 'rgba(242, 107, 56, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  stripeIconCircleActive: {
    backgroundColor: 'rgba(21, 128, 61, 0.1)',
  },
  stripeHeaderText: {
    flex: 1,
    gap: 2,
  },
  stripeCardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: sell.headline,
  },
  stripeCardSubtitle: {
    fontSize: 11,
    fontWeight: '600',
    color: sell.muted,
  },
  stripeStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stripeStatusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  stripeStatusDotActive: {
    backgroundColor: '#22C55E',
  },
  stripeStatusDotPending: {
    backgroundColor: '#D97706',
  },
  stripeStatusDotNeeded: {
    backgroundColor: '#DC2626',
  },
  stripeStatusText: {
    fontSize: 13,
    lineHeight: 18,
    color: sell.muted,
    flex: 1,
  },
  stripeOnboardBtn: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: sell.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
  },
  stripeOnboardBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  /* ── Edit-store bottom sheet ─────────────────────────────────────── */
  editSheetRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  editSheetBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15, 10, 8, 0.55)',
  },
  editSheetKAV: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
  },
  editSheetCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 8,
    paddingHorizontal: 20,
    // Anchored at roughly 3/4 of the screen height — leaves the top quarter
    // of the underlying view visible while giving the sheet generous room
    // for content. Internal ScrollView still handles overflow.
    height: '75%',
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowOffset: { width: 0, height: -10 },
    shadowRadius: 28,
    elevation: 24,
  },
  editSheetHandle: {
    alignSelf: 'center',
    width: 44,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#D1D5DB',
    marginTop: 6,
    marginBottom: 10,
  },
  editSheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingBottom: 4,
  },
  editSheetTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: sell.headline,
    letterSpacing: -0.4,
  },
  editSheetSub: {
    marginTop: 2,
    fontSize: 13,
    color: sell.muted,
    lineHeight: 18,
  },
  editSheetCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(0,0,0,0.04)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editSheetScrollView: {
    marginTop: 6,
  },
  editSheetScrollContent: {
    paddingTop: 4,
    paddingBottom: 24,
  },
  editSectionLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: sell.muted,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginTop: 18,
    marginBottom: 8,
  },
  editSectionRowHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 8,
    marginTop: 18,
    marginBottom: 8,
  },
  editSectionLabelOptional: {
    fontSize: 11,
    color: sell.muted,
    fontStyle: 'italic',
    letterSpacing: 0.2,
  },
  editCardBlock: {
    backgroundColor: '#FAFAF8',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: sell.border,
    padding: 14,
  },
  editFieldBlock: {
    gap: 6,
  },
  editDivider: {
    height: 1,
    backgroundColor: sell.border,
    marginVertical: 12,
  },
  editImageryRow: {
    flexDirection: 'row',
    gap: 10,
  },
  editAvatarTile: {
    width: 110,
    aspectRatio: 1,
    borderRadius: 16,
    backgroundColor: '#FAFAF8',
    borderWidth: 1,
    borderColor: sell.border,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 18,
  },
  editAvatarImg: {
    ...StyleSheet.absoluteFillObject,
  },
  editAvatarPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  editAvatarEditChip: {
    position: 'absolute',
    bottom: 22,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editTileLabel: {
    position: 'absolute',
    bottom: 4,
    left: 0,
    right: 0,
    textAlign: 'center',
    fontSize: 11,
    fontWeight: '700',
    color: sell.muted,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  editBannerTile: {
    flex: 1,
    aspectRatio: 8 / 3,
    borderRadius: 16,
    backgroundColor: '#FAFAF8',
    borderWidth: 1,
    borderColor: sell.border,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editBannerImg: {
    ...StyleSheet.absoluteFillObject,
  },
  editBannerPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 12,
  },
  editBannerPlaceholderText: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '700',
    color: sell.headline,
  },
  editBannerPlaceholderHint: {
    fontSize: 11,
    color: sell.muted,
  },
  editBannerEditChip: {
    position: 'absolute',
    top: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  editBannerEditChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  editSocialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  editSocialIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editSocialInput: {
    flex: 1,
    fontSize: 14,
    color: sell.value,
    paddingVertical: 6,
    paddingHorizontal: 0,
    minWidth: 0,
  },
  editSheetFooter: {
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: sell.border,
  },
  editSheetSaveBtn: {
    height: 52,
    borderRadius: 14,
    backgroundColor: sell.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editSheetSaveBtnText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  /** Guest sell tab — match profile OAuth buttons */
  sellGuestGoogleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 9999,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: sell.border,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.06,
        shadowRadius: 2,
      },
      android: { elevation: 1 },
      default: {},
    }),
  },
  sellGuestGoogleBtnPressed: {
    opacity: 0.92,
  },
  sellGuestGoogleBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: sell.headline,
  },
  sellGuestAppleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 9999,
    backgroundColor: '#000000',
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.12,
        shadowRadius: 2,
      },
      android: { elevation: 2 },
      default: {},
    }),
  },
  sellGuestAppleBtnPressed: {
    opacity: 0.88,
  },
  sellGuestAppleBtnText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  storeImagePicker: {
    width: 88,
    height: 88,
    borderRadius: 44,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: sell.border,
    backgroundColor: sell.inputBg,
  },
  storeImagePreview: {
    width: '100%',
    height: '100%',
  },
  storeImagePlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  storeImagePlaceholderText: {
    fontSize: 12,
    color: sell.muted,
    fontWeight: '500',
  },
  storeBannerPicker: {
    width: '100%',
    aspectRatio: 16 / 6,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 2,
    borderStyle: 'dashed',
    borderColor: sell.border,
    backgroundColor: sell.inputBg,
  },
  bannerDimsHint: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: sell.muted,
    marginTop: -6,
    marginBottom: 8,
  },
  storeBannerPreview: {
    width: '100%',
    height: '100%',
  },
  storeBannerPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  storeBannerPlaceholderTitle: {
    fontSize: 14,
    color: sell.muted,
    fontWeight: '600',
  },
  storeBannerPlaceholderHint: {
    fontSize: 11,
    color: sell.placeholder,
    fontWeight: '400',
  },
  storeBannerChangeBadge: {
    position: 'absolute',
    bottom: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 14,
  },
  storeBannerChangeBadgeText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  socialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
    minWidth: 0,
    alignSelf: 'stretch',
  },
  socialIconCol: {
    width: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  socialInput: {
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
    paddingHorizontal: 10,
    fontSize: 13,
    lineHeight: 18,
  },
});
