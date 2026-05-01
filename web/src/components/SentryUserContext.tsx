'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect } from 'react';

export function SentryUserContext({ userId }: { userId: string | null }) {
  useEffect(() => {
    if (userId) {
      Sentry.setUser({ id: userId });
    } else {
      Sentry.setUser(null);
    }
  }, [userId]);

  return null;
}
