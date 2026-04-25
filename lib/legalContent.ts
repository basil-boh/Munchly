/**
 * Native copies of the legal documents that live on the public web app at
 * `/legal/...`. Keep this in sync with `web/src/app/(public)/legal/*`. The
 * content here is the same draft text counsel will replace.
 */

import type { LegalPathKey } from '@/lib/legalUrls';

export const LEGAL_LAST_UPDATED_ISO = '2026-04-18';

export type LegalSection = {
  /** Numbered heading shown at the top of the section. */
  heading: string;
  /** Body paragraphs rendered as separate <Text> blocks. */
  paragraphs?: string[];
  /** Optional bullet list. Each item may be either a plain string or
   *  an object with a leading bold lead-in followed by body text. */
  bullets?: ({ lead: string; body: string } | string)[];
};

export type LegalDoc = {
  key: LegalPathKey;
  title: string;
  /** One-line teaser shown on the index page. */
  summary: string;
  /** Optional preamble paragraph rendered before the first section. */
  intro?: string[];
  sections: LegalSection[];
  /** Optional simple table — used by Subprocessors. */
  table?: { headers: [string, string]; rows: { name: string; purpose: string }[] };
};

export const LEGAL_INDEX_TITLE = 'Legal centre';
export const LEGAL_INDEX_DESCRIPTION =
  'Munchly connects buyers with independent home cooks in Singapore. Use the links below for our draft policies pending lawyer review.';

