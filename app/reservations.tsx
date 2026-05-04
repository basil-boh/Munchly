import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Screen, ui } from '@/components/ui';
import { useAuth } from '@/contexts/AuthContext';
import {
  fetchMyPrivateDiningReservations,
  updatePrivateDiningReservationStatus,
} from '@/lib/api';
import { formatHm12h, formatPickupDate } from '@/lib/pickupSlotTime';
import { effectiveReservationStatus, isReservationPast } from '@/lib/privateDining';
import { toast } from '@/lib/toast';
import type { PrivateDiningReservation } from '@/lib/types';

const STATUS_TONE: Record<
  PrivateDiningReservation['status'],
  { label: string; bg: string; fg: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  pending: { label: 'Awaiting host', bg: '#FEF3C7', fg: '#92400E', icon: 'time-outline' },
  confirmed: { label: 'Confirmed', bg: '#DCFCE7', fg: '#166534', icon: 'checkmark-circle' },
  declined: { label: 'Declined', bg: '#FEE2E2', fg: '#991B1B', icon: 'close-circle' },
  cancelled: { label: 'Cancelled', bg: '#F3F4F6', fg: '#6B7280', icon: 'remove-circle-outline' },
  completed: { label: 'Completed', bg: '#E0E7FF', fg: '#3730A3', icon: 'sparkles-outline' },
};

export default function ReservationsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();

  const [reservations, setReservations] = useState<PrivateDiningReservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actioningId, setActioningId] = useState<string | null>(null);

  const load = useCallback(
    async (opts: { silent?: boolean } = {}) => {
      if (!user?.id) return;
      if (!opts.silent) setLoading(true);
      try {
        const rows = await fetchMyPrivateDiningReservations(user.id);
        setReservations(rows);
      } catch (e) {
        toast.error({ title: 'Could not load reservations', message: e instanceof Error ? e.message : 'Try again.' });
      } finally {
        if (!opts.silent) setLoading(false);
      }
    },
    [user?.id],
  );

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const grouped = useMemo(() => {
    const now = Date.now();
    const upcoming: PrivateDiningReservation[] = [];
    const past: PrivateDiningReservation[] = [];
    for (const r of reservations) {
      if (isReservationPast(r, now)) past.push(r);
      else upcoming.push(r);
    }
    upcoming.sort((a, b) =>
      a.reservation_date !== b.reservation_date
        ? a.reservation_date.localeCompare(b.reservation_date)
        : a.start_time.localeCompare(b.start_time),
    );
    return { upcoming, past };
  }, [reservations]);

  function confirmCancel(r: PrivateDiningReservation) {
    Alert.alert(
      'Cancel this reservation?',
      `${r.store?.name ?? 'The host'} will be notified. This cannot be undone.`,
      [
        { text: 'Keep reservation', style: 'cancel' },
        {
          text: 'Cancel reservation',
          style: 'destructive',
          onPress: async () => {
            setActioningId(r.id);
            try {
              const updated = await updatePrivateDiningReservationStatus({
                reservation_id: r.id,
                status: 'cancelled',
              });
              setReservations((prev) =>
                prev.map((row) => (row.id === updated.id ? { ...row, ...updated, store: row.store } : row)),
              );
              toast.success({ title: 'Reservation cancelled' });
            } catch (e) {
              toast.error({ title: 'Could not cancel', message: e instanceof Error ? e.message : 'Try again.' });
            } finally {
              setActioningId(null);
            }
          },
        },
      ],
    );
  }

  if (!user) {
    return (
      <Screen variant="market" safeAreaEdges={['top', 'bottom']}>
        <View style={styles.center}>
          <Text style={styles.muted}>Sign in to see your reservations.</Text>
          <Pressable onPress={() => router.push('/login')} style={styles.linkBtn}>
            <Text style={styles.linkBtnText}>Sign in</Text>
          </Pressable>
        </View>
      </Screen>
    );
  }

  return (
    <Screen variant="market" safeAreaEdges={['top']}>
      <View style={styles.headerBar}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={12}
          style={styles.backBtn}>
          <Ionicons name="chevron-back" size={26} color={ui.text} />
        </Pressable>
        <Text style={styles.headerTitle}>My reservations</Text>
        <View style={{ width: 26 }} />
      </View>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={ui.accent} size="large" />
        </View>
      ) : reservations.length === 0 ? (
        <View style={styles.center}>
          <Ionicons name="wine-outline" size={48} color={ui.textMuted} />
          <Text style={styles.muted}>You haven't made any reservations yet.</Text>
          <Pressable
            onPress={() => router.replace('/(tabs)/(marketplace)' as never)}
            style={styles.linkBtn}>
            <Text style={styles.linkBtnText}>Find a store</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 32 }]}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={async () => {
                setRefreshing(true);
                await load({ silent: true });
                setRefreshing(false);
              }}
              tintColor={ui.accent}
            />
          }>
          {grouped.upcoming.length > 0 ? (
            <>
              <Text style={styles.sectionLabel}>Upcoming</Text>
              {grouped.upcoming.map((r) => (
                <ReservationCard
                  key={r.id}
                  reservation={r}
                  actioning={actioningId === r.id}
                  onCancel={() => confirmCancel(r)}
                  onCallStore={
                    r.store?.phone
                      ? () => Linking.openURL(`tel:${r.store?.phone}`).catch(() => undefined)
                      : undefined
                  }
                  onOpenStore={() => router.push(`/(tabs)/(marketplace)/store/${r.store_id}` as never)}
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
                  actioning={false}
                  onOpenStore={() => router.push(`/(tabs)/(marketplace)/store/${r.store_id}` as never)}
                />
              ))}
            </>
          ) : null}
        </ScrollView>
      )}
    </Screen>
  );
}

