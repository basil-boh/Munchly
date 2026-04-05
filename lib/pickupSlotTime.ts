/** HH:MM (24h) helpers for preorder pickup slots */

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

/** Date for end-time picker: committed end if valid, else start + 1h */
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

export function formatHm(date: Date): string {
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

/** Pretty 12-hour label for stored `HH:MM` (e.g. "2:30 PM"). */
export function formatHm12h(hhmm: string): string {
  const parts = hhmm.trim().split(':');
  const h = Number(parts[0]);
  const m = Number(parts[1] ?? 0);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm.trim();
  const d = new Date();
  d.setHours(h, m, 0, 0);
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
}
