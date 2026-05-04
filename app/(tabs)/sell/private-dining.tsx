import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TimeModalPicker } from '@/components/TimeModalPicker';
import { Screen, ui } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import { Calendar, type DateData } from 'react-native-calendars';

import {
  createPrivateDiningSlots,
  deletePrivateDiningSlot,
  fetchMyStore,
  fetchPrivateDiningSlots,
  fetchStorePrivateDiningReservations,
  updatePrivateDiningReservationStatus,
  updateStorePrivateDiningSettings,
} from '@/lib/api';
import { formatHm, formatHm12h, isPickupEndAfterStart, formatPickupDate } from '@/lib/pickupSlotTime';
import { effectiveReservationStatus, isReservationPast } from '@/lib/privateDining';
import { toast } from '@/lib/toast';
import type {
  PrivateDiningReservation,
  PrivateDiningSlot,
  Store,
} from '@/lib/types';

const DAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_LABELS_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** CTA label that reflects how many rows the seller is about to create. */
function addBtnLabel(mode: 'weekly' | 'specific', daysCount: number, datesCount: number): string {
  if (mode === 'weekly') {
    if (daysCount === 0) return 'Pick at least one day';
    if (daysCount === 1) return 'Add slot';
    return `Add slot to ${daysCount} days`;
  }
  if (datesCount === 0) return 'Pick at least one date';
  if (datesCount === 1) return 'Add slot';
  return `Add slot to ${datesCount} dates`;
}

/**
 * Stable sort: recurring slots first by day-of-week then start time, then
 * one-off slots by date. Used after batch insert to keep the list grouped.
 */
function sortSlots(rows: PrivateDiningSlot[]): PrivateDiningSlot[] {
  return [...rows].sort((a, b) => {
    const aIsWeekly = a.day_of_week != null;
    const bIsWeekly = b.day_of_week != null;
    if (aIsWeekly !== bIsWeekly) return aIsWeekly ? -1 : 1;
    if (aIsWeekly && bIsWeekly && a.day_of_week !== b.day_of_week) {
      return (a.day_of_week ?? 0) - (b.day_of_week ?? 0);
    }
    if (!aIsWeekly && !bIsWeekly && a.specific_date !== b.specific_date) {
      return (a.specific_date ?? '').localeCompare(b.specific_date ?? '');
    }
    return a.start_time.localeCompare(b.start_time);
  });
}

/** "2h 30m" style label between two HH:MM strings, or empty when invalid. */
function slotDurationLabel(start: string, end: string): string {
  const toMin = (hhmm: string) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };
  const diff = toMin(end) - toMin(start);
  if (!Number.isFinite(diff) || diff <= 0) return 'Pick an end time after the start time.';
  const h = Math.floor(diff / 60);
  const m = diff % 60;
  if (h === 0) return `Slot length: ${m}m.`;
  if (m === 0) return `Slot length: ${h}h.`;
  return `Slot length: ${h}h ${m}m.`;
}

/** Plain-language summary of the lead-time rule, shown under the input. */
function previewLeadTime(raw: string): string {
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 0) return 'Enter a number to see what this means.';
  if (n === 0) return 'Guests can book any open slot, including same-day.';
  if (n < 24) return `Guests must book at least ${n} hour${n === 1 ? '' : 's'} before the reservation starts.`;
  const days = Math.floor(n / 24);
  const rem = n % 24;
  if (rem === 0) return `Guests must book at least ${days} day${days === 1 ? '' : 's'} ahead — same-day bookings are blocked.`;
  return `Guests must book at least ${days}d ${rem}h ahead.`;
}

/** Plain-language summary of the advance-window rule. */
function previewAdvanceDays(raw: string): string {
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < 1) return 'Enter a number to see what this means.';
  if (n === 1) return 'Guests can only book for tomorrow.';
  if (n < 7) return `Guests can book up to ${n} days into the future.`;
  if (n % 7 === 0) {
    const weeks = n / 7;
    return `Guests can book up to ${weeks} week${weeks === 1 ? '' : 's'} (${n} days) ahead.`;
  }
  if (n % 30 === 0) {
    const months = n / 30;
    return `Guests can book up to ${months} month${months === 1 ? '' : 's'} (${n} days) ahead.`;
  }
  return `Guests can book up to ${n} days into the future.`;
}

type Tab = 'settings' | 'reservations';

