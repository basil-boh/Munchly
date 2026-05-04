import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { Calendar, type DateData } from 'react-native-calendars';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen, StatusModal, ui } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import {
  createPrivateDiningReservation,
  fetchPrivateDiningCapacityUsage,
  fetchPrivateDiningSlots,
  fetchStoreById,
} from '@/lib/api';
import {
  combineSgInstant,
  dayOfWeekSg,
  formatHm12h,
  formatPickupDate,
  MUNCHLY_TIMEZONE,
} from '@/lib/pickupSlotTime';
import { toast } from '@/lib/toast';
import type { PrivateDiningSlot, Store } from '@/lib/types';

const DAY_LABELS_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

type AvailableSlot = {
  slotId: string;
  start_time: string;
  end_time: string;
  remaining: number;
  capacity: number;
};

type ReservationStatusModal =
  | { kind: 'success'; reservationId: string; storeName: string }
  | { kind: 'error'; message: string }
  | null;

/** Today's date in Singapore time as YYYY-MM-DD. Avoids device-TZ rollover. */
function todayInSg(): string {
  // 'en-CA' formats as "YYYY-MM-DD"; pinning the timezone keeps the date
  // stable for users east of the dateline who'd otherwise see tomorrow.
  return new Intl.DateTimeFormat('en-CA', { timeZone: MUNCHLY_TIMEZONE }).format(new Date());
}

/**
 * Pure calendar-date arithmetic. UTC anchor so getUTCDate matches the input;
 * a non-UTC offset like "+08:00" would shift `getUTCDay/getUTCDate` back 8h
 * and silently break date increments and DOW math.
 */
