import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Box, ScrollView, Text, VStack } from '@gluestack-ui/themed';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { ConfigBanner } from '@/components/ConfigBanner';
import {
  PrimaryButton,
  Screen,
  MutedText,
} from '@/components/ui';
import { screenEdgesForIosHeaderlessTabRoot } from '@/constants/Navigation';
import { useAuth } from '@/contexts/AuthContext';
import { createListing, fetchActiveListingCountForSeller, uploadListingImage } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import { listingFields } from '@/lib/prestoStyle';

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

  const [storeName, setStoreName] = useState('');
  const [storeDescription, setStoreDescription] = useState('');
  const [neighborhood, setNeighborhood] = useState('');

  const [title, setTitle] = useState('');
  const [productDescription, setProductDescription] = useState('');
  const [price, setPrice] = useState('');
  const [category, setCategory] = useState<string>(CATEGORIES[0]);
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [mime, setMime] = useState('image/jpeg');
  const [submitting, setSubmitting] = useState(false);
  const [categoryModal, setCategoryModal] = useState(false);
  const [activeListingCount, setActiveListingCount] = useState<number | null>(null);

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

  useFocusEffect(
    useCallback(() => {
      void loadActiveListingCount();
    }, [loadActiveListingCount])
  );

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

  async function publish() {
    if (!user) {
      Alert.alert('Sign in required', 'Create an account to post a listing.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Sign in', onPress: () => router.push('/login') },
      ]);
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
      const storeMeta = [
        storeName.trim() && `Store: ${storeName.trim()}`,
        storeDescription.trim(),
        neighborhood.trim() && `Area: ${neighborhood.trim()}`,
      ]
        .filter(Boolean)
        .join('\n\n');
      const productDesc = productDescription.trim();
      const description =
        [storeMeta && `--- Store ---\n${storeMeta}`, productDesc && `--- Dish ---\n${productDesc}`]
          .filter(Boolean)
          .join('\n\n') || productDesc;
      await createListing({
        title: title.trim(),
        description: description || '—',
        price_cents: cents,
        image_url: publicUrl,
        seller_id: user.id,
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
            setStoreName('');
            setStoreDescription('');
            setNeighborhood('');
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

  return (
    <Screen variant="market" safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()}>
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
      <ScrollView
        flex={1}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior={Platform.OS === 'ios' ? 'automatic' : undefined}
        contentContainerStyle={styles.scrollContent}>
        {/* Hero */}
        <View style={styles.heroOuter}>
          <View style={styles.heroClip}>
            <Image source={SELL_HERO_IMAGE} style={StyleSheet.absoluteFillObject} contentFit="cover" />
            <LinearGradient
              colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.7)']}
              start={{ x: 0.5, y: 0 }}
              end={{ x: 0.5, y: 1 }}
              style={StyleSheet.absoluteFillObject}
            />
            <View style={styles.heroTextWrap}>
              <Text style={styles.heroHeadline}>
                Turn your passion{'\n'}into a curated{'\n'}business
              </Text>
            </View>
          </View>
        </View>

        {/* Quick metrics */}
        <View style={styles.metricsRow}>
          <Pressable
            onPress={() => router.push('/sell/seller-dashboard')}
            accessibilityRole="button"
            accessibilityLabel="Seller dashboard"
            style={({ pressed }) => [styles.metricCard, pressed && { opacity: 0.92 }]}>
            <Text style={styles.metricLabel}>Total Sales</Text>
            <Text style={styles.metricValue}>$0.00</Text>
            <View style={styles.metricFoot}>
              <View style={styles.metricDot} />
              <Text style={styles.metricHint}>All time</Text>
            </View>
          </Pressable>
          <Pressable
            onPress={() => router.push('/sell/active-listings')}
            accessibilityRole="button"
            accessibilityLabel="View active listings"
            style={({ pressed }) => [styles.metricCard, pressed && { opacity: 0.92 }]}>
            <Text style={styles.metricLabel}>Active Listings</Text>
            <Text style={styles.metricValue}>
              {activeListingCount === null ? '—' : String(activeListingCount)}
            </Text>
            <View style={styles.metricFoot}>
              <View
                style={[
                  styles.metricDot,
                  activeListingCount !== null &&
                    (activeListingCount > 0 ? styles.metricDotLiveOn : styles.metricDotLiveOff),
                ]}
              />
              <Text
                style={[
                  styles.metricHint,
                  activeListingCount !== null &&
                    (activeListingCount > 0 ? styles.metricHintLiveOn : styles.metricHintLiveOff),
                ]}>
                Live now
              </Text>
            </View>
          </Pressable>
        </View>

        <View style={styles.sectionGap} />

        {/* Section 1 — Store profile */}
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
            <FieldLabel>Neighborhood / Location</FieldLabel>
            <View style={styles.locInputWrap}>
              <Ionicons name="location-outline" size={16} color={sell.placeholder} style={styles.locIcon} />
              <TextInput
                value={neighborhood}
                onChangeText={setNeighborhood}
                placeholder="e.g. Tiong Bahru"
                placeholderTextColor={sell.placeholder}
                style={[styles.textInput, styles.locInput]}
              />
            </View>
          </View>
          <View style={styles.tipBox}>
            <Ionicons name="leaf-outline" size={20} color={sell.tipIcon} />
            <View style={styles.tipTextCol}>
              <Text style={styles.tipTitle}>Local pickup only</Text>
              <Text style={styles.tipBody}>
                Buyers meet you in your neighborhood. Keep your pin approximate until an order is confirmed.
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.sectionGap} />

        {/* Section 2 — First product */}
        <StepHeader step={2} title="Upload First Product" />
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

        {/* Submit */}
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
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 48,
    paddingTop: 8,
    alignItems: 'stretch',
  },
  heroOuter: {
    width: '100%',
    alignSelf: 'stretch',
  },
  heroClip: {
    width: '100%',
    aspectRatio: HERO_ASPECT,
    borderRadius: 24,
    overflow: 'hidden',
    position: 'relative',
  },
  heroTextWrap: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
    padding: 24,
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
  locInputWrap: {
    position: 'relative',
    justifyContent: 'center',
  },
  locIcon: {
    position: 'absolute',
    left: 14,
    zIndex: 1,
  },
  locInput: {
    paddingLeft: 40,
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
});
