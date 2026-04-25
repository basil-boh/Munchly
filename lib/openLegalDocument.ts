import { router } from 'expo-router';

import type { LegalPathKey } from '@/lib/legalUrls';

/**
 * Open a legal document in the native legal stack at `app/legal/...`. The
 * content lives on-device (`lib/legalContent.ts`) so this works offline and
 * without depending on the web app being deployed.
 */
export async function openLegalDocument(key: LegalPathKey) {
  if (key === 'index') {
    router.push('/legal');
    return;
  }
  router.push({ pathname: '/legal/[key]', params: { key } });
}