function addDays(yyyymmdd: string, days: number): string {
  const [y, m, d] = yyyymmdd.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  utc.setUTCDate(utc.getUTCDate() + days);
  const yyyy = utc.getUTCFullYear();
  const mm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(utc.getUTCDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export default function ReserveScreen() {
  const { storeId } = useLocalSearchParams<{ storeId: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();

  const [store, setStore] = useState<Store | null>(null);
  const [slots, setSlots] = useState<PrivateDiningSlot[]>([]);
  const [capacityUsage, setCapacityUsage] = useState<
    Array<{ reservation_date: string; start_time: string; end_time: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<AvailableSlot | null>(null);
  const [partySize, setPartySize] = useState('');
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [occasion, setOccasion] = useState('');
  const [specialRequests, setSpecialRequests] = useState('');

  const [statusModal, setStatusModal] = useState<ReservationStatusModal>(null);

  /**
   * Loads store + slots + capacity. Each fetch is independent so a failure on
   * one (e.g. RLS-restricted capacity table) doesn't blank out the others.
   * Re-runs on every focus so a freshly-published slot appears immediately.
   */
  const loadAll = useCallback(async () => {
    if (!storeId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    let s: Store | null = null;
    try {
      s = await fetchStoreById(storeId);
      setStore(s);
    } catch (e) {
      console.warn('[reserve] fetchStoreById failed:', e);
      toast.error({ title: 'Could not load store', message: e instanceof Error ? e.message : 'Try again.' });
      setLoading(false);
      return;
    }
    if (!s || !s.private_dining_enabled) {
      setSlots([]);
      setCapacityUsage([]);
      setLoading(false);
      return;
    }

    const today = todayInSg();
    const horizon = addDays(today, s.private_dining_max_advance_days || 60);

    // Always try to load slots — even if capacity fails the user can still
    // browse and submit; the server will reject double-bookings.
    try {
      const slotRows = await fetchPrivateDiningSlots(s.id);
      console.log('[reserve] slots fetched:', slotRows.length, 'for store', s.id);
      setSlots(slotRows);
    } catch (e) {
      console.warn('[reserve] fetchPrivateDiningSlots failed:', e);
      toast.error({ title: 'Could not load times', message: e instanceof Error ? e.message : 'Try again.' });
      setSlots([]);
    }

    try {
      const usage = await fetchPrivateDiningCapacityUsage({
        store_id: s.id,
        from_date: today,
        to_date: horizon,
      });
      setCapacityUsage(usage);
    } catch (e) {
      // Non-fatal: without capacity counts every slot just shows as available.
      // The server still rejects over-booking via RLS / app logic.
      console.warn('[reserve] fetchPrivateDiningCapacityUsage failed (non-fatal):', e);
      setCapacityUsage([]);
    }

    setLoading(false);
  }, [storeId]);

  useFocusEffect(
    useCallback(() => {
      void loadAll();
    }, [loadAll]),
  );

  // Pre-fill contact name from auth email when no display_name available.
  useEffect(() => {
    if (!user || contactName) return;
    const fallback = user.email?.split('@')[0] ?? '';
    if (fallback) setContactName(fallback);
  }, [user, contactName]);

  const today = todayInSg();
  const maxDate = store ? addDays(today, store.private_dining_max_advance_days) : addDays(today, 60);

  /** Map of YYYY-MM-DD → custom-styled badge for open / selected days. */
  const markedDates = useMemo(() => {
    if (!store) return {};
    const set: Record<
      string,
      {
        selected?: boolean;
        selectedColor?: string;
        customStyles?: { container?: object; text?: object };
      }
    > = {};
    const recurringDows = new Set(
      slots.map((s) => s.day_of_week).filter((d): d is number => d != null),
    );
    const specificDates = new Set(
      slots.map((s) => s.specific_date).filter((d): d is string => d != null),
    );
    const openHighlight = {
      customStyles: {
        container: { backgroundColor: ui.accentMuted, borderRadius: 16 },
        text: { color: ui.accent, fontWeight: '700' },
      },
    };
    let cursor = today;
    let safety = 0;
    while (cursor <= maxDate && safety < 1000) {
      safety += 1;
      const dow = dayOfWeekSg(cursor);
      if (recurringDows.has(dow) || specificDates.has(cursor)) {
        set[cursor] = openHighlight;
      }
      cursor = addDays(cursor, 1);
    }
    // Specific dates outside the recurring loop (defensive — e.g. seller
    // published a date earlier than `today` is unlikely but cheap to handle).
    for (const d of specificDates) {
      if (!set[d]) set[d] = openHighlight;
    }
    if (selectedDate) {
      set[selectedDate] = {
        selected: true,
        selectedColor: ui.accent,
        customStyles: {
          container: { backgroundColor: ui.accent, borderRadius: 16 },
          text: { color: '#FFFFFF', fontWeight: '700' },
        },
      };
    }
    return set;
  }, [slots, today, maxDate, selectedDate, store]);

  /** "Tue, Wed, Fri" — the recurring weekdays this store offers private dining. */
  const openDaysLabel = useMemo(() => {
    if (slots.length === 0) return '';
    const dows = Array.from(
      new Set(
        slots
          .map((s) => s.day_of_week)
          .filter((d): d is number => d != null),
      ),
    ).sort((a, b) => a - b);
    return dows.map((d) => DAY_LABELS_FULL[d].slice(0, 3)).join(', ');
  }, [slots]);


  const slotsForSelectedDate = useMemo<AvailableSlot[]>(() => {
    if (!selectedDate || !store) return [];
    const dow = dayOfWeekSg(selectedDate);
    // Match recurring slots by day-of-week OR one-off slots by exact date.
    const dayWindows = slots.filter(
      (s) =>
        (s.day_of_week != null && s.day_of_week === dow) ||
        (s.specific_date != null && s.specific_date === selectedDate),
    );
    if (dayWindows.length === 0) return [];

    const leadCutoff = Date.now() + store.private_dining_min_lead_hours * 60 * 60 * 1000;

    return dayWindows
      .map((w) => {
        const used = capacityUsage.filter(
          (u) =>
            u.reservation_date === selectedDate &&
            u.start_time === w.start_time &&
            u.end_time === w.end_time,
        ).length;
        const remaining = Math.max(0, w.capacity - used);
        return {
          slotId: w.id,
          start_time: w.start_time,
          end_time: w.end_time,
          remaining,
          capacity: w.capacity,
        };
      })
      .filter((s) => combineSgInstant(selectedDate, s.start_time) >= leadCutoff)
      .sort((a, b) => a.start_time.localeCompare(b.start_time));
  }, [selectedDate, slots, capacityUsage, store]);

  const partyHelp = useMemo(() => {
    if (!store) return null;
    const min = store.private_dining_min_party_size;
    const max = store.private_dining_max_party_size;
    if (min != null && max != null) return `Parties of ${min}–${max}`;
    if (min != null) return `Minimum ${min} guests`;
    if (max != null) return `Up to ${max} guests`;
    return null;
  }, [store]);

  function validate(): string | null {
    if (!store) return 'Store unavailable.';
    if (!selectedDate) return 'Pick a date for your reservation.';
    if (!selectedSlot) return 'Pick a time window.';
    const p = Number.parseInt(partySize, 10);
    if (!Number.isFinite(p) || p < 1) return 'Enter a valid party size.';
    if (store.private_dining_min_party_size != null && p < store.private_dining_min_party_size) {
      return `Minimum party size is ${store.private_dining_min_party_size}.`;
    }
    if (store.private_dining_max_party_size != null && p > store.private_dining_max_party_size) {
      return `Maximum party size is ${store.private_dining_max_party_size}.`;
    }
    if (!contactName.trim()) return 'Add a name for the reservation.';
    if (!contactPhone.trim() || contactPhone.trim().length < 4) {
      return 'Add a phone number the host can reach you on.';
    }
    return null;
  }

  async function submit() {
    if (!user || !store || !selectedDate || !selectedSlot) return;
    const err = validate();
    if (err) {
      toast.error({ title: 'Check your booking', message: err });
      return;
    }
    setSubmitting(true);
    try {
      const created = await createPrivateDiningReservation({
        store_id: store.id,
        customer_id: user.id,
        reservation_date: selectedDate,
        start_time: selectedSlot.start_time,
        end_time: selectedSlot.end_time,
        party_size: Number.parseInt(partySize, 10),
        occasion: occasion.trim() || null,
        special_requests: specialRequests.trim() || null,
        contact_name: contactName.trim(),
        contact_phone: contactPhone.trim(),
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setStatusModal({ kind: 'success', reservationId: created.id, storeName: store.name });
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      setStatusModal({
        kind: 'error',
        message: e instanceof Error ? e.message : 'We could not place your reservation. Try again.',
      });
    } finally {
      setSubmitting(false);
    }
  }

  function handleCancel() {
    Alert.alert(
      'Discard reservation?',
      "You'll lose any details you've entered.",
      [
        { text: 'Keep editing', style: 'cancel' },
        {
          text: 'Discard',
          style: 'destructive',
          onPress: () => {
            setStatusModal({
              kind: 'error',
              message: 'Reservation cancelled. You can come back any time.',
            });
          },
        },
      ],
    );
  }

  if (loading) {
    return (
      <Screen variant="market" safeAreaEdges={['top', 'bottom']}>
        <View style={styles.center}>
          <ActivityIndicator size="large" color={ui.accent} />
        </View>
      </Screen>
    );
  }

  if (!store) {
    return (
      <Screen variant="market" safeAreaEdges={['top', 'bottom']}>
        <View style={styles.center}>
          <Ionicons name="alert-circle-outline" size={42} color={ui.textMuted} />
          <Text style={styles.muted}>Store not found.</Text>
          <Pressable onPress={() => router.back()} style={styles.linkBtn}>
            <Text style={styles.linkBtnText}>Go back</Text>
          </Pressable>
        </View>
      </Screen>
    );
  }

  if (!store.private_dining_enabled) {
    return (
      <Screen variant="market" safeAreaEdges={['top', 'bottom']}>
        <View style={styles.center}>
          <Ionicons name="wine-outline" size={42} color={ui.textMuted} />
          <Text style={styles.muted}>This store isn't accepting reservations right now.</Text>
          <Pressable onPress={() => router.back()} style={styles.linkBtn}>
            <Text style={styles.linkBtnText}>Browse other stores</Text>
          </Pressable>
        </View>
      </Screen>
    );
  }

  const noSlotsAtAll = slots.length === 0;

  return (
    <Screen variant="market" safeAreaEdges={['top']}>
      <View style={[styles.headerBar, { paddingTop: 4 }]}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={12}
          style={styles.backBtn}>
          <Ionicons name="chevron-back" size={26} color={ui.text} />
        </Pressable>
        <Text style={styles.headerTitle}>Reserve</Text>
        <Pressable
          onPress={handleCancel}
          accessibilityRole="button"
          accessibilityLabel="Cancel reservation"
          hitSlop={12}
          style={styles.cancelLink}>
          <Text style={styles.cancelLinkText}>Cancel</Text>
        </Pressable>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}>
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 110 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}>
          <View style={styles.storeRow}>
            {store.image_url ? (
              <Image source={{ uri: store.image_url }} style={styles.storeAvatar} contentFit="cover" />
            ) : (
              <View style={[styles.storeAvatar, styles.storeAvatarFallback]}>
                <Text style={styles.storeAvatarFallbackText}>{store.name[0]?.toUpperCase()}</Text>
              </View>
            )}
            <View style={{ flex: 1 }}>
              <Text style={styles.storeName} numberOfLines={1}>{store.name}</Text>
              {store.location ? (
                <View style={styles.storeLocRow}>
                  <Ionicons name="location-outline" size={12} color={ui.textMuted} />
                  <Text style={styles.storeLoc} numberOfLines={1}>{store.location}</Text>
                </View>
              ) : null}
            </View>
          </View>

          {/* Private dining intro — moved here from the store page so the
              storefront stays clean and this screen carries the full pitch. */}
          <View style={styles.pdHeaderRow}>
            <Text style={styles.pdTitle}>Private dining</Text>
            {store.private_dining_min_party_size != null || store.private_dining_max_party_size != null ? (
              <Text style={styles.pdPartyHint}>
                {store.private_dining_min_party_size != null && store.private_dining_max_party_size != null
                  ? `Parties of ${store.private_dining_min_party_size}–${store.private_dining_max_party_size}`
                  : store.private_dining_min_party_size != null
                    ? `Min party ${store.private_dining_min_party_size}`
                    : `Up to ${store.private_dining_max_party_size}`}
              </Text>
            ) : null}
          </View>
          <Text style={styles.aboutText}>
            {store.private_dining_description?.trim() ||
              `Reserve ${store.name} for a private dining experience.`}
          </Text>

          {noSlotsAtAll ? (
            <View style={styles.noticeBox}>
              <Ionicons name="time-outline" size={20} color={ui.warning} />
              <Text style={styles.noticeText}>
                The host hasn't published any availability yet. Try again later.
              </Text>
            </View>
          ) : null}

          {!noSlotsAtAll ? (
            <>
              {openDaysLabel ? (
                <View style={styles.openDaysPill}>
                  <Ionicons name="calendar-clear-outline" size={14} color={ui.accent} />
                  <Text style={styles.openDaysText}>Open on {openDaysLabel}</Text>
                </View>
              ) : null}
              <Text style={styles.sectionLabel}>Choose a date</Text>
              <View style={styles.calendarWrap}>
                <Calendar
                  minDate={today}
                  maxDate={maxDate}
                  onDayPress={(day: DateData) => {
                    setSelectedDate(day.dateString);
                    setSelectedSlot(null);
                    void Haptics.selectionAsync();
                  }}
                  markingType="custom"
                  markedDates={markedDates}
                  theme={{
                    backgroundColor: '#FFFFFF',
                    calendarBackground: '#FFFFFF',
                    todayTextColor: ui.accent,
                    selectedDayBackgroundColor: ui.accent,
                    selectedDayTextColor: '#FFFFFF',
                    arrowColor: ui.accent,
                    monthTextColor: ui.text,
                    textDayFontWeight: '500',
                    textMonthFontWeight: '700',
                    textDayHeaderFontWeight: '600',
                    textDayFontSize: 15,
                    textMonthFontSize: 16,
                    textDayHeaderFontSize: 13,
                  }}
                />
                <Text style={styles.calendarHint}>
                  Highlighted days are when the host is open. Tap any to see times.
                </Text>
              </View>

              {selectedDate ? (
                <>
                  <Text style={styles.sectionLabel}>
                    Times for{' '}
                    {formatPickupDate(selectedDate, {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'short',
                    })}
                  </Text>
                  {slotsForSelectedDate.length === 0 ? (
                    <View style={styles.noticeBox}>
                      <Ionicons name="information-circle-outline" size={20} color={ui.textMuted} />
                      <Text style={styles.noticeText}>
                        No times on {DAY_LABELS_FULL[dayOfWeekSg(selectedDate)]}.
                        {openDaysLabel ? ` This host is open on ${openDaysLabel} — try one of those.` : ' Try another date.'}
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.slotGrid}>
                      {slotsForSelectedDate.map((s) => {
                        const active = selectedSlot?.slotId === s.slotId;
                        const full = s.remaining === 0;
                        return (
                          <Pressable
                            key={s.slotId}
                            disabled={full}
                            onPress={() => {
                              setSelectedSlot(s);
                              void Haptics.selectionAsync();
                            }}
                            style={[
                              styles.slotBtn,
                              active && styles.slotBtnActive,
                              full && styles.slotBtnDisabled,
                            ]}>
                            <Text
                              style={[
                                styles.slotBtnText,
                                active && styles.slotBtnTextActive,
                                full && styles.slotBtnTextDisabled,
                              ]}>
                              {formatHm12h(s.start_time)} – {formatHm12h(s.end_time)}
                            </Text>
                            <Text
                              style={[
                                styles.slotBtnMeta,
                                active && styles.slotBtnTextActive,
                                full && styles.slotBtnTextDisabled,
                              ]}>
                              {full
                                ? 'Fully booked'
                                : s.capacity > 1
                                  ? `${s.remaining} left`
                                  : 'Available'}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                </>
              ) : null}
            </>
          ) : null}

          {selectedSlot ? (
            <>
              <Text style={styles.sectionLabel}>Party</Text>
              <View style={styles.cardBlock}>
                <Text style={styles.fieldLabel}>Number of guests</Text>
                <TextInput
                  value={partySize}
                  onChangeText={setPartySize}
                  keyboardType="number-pad"
                  maxLength={3}
                  placeholder="e.g. 6"
                  placeholderTextColor={ui.textMuted}
                  style={styles.input}
                />
                {partyHelp ? <Text style={styles.helper}>{partyHelp}</Text> : null}
              </View>

              <Text style={styles.sectionLabel}>Contact</Text>
              <View style={styles.cardBlock}>
                <Text style={styles.fieldLabel}>Name on the reservation</Text>
                <TextInput
                  value={contactName}
                  onChangeText={setContactName}
                  placeholder="Your name"
                  placeholderTextColor={ui.textMuted}
                  style={styles.input}
                  maxLength={120}
                />
                <View style={styles.divider} />
                <Text style={styles.fieldLabel}>Phone</Text>
                <TextInput
                  value={contactPhone}
                  onChangeText={setContactPhone}
                  placeholder="+65 9123 4567"
                  placeholderTextColor={ui.textMuted}
                  style={styles.input}
                  keyboardType="phone-pad"
                  autoComplete="tel"
                  textContentType="telephoneNumber"
                  maxLength={32}
                />
              </View>

              <Text style={styles.sectionLabel}>About the occasion (optional)</Text>
              <View style={styles.cardBlock}>
                <Text style={styles.fieldLabel}>Occasion</Text>
                <TextInput
                  value={occasion}
                  onChangeText={setOccasion}
                  placeholder="Birthday, anniversary, work dinner…"
                  placeholderTextColor={ui.textMuted}
                  style={styles.input}
                  maxLength={80}
                />
                <View style={styles.divider} />
                <Text style={styles.fieldLabel}>Notes for the host</Text>
                <TextInput
                  value={specialRequests}
                  onChangeText={setSpecialRequests}
                  placeholder="Dietary restrictions, allergies, or anything special…"
                  placeholderTextColor={ui.textMuted}
                  multiline
                  textAlignVertical="top"
                  style={[styles.input, styles.textArea]}
                  maxLength={1000}
                />
              </View>
            </>
          ) : null}
        </ScrollView>

        {selectedSlot ? (
          <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
            <Pressable
              onPress={() => void submit()}
              disabled={submitting}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.submitBtn,
                pressed && !submitting && { opacity: 0.9 },
                submitting && { opacity: 0.7 },
              ]}>
              {submitting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={styles.submitBtnText}>Request reservation</Text>
              )}
            </Pressable>
            <Text style={styles.footerHelp}>
              The host will confirm shortly. You'll get a notification when they respond.
            </Text>
          </View>
        ) : null}
      </KeyboardAvoidingView>

      <StatusModal
        visible={statusModal !== null}
        kind={statusModal?.kind ?? 'success'}
        title={
          statusModal?.kind === 'success'
            ? 'Reservation requested'
            : statusModal?.kind === 'error'
              ? 'Something went wrong'
              : ''
        }
        message={
          statusModal?.kind === 'success'
            ? `${statusModal.storeName} will confirm your private dining booking shortly. You can track it in My reservations.`
            : statusModal?.kind === 'error'
              ? statusModal.message
              : undefined
        }
        primaryActionLabel={
          statusModal?.kind === 'success' ? 'View my reservations' : statusModal?.kind === 'error' ? 'Close' : undefined
        }
        onPrimaryAction={() => {
          const wasSuccess = statusModal?.kind === 'success';
          setStatusModal(null);
          if (wasSuccess) {
            router.replace('/reservations' as never);
          } else {
            router.back();
          }
        }}
        secondaryActionLabel={statusModal?.kind === 'success' ? 'Back to store' : undefined}
        onSecondaryAction={() => {
          setStatusModal(null);
          router.back();
        }}
        onClose={() => {
          const wasSuccess = statusModal?.kind === 'success';
          setStatusModal(null);
          if (wasSuccess) router.replace('/reservations' as never);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 12,
  },
  muted: {
    color: ui.textMuted,
    fontSize: 15,
    textAlign: 'center',
  },
  linkBtn: {
    paddingVertical: 8,
  },
  linkBtnText: {
    color: ui.accent,
    fontWeight: '700',
    fontSize: 15,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  backBtn: {
    width: 40,
    height: 36,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: ui.text,
    letterSpacing: -0.2,
  },
  cancelLink: {
    width: 60,
    height: 36,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  cancelLinkText: {
    color: ui.danger,
    fontSize: 14,
    fontWeight: '600',
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 4,
  },
  storeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: ui.surface2,
    padding: 12,
    borderRadius: 14,
  },
  storeAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: ui.surface,
  },
  storeAvatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ui.brandPeachMist,
  },
  storeAvatarFallbackText: {
    fontSize: 18,
    fontWeight: '800',
    color: ui.brandEmberRed,
  },
  storeName: {
    fontSize: 15,
    fontWeight: '700',
    color: ui.text,
  },
  storeLocRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  storeLoc: {
    fontSize: 12,
    color: ui.textMuted,
  },
  pdHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 18,
  },
  pdTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: ui.text,
    letterSpacing: -0.3,
  },
  pdPartyHint: {
    fontSize: 12,
    fontWeight: '700',
    color: ui.textMuted,
    letterSpacing: 0.2,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: ui.surface2,
    overflow: 'hidden',
  },
  aboutText: {
    marginTop: 8,
    fontSize: 14,
    color: ui.listingBody,
    lineHeight: 20,
  },
  noticeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    backgroundColor: ui.surface2,
    borderRadius: 12,
    marginTop: 16,
  },
  noticeText: {
    flex: 1,
    fontSize: 13,
    color: ui.textMuted,
    lineHeight: 18,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: ui.textMuted,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginTop: 22,
    marginBottom: 8,
  },
  openDaysPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: ui.accentMuted,
    marginTop: 14,
  },
  openDaysText: {
    fontSize: 12,
    fontWeight: '700',
    color: ui.accent,
    letterSpacing: 0.2,
  },
  calendarWrap: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ui.border,
    overflow: 'hidden',
  },
  calendarHint: {
    fontSize: 12,
    color: ui.textMuted,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: ui.border,
  },
  slotGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  slotBtn: {
    flexBasis: '48%',
    flexGrow: 1,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: ui.border,
    backgroundColor: '#FFFFFF',
    gap: 4,
  },
  slotBtnActive: {
    borderColor: ui.accent,
    backgroundColor: ui.accentMuted,
  },
  slotBtnDisabled: {
    opacity: 0.45,
  },
  slotBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: ui.text,
  },
  slotBtnMeta: {
    fontSize: 12,
    color: ui.textMuted,
  },
  slotBtnTextActive: {
    color: ui.accent,
  },
  slotBtnTextDisabled: {
    color: ui.textMuted,
  },
  cardBlock: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: ui.border,
    borderRadius: 14,
    padding: 14,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: ui.textMuted,
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  input: {
    backgroundColor: ui.surface2,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 15,
    color: ui.text,
  },
  textArea: {
    minHeight: 90,
  },
  helper: {
    marginTop: 6,
    fontSize: 12,
    color: ui.textMuted,
  },
  divider: {
    height: 1,
    backgroundColor: ui.border,
    marginVertical: 12,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderTopWidth: 1,
    borderTopColor: ui.border,
  },
  submitBtn: {
    height: 52,
    borderRadius: 14,
    backgroundColor: ui.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 16,
    letterSpacing: -0.2,
  },
  footerHelp: {
    marginTop: 6,
    fontSize: 12,
    color: ui.textMuted,
    textAlign: 'center',
  },
});
