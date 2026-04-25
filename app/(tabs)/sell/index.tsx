import { TimeModalPicker } from '@/components/TimeModalPicker';
import { Ionicons } from '@expo/vector-icons';
import { Box, Text as GSText, ScrollView, VStack } from '@gluestack-ui/themed';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useState } from 'react';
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

import { ConfigBanner } from '@/components/ConfigBanner';
import { GoogleColorLogo } from '@/components/icons/GoogleColorLogo';
import { StoreLocationField } from '@/components/StoreLocationField';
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
const SELL_GUEST_PAGE_BG = ui.marketLightBg;
const SELL_GUEST_SHELL_GRADIENT = [ui.marketHeroFrom, ui.marketLightBg, ui.marketLightBg] as const;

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

export default function SellScreen() {
  const { user, configured, signIn, signUp, signInWithGoogle, signInWithApple } = useAuth();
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
  const [googleBusy, setGoogleBusy] = useState(false);
  const [appleBusy, setAppleBusy] = useState(false);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signin');
  const [authFormBusy, setAuthFormBusy] = useState(false);

  async function handleGoogle() {
    setGoogleBusy(true);
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const { error } = await signInWithGoogle();
      if (error) {
        Alert.alert('Google sign-in failed', error.message);
      }
    } finally {
      setGoogleBusy(false);
    }
  }

  async function handleApple() {
    setAppleBusy(true);
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const { error } = await signInWithApple();
      if (error) {
        Alert.alert('Apple sign-in failed', error.message);
      }
    } finally {
      setAppleBusy(false);
    }
  }

  async function onEmailAuthSubmit() {
    setAuthFormBusy(true);
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      const { error } =
        authMode === 'signin'
          ? await signIn(authEmail.trim(), authPassword)
          : await signUp(authEmail.trim(), authPassword, authName.trim() || undefined);
      if (error) {
        Alert.alert('Could not continue', error.message);
      }
    } finally {
      setAuthFormBusy(false);
    }
  }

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

  const loadStore = useCallback(async () => {
    if (!user?.id || !isSupabaseConfigured) {
      setMyStore(null);
      setStoreLoading(false);
      return;
    }
    setStoreLoading(true);
    try {
      const s = await fetchMyStore(user.id);
      setMyStore(s);
    } catch {
      setMyStore(null);
    } finally {
      setStoreLoading(false);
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

  const salesIsPositive = totalRevenueCents != null && totalRevenueCents > 0;
  const paymentSetupComplete = stripeStatus?.readyToReceivePayments === true && stripeStatus?.onboardingComplete === true;
  const stripeStatusResolved = stripeStatus !== null || !myStore?.stripe_account_id;
  const needsPaymentSetup = stripeStatusResolved && !paymentSetupComplete;

  async function pickFromLibrary() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo access to upload listing images.');
      return;
    }
    const room = MAX_LISTING_IMAGES - pickedImages.length;
    if (room <= 0) {
      Alert.alert('Photo limit', `You can add up to ${MAX_LISTING_IMAGES} photos per listing.`);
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
      Alert.alert('Permission needed', 'Allow photo access to upload images.');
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
      Alert.alert('Store name', 'Enter a name for your store.');
      return;
    }
    if (!storePhone.trim()) {
      Alert.alert('Phone required', 'Add a phone number buyers can reach you on.');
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

      // Create a Stripe connected account for the new seller.
      if (isStripeConfigured) {
        try {
          const { account } = await createStripeAccount(
            storeName.trim(),
            user.email ?? 'seller@example.com',
          );
          await updateStoreStripeAccountId(created.id, account.id);
          created.stripe_account_id = account.id;
        } catch (stripeErr) {
          console.warn('[Sell] Stripe account creation failed:', stripeErr);
        }
      }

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
    } catch (e) {
      Alert.alert('Could not create store', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSavingStore(false);
    }
  }

  async function saveEditedStore() {
    if (!user || !myStore) return;
    if (!editStoreName.trim()) {
      Alert.alert('Store name', 'Enter a name for your store.');
      return;
    }
    if (!editStorePhone.trim()) {
      Alert.alert('Phone required', 'Add a phone number buyers can reach you on.');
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
      setEditStoreModal(false);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      Alert.alert('Could not update store', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSavingEditStore(false);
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
      Alert.alert('Onboarding error', e instanceof Error ? e.message : 'Try again.');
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
      Alert.alert('Store required', 'Set up your store before publishing a listing.');
      return;
    }
    if (pickedImages.length === 0) {
      Alert.alert(listingFields.image.label, 'Add at least one photo of your dish.');
      return;
    }
    const priceNum = Number.parseFloat(price);
    if (!title.trim() || Number.isNaN(priceNum) || priceNum < 0) {
      Alert.alert('Check fields', 'Product name and a valid price are required.');
      return;
    }
    const qtyParsed = parseOptionalListingQuantity(quantity);
    if (!qtyParsed.ok) {
      Alert.alert('Quantity', qtyParsed.message);
      return;
    }
    if (listingType === 'preorder') {
      if (pickupSlots.length === 0) {
        Alert.alert('Pickup dates required', 'Add at least one pickup date for pre-order listings.');
        return;
      }
      const invalid = pickupSlots.some(
        (s) => !isPickupEndAfterStart(s.start_time, s.end_time),
      );
      if (invalid) {
        Alert.alert(
          'Invalid pickup time',
          'Each pickup slot needs an end time later than its start time.',
        );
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
      Alert.alert('Listed!', 'Your dish is live on the marketplace.', [
        {
          text: 'OK',
          onPress: () => {
            setTitle('');
            setProductDescription('');
            setPrice('');
            setQuantity('');
            setPickedImages([]);
            setListingType('active');
            setPickupSlots([]);
            void loadActiveListingCount();
          },
        },
      ]);
    } catch (e) {
      Alert.alert('Upload failed', e instanceof Error ? e.message : 'Try again.');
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
    const socialDisabled = googleBusy || appleBusy || authFormBusy;
    const formDisabled = authFormBusy || googleBusy || appleBusy;
    return (
      <Screen variant="market" safeAreaEdges={[]} bg={SELL_GUEST_PAGE_BG}>
        <SellGuestShell>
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
              <RNText style={styles.sellGuestBrandMark}>Munchly</RNText>
              <RNText style={styles.sellGuestTagline}>
                Sign in to photograph your food and sell from home.
              </RNText>

              <View style={styles.sellAuthCard}>
                <VStack space="md">
                  <GSText fontSize="$2xl" fontWeight="$bold" color={ui.text}>
                    {authMode === 'signin' ? 'Welcome back' : 'Create account'}
                  </GSText>
                  {authMode === 'signup' ? (
                    <AppTextInput
                      label="Display name"
                      placeholder="Your name"
                      autoCapitalize="words"
                      value={authName}
                      onChangeText={setAuthName}
                      editable={!formDisabled}
                    />
                  ) : null}
                  <AppTextInput
                    label="Email"
                    placeholder="you@example.com"
                    autoCapitalize="none"
                    keyboardType="email-address"
                    value={authEmail}
                    onChangeText={setAuthEmail}
                    editable={!formDisabled}
                  />
                  <AppTextInput
                    label="Password"
                    placeholder="••••••••"
                    secureTextEntry
                    value={authPassword}
                    onChangeText={setAuthPassword}
                    editable={!formDisabled}
                  />
                  <PrimaryButton
                    onPress={() => void onEmailAuthSubmit()}
                    loading={authFormBusy}
                    isDisabled={formDisabled}
                    borderRadius="$full"
                    size="md"
                    minHeight={52}
                    py="$3.5"
                    px="$6">
                    {authMode === 'signin' ? 'Sign in' : 'Sign up'}
                  </PrimaryButton>
                  <Pressable
                    onPress={() => setAuthMode((m) => (m === 'signin' ? 'signup' : 'signin'))}
                    disabled={formDisabled}
                    accessibilityRole="button"
                    hitSlop={10}
                    style={({ pressed }) => [
                      styles.sellAuthModeLinkWrap,
                      pressed && styles.sellAuthModeLinkPressed,
                    ]}>
                    <RNText style={styles.sellAuthModeLinkText}>
                      {authMode === 'signin' ? 'Need an account? Sign up' : 'Have an account? Sign in'}
                    </RNText>
                  </Pressable>
                </VStack>
              </View>

              <VStack space="md" marginTop="$4">
                <Pressable
                  style={({ pressed }) => [styles.sellGuestGoogleBtn, pressed && styles.sellGuestGoogleBtnPressed]}
                  onPress={() => void handleGoogle()}
                  disabled={socialDisabled}
                  accessibilityRole="button"
                  accessibilityLabel="Continue with Google">
                  {googleBusy ? (
                    <ActivityIndicator size="small" color={sell.headline} />
                  ) : (
                    <GoogleColorLogo size={22} />
                  )}
                  <RNText style={styles.sellGuestGoogleBtnText}>Continue with Google</RNText>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [styles.sellGuestAppleBtn, pressed && styles.sellGuestAppleBtnPressed]}
                  onPress={() => void handleApple()}
                  disabled={socialDisabled}
                  accessibilityRole="button"
                  accessibilityLabel="Continue with Apple">
                  {appleBusy ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons name="logo-apple" size={22} color="#FFFFFF" />
                  )}
                  <RNText style={styles.sellGuestAppleBtnText}>Continue with Apple</RNText>
                </Pressable>
              </VStack>
            </RNScrollView>
          </KeyboardAvoidingView>
        </SellGuestShell>
      </Screen>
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

      <Modal visible={editStoreModal} transparent animationType="fade" onRequestClose={() => setEditStoreModal(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={styles.modalBackdrop} onPress={() => setEditStoreModal(false)} accessibilityLabel="Close" />
          <KeyboardAvoidingView
            style={styles.editStoreModalKeyboardAvoid}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}>
            <View
              style={[
                styles.editStoreModalLayer,
                { paddingTop: Math.max(insets.top, 12), paddingBottom: Math.max(insets.bottom, 8) },
              ]}
              pointerEvents="box-none">
            <RNScrollView
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              style={styles.editStoreModalScrollView}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
              contentInsetAdjustmentBehavior={Platform.OS === 'ios' ? 'automatic' : undefined}
              contentContainerStyle={styles.editStoreModalScroll}>
              <View style={styles.modalCard}>
                <GSText style={styles.modalTitle}>Edit store</GSText>
                <View style={styles.fieldBlock}>
                  <FieldLabel>Store Name</FieldLabel>
                  <TextInput
                    value={editStoreName}
                    onChangeText={setEditStoreName}
                    placeholder="e.g. The Flourish Studio"
                    placeholderTextColor={sell.placeholder}
                    style={styles.textInput}
                  />
                </View>
                <View style={styles.fieldBlock}>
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
                <View style={styles.fieldBlock}>
                  <StoreLocationField
                    label="Location"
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
                <View style={styles.fieldBlock}>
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

                {/* Store Image */}
                <View style={styles.fieldBlock}>
                  <FieldLabel>Store Image</FieldLabel>
                  <Pressable
                    onPress={() => void pickSingleImage(setEditStoreImagePick, { aspect: [1, 1] })}
                    style={({ pressed }) => [styles.storeImagePicker, pressed && { opacity: 0.8 }]}>
                    {editStoreImagePick ? (
                      <Image source={{ uri: editStoreImagePick.uri }} style={styles.storeImagePreview} contentFit="cover" />
                    ) : editStoreImageUrl ? (
                      <Image source={{ uri: editStoreImageUrl }} style={styles.storeImagePreview} contentFit="cover" />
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
                  <Pressable
                    onPress={() => void pickSingleImage(setEditStoreBannerPick, { aspect: [8, 3] })}
                    style={({ pressed }) => [styles.storeBannerPicker, pressed && { opacity: 0.8 }]}>
                    {editStoreBannerPick ? (
                      <>
                        <Image source={{ uri: editStoreBannerPick.uri }} style={styles.storeBannerPreview} contentFit="cover" />
                        <View style={styles.storeBannerChangeBadge}>
                          <Ionicons name="camera-outline" size={14} color="#FFFFFF" />
                          <GSText style={styles.storeBannerChangeBadgeText}>Change</GSText>
                        </View>
                      </>
                    ) : editStoreBannerUrl ? (
                      <>
                        <Image source={{ uri: editStoreBannerUrl }} style={styles.storeBannerPreview} contentFit="cover" />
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
                      value={editStoreTiktok}
                      onChangeText={setEditStoreTiktok}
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
                      value={editStoreInstagram}
                      onChangeText={setEditStoreInstagram}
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
                      value={editStoreMeta}
                      onChangeText={setEditStoreMeta}
                      placeholder="https://www.facebook.com/yourpage"
                      placeholderTextColor={sell.placeholder}
                      style={[styles.textInput, styles.socialInput]}
                      autoCapitalize="none"
                      keyboardType="url"
                      scrollEnabled
                    />
                  </View>
                </View>

                <Pressable
                  onPress={() => void saveEditedStore()}
                  disabled={savingEditStore}
                  style={({ pressed }) => [
                    styles.editStoreSaveBtn,
                    pressed && !savingEditStore && { opacity: 0.9 },
                  ]}>
                  {savingEditStore ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <GSText style={styles.editStoreSaveBtnText}>Save changes</GSText>
                  )}
                </Pressable>
                <Pressable style={styles.modalCancel} onPress={() => setEditStoreModal(false)}>
                  <GSText style={styles.modalCancelText}>Cancel</GSText>
                </Pressable>
              </View>
            </RNScrollView>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      <View style={styles.sellScrollShell}>
        <View style={styles.sellOverscrollTop} pointerEvents="none" />
        <ScrollView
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
        {/* Quick metrics */}
        <View style={styles.metricsRow}>
          <Pressable
            onPress={() => router.push('/sell/seller-dashboard')}
            accessibilityRole="button"
            accessibilityLabel="Seller dashboard"
            style={({ pressed }) => [styles.metricCard, pressed && { opacity: 0.92 }]}>
            <View style={styles.metricIconRow}>
              <View style={styles.metricIconCircle}>
                <Ionicons name="cash-outline" size={16} color={sell.primary} />
              </View>
            </View>
            <GSText style={styles.metricLabel}>Total Sales</GSText>
            <GSText style={styles.metricValue}>
              {totalRevenueCents != null ? formatSgd(totalRevenueCents) : '$0.00'}
            </GSText>
            <View style={styles.metricFoot}>
              <View style={[styles.metricDot, salesIsPositive ? styles.metricDotLiveOn : null]} />
              <GSText style={[styles.metricHint, salesIsPositive ? styles.metricHintLiveOn : null]}>All time</GSText>
            </View>
          </Pressable>
          <Pressable
            onPress={() => router.push('/sell/active-listings')}
            accessibilityRole="button"
            accessibilityLabel="View active listings"
            style={({ pressed }) => [
              styles.metricCard,
              needsPaymentSetup && {
                borderColor: '#DC2626',
                backgroundColor: 'rgba(220, 38, 38, 0.04)',
              },
              pressed && { opacity: 0.92 },
            ]}>
            <View style={styles.metricIconRow}>
              <View style={[styles.metricIconCircle, needsPaymentSetup && styles.metricIconCircleDanger]}>
                <Ionicons name="storefront-outline" size={16} color={needsPaymentSetup ? '#DC2626' : sell.primary} />
              </View>
            </View>
            <GSText style={styles.metricLabel}>Active Listings</GSText>
            {activeListingCount === null ? (
              <View style={styles.metricValueSpinnerWrap} accessibilityLabel="Loading active listings count">
                <ActivityIndicator color={sell.primary} />
              </View>
            ) : (
              <GSText style={styles.metricValue}>{String(activeListingCount)}</GSText>
            )}
            <View style={styles.metricFoot}>
              <View
                style={[
                  styles.metricDot,
                  needsPaymentSetup
                    ? styles.metricDotLiveOff
                    : activeListingCount !== null && (activeListingCount > 0 ? styles.metricDotLiveOn : styles.metricDotLiveOff),
                ]}
              />
              <GSText
                style={[
                  styles.metricHint,
                  needsPaymentSetup
                    ? styles.metricHintLiveOff
                    : activeListingCount !== null && (activeListingCount > 0 ? styles.metricHintLiveOn : styles.metricHintLiveOff),
                ]}>
                {needsPaymentSetup ? 'Complete Payment Setup' : 'Live now'}
              </GSText>
            </View>
          </Pressable>
        </View>

        {/* Quick action navigation */}
        <View style={styles.quickActionsRow}>
          <Pressable
            onPress={() => router.push('/sell/seller-dashboard')}
            accessibilityRole="button"
            accessibilityLabel="Open seller dashboard"
            style={({ pressed }) => [styles.quickActionChip, pressed && { opacity: 0.88 }]}>
            <Ionicons name="analytics-outline" size={16} color={sell.primary} />
            <GSText style={styles.quickActionText}>Dashboard</GSText>
            <Ionicons name="chevron-forward" size={14} color={sell.placeholder} />
          </Pressable>
          <Pressable
            onPress={() => router.push('/sell/manage-orders')}
            accessibilityRole="button"
            accessibilityLabel={`Manage orders${activeOrderCount > 0 ? `, ${activeOrderCount} active` : ''}`}
            style={({ pressed }) => [styles.quickActionChip, pressed && { opacity: 0.88 }]}>
            <Ionicons name="receipt-outline" size={16} color={sell.primary} />
            <GSText style={styles.quickActionText}>Orders</GSText>
            <Ionicons name="chevron-forward" size={14} color={sell.placeholder} />
            {activeOrderCount > 0 ? (
              <View style={styles.orderBadge}>
                <RNText style={styles.orderBadgeText}>
                  {activeOrderCount > 99 ? '99+' : String(activeOrderCount)}
                </RNText>
              </View>
            ) : null}
          </Pressable>
        </View>

        <View style={styles.sectionGap} />

        {storeLoading ? (
          <View style={styles.storeLoadingWrap}>
            <ActivityIndicator size="large" color={sell.primary} />
          </View>
        ) : null}

        {storeSaveSuccess && showListingFlow ? (
          <View style={styles.successBanner}>
            <Ionicons name="checkmark-circle" size={24} color="#15803D" />
            <View style={styles.successBannerTextCol}>
              <GSText style={styles.successBannerTitle}>Store created</GSText>
              <GSText style={styles.successBannerBody}>You can now list your first product below.</GSText>
            </View>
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

            {isStripeConfigured && myStore.stripe_account_id ? (
              <View style={[
                styles.stripeCard,
                stripeStatus?.readyToReceivePayments && styles.stripeCardActive,
              ]}>
                <View style={styles.stripeCardHeader}>
                  <View style={[
                    styles.stripeIconCircle,
                    stripeStatus?.readyToReceivePayments && styles.stripeIconCircleActive,
                  ]}>
                    <Ionicons
                      name={stripeStatus?.readyToReceivePayments ? 'shield-checkmark' : 'card-outline'}
                      size={18}
                      color={stripeStatus?.readyToReceivePayments ? '#15803D' : sell.primary}
                    />
                  </View>
                  <View style={styles.stripeHeaderText}>
                    <GSText style={styles.stripeCardTitle}>Payment Setup</GSText>
                    <GSText style={styles.stripeCardSubtitle}>
                      {stripeStatus?.readyToReceivePayments
                        ? 'Stripe connected'
                        : 'Powered by Stripe Connect'}
                    </GSText>
                  </View>
                </View>

                {stripeLoading ? (
                  <ActivityIndicator size="small" color={sell.primary} style={{ paddingVertical: 8 }} />
                ) : stripeStatus?.readyToReceivePayments ? (
                  <View style={styles.stripeStatusRow}>
                    <View style={[styles.stripeStatusDot, styles.stripeStatusDotActive]} />
                    <GSText style={styles.stripeStatusText}>Payments active — ready to sell</GSText>
                  </View>
                ) : stripeStatus?.onboardingComplete ? (
                  <View style={styles.stripeStatusRow}>
                    <View style={[styles.stripeStatusDot, styles.stripeStatusDotPending]} />
                    <GSText style={styles.stripeStatusText}>
                      Onboarding complete — Stripe is reviewing your account
                    </GSText>
                  </View>
                ) : (
                  <>
                    <View style={styles.stripeStatusRow}>
                      <View style={[styles.stripeStatusDot, styles.stripeStatusDotNeeded]} />
                      <GSText style={styles.stripeStatusText}>
                        Complete Stripe setup to receive payments
                      </GSText>
                    </View>
                    <Pressable
                      onPress={() => void startStripeOnboarding()}
                      disabled={stripeOnboarding}
                      style={({ pressed }) => [
                        styles.stripeOnboardBtn,
                        pressed && !stripeOnboarding && { opacity: 0.9 },
                      ]}
                      accessibilityRole="button">
                      {stripeOnboarding ? (
                        <ActivityIndicator color="#FFFFFF" size="small" />
                      ) : (
                        <>
                          <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
                          <GSText style={styles.stripeOnboardBtnText}>
                            Complete payment setup
                          </GSText>
                        </>
                      )}
                    </Pressable>
                  </>
                )}
              </View>
            ) : null}
          </>
        ) : null}

        {showStoreSetupOnly ? (
          <>
            <StepHeader step={1} title="Store Profile" />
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
          </>
        ) : null}

        {showListingFlow ? (
          <>
            <View style={styles.sectionGap} />

            <StepHeader step={1} title="Upload your product" />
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

              <View style={styles.fieldBlock}>
                <FieldLabel>Product Name</FieldLabel>
                <TextInput
                  value={title}
                  onChangeText={setTitle}
                  placeholder="Name of your creation"
                  placeholderTextColor={sell.placeholder}
                  style={styles.textInput}
                />
              </View>

              <View style={styles.fieldBlock}>
                <FieldLabel>Description</FieldLabel>
                <TextInput
                  value={productDescription}
                  onChangeText={setProductDescription}
                  placeholder="Ingredients, pickup window, allergens…"
                  placeholderTextColor={sell.placeholder}
                  style={[styles.textInput, styles.textArea]}
                  multiline
                  textAlignVertical="top"
                />
              </View>

              <View style={styles.priceRow}>
                <View style={styles.priceCol}>
                  <FieldLabel>Price (SGD)</FieldLabel>
                  <TextInput
                    value={price}
                    onChangeText={setPrice}
                    placeholder="0.00"
                    placeholderTextColor={sell.placeholder}
                    style={styles.textInput}
                    keyboardType="decimal-pad"
                  />
                </View>
                <View style={styles.priceCol}>
                  <FieldLabel>Category</FieldLabel>
                  <Pressable onPress={pickCategory} style={styles.selectInput} accessibilityRole="button">
                    <GSText style={styles.selectText}>{category}</GSText>
                    <Ionicons name="chevron-down" size={18} color={sell.placeholder} />
                  </Pressable>
                </View>
              </View>

              <View style={styles.fieldBlock}>
                <FieldLabel>Quantity (optional)</FieldLabel>
                <TextInput
                  value={quantity}
                  onChangeText={setQuantity}
                  placeholder="Available stock"
                  placeholderTextColor={sell.placeholder}
                  style={styles.textInput}
                  keyboardType="number-pad"
                />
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
                                  Alert.alert(
                                    'Invalid time',
                                    'End time must be later than start time. Choose a new end time after changing start.',
                                  );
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
                                  Alert.alert(
                                    'Invalid time',
                                    'End time must be later than start time. Choose a new end time after changing start.',
                                  );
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
                              Alert.alert(
                                'Invalid time',
                                'Choose an end time later than the start time before adding this slot.',
                              );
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
          </>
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
  sellGuestKeyboardAvoid: {
    flex: 1,
  },
  sellGuestScroll: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  sellGuestScrollContent: {
    paddingHorizontal: 24,
  },
  sellGuestBrandMark: {
    fontSize: 42,
    lineHeight: 46,
    fontWeight: '800',
    letterSpacing: -1.2,
    color: sell.primary,
  },
  sellGuestTagline: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '400',
    color: sell.muted,
    marginTop: 12,
    marginBottom: 8,
    maxWidth: 360,
  },
  sellAuthCard: {
    backgroundColor: ui.surface,
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: ui.border,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.06,
        shadowRadius: 4,
      },
      android: { elevation: 2 },
      default: {},
    }),
  },
  sellAuthModeLinkWrap: {
    alignSelf: 'center',
    paddingVertical: 6,
    marginTop: 2,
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
  metricsRow: {
    flexDirection: 'row',
    gap: 11,
    marginTop: 16,
    alignSelf: 'stretch',
  },
  metricCard: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: sell.border,
    borderRadius: 20,
    padding: 20,
    gap: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  metricIconRow: {
    marginBottom: 4,
  },
  metricIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(242, 107, 56, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  metricIconCircleDanger: {
    backgroundColor: 'rgba(220, 38, 38, 0.1)',
  },
  metricLabel: {
    fontSize: 10,
    lineHeight: 15,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: sell.muted,
  },
  metricValue: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '800',
    color: sell.value,
  },
  metricValueSpinnerWrap: {
    minHeight: 32,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  metricFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 11.5,
  },
  metricDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: sell.dot,
  },
  metricHint: {
    fontSize: 10,
    lineHeight: 15,
    color: sell.muted,
    flex: 1,
  },
  metricDotLiveOn: {
    backgroundColor: '#22C55E',
  },
  metricDotLiveOff: {
    backgroundColor: '#DC2626',
  },
  metricHintLiveOn: {
    color: '#15803D',
  },
  metricHintLiveOff: {
    color: '#DC2626',
  },
  quickActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
    alignSelf: 'stretch',
  },
  quickActionChip: {
    flex: 1,
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: sell.border,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 1 },
        shadowOpacity: 0.04,
        shadowRadius: 3,
      },
      android: { elevation: 1 },
      default: {},
    }),
  },
  quickActionText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: sell.headline,
  },
  orderBadge: {
    position: 'absolute',
    top: -7,
    right: -7,
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#DC2626',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  orderBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
    lineHeight: 14,
  },
  sectionGap: {
    height: 32,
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
  editStoreModalKeyboardAvoid: {
    flex: 1,
  },
  editStoreModalLayer: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: 'flex-start',
  },
  editStoreModalScrollView: {
    flex: 1,
  },
  editStoreModalScroll: {
    paddingVertical: 20,
    paddingBottom: 28,
  },
  editStoreSaveBtn: {
    backgroundColor: sell.primary,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    minHeight: 48,
  },
  editStoreSaveBtnText: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    color: '#FFFFFF',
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
