/** Primary AsyncStorage / localStorage keys for Stripe checkout handoff. */
export const CHECKOUT_DONE_PREFIX = '@munchly/checkout_done_' as const;
export const PENDING_CHECKOUT_PREFIX = '@munchly/pending_checkout_' as const;

const LEGACY_CHECKOUT_DONE_PREFIX = '@kindra/checkout_done_' as const;
const LEGACY_PENDING_CHECKOUT_PREFIX = '@kindra/pending_checkout_' as const;

export function primaryCheckoutDoneKey(sessionId: string) {
  return `${CHECKOUT_DONE_PREFIX}${sessionId}`;
}

export function primaryPendingCheckoutKey(sessionId: string) {
  return `${PENDING_CHECKOUT_PREFIX}${sessionId}`;
}

export function legacyCheckoutDoneKey(sessionId: string) {
  return `${LEGACY_CHECKOUT_DONE_PREFIX}${sessionId}`;
}

export function legacyPendingCheckoutKey(sessionId: string) {
  return `${LEGACY_PENDING_CHECKOUT_PREFIX}${sessionId}`;
}
