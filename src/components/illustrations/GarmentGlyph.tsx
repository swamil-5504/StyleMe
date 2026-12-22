import Svg, { Path } from 'react-native-svg';

import { colors } from '@/theme/tokens';

export type GarmentKind = 'tee' | 'trousers' | 'shoe' | 'jacket';

const paths: Record<GarmentKind, string> = {
  tee: 'M30 14 L18 20 L8 34 L18 40 L22 34 L22 70 L58 70 L58 34 L62 40 L72 34 L62 20 L50 14 Q40 22 30 14 Z',
  trousers: 'M24 10 L56 10 L60 72 L46 72 L40 30 L34 72 L20 72 Z',
  shoe: 'M8 50 L10 36 Q22 38 30 30 L38 32 Q46 44 66 46 Q74 48 74 56 L74 60 L8 60 Z',
  jacket: 'M30 12 L20 16 L10 30 L12 70 L24 70 L24 40 L26 72 L54 72 L56 40 L56 70 L68 70 L70 30 L60 16 L50 12 L40 30 Z',
};

type Props = { kind: GarmentKind; size?: number; color?: string };

/** Minimal line drawing of a garment, used in illustrations and empty states. */
export function GarmentGlyph({ kind, size = 80, color = colors.text }: Props) {
  return (
    <Svg width={size} height={size} viewBox="0 0 80 80" accessibilityElementsHidden importantForAccessibility="no">
      <Path d={paths[kind]} fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" />
    </Svg>
  );
}
