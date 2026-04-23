import * as WebBrowser from 'expo-web-browser';
import { Alert } from 'react-native';

import { siteLegalUrl, type LegalPathKey } from '@/lib/legalUrls';

/** Opens a counsel-hosted legal page on the public web app. Requires EXPO_PUBLIC_SITE_URL in native builds. */
export async function openLegalDocument(key: LegalPathKey) {
  const url = siteLegalUrl(key);
  if (!url.startsWith('http')) {
    Alert.alert(
      'Legal documents',
      'Set EXPO_PUBLIC_SITE_URL to your deployed Munchly website (no trailing slash) to open legal pages from the app.',
    );
    return;
  }
  await WebBrowser.openBrowserAsync(url);
}
