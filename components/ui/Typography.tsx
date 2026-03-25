import { Heading, Text } from '@gluestack-ui/themed';
import type { ComponentProps, ReactNode } from 'react';

import { ui } from '@/components/ui/theme';

type TextProps = ComponentProps<typeof Text>;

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

export function CardHeading({ children, ...rest }: { children: ReactNode } & ComponentProps<typeof Heading>) {
  return (
    <Heading size="sm" color={ui.text} {...rest}>
      {children}
    </Heading>
  );
}
