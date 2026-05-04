import { combineSgInstant } from '@/lib/pickupSlotTime';
import type {
  EffectivePrivateDiningStatus,
  PrivateDiningReservation,
} from '@/lib/types';

/**
 * True when the reservation belongs in the History section: terminal statuses
 * always, plus `confirmed` / `pending` whose end-time has already passed.
 *
 * No DB write is needed — the UI just stops surfacing it as "upcoming" once
 * the time has elapsed.
 */
export function isReservationPast(
  r: Pick<PrivateDiningReservation, 'status' | 'reservation_date' | 'end_time'>,
  now: number = Date.now(),
): boolean {
  if (r.status === 'cancelled' || r.status === 'declined' || r.status === 'completed') {
    return true;
  }
  return combineSgInstant(r.reservation_date, r.end_time) <= now;
}

/**
 * Status to display in the UI. A `confirmed` row that's now past its end-time
 * reads as `completed` so the user sees a finished booking, not a stale
 * "Confirmed" pill in the history section.
 */
export function effectiveReservationStatus(
  r: Pick<PrivateDiningReservation, 'status' | 'reservation_date' | 'end_time'>,
  now: number = Date.now(),
): EffectivePrivateDiningStatus {
  if (
    (r.status === 'confirmed' || r.status === 'pending') &&
    combineSgInstant(r.reservation_date, r.end_time) <= now
  ) {
    return 'completed';
  }
  return r.status;
}