export default function PrivateDiningScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { user } = useAuth();

  const [tab, setTab] = useState<Tab>('settings');
  const [store, setStore] = useState<Store | null>(null);
  const [slots, setSlots] = useState<PrivateDiningSlot[]>([]);
  const [reservations, setReservations] = useState<PrivateDiningReservation[]>([]);
  const [loading, setLoading] = useState(true);

  const [enabled, setEnabled] = useState(false);
  const [description, setDescription] = useState('');
  const [minParty, setMinParty] = useState('');
  const [maxParty, setMaxParty] = useState('');
  const [leadHours, setLeadHours] = useState('24');
  const [advanceDays, setAdvanceDays] = useState('60');
  const [savingSettings, setSavingSettings] = useState(false);

  const [addSlotOpen, setAddSlotOpen] = useState(false);
  const [slotMode, setSlotMode] = useState<'weekly' | 'specific'>('weekly');
  const [newSlotDays, setNewSlotDays] = useState<Set<number>>(() => new Set([5]));
  const [newSlotDates, setNewSlotDates] = useState<Set<string>>(() => new Set());
  const [newSlotStart, setNewSlotStart] = useState('18:00');
  const [newSlotEnd, setNewSlotEnd] = useState('20:00');
  const [newSlotCapacity, setNewSlotCapacity] = useState('1');
  const [savingSlot, setSavingSlot] = useState(false);

  /** Reset the sheet's selection state every time it opens. */
  function openAddSlotSheet() {
    setSlotMode('weekly');
    setNewSlotDays(new Set([5]));
    setNewSlotDates(new Set());
    setNewSlotStart('18:00');
    setNewSlotEnd('20:00');
    setNewSlotCapacity('1');
    setAddSlotOpen(true);
  }

  const [actioningId, setActioningId] = useState<string | null>(null);

  const initialisedRef = useRef(false);

  const loadAll = useCallback(async () => {
    if (!user?.id) return;
    if (!initialisedRef.current) setLoading(true);
    try {
      const s = await fetchMyStore(user.id);
      setStore(s);
      if (s) {
        const [slotRows, resRows] = await Promise.all([
          fetchPrivateDiningSlots(s.id),
          fetchStorePrivateDiningReservations(s.id),
        ]);
        setSlots(slotRows);
        setReservations(resRows);
        if (!initialisedRef.current) {
          setEnabled(s.private_dining_enabled);
          setDescription(s.private_dining_description ?? '');
          setMinParty(s.private_dining_min_party_size != null ? String(s.private_dining_min_party_size) : '');
          setMaxParty(s.private_dining_max_party_size != null ? String(s.private_dining_max_party_size) : '');
          setLeadHours(String(s.private_dining_min_lead_hours));
          setAdvanceDays(String(s.private_dining_max_advance_days));
        }
      }
      initialisedRef.current = true;
    } catch (e) {
      toast.error({ title: 'Could not load private dining', message: e instanceof Error ? e.message : 'Try again.' });
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(
    useCallback(() => {
      void loadAll();
    }, [loadAll]),
  );

  const pendingCount = useMemo(
    () => reservations.filter((r) => r.status === 'pending').length,
    [reservations],
  );

  const slotsByDay = useMemo(() => {
    const m: Record<number, PrivateDiningSlot[]> = {};
    for (const s of slots) {
      if (s.day_of_week == null) continue;
      m[s.day_of_week] ??= [];
      m[s.day_of_week].push(s);
    }
    return m;
  }, [slots]);

  /** One-off date slots, sorted soonest-first. */
  const specificSlots = useMemo(
    () =>
      slots
        .filter((s) => s.specific_date != null)
        .sort((a, b) =>
          (a.specific_date ?? '') !== (b.specific_date ?? '')
            ? (a.specific_date ?? '').localeCompare(b.specific_date ?? '')
            : a.start_time.localeCompare(b.start_time),
        ),
    [slots],
  );

  async function saveSettings() {
    if (!store) return;
    const minN = minParty.trim() ? Number.parseInt(minParty, 10) : null;
    const maxN = maxParty.trim() ? Number.parseInt(maxParty, 10) : null;
    const leadN = Number.parseInt(leadHours, 10);
    const advN = Number.parseInt(advanceDays, 10);
    if (minN !== null && (Number.isNaN(minN) || minN < 1 || minN > 100)) {
      toast.error({ title: 'Min party size', message: 'Use a number between 1 and 100.' });
      return;
    }
    if (maxN !== null && (Number.isNaN(maxN) || maxN < 1 || maxN > 100)) {
      toast.error({ title: 'Max party size', message: 'Use a number between 1 and 100.' });
      return;
    }
    if (minN !== null && maxN !== null && minN > maxN) {
      toast.error({ title: 'Party size', message: 'Minimum cannot exceed maximum.' });
      return;
    }
    if (Number.isNaN(leadN) || leadN < 0 || leadN > 720) {
      toast.error({ title: 'Lead time', message: 'Use a value between 0 and 720 hours.' });
      return;
    }
    if (Number.isNaN(advN) || advN < 1 || advN > 365) {
      toast.error({ title: 'Advance window', message: 'Use a value between 1 and 365 days.' });
      return;
    }
    setSavingSettings(true);
    try {
      const updated = await updateStorePrivateDiningSettings(store.id, {
        enabled,
        description: description.trim() || null,
        min_party_size: minN,
        max_party_size: maxN,
        min_lead_hours: leadN,
        max_advance_days: advN,
      });
      setStore(updated);
      toast.success({ title: 'Saved', message: enabled ? 'Private dining is live on your store.' : 'Settings updated.' });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      toast.error({ title: 'Could not save', message: e instanceof Error ? e.message : 'Try again.' });
    } finally {
      setSavingSettings(false);
    }
  }

  async function addSlot() {
    if (!store) return;
    if (!isPickupEndAfterStart(newSlotStart, newSlotEnd)) {
      toast.error({ title: 'Invalid time', message: 'End time must be after start time.' });
      return;
    }
    const cap = Number.parseInt(newSlotCapacity, 10);
    if (Number.isNaN(cap) || cap < 1 || cap > 50) {
      toast.error({ title: 'Capacity', message: 'Use a number between 1 and 50.' });
      return;
    }

    const rows: Array<{
      day_of_week?: number | null;
      specific_date?: string | null;
      start_time: string;
      end_time: string;
      capacity: number;
    }> = [];

    if (slotMode === 'weekly') {
      if (newSlotDays.size === 0) {
        toast.error({ title: 'Pick at least one day', message: 'Tap the days this slot should repeat on.' });
        return;
      }
      for (const dow of newSlotDays) {
        rows.push({
          day_of_week: dow,
          start_time: newSlotStart,
          end_time: newSlotEnd,
          capacity: cap,
        });
      }
    } else {
      if (newSlotDates.size === 0) {
        toast.error({ title: 'Pick at least one date', message: 'Tap the dates on the calendar to add specific days.' });
        return;
      }
      for (const date of newSlotDates) {
        rows.push({
          specific_date: date,
          start_time: newSlotStart,
          end_time: newSlotEnd,
          capacity: cap,
        });
      }
    }

    setSavingSlot(true);
    try {
      const created = await createPrivateDiningSlots(store.id, rows);
      setSlots((prev) => sortSlots([...prev, ...created]));
      setAddSlotOpen(false);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      toast.success({
        title: created.length === 1 ? 'Slot added' : `${created.length} slots added`,
      });
    } catch (e) {
      toast.error({ title: 'Could not add slot', message: e instanceof Error ? e.message : 'Try again.' });
    } finally {
      setSavingSlot(false);
    }
  }

  function confirmDeleteSlot(slot: PrivateDiningSlot) {
    const label =
      slot.day_of_week != null
        ? DAY_LABELS_FULL[slot.day_of_week]
        : slot.specific_date
          ? formatPickupDate(slot.specific_date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
          : '';
    Alert.alert(
      'Remove slot?',
      `${label} ${formatHm12h(slot.start_time)} – ${formatHm12h(slot.end_time)} will no longer be bookable.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: async () => {
            try {
              await deletePrivateDiningSlot(slot.id);
              setSlots((prev) => prev.filter((s) => s.id !== slot.id));
              toast.success({ title: 'Slot removed' });
            } catch (e) {
              toast.error({ title: 'Could not remove', message: e instanceof Error ? e.message : 'Try again.' });
            }
          },
        },
      ],
    );
  }

  async function handleReservationAction(
    res: PrivateDiningReservation,
    next: 'confirmed' | 'declined' | 'cancelled',
  ) {
    // Two flows ask for a free-text reason: declining a pending request, and
    // cancelling a confirmed one. Both store it in `decline_reason` so the
    // buyer-side history reads the same way regardless of which flow ran.
    const needsReason = next === 'declined' || next === 'cancelled';
    if (next === 'cancelled') {
      // Confirm before destructive action — the booking was already accepted.
      const proceed = await new Promise<boolean>((resolve) => {
        Alert.alert(
          'Cancel this reservation?',
          'The customer will be notified that this date is no longer happening.',
          [
            { text: 'Keep reservation', style: 'cancel', onPress: () => resolve(false) },
            { text: 'Cancel reservation', style: 'destructive', onPress: () => resolve(true) },
          ],
        );
      });
      if (!proceed) return;
    }

    setActioningId(res.id);
    try {
      let reason: string | null = null;
      if (needsReason) {
        // Alert.prompt is iOS-only; Android proceeds without a reason.
        reason = await new Promise<string | null>((resolve) => {
          if (Platform.OS === 'ios') {
            const title = next === 'declined' ? 'Decline reason (optional)' : 'Cancel reason (optional)';
            const msg =
              next === 'declined'
                ? "Let the customer know why this date isn't available."
                : 'Let the customer know why you had to cancel.';
            const cta = next === 'declined' ? 'Decline' : 'Cancel reservation';
            Alert.prompt(
              title,
              msg,
              [
                { text: 'Back', style: 'cancel', onPress: () => resolve('__cancel__') },
                { text: cta, style: 'destructive', onPress: (text?: string) => resolve(text ?? null) },
              ],
              'plain-text',
            );
          } else {
            resolve(null);
          }
        });
        if (reason === '__cancel__') {
          setActioningId(null);
          return;
        }
      }
      const updated = await updatePrivateDiningReservationStatus({
        reservation_id: res.id,
        status: next,
        decline_reason: reason,
      });
      setReservations((prev) => prev.map((r) => (r.id === updated.id ? { ...r, ...updated, customer: r.customer } : r)));
      toast.success({
        title:
          next === 'confirmed'
            ? 'Reservation confirmed'
            : next === 'declined'
              ? 'Reservation declined'
              : 'Reservation cancelled',
      });
    } catch (e) {
      toast.error({ title: 'Could not update', message: e instanceof Error ? e.message : 'Try again.' });
    } finally {
      setActioningId(null);
    }
  }

  if (!user) {
    return (
      <Screen variant="market" safeAreaEdges={['top', 'bottom']}>
        <View style={styles.center}>
          <Text style={styles.muted}>Sign in to manage private dining.</Text>
        </View>
      </Screen>
    );
  }

  if (loading) {
    return (
      <Screen variant="market" safeAreaEdges={['top', 'bottom']}>
        <View style={styles.center}>
          <ActivityIndicator color={ui.accent} size="large" />
        </View>
      </Screen>
    );
  }

  if (!store) {
    return (
      <Screen variant="market" safeAreaEdges={['top', 'bottom']}>
        <View style={styles.center}>
          <Text style={styles.muted}>Set up your store first to enable private dining.</Text>
        </View>
      </Screen>
    );
  }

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
        <Text style={styles.headerTitle}>Private dining</Text>
        <View style={{ width: 26 }} />
      </View>

      <View style={styles.tabsRow}>
        <Pressable
          onPress={() => setTab('settings')}
          style={[styles.tabBtn, tab === 'settings' && styles.tabBtnActive]}
          accessibilityRole="button">
          <Text style={[styles.tabText, tab === 'settings' && styles.tabTextActive]}>Setup</Text>
        </Pressable>
        <Pressable
          onPress={() => setTab('reservations')}
          style={[styles.tabBtn, tab === 'reservations' && styles.tabBtnActive]}
          accessibilityRole="button">
          <Text style={[styles.tabText, tab === 'reservations' && styles.tabTextActive]}>
            Reservations{pendingCount > 0 ? ` · ${pendingCount}` : ''}
          </Text>
          {pendingCount > 0 ? <View style={styles.tabDot} /> : null}
        </Pressable>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1 }}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}>
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 48 }]}
          keyboardShouldPersistTaps="handled">
          {tab === 'settings' ? (
            <>
              <View style={styles.heroCard}>
                <View style={styles.heroIconWrap}>
                  <Ionicons name="wine-outline" size={28} color={ui.accent} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.heroTitle}>Offer private dining</Text>
                  <Text style={styles.heroBody}>
                    Let customers book your space for special occasions. Define when you're open and we handle the booking flow.
                  </Text>
                </View>
              </View>

              <View style={styles.cardBlock}>
                <View style={styles.toggleRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.toggleTitle}>Accept reservations</Text>
                    <Text style={styles.toggleSub}>
                      {enabled ? 'Customers can book directly from your store page.' : 'Hidden from the marketplace until enabled.'}
                    </Text>
                  </View>
                  <Switch
                    value={enabled}
                    onValueChange={(v) => {
                      void Haptics.selectionAsync();
                      setEnabled(v);
                    }}
                    trackColor={{ false: '#E5E7EB', true: '#FCD9C4' }}
                    thumbColor={enabled ? ui.accent : '#FFFFFF'}
                    ios_backgroundColor="#E5E7EB"
                  />
                </View>
              </View>

              <Text style={styles.sectionLabel}>Description</Text>
              <View style={styles.cardBlock}>
                <TextInput
                  value={description}
                  onChangeText={setDescription}
                  placeholder="Tell guests about the space, menu options, or what's included..."
                  placeholderTextColor={ui.textMuted}
                  multiline
                  textAlignVertical="top"
                  style={styles.textArea}
                  maxLength={1000}
                />
                <Text style={styles.helperRight}>{description.length}/1000</Text>
              </View>

              <Text style={styles.sectionLabel}>Party size</Text>
              <View style={styles.cardBlock}>
                <Text style={styles.ruleHelper}>
                  Smallest and largest groups you'll host. Leave blank for no limit.
                </Text>
                <View style={styles.partyRow}>
                  <View style={styles.partyCol}>
                    <Text style={styles.fieldLabel}>Minimum guests</Text>
                    <TextInput
                      value={minParty}
                      onChangeText={setMinParty}
                      keyboardType="number-pad"
                      placeholder="—"
                      placeholderTextColor={ui.textMuted}
                      style={styles.inlineInput}
                      maxLength={3}
                    />
                  </View>
                  <View style={styles.partyCol}>
                    <Text style={styles.fieldLabel}>Maximum guests</Text>
                    <TextInput
                      value={maxParty}
                      onChangeText={setMaxParty}
                      keyboardType="number-pad"
                      placeholder="—"
                      placeholderTextColor={ui.textMuted}
                      style={styles.inlineInput}
                      maxLength={3}
                    />
                  </View>
                </View>
              </View>

              <Text style={styles.sectionLabel}>Booking window</Text>
              <View style={styles.cardBlock}>
                <View style={styles.ruleField}>
                  <Text style={styles.fieldLabel}>Notice required</Text>
                  <Text style={styles.ruleHelper}>
                    The shortest notice you'll accept before a reservation starts. Set to 24 to block same-day bookings.
                  </Text>
                  <View style={styles.inputWithSuffixRow}>
                    <TextInput
                      value={leadHours}
                      onChangeText={setLeadHours}
                      keyboardType="number-pad"
                      style={[styles.inlineInput, styles.inputWithSuffix]}
                      maxLength={4}
                    />
                    <Text style={styles.inputSuffix}>hours ahead</Text>
                  </View>
                  <Text style={styles.rulePreview}>
                    {previewLeadTime(leadHours)}
                  </Text>
                </View>
                <View style={styles.divider} />
                <View style={styles.ruleField}>
                  <Text style={styles.fieldLabel}>How far ahead guests can book</Text>
                  <Text style={styles.ruleHelper}>
                    The furthest into the future the calendar will let guests pick. Stops people booking months out.
                  </Text>
                  <View style={styles.inputWithSuffixRow}>
                    <TextInput
                      value={advanceDays}
                      onChangeText={setAdvanceDays}
                      keyboardType="number-pad"
                      style={[styles.inlineInput, styles.inputWithSuffix]}
                      maxLength={4}
                    />
                    <Text style={styles.inputSuffix}>days into the future</Text>
                  </View>
                  <Text style={styles.rulePreview}>
                    {previewAdvanceDays(advanceDays)}
                  </Text>
                </View>
              </View>

              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionLabel}>Availability</Text>
                <Pressable
                  onPress={openAddSlotSheet}
                  style={({ pressed }) => [styles.addSlotBtn, pressed && { opacity: 0.85 }]}
                  accessibilityRole="button"
                  accessibilityLabel="Add a slot">
                  <Ionicons name="add" size={16} color={ui.accent} />
                  <Text style={styles.addSlotBtnText}>Add slot</Text>
                </Pressable>
              </View>
              <View style={styles.cardBlock}>
                {slots.length === 0 ? (
                  <Text style={styles.emptyText}>
                    No availability yet. Add a recurring window or specific date for customers to book.
                  </Text>
                ) : (
                  <>
                    {DAY_LABELS.map((label, idx) => {
                      const daySlots = slotsByDay[idx] ?? [];
                      if (daySlots.length === 0) return null;
                      return (
                        <View key={idx} style={styles.dayBlock}>
                          <Text style={styles.dayBlockLabel}>Every {DAY_LABELS_FULL[idx]}</Text>
                          {daySlots.map((s) => (
                            <View key={s.id} style={styles.slotRow}>
                              <View style={{ flex: 1 }}>
                                <Text style={styles.slotTime}>
                                  {formatHm12h(s.start_time)} – {formatHm12h(s.end_time)}
                                </Text>
                                <Text style={styles.slotMeta}>
                                  Capacity {s.capacity} {s.capacity === 1 ? 'party' : 'parties'} per window
                                </Text>
                              </View>
                              <Pressable
                                onPress={() => confirmDeleteSlot(s)}
                                hitSlop={10}
                                accessibilityRole="button"
                                accessibilityLabel="Remove slot"
                                style={({ pressed }) => [styles.slotDeleteBtn, pressed && { opacity: 0.6 }]}>
                                <Ionicons name="trash-outline" size={18} color={ui.danger} />
                              </Pressable>
                            </View>
                          ))}
                        </View>
                      );
                    })}
                    {specificSlots.length > 0 ? (
                      <View style={styles.dayBlock}>
                        <Text style={styles.dayBlockLabel}>Specific dates</Text>
                        {specificSlots.map((s) => (
                          <View key={s.id} style={styles.slotRow}>
                            <View style={{ flex: 1 }}>
                              <Text style={styles.slotTime}>
                                {s.specific_date
                                  ? formatPickupDate(s.specific_date, {
                                      weekday: 'short',
                                      day: 'numeric',
                                      month: 'short',
                                      year: 'numeric',
                                    })
                                  : ''}
                              </Text>
                              <Text style={styles.slotMeta}>
                                {formatHm12h(s.start_time)} – {formatHm12h(s.end_time)} · capacity {s.capacity}
                              </Text>
                            </View>
                            <Pressable
                              onPress={() => confirmDeleteSlot(s)}
                              hitSlop={10}
                              accessibilityRole="button"
                              accessibilityLabel="Remove slot"
                              style={({ pressed }) => [styles.slotDeleteBtn, pressed && { opacity: 0.6 }]}>
                              <Ionicons name="trash-outline" size={18} color={ui.danger} />
                            </Pressable>
                          </View>
                        ))}
                      </View>
                    ) : null}
                  </>
                )}
              </View>

              <Pressable
                onPress={() => void saveSettings()}
                disabled={savingSettings}
                style={({ pressed }) => [
                  styles.saveBtn,
                  pressed && !savingSettings && { opacity: 0.9 },
                  savingSettings && { opacity: 0.7 },
                ]}>
                {savingSettings ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveBtnText}>Save changes</Text>
                )}
              </Pressable>
            </>
          ) : (
            <ReservationsTab
              reservations={reservations}
              actioningId={actioningId}
              onAction={handleReservationAction}
            />
          )}
        </ScrollView>
      </KeyboardAvoidingView>

      <Modal
        visible={addSlotOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setAddSlotOpen(false)}>
        <View style={styles.sheetRoot}>
          <Pressable
            style={styles.sheetBackdrop}
            onPress={() => setAddSlotOpen(false)}
            accessibilityLabel="Dismiss"
          />
          <View style={[styles.sheetCard, { paddingBottom: Math.max(insets.bottom + 12, 20) }]}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeaderRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetTitle}>Add availability</Text>
                <Text style={styles.sheetSub}>
                  {slotMode === 'weekly'
                    ? newSlotDays.size === 0
                      ? 'Pick days that should repeat every week.'
                      : `Repeats every ${Array.from(newSlotDays)
                          .sort((a, b) => a - b)
                          .map((d) => DAY_LABELS_FULL[d])
                          .join(', ')}.`
                    : newSlotDates.size === 0
                      ? 'Pick one or more specific dates.'
                      : `${newSlotDates.size} date${newSlotDates.size === 1 ? '' : 's'} selected.`}
                </Text>
              </View>
              <Pressable
                onPress={() => setAddSlotOpen(false)}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel="Close"
                style={styles.sheetCloseBtn}>
                <Ionicons name="close" size={22} color={ui.textMuted} />
              </Pressable>
            </View>

            <View style={styles.modeSwitch}>
              <Pressable
                onPress={() => {
                  void Haptics.selectionAsync();
                  setSlotMode('weekly');
                }}
                accessibilityRole="button"
                style={[styles.modeBtn, slotMode === 'weekly' && styles.modeBtnActive]}>
                <Ionicons
                  name="repeat-outline"
                  size={16}
                  color={slotMode === 'weekly' ? '#FFFFFF' : ui.textMuted}
                />
                <Text style={[styles.modeBtnText, slotMode === 'weekly' && styles.modeBtnTextActive]}>
                  Repeats weekly
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  void Haptics.selectionAsync();
                  setSlotMode('specific');
                }}
                accessibilityRole="button"
                style={[styles.modeBtn, slotMode === 'specific' && styles.modeBtnActive]}>
                <Ionicons
                  name="calendar-outline"
                  size={16}
                  color={slotMode === 'specific' ? '#FFFFFF' : ui.textMuted}
                />
                <Text style={[styles.modeBtnText, slotMode === 'specific' && styles.modeBtnTextActive]}>
                  Specific dates
                </Text>
              </Pressable>
            </View>

            <ScrollView
              style={styles.sheetScroll}
              contentContainerStyle={styles.sheetScrollContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled">
              {slotMode === 'weekly' ? (
                <>
                  <Text style={styles.modalFieldLabel}>Days of the week</Text>
                  <Text style={styles.modalHelper}>Tap each day this slot should repeat on.</Text>
                  <View style={styles.dayChipsRow}>
                    {DAY_LABELS.map((label, idx) => {
                      const active = newSlotDays.has(idx);
                      return (
                        <Pressable
                          key={idx}
                          onPress={() => {
                            void Haptics.selectionAsync();
                            setNewSlotDays((prev) => {
                              const next = new Set(prev);
                              if (next.has(idx)) next.delete(idx);
                              else next.add(idx);
                              return next;
                            });
                          }}
                          style={[styles.dayChip, active && styles.dayChipActive]}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}>
                          <Text style={[styles.dayChipText, active && styles.dayChipTextActive]}>
                            {label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              ) : (
                <>
                  <Text style={styles.modalFieldLabel}>Pick dates</Text>
                  <Text style={styles.modalHelper}>
                    Tap to select. Tap a selected date again to remove it.
                  </Text>
                  <View style={styles.specificCalendarWrap}>
                    <Calendar
                      minDate={new Date().toISOString().split('T')[0]}
                      onDayPress={(day: DateData) => {
                        void Haptics.selectionAsync();
                        setNewSlotDates((prev) => {
                          const next = new Set(prev);
                          if (next.has(day.dateString)) next.delete(day.dateString);
                          else next.add(day.dateString);
                          return next;
                        });
                      }}
                      markingType="custom"
                      markedDates={Array.from(newSlotDates).reduce<
                        Record<string, { customStyles: { container: object; text: object } }>
                      >((acc, d) => {
                        acc[d] = {
                          customStyles: {
                            container: { backgroundColor: ui.accent, borderRadius: 16 },
                            text: { color: '#FFFFFF', fontWeight: '700' },
                          },
                        };
                        return acc;
                      }, {})}
                      theme={{
                        backgroundColor: '#FFFFFF',
                        calendarBackground: '#FFFFFF',
                        todayTextColor: ui.accent,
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
                  </View>
                  {newSlotDates.size > 0 ? (
                    <Pressable
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setNewSlotDates(new Set());
                      }}
                      style={styles.clearDatesBtn}
                      accessibilityRole="button">
                      <Ionicons name="close-circle-outline" size={14} color={ui.danger} />
                      <Text style={styles.clearDatesBtnText}>Clear all selected</Text>
                    </Pressable>
                  ) : null}
                </>
              )}

              <View style={styles.modalTimeRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalFieldLabel}>Start</Text>
                  <TimeModalPicker
                    displayText={formatHm12h(newSlotStart)}
                    pickerValue={(() => {
                      const [h, m] = newSlotStart.split(':').map(Number);
                      const d = new Date();
                      d.setHours(h, m, 0, 0);
                      return d;
                    })()}
                    onCommit={(d) => setNewSlotStart(formatHm(d))}
                    triggerStyle={styles.timeTrigger}
                    triggerTextStyle={styles.timeTriggerText}
                  />
                </View>
                <View style={styles.timeArrow}>
                  <Ionicons name="arrow-forward" size={16} color={ui.textMuted} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalFieldLabel}>End</Text>
                  <TimeModalPicker
                    displayText={formatHm12h(newSlotEnd)}
                    pickerValue={(() => {
                      const [h, m] = newSlotEnd.split(':').map(Number);
                      const d = new Date();
                      d.setHours(h, m, 0, 0);
                      return d;
                    })()}
                    onCommit={(d) => setNewSlotEnd(formatHm(d))}
                    triggerStyle={styles.timeTrigger}
                    triggerTextStyle={styles.timeTriggerText}
                  />
                </View>
              </View>
              <Text style={styles.modalHelper}>
                {slotDurationLabel(newSlotStart, newSlotEnd)}
              </Text>

              <Text style={styles.modalFieldLabel}>Parties at the same time</Text>
              <Text style={styles.modalHelper}>
                Set this to 1 unless you have multiple rooms or tables that can host separate parties in the same window.
              </Text>
              <View style={styles.stepperRow}>
                <Pressable
                  onPress={() => {
                    const n = Math.max(1, (Number.parseInt(newSlotCapacity, 10) || 1) - 1);
                    setNewSlotCapacity(String(n));
                    void Haptics.selectionAsync();
                  }}
                  disabled={(Number.parseInt(newSlotCapacity, 10) || 1) <= 1}
                  accessibilityRole="button"
                  accessibilityLabel="Decrease capacity"
                  style={({ pressed }) => [
                    styles.stepperBtn,
                    pressed && { opacity: 0.7 },
                    (Number.parseInt(newSlotCapacity, 10) || 1) <= 1 && styles.stepperBtnDisabled,
                  ]}>
                  <Ionicons name="remove" size={20} color={ui.text} />
                </Pressable>
                <View style={styles.stepperValueWrap}>
                  <Text style={styles.stepperValue}>
                    {Number.parseInt(newSlotCapacity, 10) || 1}
                  </Text>
                  <Text style={styles.stepperValueLabel}>
                    {(Number.parseInt(newSlotCapacity, 10) || 1) === 1 ? 'party' : 'parties'}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    const n = Math.min(50, (Number.parseInt(newSlotCapacity, 10) || 1) + 1);
                    setNewSlotCapacity(String(n));
                    void Haptics.selectionAsync();
                  }}
                  disabled={(Number.parseInt(newSlotCapacity, 10) || 1) >= 50}
                  accessibilityRole="button"
                  accessibilityLabel="Increase capacity"
                  style={({ pressed }) => [
                    styles.stepperBtn,
                    pressed && { opacity: 0.7 },
                    (Number.parseInt(newSlotCapacity, 10) || 1) >= 50 && styles.stepperBtnDisabled,
                  ]}>
                  <Ionicons name="add" size={20} color={ui.text} />
                </Pressable>
              </View>

              {!isPickupEndAfterStart(newSlotStart, newSlotEnd) ? (
                <View style={styles.sheetWarn}>
                  <Ionicons name="alert-circle-outline" size={16} color={ui.danger} />
                  <Text style={styles.sheetWarnText}>End time must be after start time.</Text>
                </View>
              ) : null}
            </ScrollView>

            <View style={styles.sheetFooter}>
              <Pressable
                onPress={() => void addSlot()}
                disabled={
                  savingSlot ||
                  !isPickupEndAfterStart(newSlotStart, newSlotEnd) ||
                  (slotMode === 'weekly' ? newSlotDays.size === 0 : newSlotDates.size === 0)
                }
                accessibilityRole="button"
                style={({ pressed }) => {
                  const disabled =
                    savingSlot ||
                    !isPickupEndAfterStart(newSlotStart, newSlotEnd) ||
                    (slotMode === 'weekly' ? newSlotDays.size === 0 : newSlotDates.size === 0);
                  return [
                    styles.modalPrimaryBtn,
                    pressed && !disabled && { opacity: 0.9 },
                    disabled && { opacity: 0.5 },
                  ];
                }}>
                {savingSlot ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalPrimaryBtnText}>
                    {addBtnLabel(slotMode, newSlotDays.size, newSlotDates.size)}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

function ReservationsTab({
  reservations,
  actioningId,
  onAction,
}: {
  reservations: PrivateDiningReservation[];
  actioningId: string | null;
  onAction: (
    r: PrivateDiningReservation,
    next: 'confirmed' | 'declined' | 'cancelled',
  ) => void;
}) {
  const grouped = useMemo(() => {
    const upcoming: PrivateDiningReservation[] = [];
    const past: PrivateDiningReservation[] = [];
    const now = Date.now();
    for (const r of reservations) {
      if (isReservationPast(r, now)) past.push(r);
      else upcoming.push(r);
    }
    return { upcoming, past };
  }, [reservations]);

  if (reservations.length === 0) {
    return (
      <View style={styles.center}>
        <Ionicons name="calendar-outline" size={42} color={ui.textMuted} />
        <Text style={styles.muted}>No reservations yet.</Text>
        <Text style={styles.helperCenter}>
          Once your private dining is live, requests will land here.
        </Text>
      </View>
    );
  }

  return (
    <>
      {grouped.upcoming.length > 0 ? (
        <>
          <Text style={styles.sectionLabel}>Upcoming</Text>
          {grouped.upcoming.map((r) => (
            <ReservationCard
              key={r.id}
              reservation={r}
              actioning={actioningId === r.id}
              onAction={onAction}
            />
          ))}
        </>
      ) : null}
      {grouped.past.length > 0 ? (
        <>
          <Text style={[styles.sectionLabel, { marginTop: 24 }]}>History</Text>
          {grouped.past.map((r) => (
            <ReservationCard
              key={r.id}
              reservation={r}
              actioning={actioningId === r.id}
              onAction={onAction}
            />
          ))}
        </>
      ) : null}
    </>
  );
}

function ReservationCard({
  reservation,
  actioning,
  onAction,
}: {
  reservation: PrivateDiningReservation;
  actioning: boolean;
  onAction: (
    r: PrivateDiningReservation,
    next: 'confirmed' | 'declined' | 'cancelled',
  ) => void;
}) {
  const r = reservation;
  const displayStatus = effectiveReservationStatus(r);
  const tone = STATUS_TONE[displayStatus];
  return (
    <View style={styles.resCard}>
      <View style={styles.resHeader}>
        {r.customer?.avatar_url ? (
          <Image source={{ uri: r.customer.avatar_url }} style={styles.resAvatar} contentFit="cover" />
        ) : (
          <View style={[styles.resAvatar, styles.resAvatarFallback]}>
            <Text style={styles.resAvatarFallbackText}>
              {(r.customer?.display_name ?? r.contact_name)[0]?.toUpperCase() ?? '?'}
            </Text>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.resName} numberOfLines={1}>
            {r.customer?.display_name ?? r.contact_name}
          </Text>
          <Text style={styles.resMeta}>
            {formatPickupDate(r.reservation_date, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
            {' · '}
            {formatHm12h(r.start_time)} – {formatHm12h(r.end_time)}
          </Text>
        </View>
        <View style={[styles.resStatusPill, { backgroundColor: tone.bg }]}>
          <Text style={[styles.resStatusText, { color: tone.fg }]}>{tone.label}</Text>
        </View>
      </View>

      <View style={styles.resDetailsRow}>
        <View style={styles.resDetailCell}>
          <Ionicons name="people-outline" size={14} color={ui.textMuted} />
          <Text style={styles.resDetailText}>{r.party_size} guests</Text>
        </View>
        <View style={styles.resDetailCell}>
          <Ionicons name="call-outline" size={14} color={ui.textMuted} />
          <Text style={styles.resDetailText}>{r.contact_phone}</Text>
        </View>
      </View>

      {r.occasion ? (
        <Text style={styles.resOccasion}>Occasion: {r.occasion}</Text>
      ) : null}
      {r.special_requests ? (
        <Text style={styles.resNotes}>{r.special_requests}</Text>
      ) : null}
      {r.decline_reason && (r.status === 'declined' || r.status === 'cancelled') ? (
        <Text style={styles.resDeclineReason}>You replied: {r.decline_reason}</Text>
      ) : null}

      {displayStatus === 'pending' ? (
        <View style={styles.resActionsRow}>
          <Pressable
            onPress={() => onAction(r, 'declined')}
            disabled={actioning}
            style={({ pressed }) => [styles.resActionBtnGhost, pressed && { opacity: 0.7 }]}>
            <Text style={styles.resActionBtnGhostText}>Decline</Text>
          </Pressable>
          <Pressable
            onPress={() => onAction(r, 'confirmed')}
            disabled={actioning}
            style={({ pressed }) => [styles.resActionBtnPrimary, pressed && { opacity: 0.88 }]}>
            {actioning ? (
              <ActivityIndicator color="#FFFFFF" size="small" />
            ) : (
              <Text style={styles.resActionBtnPrimaryText}>Confirm</Text>
            )}
          </Pressable>
        </View>
      ) : displayStatus === 'confirmed' ? (
        <Pressable
          onPress={() => onAction(r, 'cancelled')}
          disabled={actioning}
          accessibilityRole="button"
          accessibilityLabel="Cancel this reservation"
          style={({ pressed }) => [styles.resActionBtnDangerWide, pressed && { opacity: 0.7 }]}>
          {actioning ? (
            <ActivityIndicator color={ui.danger} size="small" />
          ) : (
            <>
              <Ionicons name="close-outline" size={14} color={ui.danger} />
              <Text style={styles.resActionBtnDangerText}>Cancel reservation</Text>
            </>
          )}
        </Pressable>
      ) : null}
    </View>
  );
}

const STATUS_TONE: Record<
  PrivateDiningReservation['status'],
  { label: string; bg: string; fg: string }
> = {
  pending: { label: 'Pending', bg: '#FEF3C7', fg: '#92400E' },
  confirmed: { label: 'Confirmed', bg: '#DCFCE7', fg: '#166534' },
  declined: { label: 'Declined', bg: '#FEE2E2', fg: '#991B1B' },
  cancelled: { label: 'Cancelled', bg: '#F3F4F6', fg: '#6B7280' },
  completed: { label: 'Completed', bg: '#E0E7FF', fg: '#3730A3' },
};

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    paddingVertical: 64,
    gap: 8,
  },
  muted: {
    color: ui.textMuted,
    fontSize: 15,
  },
  helperCenter: {
    color: ui.textMuted,
    fontSize: 13,
    textAlign: 'center',
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 8,
  },
  backBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: ui.text,
    letterSpacing: -0.2,
  },
  tabsRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingBottom: 8,
    gap: 8,
  },
  tabBtn: {
    flex: 1,
    height: 38,
    borderRadius: 12,
    backgroundColor: ui.surface2,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  tabBtnActive: {
    backgroundColor: '#201A18',
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: ui.textMuted,
  },
  tabTextActive: {
    color: '#FFFFFF',
  },
  tabDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: ui.accent,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 32,
  },
  heroCard: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: ui.brandSand,
    padding: 14,
    borderRadius: 16,
    marginTop: 8,
    marginBottom: 16,
  },
  heroIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: ui.text,
    marginBottom: 2,
  },
  heroBody: {
    fontSize: 13,
    color: ui.textMuted,
    lineHeight: 18,
  },
  cardBlock: {
    backgroundColor: ui.screenBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ui.border,
    padding: 14,
    marginBottom: 8,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  toggleTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: ui.text,
  },
  toggleSub: {
    marginTop: 2,
    fontSize: 13,
    color: ui.textMuted,
    lineHeight: 18,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: ui.textMuted,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginTop: 18,
    marginBottom: 8,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 18,
    marginBottom: 8,
  },
  addSlotBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: ui.accentMuted,
    borderRadius: 999,
  },
  addSlotBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: ui.accent,
  },
  textArea: {
    minHeight: 88,
    fontSize: 15,
    color: ui.text,
    padding: 0,
  },
  helperRight: {
    marginTop: 6,
    fontSize: 12,
    color: ui.textMuted,
    textAlign: 'right',
  },
  partyRow: {
    flexDirection: 'row',
    gap: 12,
  },
  partyCol: {
    flex: 1,
    gap: 4,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: ui.textMuted,
  },
  inlineInput: {
    backgroundColor: ui.surface2,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: ui.text,
  },
  ruleField: {
    gap: 6,
  },
  ruleHelper: {
    fontSize: 12,
    color: ui.textMuted,
    lineHeight: 16,
    marginBottom: 4,
  },
  inputWithSuffixRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  inputWithSuffix: {
    width: 90,
  },
  inputSuffix: {
    fontSize: 14,
    color: ui.textMuted,
    fontWeight: '500',
  },
  rulePreview: {
    fontSize: 12,
    color: ui.accent,
    fontWeight: '600',
    lineHeight: 16,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: ui.border,
    marginVertical: 14,
  },
  emptyText: {
    color: ui.textMuted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    paddingVertical: 8,
  },
  dayBlock: {
    paddingVertical: 8,
  },
  dayBlockLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: ui.text,
    marginBottom: 6,
  },
  slotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: ui.border,
  },
  slotTime: {
    fontSize: 15,
    fontWeight: '600',
    color: ui.text,
  },
  slotMeta: {
    marginTop: 2,
    fontSize: 12,
    color: ui.textMuted,
  },
  slotDeleteBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtn: {
    marginTop: 20,
    height: 50,
    borderRadius: 14,
    backgroundColor: ui.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 16,
  },
  sheetRoot: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheetBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  sheetCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 8,
    maxHeight: '92%',
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowOffset: { width: 0, height: -8 },
    shadowRadius: 24,
    elevation: 24,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: ui.borderStrong,
    marginBottom: 8,
  },
  sheetHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 4,
  },
  sheetTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: ui.text,
    letterSpacing: -0.3,
  },
  sheetSub: {
    marginTop: 2,
    fontSize: 13,
    color: ui.textMuted,
    lineHeight: 18,
  },
  sheetCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ui.surface2,
  },
  modeSwitch: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
    backgroundColor: ui.surface2,
    borderRadius: 12,
    padding: 4,
  },
  modeBtn: {
    flex: 1,
    height: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 10,
  },
  modeBtnActive: {
    backgroundColor: ui.accent,
  },
  modeBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: ui.textMuted,
  },
  modeBtnTextActive: {
    color: '#FFFFFF',
  },
  specificCalendarWrap: {
    marginTop: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ui.border,
    overflow: 'hidden',
  },
  clearDatesBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    marginTop: 10,
  },
  clearDatesBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: ui.danger,
  },
  sheetScroll: {
    marginTop: 6,
  },
  sheetScrollContent: {
    paddingBottom: 12,
  },
  modalFieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: ui.textMuted,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginTop: 14,
  },
  modalHelper: {
    marginTop: 6,
    fontSize: 12,
    color: ui.textMuted,
    lineHeight: 16,
  },
  dayChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
  },
  dayChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: ui.surface2,
    minWidth: 48,
    alignItems: 'center',
  },
  dayChipActive: {
    backgroundColor: ui.accent,
  },
  dayChipText: {
    fontSize: 13,
    fontWeight: '700',
    color: ui.textMuted,
  },
  dayChipTextActive: {
    color: '#FFFFFF',
  },
  modalTimeRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    marginTop: 4,
  },
  timeArrow: {
    paddingBottom: 12,
  },
  timeTrigger: {
    backgroundColor: ui.surface2,
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 6,
  },
  timeTriggerText: {
    fontSize: 16,
    fontWeight: '700',
    color: ui.text,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 10,
    backgroundColor: ui.surface2,
    borderRadius: 14,
    padding: 6,
  },
  stepperBtn: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 2,
    elevation: 1,
  },
  stepperBtnDisabled: {
    opacity: 0.35,
  },
  stepperValueWrap: {
    flex: 1,
    alignItems: 'center',
  },
  stepperValue: {
    fontSize: 22,
    fontWeight: '800',
    color: ui.text,
    letterSpacing: -0.4,
  },
  stepperValueLabel: {
    marginTop: 1,
    fontSize: 11,
    fontWeight: '700',
    color: ui.textMuted,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  sheetWarn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(220,38,38,0.08)',
  },
  sheetWarnText: {
    flex: 1,
    fontSize: 13,
    color: ui.danger,
    fontWeight: '600',
  },
  sheetFooter: {
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: ui.border,
  },
  modalPrimaryBtn: {
    height: 52,
    borderRadius: 14,
    backgroundColor: ui.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalPrimaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 16,
    letterSpacing: -0.2,
  },
  resCard: {
    backgroundColor: ui.screenBg,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: ui.border,
    padding: 14,
    marginBottom: 10,
  },
  resHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  resAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: ui.surface2,
  },
  resAvatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ui.brandPeachMist,
  },
  resAvatarFallbackText: {
    fontWeight: '800',
    color: ui.brandEmberRed,
  },
  resName: {
    fontSize: 15,
    fontWeight: '700',
    color: ui.text,
  },
  resMeta: {
    marginTop: 2,
    fontSize: 12,
    color: ui.textMuted,
  },
  resStatusPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  resStatusText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  resDetailsRow: {
    flexDirection: 'row',
    gap: 16,
    marginTop: 12,
  },
  resDetailCell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  resDetailText: {
    fontSize: 13,
    color: ui.textMuted,
  },
  resOccasion: {
    marginTop: 10,
    fontSize: 13,
    color: ui.text,
    fontWeight: '600',
  },
  resNotes: {
    marginTop: 6,
    fontSize: 13,
    color: ui.textMuted,
    lineHeight: 18,
  },
  resDeclineReason: {
    marginTop: 8,
    fontSize: 13,
    color: ui.danger,
    fontStyle: 'italic',
  },
  resActionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
  },
  resActionBtnGhost: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: ui.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resActionBtnGhostText: {
    fontSize: 14,
    fontWeight: '700',
    color: ui.text,
  },
  resActionBtnPrimary: {
    flex: 1,
    height: 42,
    borderRadius: 10,
    backgroundColor: ui.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resActionBtnPrimaryText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  resActionBtnDangerWide: {
    marginTop: 12,
    height: 42,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(220, 38, 38, 0.4)',
    backgroundColor: 'rgba(220, 38, 38, 0.08)',
  },
  resActionBtnDangerText: {
    fontSize: 14,
    fontWeight: '700',
    color: ui.danger,
  },
  resCompleteBtn: {
    marginTop: 12,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: ui.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resCompleteBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: ui.accent,
  },
});
