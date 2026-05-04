/**
 * Pickup slot time helpers.
 *
 * Pickup times are stored as "HH:MM" (24h) strings WITHOUT timezone info.
 * The convention: every stored time is in the seller's local timezone, which
 * for Munchly today is hardcoded to Asia/Singapore (no DST, UTC+8). When the
 * app expands to other regions, swap MUNCHLY_TIMEZONE for a per-store column.
 *
 * Formatting helpers do not use the device's local timezone, so a buyer
 * traveling abroad sees the same "2:00 PM" the seller meant in Singapore —
 * not a local-time interpretation that would shift them by N hours.
 */

export const MUNCHLY_TIMEZONE = 'Asia/Singapore';

export function timeToMinutes(hhmm: string): number | null {
  const parts = hhmm.trim().split(':');
  if (parts.length < 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
}

export function isPickupEndAfterStart(start: string, end: string): boolean {
  if (!end.trim()) return false;
  const a = timeToMinutes(start);
  const b = timeToMinutes(end);
  if (a === null || b === null) return false;
  return b > a;
}

/**
 * Date for end-time picker: committed end if valid, else start + 1h.
 *
 * The TimePicker reads/writes Dates in the device's local time. Sellers
 * create slots on their own device, so seller's local IS the canonical TZ.
 * The Date object here is just a transient picker value, never persisted.
 */
export function dateForEndTimePicker(startHHMM: string, endHHMM: string): Date {
  if (isPickupEndAfterStart(startHHMM, endHHMM)) {
    const [h, m] = endHHMM.split(':').map(Number);
    const d = new Date();
    d.setHours(h, m, 0, 0);
    return d;
  }
  const [h, m] = startHHMM.split(':').map(Number);
  const d = new Date();
  d.setHours(h + 1, m, 0, 0);
  return d;
}

/** Convert a TimePicker Date back to the stored "HH:MM" string. */
export function formatHm(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/**
 * Pretty 12-hour label for a stored "HH:MM" — pure string math, no Date.
 *
 * Returns the same value regardless of the device's timezone, so a Singapore
 * pickup slot reads "2:00 PM" whether the user is in Singapore, Sydney, or
 * Honolulu. Pair with a "(SGT)" UI label on buyer-facing screens if multi-
 * region launches.
 */
export function formatHm12h(hhmm: string): string {
  const parts = hhmm.trim().split(':');
  const h = Number(parts[0]);
  const m = Number(parts[1] ?? 0);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm.trim();
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  const mm = String(m).padStart(2, '0');
  return `${h12}:${mm} ${period}`;
}

/**
 * Format a stored "YYYY-MM-DD" pickup date, locking the timezone to
 * MUNCHLY_TIMEZONE so the formatted day never flips on devices west of
 * the date line.
 */
export function formatPickupDate(
  yyyymmdd: string,
  opts: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' },
): string {
  // +08:00 anchors the date to Singapore midnight; without it `new Date('YYYY-
  // MM-DDTHH:MM:SS')` is parsed in the device's local timezone, which for
  // far-east-Pacific users can roll over into the previous calendar day.
  const date = new Date(`${yyyymmdd}T00:00:00+08:00`);
  return date.toLocaleDateString('en-SG', { timeZone: MUNCHLY_TIMEZONE, ...opts });
}

/** "2:00 PM – 4:00 PM" — handles missing end gracefully. */
export function formatPickupTimeRange(start?: string | null, end?: string | null): string {
  const s = start?.trim() ? formatHm12h(start) : '';
  const e = end?.trim() ? formatHm12h(end) : '';
  if (s && e) return `${s} – ${e}`;
  return s || e || '';
}

/**
 * Combine a YYYY-MM-DD calendar date with an HH:MM[:SS] time-of-day into the
 * SG-time epoch (ms). Used for booking guards (lead time, "has end passed?").
 *
 * Postgres `time` columns serialize as "HH:MM:SS" while UI inputs use "HH:MM";
 * we normalize so callers don't need to care.
 */
export function combineSgInstant(date: string, hhmm: string): number {
  const trimmed = hhmm.trim();
  const time = /^\d{2}:\d{2}$/.test(trimmed) ? `${trimmed}:00` : trimmed;
  return new Date(`${date}T${time}+08:00`).getTime();
}

/**
 * Day-of-week (0 = Sun … 6 = Sat) for a YYYY-MM-DD calendar date. Treats the
 * input as a pure calendar date (UTC anchor) so DST / timezone offsets cannot
 * shift the answer by a day.
 */
export function dayOfWeekSg(yyyymmdd: string): number {
  const [y, m, d] = yyyymmdd.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}
