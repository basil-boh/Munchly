import { Box } from '@gluestack-ui/themed';
import type { ComponentProps, ReactNode } from 'react';
import { useMemo } from 'react';
import { View, type ViewStyle } from 'react-native';
import type { Edge } from 'react-native-safe-area-context';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ui } from '@/components/ui/theme';

function paddingForEdges(insets: ReturnType<typeof useSafeAreaInsets>, edges: Edge[]): ViewStyle {
  const s: ViewStyle = {};
  if (edges.includes('top')) s.paddingTop = insets.top;
  if (edges.includes('bottom')) s.paddingBottom = insets.bottom;
  if (edges.includes('left')) s.paddingLeft = insets.left;
  if (edges.includes('right')) s.paddingRight = insets.right;
  return s;
}

type BoxProps = ComponentProps<typeof Box>;

type Props = BoxProps & {
  children: ReactNode;
  /** `market` keeps white base; hero bands are added in-screen (e.g. marketplace). */
  variant?: 'default' | 'market';
  /** Default: top + bottom safe area (notch / home indicator / tab bar clearance). */
  safeAreaEdges?: Edge[];
};

export function Screen({
  children,
  variant = 'default',
  bg,
  safeAreaEdges = ['top', 'bottom'],
  ...rest
}: Props) {
  const insets = useSafeAreaInsets();
  const background = bg ?? (variant === 'market' ? ui.marketLightBg : ui.screenBg);
  const insetPadding = useMemo(() => paddingForEdges(insets, safeAreaEdges), [insets, safeAreaEdges]);

  return (
    <View style={[{ flex: 1, backgroundColor: background }, insetPadding]}>
      <Box flex={1} bg={background} {...rest}>
        {children}
      </Box>
    </View>
  );
}
