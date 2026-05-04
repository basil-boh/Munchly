import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';

export type StatusModalKind = 'success' | 'error' | 'info';

const SUCCESS_GREEN = '#15803D';
const ERROR_RED = '#DC2626';
const INFO_BLUE = '#1D4ED8';
const INK = '#201A18';
const BODY = '#58423A';

type Props = {
  visible: boolean;
  kind: StatusModalKind;
  title: string;
  message?: string;
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  onClose: () => void;
};

export function StatusModal({
  visible,
  kind,
  title,
  message,
  primaryActionLabel,
  onPrimaryAction,
  secondaryActionLabel,
  onSecondaryAction,
  onClose,
}: Props) {
  const scale = useSharedValue(0.85);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      scale.value = 0.85;
      opacity.value = 0;
      opacity.value = withTiming(1, { duration: 160 });
      scale.value = withSpring(1, { damping: 18, stiffness: 240, mass: 0.7 });
      void Haptics.notificationAsync(
        kind === 'success'
          ? Haptics.NotificationFeedbackType.Success
          : kind === 'error'
            ? Haptics.NotificationFeedbackType.Warning
            : Haptics.NotificationFeedbackType.Success,
      );
    }
  }, [visible, kind, scale, opacity]);

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  const iconName: keyof typeof Ionicons.glyphMap =
    kind === 'success'
      ? 'checkmark-circle'
      : kind === 'error'
        ? 'close-circle'
        : 'information-circle';
  const iconColor =
    kind === 'success' ? SUCCESS_GREEN : kind === 'error' ? ERROR_RED : INFO_BLUE;
  const iconBg =
    kind === 'success' ? '#DCFCE7' : kind === 'error' ? '#FEE2E2' : '#DBEAFE';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Dismiss">
        <Animated.View style={[styles.card, animatedStyle]}>
          <Pressable onPress={(e) => e.stopPropagation()} style={styles.cardInner}>
            <View style={[styles.iconWrap, { backgroundColor: iconBg }]}>
              <Ionicons name={iconName} size={56} color={iconColor} />
            </View>
            <Text style={styles.title} numberOfLines={3}>
              {title}
            </Text>
            {message ? (
              <Text style={styles.message} numberOfLines={6}>
                {message}
              </Text>
            ) : null}
            <View style={styles.actions}>
              {primaryActionLabel && onPrimaryAction ? (
                <Pressable
                  onPress={onPrimaryAction}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    { backgroundColor: kind === 'error' ? ERROR_RED : INK },
                    pressed && { opacity: 0.88 },
                  ]}>
                  <Text style={styles.primaryBtnText}>{primaryActionLabel}</Text>
                </Pressable>
              ) : null}
              {secondaryActionLabel && onSecondaryAction ? (
                <Pressable
                  onPress={onSecondaryAction}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.secondaryBtn, pressed && { opacity: 0.7 }]}>
                  <Text style={styles.secondaryBtnText}>{secondaryActionLabel}</Text>
                </Pressable>
              ) : null}
              {!primaryActionLabel && !secondaryActionLabel ? (
                <Pressable
                  onPress={onClose}
                  accessibilityRole="button"
                  style={({ pressed }) => [
                    styles.primaryBtn,
                    { backgroundColor: INK },
                    pressed && { opacity: 0.88 },
                  ]}>
                  <Text style={styles.primaryBtnText}>Done</Text>
                </Pressable>
              ) : null}
            </View>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
  },
  cardInner: {
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    paddingTop: 28,
    paddingBottom: 22,
    paddingHorizontal: 24,
    shadowColor: INK,
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.22,
    shadowRadius: 32,
    elevation: 14,
  },
  iconWrap: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: INK,
    textAlign: 'center',
    letterSpacing: -0.2,
  },
  message: {
    marginTop: 8,
    fontSize: 14,
    color: BODY,
    textAlign: 'center',
    lineHeight: 20,
  },
  actions: {
    width: '100%',
    marginTop: 22,
    gap: 10,
  },
  primaryBtn: {
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
    letterSpacing: -0.1,
  },
  secondaryBtn: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: {
    color: BODY,
    fontWeight: '600',
    fontSize: 14,
  },
});
