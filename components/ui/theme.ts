/** Shared tokens — light surfaces, orange actions (Gluestack + raw props). */
export const ui = {
  screenBg: '#ffffff',
  surface: '#f9fafb',
  surface2: '#f3f4f6',
  border: '#e5e7eb',
  borderStrong: '#d1d5db',
  accent: '#ea580c',
  accentHover: '#c2410c',
  accentText: '#ffffff',
  accentMuted: '#fff7ed',
  label: '#374151',
  text: '#111827',
  textMuted: '#6b7280',
  danger: '#dc2626',
  /** Matches seller dashboard `ACCENT` — primary deep red for seller-facing metrics */
  sellerDashboardAccent: '#C62828',
  warning: '#d97706',
  /** Brand cream system — backgrounds for chips, soft surfaces, initial avatars. */
  brandCream: '#FFF7F5',
  brandPeachMist: '#F8EBE7',
  brandSand: '#FEF1ED',
  /** Brand ink system — warm near-black for text, deep red for branded accents. */
  brandInk: '#201A18',
  brandBody: '#58423A',
  brandEmberRed: '#A93702',
  marketLightBg: '#ffffff',
  marketHeroFrom: '#FFF7F5',
  marketHeroTo: '#ffffff',
  marketHeroFromDark: '#FFF7F5',
  /** Marketplace listing card (Figma) */
  marketCardTitle: '#303333',
  marketCardMuted: '#5D605F',
  marketCardPrice: '#954A2E',
  marketCardStar: '#F59E0B',
  marketCardDot: 'rgba(176, 178, 177, 0.5)',
  marketCardFavBg: 'rgba(255, 255, 255, 0.8)',
  /** Marketplace search field (Figma) */
  marketSearchBg: '#F4F3F2',
  marketSearchIcon: '#797B7A',
  marketSearchPlaceholder: 'rgba(93, 96, 95, 0.6)',
  /** Loaded in `app/_layout.tsx` (`useFonts`); used for “Search for hidden gems” fields. */
  marketSearchFontFamily: 'SpaceMono',
  /** Listing detail — neutral stone surfaces + amber accent (less peach / rust) */
  listingHeroBg: '#EFEEEC',
  listingAccent: '#B45309',
  listingAccentSoft: '#FFFFFF',
  listingTitle: '#1C1917',
  listingBody: '#57534E',
  listingCategoryPillBg: '#E7E5E4',
  listingCategoryPillText: '#44403C',
  listingSellerCardBg: '#FAFAF9',
  listingStar: '#D97706',
  listingDivider: 'rgba(28, 25, 23, 0.08)',
  /** Primary CTA on listing detail (add to cart) */
  listingCta: '#EA580C',
  /** Listing detail main + “More from” price (original rust; icons use listingAccent) */
  listingPrice: '#A93702',
} as const;
