import * as Haptics from 'expo-haptics';

import { emitToast } from '@/components/ui/Toast';

type ToastInput = string | { title: string; message?: string };

function normalize(input: ToastInput): { title: string; message?: string } {
  return typeof input === 'string' ? { title: input } : input;
}

export const toast = {
  success(input: ToastInput) {
    const { title, message } = normalize(input);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    emitToast({ kind: 'success', title, message, duration: 2 });
  },
  error(input: ToastInput) {
    const { title, message } = normalize(input);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    emitToast({ kind: 'error', title, message, duration: 3 });
  },
  info(input: ToastInput) {
    const { title, message } = normalize(input);
    emitToast({ kind: 'info', title, message, duration: 2 });
  },
};
