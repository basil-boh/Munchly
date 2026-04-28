import { useEffect } from 'react';
import { TextInput, type StyleProp, type TextStyle } from 'react-native';
import Animated, {
  Easing,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

const AnimatedTextInput = Animated.createAnimatedComponent(TextInput);

/**
 * Worklet formatter — turns a numeric value into the string the TextInput
 * displays each frame. Lives on the UI thread, so any helper it calls must
 * also be a worklet (or a built-in like Math.*).
 */
type WorkletFormatter = (v: number) => string;

/** Built-in worklet that renders an integer (rounded). */
function formatIntWorklet(v: number): string {
  'worklet';
  return Math.round(v).toString();
}

/** Built-in worklet that renders cents → "S$1,234.56". */
function formatSgdCentsWorklet(cents: number): string {
  'worklet';
  const rounded = Math.round(cents);
  const sign = rounded < 0 ? '-' : '';
  const abs = Math.abs(rounded);
  const whole = Math.floor(abs / 100);
  const dec = abs % 100;
  const wholeStr = whole.toString();
  let withCommas = '';
  const len = wholeStr.length;
  for (let i = 0; i < len; i++) {
    if (i > 0 && (len - i) % 3 === 0) withCommas += ',';
    withCommas += wholeStr[i];
  }
  const decStr = dec < 10 ? `0${dec}` : `${dec}`;
  return `${sign}S$${withCommas}.${decStr}`;
}

type Props = {
  /** Target numeric value. */
  value: number;
  /**
   * Either a built-in formatter ('int' | 'sgdCents') or a custom worklet.
   * Custom worklets MUST start with `'worklet';` and only use UI-thread-safe
   * APIs (Math.*, basic string ops). Avoid Intl.NumberFormat.
   */
  format: 'int' | 'sgdCents' | WorkletFormatter;
  /** Animation duration in ms. */
  duration?: number;
  /** Whether to start from 0 on first render. Defaults to true. */
  animateFromZero?: boolean;
  style?: StyleProp<TextStyle>;
};

/**
 * Counts a number up from 0 → value when mounted (or whenever value changes),
 * driven on the UI thread via useAnimatedProps. Used for revenue / counts on
 * the seller dashboard.
 */
export function AnimatedNumber({
  value,
  format,
  duration = 600,
  animateFromZero = true,
  style,
}: Props) {
  const progress = useSharedValue(animateFromZero ? 0 : value);

  useEffect(() => {
    progress.value = withTiming(value, {
      duration,
      easing: Easing.out(Easing.cubic),
    });
  }, [value, duration, progress]);

  const animatedProps = useAnimatedProps(() => {
    let text: string;
    if (format === 'int') {
      text = formatIntWorklet(progress.value);
    } else if (format === 'sgdCents') {
      text = formatSgdCentsWorklet(progress.value);
    } else {
      text = format(progress.value);
    }
    return { text, defaultValue: text };
  });

  const initial =
    format === 'int'
      ? formatIntWorklet(animateFromZero ? 0 : value)
      : format === 'sgdCents'
        ? formatSgdCentsWorklet(animateFromZero ? 0 : value)
        : format(animateFromZero ? 0 : value);

  return (
    <AnimatedTextInput
      editable={false}
      defaultValue={initial}
      animatedProps={animatedProps as never}
      style={style}
      pointerEvents="none"
      allowFontScaling
    />
  );
}
