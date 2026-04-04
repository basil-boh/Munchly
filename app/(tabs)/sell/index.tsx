import { Ionicons } from '@expo/vector-icons';
import { Box, ScrollView, Text, VStack } from '@gluestack-ui/themed';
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
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ConfigBanner } from '@/components/ConfigBanner';
import { StoreLocationField } from '@/components/StoreLocationField';
import {
  MutedText,
  PrimaryButton,
  Screen,
} from '@/components/ui';
import { ui } from '@/components/ui/theme';
import { screenEdgesForIosHeaderlessTabRoot } from '@/constants/Navigation';
import { useAuth } from '@/contexts/AuthContext';
import {
  createListing,
  createStore,
  fetchActiveListingCountForSeller,
  fetchMyStore,
  fetchSellerStats,
  updateStore,
  updateStoreStripeAccountId,
  uploadListingImage,
} from '@/lib/api';
import { googlePlacesApiKey, isStripeConfigured, isSupabaseConfigured } from '@/lib/env';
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
    <Text style={styles.fieldLabel} numberOfLines={1}>
      {children}
    </Text>
  );
}

function StepHeader({ step, title }: { step: number; title: string }) {
  return (
    <View style={styles.stepHeaderRow}>
      <View style={styles.stepBadge}>
        <Text style={styles.stepBadgeText}>{step}</Text>
      </View>
      <Text style={styles.stepTitle}>{title}</Text>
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

  const [editStoreModal, setEditStoreModal] = useState(false);
  const [editStoreName, setEditStoreName] = useState('');
  const [editStoreDescription, setEditStoreDescription] = useState('');
  const [editLocationText, setEditLocationText] = useState('');
  const [editLocationMeta, setEditLocationMeta] = useState<StoreLocationMeta | null>(null);
  const [savingEditStore, setSavingEditStore] = useState(false);

  const [title, setTitle] = useState('');
  const [productDescription, setProductDescription] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [mime, setMime] = useState('image/jpeg');
  const [submitting, setSubmitting] = useState(false);
  const [categoryModal, setCategoryModal] = useState(false);
  const [activeListingCount, setActiveListingCount] = useState<number | null>(null);
  const [totalRevenueCents, setTotalRevenueCents] = useState<number | null>(null);

  // Stripe Connect state
  const [stripeStatus, setStripeStatus] = useState<StripeAccountStatus | null>(null);
  const [stripeLoading, setStripeLoading] = useState(false);
  const [stripeOnboarding, setStripeOnboarding] = useState(false);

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
    }, [loadStore, loadActiveListingCount, loadTotalSales])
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
      Alert.alert('Permission needed', 'Allow photo access to upload a listing image.');
      return;
    }
    const pickerOpts: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 0.85,
    };
    const result = await ImagePicker.launchImageLibraryAsync(pickerOpts);
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setImageUri(asset.uri);
    setMime(asset.mimeType ?? 'image/jpeg');
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }

  function pickCategory() {
    setCategoryModal(true);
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
    setSavingStore(true);
    try {
      const loc = locationText.trim();
      const created = await createStore({
        owner_id: user.id,
        name: storeName.trim(),
        description: storeDescription.trim(),
        location: loc || null,
        location_lat: locationMeta?.lat ?? null,
        location_lng: locationMeta?.lng ?? null,
        location_place_id: locationMeta?.placeId?.trim() ? locationMeta.placeId.trim() : null,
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
    setSavingEditStore(true);
    try {
      const loc = editLocationText.trim();
      const updated = await updateStore(myStore.id, {
        name: editStoreName.trim(),
        description: editStoreDescription.trim() ? editStoreDescription.trim() : null,
        location: loc || null,
        location_lat: editLocationMeta?.lat ?? null,
        location_lng: editLocationMeta?.lng ?? null,
        location_place_id: editLocationMeta?.placeId?.trim() ? editLocationMeta.placeId.trim() : null,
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
    if (!imageUri) {
      Alert.alert(listingFields.image.label, 'Add a photo of your dish.');
      return;
    }
    const priceNum = Number.parseFloat(price);
    if (!title.trim() || Number.isNaN(priceNum) || priceNum < 0) {
      Alert.alert('Check fields', 'Product name and a valid price are required.');
      return;
    }
    setSubmitting(true);
    try {
      const publicUrl = await uploadListingImage(user.id, imageUri, mime);
      const cents = Math.round(priceNum * 100);
      const desc = productDescription.trim() || '—';
      await createListing({
        title: title.trim(),
        description: desc,
        price_cents: cents,
        image_url: publicUrl,
        seller_id: user.id,
        category,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert('Listed!', 'Your dish is live on the marketplace.', [
        {
          text: 'OK',
          onPress: () => {
            setTitle('');
            setProductDescription('');
            setPrice('');
            setImageUri(null);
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
      <Screen safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()}>
        <Box flex={1} justifyContent="center" px="$5">
          <ConfigBanner />
        </Box>
      </Screen>
    );
  }

  if (!user) {
    return (
      <Screen safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()}>
        <VStack flex={1} justifyContent="center" px="$5" space="md">
          <MutedText textAlign="center" fontSize="$md">
            Sign in to photograph your food and sell from home.
          </MutedText>
          <PrimaryButton onPress={() => router.push('/login')}>Sign in</PrimaryButton>
        </VStack>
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
              <Text style={styles.modalTitle}>Category</Text>
              {CATEGORIES.map((c) => (
                <Pressable
                  key={c}
                  style={styles.modalRow}
                  onPress={() => {
                    setCategory(c);
                    setCategoryModal(false);
                  }}>
                  <Text style={[styles.modalRowText, c === category && styles.modalRowTextActive]}>{c}</Text>
                  {c === category ? <Ionicons name="checkmark" size={20} color={sell.primary} /> : null}
                </Pressable>
              ))}
              <Pressable style={styles.modalCancel} onPress={() => setCategoryModal(false)}>
                <Text style={styles.modalCancelText}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={editStoreModal} transparent animationType="fade" onRequestClose={() => setEditStoreModal(false)}>
        <View style={styles.modalRoot}>
          <Pressable style={styles.modalBackdrop} onPress={() => setEditStoreModal(false)} accessibilityLabel="Close" />
          <View style={styles.modalCenter} pointerEvents="box-none">
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.editStoreModalScroll}
              showsVerticalScrollIndicator={false}>
              <View style={styles.modalCard}>
                <Text style={styles.modalTitle}>Edit store</Text>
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
                    <Text style={styles.editStoreSaveBtnText}>Save changes</Text>
                  )}
                </Pressable>
                <Pressable style={styles.modalCancel} onPress={() => setEditStoreModal(false)}>
                  <Text style={styles.modalCancelText}>Cancel</Text>
                </Pressable>
              </View>
            </ScrollView>
          </View>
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
            <Text style={styles.heroHeadline}>
              Turn your passion{'\n'}into a curated{'\n'}business
            </Text>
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
            <Text style={styles.metricLabel}>Total Sales</Text>
            <Text style={styles.metricValue}>
              {totalRevenueCents != null ? formatSgd(totalRevenueCents) : '$0.00'}
            </Text>
            <View style={styles.metricFoot}>
              <View style={[styles.metricDot, salesIsPositive ? styles.metricDotLiveOn : null]} />
              <Text style={[styles.metricHint, salesIsPositive ? styles.metricHintLiveOn : null]}>All time</Text>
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
            <Text style={styles.metricLabel}>Active Listings</Text>
            {activeListingCount === null ? (
              <View style={styles.metricValueSpinnerWrap} accessibilityLabel="Loading active listings count">
                <ActivityIndicator color={sell.primary} />
              </View>
            ) : (
              <Text style={styles.metricValue}>{String(activeListingCount)}</Text>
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
              <Text
                style={[
                  styles.metricHint,
                  needsPaymentSetup
                    ? styles.metricHintLiveOff
                    : activeListingCount !== null && (activeListingCount > 0 ? styles.metricHintLiveOn : styles.metricHintLiveOff),
                ]}>
                {needsPaymentSetup ? 'Complete Payment Setup' : 'Live now'}
              </Text>
            </View>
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
              <Text style={styles.successBannerTitle}>Store created</Text>
              <Text style={styles.successBannerBody}>You can now list your first product below.</Text>
            </View>
          </View>
        ) : null}

        {showListingFlow && myStore ? (
          <>
            <View style={styles.storeInfoCard}>
              <View style={styles.storeInfoTextCol}>
                <Text style={styles.storeInfoName} numberOfLines={2}>
                  {myStore.name}
                </Text>
                {myStore.location ? (
                  <View style={styles.storeInfoLocRow}>
                    <Ionicons name="location-outline" size={14} color={sell.muted} />
                    <Text style={styles.storeInfoLocation} numberOfLines={2}>
                      {myStore.location}
                    </Text>
                  </View>
                ) : null}
              </View>
              <Pressable
                onPress={() => setEditStoreModal(true)}
                style={({ pressed }) => [styles.editStoreChip, pressed && { opacity: 0.88 }]}
                accessibilityRole="button"
                accessibilityLabel="Edit store details">
                <Text style={styles.editStoreChipText}>Edit store</Text>
                <Ionicons name="chevron-forward" size={16} color={sell.primary} />
              </Pressable>
            </View>

            {isStripeConfigured && myStore.stripe_account_id ? (
              <View style={styles.stripeCard}>
                <View style={styles.stripeCardHeader}>
                  <Ionicons name="card-outline" size={20} color={sell.primary} />
                  <Text style={styles.stripeCardTitle}>Payment Setup</Text>
                </View>

                {stripeLoading ? (
                  <ActivityIndicator size="small" color={sell.primary} style={{ paddingVertical: 8 }} />
                ) : stripeStatus?.readyToReceivePayments ? (
                  <View style={styles.stripeStatusRow}>
                    <View style={[styles.stripeStatusDot, styles.stripeStatusDotActive]} />
                    <Text style={styles.stripeStatusText}>Payments active — ready to sell</Text>
                  </View>
                ) : stripeStatus?.onboardingComplete ? (
                  <View style={styles.stripeStatusRow}>
                    <View style={[styles.stripeStatusDot, styles.stripeStatusDotPending]} />
                    <Text style={styles.stripeStatusText}>
                      Onboarding complete — Stripe is reviewing your account
                    </Text>
                  </View>
                ) : (
                  <>
                    <View style={styles.stripeStatusRow}>
                      <View style={[styles.stripeStatusDot, styles.stripeStatusDotNeeded]} />
                      <Text style={styles.stripeStatusText}>
                        Complete Stripe setup to receive payments
                      </Text>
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
                        <Text style={styles.stripeOnboardBtnText}>
                          Complete payment setup
                        </Text>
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
              <View style={styles.tipBox}>
                <Ionicons name="leaf-outline" size={20} color={sell.tipIcon} />
                <View style={styles.tipTextCol}>
                  <Text style={styles.tipTitle}>Local pickup only</Text>
                  <Text style={styles.tipBody}>
                    Pick a suggested address when possible so buyers know where to meet. You can still type freely if
                    needed.
                  </Text>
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
                  <Text style={styles.submitBtnText}>Save store</Text>
                )}
              </Pressable>
              <Text style={styles.disclaimer}>
                You can edit your store details anytime from this screen after your store is created.
              </Text>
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
                style={styles.uploadZone}
                accessibilityRole="button"
                accessibilityLabel="Choose product photo from library">
                <View style={styles.uploadIconCircle}>
                  <Ionicons name="cloud-upload-outline" size={28} color={sell.primary} />
                </View>
                <View style={styles.uploadLabels}>
                  <Text style={styles.uploadTitle}>Upload photo</Text>
                </View>
              </Pressable>
              {imageUri ? (
                <Image source={{ uri: imageUri }} style={styles.previewImage} contentFit="cover" />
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
                    <Text style={styles.selectText}>{category}</Text>
                    <Ionicons name="chevron-down" size={18} color={sell.placeholder} />
                  </Pressable>
                </View>
              </View>
            </View>

            <View style={styles.submitSection}>
              <Pressable
                onPress={() => void publish()}
                disabled={submitting}
                style={({ pressed }) => [styles.submitBtn, pressed && !submitting && { opacity: 0.9 }]}>
                {submitting ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.submitBtnText}>Publish listing</Text>
                )}
              </Pressable>
              <Text style={styles.disclaimer}>
                By publishing, you agree listings are accurate and comply with local food rules. You can edit or remove
                anytime.
              </Text>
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
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '700',
    color: '#FFFFFF',
    maxWidth: 280,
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
    borderRadius: 16,
    padding: 24,
    gap: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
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
  sectionGap: {
    height: 40,
  },
  stepHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    marginBottom: 24,
  },
  stepBadge: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: sell.primary,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: sell.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 6,
    elevation: 4,
  },
  stepBadgeText: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  stepTitle: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
    color: sell.headline,
  },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: sell.border,
    borderRadius: 24,
    padding: 32,
    gap: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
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
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 14,
    lineHeight: 19,
    color: sell.headline,
    minHeight: 44,
  },
  textArea: {
    minHeight: 104,
    paddingTop: 12,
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
    borderColor: 'rgba(176, 178, 177, 0.3)',
    borderRadius: 24,
    backgroundColor: sell.inputBg,
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  uploadIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  uploadLabels: {
    alignItems: 'center',
    gap: 4,
  },
  uploadTitle: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: sell.headline,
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
    borderRadius: 12,
    minHeight: 44,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectText: {
    fontSize: 14,
    lineHeight: 20,
    color: sell.headline,
  },
  submitSection: {
    paddingVertical: 40,
    alignItems: 'center',
    gap: 24,
    alignSelf: 'stretch',
  },
  submitBtn: {
    backgroundColor: sell.primary,
    borderRadius: 9999,
    paddingVertical: 20,
    paddingHorizontal: 64,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 64,
    shadowColor: sell.primary,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.2,
    shadowRadius: 15,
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
    gap: 12,
    padding: 16,
    marginBottom: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: sell.border,
    borderRadius: 16,
    alignSelf: 'stretch',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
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
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 9999,
    backgroundColor: sell.inputBg,
    borderWidth: 1,
    borderColor: sell.border,
  },
  editStoreChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: sell.primary,
  },
  stripeCard: {
    padding: 16,
    marginBottom: 24,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: sell.border,
    borderRadius: 16,
    alignSelf: 'stretch',
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2,
  },
  stripeCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  stripeCardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: sell.headline,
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
    backgroundColor: sell.primary,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
  },
  stripeOnboardBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  editStoreModalScroll: {
    paddingVertical: 24,
    flexGrow: 1,
    justifyContent: 'center',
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
});
