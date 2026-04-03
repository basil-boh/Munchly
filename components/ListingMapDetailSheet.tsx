import { BlurView } from 'expo-blur';
import {
  GlassContainer,
  GlassView,
  isGlassEffectAPIAvailable,
  isLiquidGlassAvailable,
} from 'expo-glass-effect';
import { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable as RNPressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  LISTING_DETAIL_HERO_HEIGHT_RATIO,
  ListingDetailContent,
  ListingDetailLoading,
  ListingSheetDismiss,
  useCartAddedToast,
} from '@/components/ListingDetailContent';
import { ui } from '@/components/ui/theme';
import { fetchListingById } from '@/lib/api';
import { isSupabaseConfigured } from '@/lib/env';
import type { Listing, ListingMapPin } from '@/lib/types';

type Props = {
  pin: ListingMapPin | null;
  onClose: () => void;
  onGetDirections?: (coords: { latitude: number; longitude: number }) => void;
};

/**
 * Form sheet over the map: native liquid glass (expo-glass-effect) on iOS when available,
 * same listing body as the detail screen (no “more from seller” grid).
 */
export function ListingMapDetailSheet({ pin, onClose, onGetDirections }: Props) {
  const insets = useSafeAreaInsets();
  const { width: winW } = useWindowDimensions();
  const heroHeight = winW * LISTING_DETAIL_HERO_HEIGHT_RATIO;

  const { showCartToast, toastElement } = useCartAddedToast({ variant: 'sheet', onCloseSheet: onClose });

  const [listing, setListing] = useState<Listing | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!pin?.id || !isSupabaseConfigured) {
      setListing(null);
      setLoadError(null);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    setListing(null);
    void fetchListingById(pin.id)
      .then((row) => {
        if (!cancelled) setListing(row);
      })
      .catch((e) => {
        if (!cancelled) {
          setLoadError(e instanceof Error ? e.message : 'Failed to load');
          setListing(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pin?.id]);

  if (!pin) return null;

  const liquidGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();
  const nativeGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable();

  const scrollBody = (
    <ScrollView
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingBottom: insets.bottom + 24 }}>
      {loading ? (
        <View>
          <ListingSheetDismiss onPress={onClose} />
          <ListingDetailLoading heroHeight={heroHeight} />
        </View>
      ) : loadError ? (
        <View>
          <ListingSheetDismiss onPress={onClose} />
          <View style={styles.errorWrap}>
            <Text style={styles.errorText}>{loadError}</Text>
            <RNPressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
              <Text style={styles.errorLink}>Close</Text>
            </RNPressable>
          </View>
        </View>
      ) : listing ? (
        <ListingDetailContent
          listing={listing}
          variant="sheet"
          heroHeight={heroHeight}
          onCloseSheet={onClose}
          onAddedToCart={showCartToast}
          onGetDirections={
            onGetDirections && pin
              ? () => onGetDirections({ latitude: pin.latitude, longitude: pin.longitude })
              : undefined
          }
        />
      ) : (
        <View>
          <ListingSheetDismiss onPress={onClose} />
          <View style={styles.errorWrap}>
            <Text style={styles.errorText}>Listing not found.</Text>
            <RNPressable onPress={onClose} accessibilityRole="button">
              <Text style={styles.errorLink}>Close</Text>
            </RNPressable>
          </View>
        </View>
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
        {scrollBody}
      </GlassView>
    </GlassContainer>
  ) : (
    <View style={[styles.flex, styles.iosFallbackBg]}>{scrollBody}</View>
  );

  const androidBody = (
    <BlurView intensity={55} tint="light" style={styles.androidBlur}>
      <View style={styles.androidInner}>{scrollBody}</View>
    </BlurView>
  );

  return (
    <Modal
      visible={true}
      animationType="slide"
      transparent={Platform.OS === 'android'}
      presentationStyle={Platform.OS === 'ios' ? 'formSheet' : 'fullScreen'}
      onRequestClose={onClose}>
      {Platform.OS === 'ios' ? (
        <View style={styles.iosRoot}>
          {iosBody}
          {toastElement}
        </View>
      ) : (
        <View style={styles.androidRoot}>
          <RNPressable style={styles.androidBackdrop} onPress={onClose} accessibilityLabel="Dismiss sheet" />
          <View style={styles.androidCard}>{androidBody}</View>
          {toastElement}
        </View>
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  iosRoot: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  iosFallbackBg: {
    backgroundColor: ui.screenBg,
  },
  androidRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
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
  androidBlur: {
    flex: 1,
  },
  androidInner: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.78)',
  },
  errorWrap: {
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 32,
    alignItems: 'center',
  },
  errorText: {
    fontSize: 15,
    color: ui.textMuted,
    textAlign: 'center',
    marginBottom: 16,
  },
  errorLink: {
    fontSize: 16,
    fontWeight: '600',
    color: ui.listingAccent,
  },
});
