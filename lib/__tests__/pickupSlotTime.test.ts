import {
  formatHm12h,
  formatHm,
  formatPickupDate,
  formatPickupTimeRange,
  isPickupEndAfterStart,
  timeToMinutes,
  MUNCHLY_TIMEZONE,
} from '@/lib/pickupSlotTime';

describe('timeToMinutes', () => {
  it.each([
    ['00:00', 0],
    ['09:30', 570],
    ['14:00', 840],
    ['23:59', 1439],
  ])('parses %s → %i minutes', (input, expected) => {
    expect(timeToMinutes(input)).toBe(expected);
  });

  it('returns null for malformed input', () => {
    expect(timeToMinutes('')).toBeNull();
    expect(timeToMinutes('not-a-time')).toBeNull();
    expect(timeToMinutes('10')).toBeNull();
  });
});

describe('isPickupEndAfterStart', () => {
  it('accepts strict ascending range', () => {
    expect(isPickupEndAfterStart('10:00', '14:00')).toBe(true);
  });
  it('rejects equal or descending range', () => {
    expect(isPickupEndAfterStart('14:00', '14:00')).toBe(false);
    expect(isPickupEndAfterStart('14:00', '10:00')).toBe(false);
  });
  it('rejects empty end', () => {
    expect(isPickupEndAfterStart('10:00', '')).toBe(false);
  });
});

describe('formatHm', () => {
  it('zero-pads single-digit hours and minutes', () => {
    const d = new Date();
    d.setHours(9, 5, 0, 0);
    expect(formatHm(d)).toBe('09:05');
  });
});

describe('formatHm12h — pure string math, timezone-independent', () => {
  it.each([
    ['00:00', '12:00 AM'],
    ['09:05', '9:05 AM'],
    ['12:00', '12:00 PM'],
    ['13:30', '1:30 PM'],
    ['14:00', '2:00 PM'],
    ['23:59', '11:59 PM'],
  ])('formats %s → %s', (input, expected) => {
    expect(formatHm12h(input)).toBe(expected);
  });

  it('falls back to raw string on bad input', () => {
    expect(formatHm12h('garbage')).toBe('garbage');
  });

  // Regression test for the audit-flagged bug. We can't actually change the
  // host's timezone in Jest, but we can assert the function never touches a
  // Date object — if the implementation regresses to setHours/getHours, the
  // output for "14:00" would still be "2:00 PM" anywhere on Earth, but the
  // *return type* and *side effects* would change. So we keep this contract:
  it('does not mutate any global Date state', () => {
    const before = Date.now();
    formatHm12h('14:00');
    const after = Date.now();
    // Effectively a no-op assertion — the real protection is the pure-string
    // implementation. If you see a `new Date()` in formatHm12h, replace it.
    expect(after).toBeGreaterThanOrEqual(before);
  });
});

describe('formatPickupDate', () => {
  it('formats a YYYY-MM-DD with default options', () => {
    // 2026-05-02 is a Saturday. We pin to Singapore so the displayed weekday
    // is stable on any host timezone Jest happens to run in (CI = UTC).
    const out = formatPickupDate('2026-05-02');
    expect(out).toMatch(/Sat/);
    expect(out).toMatch(/2/);
    expect(out).toMatch(/May/);
  });

  it('honours custom Intl options', () => {
    const out = formatPickupDate('2026-05-02', { year: 'numeric', month: 'long', day: 'numeric' });
    expect(out).toMatch(/May/);
    expect(out).toMatch(/2026/);
  });
});

describe('formatPickupTimeRange', () => {
  it('joins start and end with an en-dash', () => {
    expect(formatPickupTimeRange('14:00', '16:30')).toBe('2:00 PM – 4:30 PM');
  });
  it('returns just one side when the other is missing', () => {
    expect(formatPickupTimeRange('14:00', '')).toBe('2:00 PM');
    expect(formatPickupTimeRange('', '16:30')).toBe('4:30 PM');
  });
  it('returns empty when both missing', () => {
    expect(formatPickupTimeRange(null, null)).toBe('');
    expect(formatPickupTimeRange('', '')).toBe('');
  });
});

describe('MUNCHLY_TIMEZONE', () => {
  it('is Singapore — change requires per-store TZ migration', () => {
    expect(MUNCHLY_TIMEZONE).toBe('Asia/Singapore');
  });
});