function ReservationCard({
  reservation,
  actioning,
  onCancel,
  onCallStore,
  onOpenStore,
}: {
  reservation: PrivateDiningReservation;
  actioning: boolean;
  onCancel?: () => void;
  onCallStore?: () => void;
  onOpenStore: () => void;
}) {
  const r = reservation;
  const displayStatus = effectiveReservationStatus(r);
  const tone = STATUS_TONE[displayStatus];
  // Only future bookings are cancellable. End-time-passed bookings render as
  // 'completed' and lose the cancel CTA naturally via the canCancel guard.
  const canCancel = displayStatus === 'pending' || displayStatus === 'confirmed';
  return (
    <Pressable
      onPress={onOpenStore}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.96 }]}
      accessibilityRole="button"
      accessibilityLabel={`Reservation at ${r.store?.name ?? 'store'}`}>
      <View style={styles.cardHeader}>
        {r.store?.image_url ? (
          <Image source={{ uri: r.store.image_url }} style={styles.cardAvatar} contentFit="cover" />
        ) : (
          <View style={[styles.cardAvatar, styles.cardAvatarFallback]}>
            <Text style={styles.cardAvatarFallbackText}>
              {(r.store?.name ?? '?')[0]?.toUpperCase()}
            </Text>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.cardStore} numberOfLines={1}>
            {r.store?.name ?? 'Store'}
          </Text>
          <Text style={styles.cardDate}>
            {formatPickupDate(r.reservation_date, {
              weekday: 'short',
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}
            {' · '}
            {formatHm12h(r.start_time)} – {formatHm12h(r.end_time)}
          </Text>
        </View>
        <View style={[styles.statusPill, { backgroundColor: tone.bg }]}>
          <Ionicons name={tone.icon} size={12} color={tone.fg} />
          <Text style={[styles.statusText, { color: tone.fg }]}>{tone.label}</Text>
        </View>
      </View>

      <View style={styles.metaRow}>
        <View style={styles.metaCell}>
          <Ionicons name="people-outline" size={14} color={ui.textMuted} />
          <Text style={styles.metaText}>{r.party_size} guests</Text>
        </View>
        {r.store?.location ? (
          <View style={styles.metaCell}>
            <Ionicons name="location-outline" size={14} color={ui.textMuted} />
            <Text style={styles.metaText} numberOfLines={1}>
              {r.store.location}
            </Text>
          </View>
        ) : null}
      </View>

      {r.occasion ? <Text style={styles.cardOccasion}>For: {r.occasion}</Text> : null}
      {r.decline_reason && (r.status === 'declined' || r.status === 'cancelled') ? (
        <Text style={styles.cardDeclineReason}>Host: {r.decline_reason}</Text>
      ) : null}

      {canCancel || onCallStore ? (
        <View style={styles.actionsRow}>
          {onCallStore ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onCallStore();
              }}
              style={({ pressed }) => [styles.actionBtnGhost, pressed && { opacity: 0.7 }]}
              accessibilityRole="button"
              accessibilityLabel="Call host">
              <Ionicons name="call-outline" size={14} color={ui.text} />
              <Text style={styles.actionBtnGhostText}>Call host</Text>
            </Pressable>
          ) : null}
          {canCancel && onCancel ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onCancel();
              }}
              disabled={actioning}
              style={({ pressed }) => [styles.actionBtnDanger, pressed && { opacity: 0.7 }]}
              accessibilityRole="button"
              accessibilityLabel="Cancel reservation">
              {actioning ? (
                <ActivityIndicator color={ui.danger} size="small" />
              ) : (
                <>
                  <Ionicons name="close-outline" size={14} color={ui.danger} />
                  <Text style={styles.actionBtnDangerText}>Cancel</Text>
                </>
              )}
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </Pressable>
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
    paddingTop: 4,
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
  scrollContent: {
    paddingHorizontal: 16,
    paddingBottom: 32,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: ui.textMuted,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginTop: 4,
    marginBottom: 8,
  },
  card: {
    backgroundColor: ui.screenBg,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: ui.border,
    padding: 14,
    marginBottom: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  cardAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: ui.surface2,
  },
  cardAvatarFallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ui.brandPeachMist,
  },
  cardAvatarFallbackText: {
    fontWeight: '800',
    color: ui.brandEmberRed,
  },
  cardStore: {
    fontSize: 15,
    fontWeight: '700',
    color: ui.text,
  },
  cardDate: {
    marginTop: 2,
    fontSize: 12,
    color: ui.textMuted,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 14,
    marginTop: 10,
  },
  metaCell: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  metaText: {
    fontSize: 13,
    color: ui.textMuted,
    flexShrink: 1,
  },
  cardOccasion: {
    marginTop: 8,
    fontSize: 13,
    color: ui.text,
    fontWeight: '600',
  },
  cardDeclineReason: {
    marginTop: 6,
    fontSize: 13,
    color: ui.danger,
    fontStyle: 'italic',
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 12,
  },
  actionBtnGhost: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: ui.border,
  },
  actionBtnGhostText: {
    fontSize: 13,
    fontWeight: '700',
    color: ui.text,
  },
  actionBtnDanger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(220, 38, 38, 0.4)',
    backgroundColor: 'rgba(220, 38, 38, 0.08)',
  },
  actionBtnDangerText: {
    fontSize: 13,
    fontWeight: '700',
    color: ui.danger,
  },
});
