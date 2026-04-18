/** Same route map as root `lib/legalUrls.ts` — use for Next.js `<Link href={...}>`. */
export const legalPaths = {
  index: "/legal",
  terms: "/legal/terms",
  privacy: "/legal/privacy",
  sellerTerms: "/legal/seller-terms",
  refunds: "/legal/refunds",
  community: "/legal/community",
  cookies: "/legal/cookies",
  subprocessors: "/legal/subprocessors",
} as const;
