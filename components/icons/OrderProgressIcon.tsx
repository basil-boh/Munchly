import Svg, { Path } from 'react-native-svg';

import { ui } from '@/components/ui/theme';

type Props = {
  /** Icon size in dp (square). */
  height?: number;
  /** Defaults to marketplace header icon color (same as cart). */
  color?: string;
};

/** Chef hat — order progress entry in marketplace header (Lucide chef-hat paths, ISC). */
export function OrderProgressIcon({ height = 20, color = ui.marketCardPrice }: Props) {
  return (
    <Svg width={height} height={height} viewBox="0 0 24 24" fill="none">
      <Path
        d="M17 21a1 1 0 0 0 1-1v-5.35c0-.457.316-.844.727-1.041a4 4 0 0 0-2.134-7.589 5 5 0 0 0-9.186 0 4 4 0 0 0-2.134 7.588c.411.198.727.585.727 1.041V20a1 1 0 0 0 1 1Z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M6 17h12"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
