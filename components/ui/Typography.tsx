import { Heading as GHeading, Text } from '@gluestack-ui/themed';
import type { ComponentProps, ReactNode } from 'react';
import {
  Text as RNText,
  type StyleProp,
  type TextProps as RNTextProps,
  type TextStyle,
} from 'react-native';

import { ui } from '@/components/ui/theme';

type TextProps = ComponentProps<typeof Text>;

// ─────────────────────────────────────────────────────────────────────────────
// Legacy components (kept for back-compat with existing screens)
// ─────────────────────────────────────────────────────────────────────────────

export function ScreenTitle({
  children,
  tone = 'onLight',
  ...rest
}: { children: ReactNode; tone?: 'onDark' | 'onLight' } & TextProps) {
  const color = tone === 'onLight' ? ui.text : '#ffffff';
  return (
    <Text fontSize="$2xl" fontWeight="$extrabold" color={color} letterSpacing={-0.5} {...rest}>
      {children}
    </Text>
  );
}

export function ScreenSubtitle({
  children,
  tone = 'onLight',
  ...rest
}: { children: ReactNode; tone?: 'onDark' | 'onLight' } & TextProps) {
  const color = tone === 'onLight' ? ui.textMuted : 'rgba(255,255,255,0.85)';
  return (
    <Text fontSize="$md" lineHeight="$lg" color={color} mt="$2" maxWidth={520} {...rest}>
      {children}
    </Text>
  );
}

export function SectionLabel({ children, ...rest }: { children: ReactNode } & TextProps) {
  return (
    <Text fontWeight="$semibold" color={ui.label} mb="$2" {...rest}>
      {children}
    </Text>
  );
}

export function MutedText({ children, ...rest }: { children: ReactNode } & TextProps) {
  return (
    <Text color={ui.textMuted} fontSize="$sm" lineHeight="$md" {...rest}>
      {children}
    </Text>
  );
}

export function ErrorText({ children, ...rest }: { children: ReactNode } & TextProps) {
  return (
    <Text color="$error600" mx="$4" mt="$2" fontSize="$sm" {...rest}>
      {children}
    </Text>
  );
}

export function CardHeading({ children, ...rest }: { children: ReactNode } & ComponentProps<typeof GHeading>) {
  return (
    <GHeading size="sm" color={ui.text} {...rest}>
      {children}
    </GHeading>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Unified type scale
// New screens (and refactors) should use these components instead of inline
// fontSize/fontWeight values. Snap to the scale — don't introduce new sizes.
//
//   Display    32 / 700 / -0.6   — splash heroes, marketing only
//   Title      24 / 700 / -0.4   — page-level titles
//   Heading    18 / 600 / -0.2   — section headers, card titles, nav titles
//   Body       16 / 400 /  0     — default reading text, inputs, list items
//   Secondary  14 / 400 /  0     — secondary info, helper copy, metadata
//   Caption    12 / 500 / +0.2   — labels, timestamps, counts
//
// Tones: ink (primary), body (secondary text), muted (tertiary), accent
// (interactive), danger (errors), inverse (white on dark backgrounds).
// ─────────────────────────────────────────────────────────────────────────────

export type Tone = 'ink' | 'body' | 'muted' | 'accent' | 'danger' | 'inverse';

const TONE_COLORS: Record<Tone, string> = {
  ink: '#1C1917',
  body: '#57534E',
  muted: '#8B8682',
  accent: ui.accent,
  danger: ui.danger,
  inverse: '#FFFFFF',
};

const SCALE = {
  display: { fontSize: 32, lineHeight: 38, fontWeight: '700' as const, letterSpacing: -0.6 },
  title: { fontSize: 24, lineHeight: 30, fontWeight: '700' as const, letterSpacing: -0.4 },
  heading: { fontSize: 18, lineHeight: 24, fontWeight: '600' as const, letterSpacing: -0.2 },
  body: { fontSize: 16, lineHeight: 22, fontWeight: '400' as const, letterSpacing: 0 },
  secondary: { fontSize: 14, lineHeight: 20, fontWeight: '400' as const, letterSpacing: 0 },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500' as const, letterSpacing: 0.2 },
};

type ScaleProps = Omit<RNTextProps, 'style'> & {
  children: ReactNode;
  tone?: Tone;
  /** Override the scale's default weight — '400' | '500' | '600' | '700' | '800'. */
  weight?: '400' | '500' | '600' | '700' | '800';
  style?: StyleProp<TextStyle>;
};

function ScaledText({
  scale,
  tone = 'ink',
  weight,
  children,
  style,
  ...rest
}: ScaleProps & { scale: keyof typeof SCALE }) {
  const base = SCALE[scale];
  return (
    <RNText
      {...rest}
      style={[
        { ...base, color: TONE_COLORS[tone], ...(weight ? { fontWeight: weight } : null) },
        style,
      ]}>
      {children}
    </RNText>
  );
}

export const Display = (p: ScaleProps) => <ScaledText {...p} scale="display" />;
export const Title = (p: ScaleProps) => <ScaledText {...p} scale="title" />;
export const Heading = (p: ScaleProps) => <ScaledText {...p} scale="heading" />;
export const Body = (p: ScaleProps) => <ScaledText {...p} scale="body" />;
export const Secondary = (p: ScaleProps) => <ScaledText {...p} scale="secondary" />;
export const Caption = (p: ScaleProps) => <ScaledText {...p} scale="caption" />;
