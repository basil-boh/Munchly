/** Format an order number as a professional transaction ID (e.g. EB-00000042). */
export function formatTransactionId(orderNumber: number): string {
  return `EB-${String(orderNumber).padStart(8, '0')}`;
}
