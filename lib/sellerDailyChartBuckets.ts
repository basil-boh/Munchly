export type ChartBar = { label: string; revenueCents: number; unitsSold: number };

/** Bucket daily API rows into chart segments (7 buckets when range is longer than 7 days). */
export function bucketDailySales(
  daily: { date: string; revenueCents: number; unitsSold: number }[],
  numBuckets = 7,
): ChartBar[] {
  const emptyLabels = ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN'];
  if (daily.length === 0) {
    return emptyLabels.map((label) => ({ label, revenueCents: 0, unitsSold: 0 }));
  }
  if (daily.length <= numBuckets) {
    return daily.map((d) => ({
      label: new Date(d.date + 'T00:00:00')
        .toLocaleDateString('en', { weekday: 'short' })
        .toUpperCase(),
      revenueCents: d.revenueCents,
      unitsSold: d.unitsSold,
    }));
  }
  const bucketSize = Math.ceil(daily.length / numBuckets);
  const buckets: ChartBar[] = [];
  for (let i = 0; i < numBuckets; i++) {
    const start = i * bucketSize;
    const end = Math.min(start + bucketSize, daily.length);
    const slice = daily.slice(start, end);
    const totalRev = slice.reduce((sum, d) => sum + d.revenueCents, 0);
    const totalUnits = slice.reduce((sum, d) => sum + d.unitsSold, 0);
    if (slice.length > 0) {
      const dt = new Date(slice[0].date + 'T00:00:00');
      const label =
        slice.length === 1
          ? dt.toLocaleDateString('en', { weekday: 'short' }).toUpperCase()
          : dt.toLocaleDateString('en-SG', { day: 'numeric', month: 'short' }).toUpperCase();
      buckets.push({ label, revenueCents: totalRev, unitsSold: totalUnits });
    }
  }
  return buckets;
}
