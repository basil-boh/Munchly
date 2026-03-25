import * as Haptics from 'expo-haptics';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { Box, HStack, ScrollView, Text, VStack } from '@gluestack-ui/themed';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Alert, Platform } from 'react-native';

import { ConfigBanner } from '@/components/ConfigBanner';
import { screenEdgesForIosHeaderlessTabRoot } from '@/constants/Navigation';
import {
  AppTextArea,
  AppTextInput,
  OutlineButton,
  PrimaryButton,
  Screen,
  MutedText,
} from '@/components/ui';
import { ui } from '@/components/ui/theme';
import { useAuth } from '@/contexts/AuthContext';
import { createListing, uploadListingImage } from '@/lib/api';
import { listingFields } from '@/lib/prestoStyle';

export default function SellScreen() {
  const { user, configured } = useAuth();
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [imageUri, setImageUri] = useState<string | null>(null);
  const [mime, setMime] = useState('image/jpeg');
  const [submitting, setSubmitting] = useState(false);

  async function pick(fromCamera: boolean) {
    const perm = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission needed', 'Allow photo access to upload a listing image.');
      return;
    }
    const pickerOpts: ImagePicker.ImagePickerOptions = {
      mediaTypes: ['images'],
      quality: 0.85,
    };
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync(pickerOpts)
      : await ImagePicker.launchImageLibraryAsync(pickerOpts);
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    setImageUri(asset.uri);
    setMime(asset.mimeType ?? 'image/jpeg');
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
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
      Alert.alert('Check fields', 'Title and a valid price are required.');
      return;
    }
    setSubmitting(true);
    try {
      const publicUrl = await uploadListingImage(user.id, imageUri, mime);
      const cents = Math.round(priceNum * 100);
      await createListing({
        title: title.trim(),
        description: description.trim(),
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
            setDescription('');
            setPrice('');
            setImageUri(null);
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
    <Screen safeAreaEdges={screenEdgesForIosHeaderlessTabRoot()}>
      <ScrollView
        flex={1}
        contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
        keyboardShouldPersistTaps="handled"
        contentInsetAdjustmentBehavior={Platform.OS === 'ios' ? 'automatic' : undefined}>
        <AppTextInput
          label={listingFields.title.label}
          placeholder="e.g. Vegan thali — pickup tonight"
          value={title}
          onChangeText={setTitle}
          maxLength={listingFields.title.maxLength}
        />
        <AppTextArea
          label={listingFields.description.label}
          placeholder="Ingredients, pickup window, allergens…"
          value={description}
          onChangeText={setDescription}
          maxLength={listingFields.description.maxLength}
        />
        <AppTextInput
          label={`${listingFields.price.label} (SGD)`}
          placeholder="12.00"
          value={price}
          onChangeText={setPrice}
          keyboardType="decimal-pad"
        />
        <Text color={ui.label} fontWeight="$semibold" mb="$2">
          {listingFields.image.label}
        </Text>
        <HStack space="md" mb="$3">
          <Box flex={1}>
            <OutlineButton onPress={() => void pick(false)}>Library</OutlineButton>
          </Box>
          <Box flex={1}>
            <OutlineButton onPress={() => void pick(true)}>Camera</OutlineButton>
          </Box>
        </HStack>
        {imageUri ? (
          <Image source={{ uri: imageUri }} style={{ width: '100%', height: 220, borderRadius: 16, marginBottom: 16 }} contentFit="cover" />
        ) : null}
        <PrimaryButton onPress={() => void publish()} loading={submitting}>
          Publish listing
        </PrimaryButton>
      </ScrollView>
    </Screen>
  );
}
