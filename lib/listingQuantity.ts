/** Parse optional listing quantity from seller form input. */
export function parseOptionalListingQuantity(
  raw: string,
): { ok: true; value: number | null } | { ok: false; message: string } {
  const t = raw.trim();
  if (t === '') return { ok: true, value: null };
  if (!/^\d+$/.test(t)) {
    return { ok: false, message: 'Quantity must be a whole number, or leave the field blank.' };
  }
  const n = Number(t);
  if (n < 1) return { ok: false, message: 'Quantity must be at least 1.' };
  return { ok: true, value: n };
}