export const LEGAL_DOCS: Record<Exclude<LegalPathKey, 'index'>, LegalDoc> = {
  terms: {
    key: 'terms',
    title: 'Terms of Service',
    summary: 'Rules for using Munchly as a buyer or visitor.',
    sections: [
      {
        heading: '1. Who we are',
        paragraphs: [
          'Munchly provides software and a marketplace that helps buyers discover and order from independent sellers ("Sellers") who offer home-prepared food for pickup. Munchly does not prepare food and is not a party to the sale of food between you and a Seller except as needed to operate payments and the platform.',
        ],
      },
      {
        heading: '2. The marketplace model',
        paragraphs: [
          'When you place an order, you contract with the Seller for the goods described in the listing. Munchly facilitates discovery, checkout, messaging features where available, and may route payments through third-party payment providers (such as Stripe). Sellers are independent businesses or individuals and are responsible for their listings, food safety communications, allergens, and compliance with applicable Singapore laws.',
        ],
      },
      {
        heading: '3. Accounts and eligibility',
        paragraphs: [
          'You must provide accurate registration information. You may not misuse the service, interfere with other users, attempt to access non-public systems, or use Munchly for unlawful goods or services. Munchly may suspend or terminate accounts that violate these terms or create risk for users or the platform.',
        ],
      },
      {
        heading: '4. Payments',
        paragraphs: [
          'Payments are processed by regulated payment partners (for example, Stripe). You agree to their terms where presented at checkout. Additional local payment methods may be offered; where they are, the checkout flow will describe how payment is confirmed.',
        ],
      },
      {
        heading: '5. Pickup and preorders',
        paragraphs: [
          'Unless a listing states otherwise, fulfilment is by self-pickup at arrangements shown in the order or listing. Preorders require you to select an offered pickup window where the product flow provides one.',
        ],
      },
      {
        heading: '6. Reviews and content',
        paragraphs: [
          'Reviews may only be available after a verified purchase. You grant Munchly a licence to host and display content you submit (such as reviews and profile information) as needed to operate the service. See the Community & content policy for unacceptable content.',
        ],
      },
      {
        heading: '7. Disclaimers',
        paragraphs: [
          'The service is provided on an "as is" basis to the maximum extent permitted by law. Munchly does not warrant uninterrupted or error-free operation. Food-related risks are inherent in purchasing from independent Sellers; you are responsible for checking allergens and suitability before consumption.',
        ],
      },
      {
        heading: '8. Limitation of liability',
        paragraphs: [
          "To the extent permitted by Singapore law, Munchly's aggregate liability arising out of these terms or the service shall be limited as set out in counsel-approved terms. Some jurisdictions do not allow certain limitations; those limits apply only to the extent permitted.",
        ],
      },
      {
        heading: '9. Governing law and disputes',
        paragraphs: [
          'Draft placeholder: governing law and dispute resolution for Singapore-based users shall be specified by counsel (for example, courts of the Republic of Singapore or arbitration rules).',
        ],
      },
      {
        heading: '10. Changes',
        paragraphs: [
          'Munchly may update these terms. Material changes should be communicated as counsel advises (for example, in-app notice or email). Continued use after the effective date may constitute acceptance.',
        ],
      },
    ],
  },

  privacy: {
    key: 'privacy',
    title: 'Privacy Policy',
    summary: 'How we handle personal data (PDPA-oriented draft).',
    intro: [
      "This draft describes how Munchly intends to collect, use, and disclose personal data in connection with the Munchly marketplace. It is structured for review against Singapore's Personal Data Protection Act 2012 (PDPA). Munchly will publish a counsel-approved version before relying on this policy.",
    ],
    sections: [
      {
        heading: '1. Who holds your data',
        paragraphs: [
          'The data controller will be the Munchly operating entity identified on this page once incorporated. Contact details for privacy inquiries will be added here.',
        ],
      },
      {
        heading: '2. What we collect',
        bullets: [
          {
            lead: 'Account and profile:',
            body: 'email, authentication identifiers from Google or Apple where you use those sign-in methods, display name, username, profile photo.',
          },
          {
            lead: 'Commerce:',
            body: 'orders, cart, listings you create, store information, pickup selections, transaction references, and reviews after eligible purchases.',
          },
          {
            lead: 'Location:',
            body: 'when you allow it, approximate or precise location to show maps, directions, or nearby Sellers.',
          },
          {
            lead: 'Media:',
            body: 'photos you upload for listings or profile.',
          },
          {
            lead: 'Diagnostics:',
            body: 'error and performance data (for example via Sentry) to keep the app reliable.',
          },
          {
            lead: 'Notifications:',
            body: 'device push tokens where you enable notifications.',
          },
        ],
      },
      {
        heading: '3. Purposes of use',
        paragraphs: [
          'We use personal data to provide and improve the marketplace, authenticate users, process orders and payments, prevent fraud and abuse, comply with law, and send service-related messages. Marketing messages will only be sent with appropriate consent under the PDPA.',
        ],
      },
      {
        heading: '4. Disclosure and subprocessors',
        paragraphs: [
          'We disclose data to service providers who help us run Munchly, such as hosting, database, authentication, maps, analytics, and payments. A non-exhaustive list appears on our Subprocessors page. Payment data is handled by payment partners under their agreements and PCI obligations.',
        ],
      },
      {
        heading: '5. Cross-border transfers',
        paragraphs: [
          'Some providers may process data outside Singapore. Munchly will describe the safeguards required under the PDPA (for example, standard contractual clauses or comparable measures) in the final policy.',
        ],
      },
      {
        heading: '6. Retention',
        paragraphs: [
          'We retain personal data only as long as needed for the purposes above, including legal, tax, and accounting obligations, dispute resolution, and safety.',
        ],
      },
      {
        heading: '7. Your rights',
        paragraphs: [
          'Subject to exceptions in the PDPA, you may have rights to access and correct your personal data, withdraw consent for certain optional uses, and lodge a complaint with the relevant regulator. Munchly will provide contact instructions for requests in the final policy.',
        ],
      },
      {
        heading: '8. Cookies (web)',
        paragraphs: [
          'See our Cookies page for web technologies.',
        ],
      },
    ],
  },

  sellerTerms: {
    key: 'sellerTerms',
    title: 'Seller / merchant terms',
    summary: 'Additional terms for sellers, payouts, and Stripe Connect.',
    intro: [
      'These draft terms apply to users who create listings, receive orders, or receive payouts through Munchly. They are additional to the general Terms of Service and must be reviewed with counsel alongside your Stripe Connect agreement.',
    ],
    sections: [
      {
        heading: '1. Independent seller',
        paragraphs: [
          'You act as an independent seller. Nothing in these terms creates an employment, partnership, or agency relationship with Munchly.',
        ],
      },
      {
        heading: '2. Stripe Connect',
        paragraphs: [
          "Payouts and payment processing may be provided through Stripe Connect (including Express accounts). You must complete Stripe onboarding accurately, keep payout details current, and comply with Stripe's terms and acceptable use policies. Munchly may withhold or offset payouts where required to cover chargebacks, refunds, or platform fees described in your seller settings or dashboard.",
        ],
      },
      {
        heading: '3. Listings and food safety',
        paragraphs: [
          'You are responsible for the accuracy of listings (including ingredients, allergens, pricing, availability, and pickup instructions). You represent that you will comply with applicable Singapore laws and licences for home-based or small-scale food sale where they apply to your operations.',
        ],
      },
      {
        heading: '4. Preorders and pickup',
        paragraphs: [
          'Where you offer preorders, you must honour the pickup windows you publish or promptly communicate changes to buyers through the channels Munchly provides.',
        ],
      },
      {
        heading: '5. Taxes',
        paragraphs: [
          'You are responsible for determining and remitting applicable taxes (including GST where relevant) on your sales. Munchly does not provide tax advice.',
        ],
      },
      {
        heading: '6. Suspension and delisting',
        paragraphs: [
          'Munchly may remove listings or suspend seller accounts that create safety, legal, or reputational risk, or that violate platform policies after appropriate notice where required by law.',
        ],
      },
    ],
  },

  refunds: {
    key: 'refunds',
    title: 'Refunds & cancellations',
    summary: 'Preorder, pickup, and payment disputes (draft).',
    intro: [
      'This draft sets expectations for buyers and sellers. Replace timelines and procedures with counsel-approved language that matches your actual Stripe configuration and operational playbook.',
    ],
    sections: [
      {
        heading: '1. General',
        paragraphs: [
          'Munchly is a marketplace. Many refund decisions involve the Seller who fulfilled the order. Munchly may intervene where needed for policy violations, fraud, or chargebacks handled under payment network rules.',
        ],
      },
      {
        heading: '2. Cancellations before pickup',
        paragraphs: [
          'Draft placeholder: define whether buyers may cancel until X hours before the scheduled pickup window, how Sellers cancel, and how partial prep affects refunds.',
        ],
      },
      {
        heading: '3. Failed pickup or no-show',
        paragraphs: [
          'Draft placeholder: define whether fees are forfeited, whether Sellers must offer a one-time reschedule, and how to evidence a no-show.',
        ],
      },
      {
        heading: '4. Quality and safety issues',
        paragraphs: [
          'Buyers should contact Sellers first for order issues. Munchly may support dispute handling where the product flow allows. Serious safety concerns may be escalated and may result in account action.',
        ],
      },
      {
        heading: '5. Chargebacks',
        paragraphs: [
          'Card issuers may allow buyers to dispute charges. Where Stripe processes the payment, chargebacks follow Stripe and network rules. Sellers agree to cooperate with reasonable evidence requests.',
        ],
      },
    ],
  },

  community: {
    key: 'community',
    title: 'Community & content',
    summary: 'Listings, photos, and reviews (draft).',
    sections: [
      {
        heading: '1. Your content',
        paragraphs: [
          'You retain rights to content you submit. You grant Munchly a worldwide, non-exclusive licence to host, reproduce, modify for formatting, display, and distribute your content as needed to operate, promote, and improve the service.',
        ],
      },
      {
        heading: '2. Prohibited content',
        paragraphs: [
          'You may not post unlawful, infringing, deceptive, hateful, harassing, or sexually explicit content unrelated to legitimate listings. You may not upload malware or attempt to scrape or overload systems.',
        ],
      },
      {
        heading: '3. Reviews',
        paragraphs: [
          'Reviews should be honest and based on your experience. Munchly may remove reviews that are abusive, fraudulent, off-topic, or contain personal data about third parties.',
        ],
      },
      {
        heading: '4. Moderation',
        paragraphs: [
          'Munchly may remove content or restrict accounts to protect users and comply with law. Procedures for appeals will be described in the final policy where required.',
        ],
      },
    ],
  },

  cookies: {
    key: 'cookies',
    title: 'Cookies & similar technologies',
    summary: 'Web cookies (draft).',
    intro: [
      "This page describes how Munchly's website may use cookies and similar technologies. Update it when you add analytics or advertising pixels that require consent under the PDPA or ePrivacy-style expectations for your audience.",
    ],
    sections: [
      {
        heading: '1. Essential cookies',
        paragraphs: [
          'Some cookies are required to operate the site (for example, session and security cookies). These are typically exempt from marketing consent requirements but should still be described in the final version.',
        ],
      },
      {
        heading: '2. Analytics and performance',
        paragraphs: [
          'If you enable optional analytics on the marketing site, describe the vendor, what is collected, and how users can opt out or withdraw consent.',
        ],
      },
      {
        heading: '3. Managing cookies',
        paragraphs: [
          'Users can control cookies through browser settings. Munchly may provide a preference centre if non-essential cookies are used at scale.',
        ],
      },
    ],
  },

  subprocessors: {
    key: 'subprocessors',
    title: 'Subprocessors',
    summary: 'Infrastructure and payment processors we use.',
    intro: [
      'Munchly uses third-party services to operate the platform. This list is a technical draft for transparency and should be reconciled with your Privacy Policy and vendor DPAs after legal review.',
    ],
    sections: [],
    table: {
      headers: ['Provider', 'Role'],
      rows: [
        { name: 'Supabase', purpose: 'Database, authentication, storage, Edge Functions' },
        { name: 'Stripe', purpose: 'Payments and Connect payouts' },
        { name: 'Google', purpose: 'Sign-in, Maps, Places, Directions (as enabled)' },
        { name: 'Apple', purpose: 'Sign-in; Apple Pay via Stripe where enabled' },
        { name: 'Sentry', purpose: 'Error and performance monitoring' },
        { name: 'Vercel', purpose: 'Web application hosting' },
        { name: 'Railway', purpose: 'Backend API hosting (if used for Stripe server)' },
        { name: 'Expo / EAS', purpose: 'Mobile builds and over-the-air updates (if used)' },
      ],
    },
  },
};

/** Ordered list for the index page (matches the web order). */
export const LEGAL_INDEX_KEYS: Array<Exclude<LegalPathKey, 'index'>> = [
  'terms',
  'privacy',
  'sellerTerms',
  'refunds',
  'community',
  'cookies',
  'subprocessors',
];

export function formatLegalLastUpdated(): string {
  const d = new Date(`${LEGAL_LAST_UPDATED_ISO}T00:00:00`);
  if (Number.isNaN(d.getTime())) return LEGAL_LAST_UPDATED_ISO;
  return d.toLocaleDateString('en-SG', { day: 'numeric', month: 'long', year: 'numeric' });
}
