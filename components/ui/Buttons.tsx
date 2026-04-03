import { Button, ButtonSpinner, ButtonText, Pressable, Text } from '@gluestack-ui/themed';
import type { ComponentProps, ReactNode } from 'react';

import { ui } from '@/components/ui/theme';

type BtnProps = Omit<ComponentProps<typeof Button>, 'children'> & {
  children: ReactNode;
  loading?: boolean;
};

export function PrimaryButton({ children, loading, isDisabled, ...rest }: BtnProps) {
  return (
    <Button
      action="primary"
      variant="solid"
      bg={ui.accent}
      $pressed={{ bg: ui.accentHover, opacity: 0.95 }}
      isDisabled={isDisabled || loading}
      size="lg"
      {...rest}>
      {loading ? (
        <ButtonSpinner color={ui.accentText} />
      ) : (
        <ButtonText color={ui.accentText} fontWeight="$bold" lineHeight={22}>
          {children}
        </ButtonText>
      )}
    </Button>
  );
}

export function OutlineButton({ children, ...rest }: BtnProps) {
  return (
    <Button
      variant="outline"
      size="lg"
      w="$full"
      borderColor={ui.accent}
      bg="transparent"
      $pressed={{ bg: ui.accentMuted }}
      {...rest}>
      <ButtonText color={ui.accent} fontWeight="$semibold">
        {children}
      </ButtonText>
    </Button>
  );
}

export function GhostDangerButton({ children, onPress, ...rest }: { children: ReactNode; onPress?: () => void } & ComponentProps<typeof Button>) {
  return (
    <Button variant="link" size="sm" onPress={onPress} {...rest}>
      <ButtonText color={ui.danger} fontWeight="$semibold">
        {children}
      </ButtonText>
    </Button>
  );
}

export function BackLink({ label, onPress }: { label?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} px="$4" py="$2" alignSelf="flex-start" accessibilityRole="button" accessibilityLabel="Go back">
      <Text color={ui.accent} fontSize="$md" fontWeight="$semibold">
        ‹ {label ?? 'Back'}
      </Text>
    </Pressable>
  );
}
