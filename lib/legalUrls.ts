/**
 * Public legal document paths (served by the Next.js web app).
 * Set EXPO_PUBLIC_SITE_URL (no trailing slash) so the native app can open absolute URLs, e.g. https://www.munchly.sg
 */

export const legalPaths = {
  index: '/legal',
  terms: '/legal/terms',
  privacy: '/legal/privacy',
  sellerTerms: '/legal/seller-terms',
  refunds: '/legal/refunds',
  community: '/legal/community',
  cookies: '/legal/cookies',
  subprocessors: '/legal/subprocessors',
} as const;

export type LegalPathKey = keyof typeof legalPaths;

const publicSiteUrl = (process.env.EXPO_PUBLIC_SITE_URL ?? '').replace(/\/$/, '');

/** Production web origin for deep links from the native app. */
export function getPublicSiteUrl(): string {
  return publicSiteUrl;
}

/** Absolute URL for a legal path when EXPO_PUBLIC_SITE_URL is set; otherwise the path alone (web-only relative). */
export function siteLegalUrl(path: LegalPathKey | string): string {
  let rel: string;
  if (path in legalPaths) {
    rel = legalPaths[path as LegalPathKey];
  } else {
    rel = path.startsWith('/') ? path : `/${path}`;
  }
  if (publicSiteUrl) return `${publicSiteUrl}${rel}`;
  return rel;
}
