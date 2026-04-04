import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
    ActivityIndicator,
    Alert,
    KeyboardAvoidingView,
    Platform,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PrimaryButton, Screen } from '@/components/ui';
import { screenEdgesForIosHeaderlessTabRoot } from '@/constants/Navigation';
import { useAuth } from '@/contexts/AuthContext';
import { fetchListingById, updateListing, uploadListingImage } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import { listingFields } from '@/lib/prestoStyle';
import type { Listing } from '@/lib/types';

const sell = {
  border: '#E8E7E1',
  inputBg: '#EFEEE9',
  headline: '#303333',
  muted: '#5D605F',
  primary: '#F26B38',
  placeholder: '#797B7A',
} as const;

function centsToPriceInput(cents: number): string {
  return String(Number((cents / 100).toFixed(2)));
}

export default function EditListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user, loading: authLoading } = useAuth();

  const [listing, setListing] = useState<Listing | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [remoteImageUrl, setRemoteImageUrl] = useState<string | null>(null);
  const [localImageUri, setLocalImageUri] = useState<string | null>(null);
  const [mime, setMime] = useState('image/jpeg');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    if (!id || !isSupabaseConfigured) {
      setListing(null);
      setLoadError('Listing not found.');
      setLoading(false);
      return;
    }
    if (authLoading) {
      return;
    }
    if (!user?.id) {
      setListing(null);
      setLoadError('Sign in to edit this listing.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setLoadError(null);
    try {
      const row = await fetchListingById(id);
      if (!row) {
        setListing(null);
        setLoadError('Listing not found.');
        return;
      }
      if (row.seller_id !== user.id) {
        setListing(null);
        setLoadError('You can only edit your own listings.');
        return;
      }
      setListing(row);
      setTitle(row.title);
      setDescription(row.description ?? '');
      setPrice(centsToPriceInput(row.price_cents));
      setRemoteImageUrl(row.image_url);
      setLocalImageUri(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Failed to load');
      setListing(null);
    } finally {
      setLoading(false);
    }
  }, [id, user?.id, authLoading]);

  useEffect(() => {
    void load();
  }, [load]);

  async function pickImage() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo access to change the listing image.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setLocalImageUri(asset.uri);
    setMime(asset.mimeType ?? 'image/jpeg');
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }

  async function save() {
    if (!user || !listing) return;
    const priceNum = Number.parseFloat(price);
    if (!title.trim() || Number.isNaN(priceNum) || priceNum < 0) {
      Alert.alert('Check fields', 'Title and a valid price are required.');
      return;
    }
    setSaving(true);
    try {
      let imageUrl = listing.image_url;
      if (localImageUri) {
        imageUrl = await uploadListingImage(user.id, localImageUri, mime);
      }
      await updateListing(listing.id, {
        title: title.trim(),
        description: description.trim() || null,
        price_cents: Math.round(priceNum * 100),
        image_url: imageUrl,
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      router.back();
    } catch (e) {
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Try again.');
    } finally {
      setSaving(false);
    }
  }

  const showIosHeader = Platform.OS === 'ios';
  const previewUri = localImageUri ?? remoteImageUrl;

  if (loading) {
    return (
      <Screen variant="market" safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()}>
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={sell.primary} />
        </View>
      </Screen>
    );
  }

  if (!listing || loadError) {
    return (
      <Screen variant="market" safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()}>
        {showIosHeader ? (
          <View
            style={[
              styles.topNav,
              {
                paddingLeft: Math.max(insets.left, 16),
                paddingRight: Math.max(insets.right, 16),
              },
            ]}>
            <Pressable onPress={() => router.back()} style={styles.backHit} hitSlop={12} accessibilityLabel="Back">
              <Ionicons name="chevron-back" size={26} color={sell.primary} />
            </Pressable>
            <View style={styles.topNavSide} />
          </View>
        ) : null}
        <View style={[styles.centered, { paddingHorizontal: 24 }]}>
          <Text style={styles.errorText}>{loadError ?? 'Something went wrong.'}</Text>
          <PrimaryButton onPress={() => router.back()}>Go back</PrimaryButton>
        </View>
      </Screen>
    );
  }

  return (
    <Screen variant="market" safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}>
        {showIosHeader ? (
          <View
            style={[
              styles.topNav,
              {
                paddingLeft: Math.max(insets.left, 16),
                paddingRight: Math.max(insets.right, 16),
              },
            ]}>
            <Pressable onPress={() => router.back()} style={styles.backHit} hitSlop={12} accessibilityLabel="Back">
              <Ionicons name="chevron-back" size={26} color={sell.primary} />
            </Pressable>
            <Text style={styles.navTitle} numberOfLines={1}>
              Edit listing
            </Text>
            <View style={styles.topNavSide} />
          </View>
        ) : null}

        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 32) },
          ]}>
          <Text style={styles.fieldLabel}>{listingFields.title.label}</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="Product name"
            placeholderTextColor={sell.placeholder}
            style={styles.textInput}
            maxLength={listingFields.title.maxLength}
          />

          <Text style={[styles.fieldLabel, styles.fieldSpacer]}>{listingFields.description.label}</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Describe your dish"
            placeholderTextColor={sell.placeholder}
            style={[styles.textInput, styles.textArea]}
            multiline
            textAlignVertical="top"
            maxLength={listingFields.description.maxLength}
          />

          <Text style={[styles.fieldLabel, styles.fieldSpacer]}>{listingFields.price.label} (SGD)</Text>
          <TextInput
            value={price}
            onChangeText={setPrice}
            placeholder="0.00"
            placeholderTextColor={sell.placeholder}
            style={styles.textInput}
            keyboardType="decimal-pad"
          />

          <Text style={[styles.fieldLabel, styles.fieldSpacer]}>{listingFields.image.label}</Text>
          <Pressable onPress={() => void pickImage()} style={styles.imageZone} accessibilityRole="button">
            {previewUri ? (
              <Image source={{ uri: previewUri }} style={styles.previewImage} contentFit="cover" />
            ) : (
              <View style={styles.imagePlaceholder}>
                <Ionicons name="image-outline" size={32} color={sell.placeholder} />
                <Text style={styles.imageHint}>Tap to choose a photo</Text>
              </View>
            )}
          </Pressable>
          <Text style={styles.imageSub}>Leave as-is or pick a new photo to replace it.</Text>

          <View style={styles.submitWrap}>
            <Pressable
              onPress={() => void save()}
              disabled={saving}
              style={({ pressed }) => [
                styles.saveBtn,
                pressed && !saving && { opacity: 0.9 },
                saving && { opacity: 0.6 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Save changes">
              {saving ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.saveBtnText}>Save changes</Text>
              )}
            </Pressable>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  topNav: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    gap: 8,
  },
  backHit: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  topNavSide: {
    width: 44,
  },
  navTitle: {
    flex: 1,
    textAlign: 'center',
    fontSize: 17,
    fontWeight: '700',
    color: sell.headline,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  errorText: {
    fontSize: 16,
    color: sell.muted,
    textAlign: 'center',
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 8,
  },
  fieldLabel: {
    fontSize: 10,
    lineHeight: 15,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
    color: sell.muted,
  },
  fieldSpacer: {
    marginTop: 20,
  },
  textInput: {
    marginTop: 8,
    backgroundColor: sell.inputBg,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    fontSize: 14,
    lineHeight: 19,
    color: sell.headline,
    minHeight: 44,
    borderWidth: 1,
    borderColor: sell.border,
  },
  textArea: {
    minHeight: 120,
    paddingTop: 12,
  },
  imageZone: {
    marginTop: 8,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: sell.border,
    backgroundColor: sell.inputBg,
  },
  previewImage: {
    width: '100%',
    height: 220,
  },
  imagePlaceholder: {
    height: 160,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  imageHint: {
    fontSize: 13,
    color: sell.muted,
  },
  imageSub: {
    marginTop: 8,
    fontSize: 12,
    lineHeight: 18,
    color: sell.muted,
  },
  submitWrap: {
    marginTop: 32,
    alignItems: 'stretch',
  },
  saveBtn: {
    backgroundColor: sell.primary,
    borderRadius: 9999,
    paddingVertical: 18,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 52,
  },
  saveBtnText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
