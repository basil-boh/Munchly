import { StyleSheet, Text, View, type ViewStyle } from 'react-native';

type Props = {
  count: number;
  style?: ViewStyle | ViewStyle[];
  /** If true, renders only a dot (no number). */
  dotOnly?: boolean;
};

/** Small red pill badge for unread counts; nothing renders when count is 0. */
export function UnreadBadge({ count, style, dotOnly = false }: Props) {
  if (!count || count <= 0) return null;
  if (dotOnly) {
    return <View style={[styles.dot, style]} pointerEvents="none" />;
  }
  const label = count > 99 ? '99+' : String(count);
  return (
    <View style={[styles.pill, count >= 10 && styles.pillWide, style]} pointerEvents="none">
      <Text style={styles.pillText} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const BADGE_BG = '#E11D48';
const BADGE_FG = '#FFFFFF';

const styles = StyleSheet.create({
  pill: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: 9,
    backgroundColor: BADGE_BG,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillWide: {
    minWidth: 22,
    paddingHorizontal: 6,
  },
  pillText: {
    color: BADGE_FG,
    fontSize: 11,
    fontWeight: '800',
    lineHeight: 14,
    textAlign: 'center',
    includeFontPadding: false,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: BADGE_BG,
  },
});
