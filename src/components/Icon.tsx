import Svg, { Circle, Path } from 'react-native-svg';

import { colors } from '@/theme/tokens';

/** Line icons drawn on a 24x24 grid (stroke 1.6) so they render identically on iOS, Android and web. */
const PATHS = {
  heart: 'M12 20.5s-7.5-4.6-7.5-10.1A4.4 4.4 0 0 1 12 7.6a4.4 4.4 0 0 1 7.5 2.8c0 5.5-7.5 10.1-7.5 10.1z',
  plus: 'M12 5v14M5 12h14',
  search: 'M10.5 17a6.5 6.5 0 1 1 0-13 6.5 6.5 0 0 1 0 13zM15.5 15.5 20 20',
  sliders: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6 6 18',
  camera:
    'M4 8.5A1.5 1.5 0 0 1 5.5 7h2.3l1.4-2h5.6l1.4 2h2.3A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5zM12 16a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z',
  images:
    'M7 4h12a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zM6 13l4-4 4 4 2-2 4 4M4 8v11a1 1 0 0 0 1 1h12',
  trash: 'M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12M10.5 10.5v5.5M13.5 10.5v5.5',
  edit: 'M5 19h3.5L18 9.5 14.5 6 5 15.5zM13 7.5l3.5 3.5',
  flip: 'M4 12a8 8 0 0 1 14-5.3M18 4v3h-3M20 12a8 8 0 0 1-14 5.3M6 20v-3h3',
  back: 'M15 5l-7 7 7 7',
  bookmark: 'M7 4h10a1 1 0 0 1 1 1v15l-6-4-6 4V5a1 1 0 0 1 1-1z',
  'thumb-down': 'M10 15v4a2 2 0 0 0 2 2l3.5-7V4H7.6a2 2 0 0 0-2 1.6l-1.4 7A2 2 0 0 0 6.2 15zM15.5 4H19v10h-3.5',
  refresh: 'M20 11a8 8 0 0 0-14.6-4.4M4 4v3h3M4 13a8 8 0 0 0 14.6 4.4M20 20v-3h-3',
  swap: 'M7 7h12l-3-3M17 17H5l3 3',
  forward: 'M9 5l7 7-7 7',
} as const;

export type IconName = keyof typeof PATHS | 'heart-fill' | 'bookmark-fill' | 'dot';

type Props = { name: IconName; size?: number; color?: string };

export function Icon({ name, size = 22, color = colors.text }: Props) {
  if (name === 'dot') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Circle cx={12} cy={12} r={4} fill={color} />
      </Svg>
    );
  }
  const filled = name === 'heart-fill' || name === 'bookmark-fill';
  const d = PATHS[name === 'heart-fill' ? 'heart' : name === 'bookmark-fill' ? 'bookmark' : name];
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
      <Path
        d={d}
        fill={filled ? color : 'none'}
        stroke={color}
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
