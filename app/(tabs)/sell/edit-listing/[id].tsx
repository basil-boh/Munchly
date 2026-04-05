import { Ionicons } from '@expo/vector-icons';
import { TimeModalPicker } from '@/components/TimeModalPicker';
import * as Haptics from 'expo-haptics';
import { Calendar, type DateData } from 'react-native-calendars';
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
import { parseOptionalListingQuantity } from '@/lib/listingQuantity';
import {
  dateForEndTimePicker,
  formatHm,
  formatHm12h,
  isPickupEndAfterStart,
} from '@/lib/pickupSlotTime';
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
  const [quantity, setQuantity] = useState('');
  const [remoteImageUrl, setRemoteImageUrl] = useState<string | null>(null);
  const [localImageUri, setLocalImageUri] = useState<string | null>(null);
  const [mime, setMime] = useState('image/jpeg');
  const [saving, setSaving] = useState(false);
  const [listingType, setListingType] = useState<'active' | 'preorder'>('active');
  const [pickupSlots, setPickupSlots] = useState<{ pickup_date: string; start_time: string; end_time: string }[]>([]);
  const [showCalendar, setShowCalendar] = useState(false);
  const [pendingSlot, setPendingSlot] = useState<{ pickup_date: string; start_time: string; end_time: string } | null>(null);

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
      setQuantity(row.quantity != null ? String(row.quantity) : '');
      setRemoteImageUrl(row.image_url);
      setLocalImageUri(null);
      setListingType(row.listing_type ?? 'active');
      setPickupSlots(
        (row.pickup_slots ?? []).map((s) => ({
          pickup_date: s.pickup_date,
          start_time: s.start_time,
          end_time: s.end_time,
        }))
      );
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
        listing_type: listingType,
        quantity: qtyParsed.value,
        pickup_slots: listingType === 'preorder' ? pickupSlots : undefined,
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

          <Text style={[styles.fieldLabel, styles.fieldSpacer]}>Quantity (optional)</Text>
          <TextInput
            value={quantity}
            onChangeText={setQuantity}
            placeholder="Portions or units available — leave blank if open-ended"
            placeholderTextColor={sell.placeholder}
            style={styles.textInput}
            keyboardType="number-pad"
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

          <Text style={[styles.fieldLabel, styles.fieldSpacer]}>Listing Type</Text>
          <View style={styles.listingTypeRow}>
            <Pressable
              onPress={() => { setListingType('active'); setPickupSlots([]); }}
              style={[styles.listingTypeBtn, listingType === 'active' && styles.listingTypeBtnActive]}
              accessibilityRole="button">
              <Ionicons name="flash-outline" size={16} color={listingType === 'active' ? '#FFFFFF' : sell.headline} />
              <Text style={[styles.listingTypeBtnText, listingType === 'active' && styles.listingTypeBtnTextActive]}>Active</Text>
            </Pressable>
            <Pressable
              onPress={() => setListingType('preorder')}
              style={[styles.listingTypeBtn, listingType === 'preorder' && styles.listingTypeBtnActive]}
              accessibilityRole="button">
              <Ionicons name="time-outline" size={16} color={listingType === 'preorder' ? '#FFFFFF' : sell.headline} />
              <Text style={[styles.listingTypeBtnText, listingType === 'preorder' && styles.listingTypeBtnTextActive]}>Pre-order</Text>
            </Pressable>
          </View>

          {listingType === 'preorder' && (
            <View style={styles.pickupSlotsSection}>
              <Text style={[styles.fieldLabel, styles.fieldSpacer]}>Pickup Dates & Times</Text>
              {pickupSlots.map((slot, idx) => (
                <View key={idx} style={styles.pickupSlotCard}>
                  <View style={styles.pickupSlotRow}>
                    <Ionicons name="calendar-outline" size={16} color={sell.primary} />
                    <Text style={styles.pickupSlotDate}>
                      {new Date(slot.pickup_date + 'T00:00:00').toLocaleDateString('en-SG', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
                    </Text>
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
                    <Text style={styles.pickupSlotTimeSep}>to</Text>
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
                  <Text style={styles.addSlotBtnText}>Add pickup date</Text>
                </Pressable>
              )}

              {showCalendar && (
                <View style={styles.calendarWrap}>
                  <Text style={styles.calendarTitle}>Select a date</Text>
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
                    <Text style={styles.calendarCancelText}>Cancel</Text>
                  </Pressable>
                </View>
              )}

              {pendingSlot && (
                <View style={styles.timePickerWrap}>
                  <Text style={styles.timePickerTitle}>
                    {new Date(pendingSlot.pickup_date + 'T00:00:00').toLocaleDateString('en-SG', { weekday: 'long', day: 'numeric', month: 'short', year: 'numeric' })}
                  </Text>
                  <Text style={styles.timePickerLabel}>Set pickup window</Text>
                  <View style={styles.timeFieldsRow}>
                    <View style={styles.timeFieldCol}>
                      <Text style={styles.timeFieldLabel}>Start</Text>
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
                    <Text style={styles.timeFieldSep}>to</Text>
                    <View style={styles.timeFieldCol}>
                      <Text style={styles.timeFieldLabel}>End</Text>
                      <TimeModalPicker
                        key={`pending-end-${pendingSlot.end_time || 'unset'}`}
                        displayText={
                          pendingSlot.end_time.trim() ? formatHm12h(pendingSlot.end_time) : '—'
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
                      <Text style={styles.iosPickerCancelText}>Cancel</Text>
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
                      <Text style={styles.iosPickerDoneText}>Add slot</Text>
                    </Pressable>
                  </View>
                </View>
              )}
            </View>
          )}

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
  listingTypeRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  listingTypeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: sell.inputBg,
    borderWidth: 1,
    borderColor: sell.border,
  },
  listingTypeBtnActive: {
    backgroundColor: sell.primary,
    borderColor: sell.primary,
  },
  listingTypeBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: sell.headline,
  },
  listingTypeBtnTextActive: {
    color: '#FFFFFF',
  },
  pickupSlotsSection: {},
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
