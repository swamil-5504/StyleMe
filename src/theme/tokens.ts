import { Platform } from 'react-native';

/**
 * StyleMe design tokens. Every colour, spacing step, radius and type style used by the app
 * comes from here so the visual identity stays consistent across screens and platforms.
 */
export const colors = {
  background: '#FAF9F6',
  surface: '#F1F0ED',
  surfaceRaised: '#FFFFFF',
  garmentBackdrop: '#E9E9E9',
  text: '#222222',
  textMuted: '#777777',
  textSubtle: '#A3A19C',
  border: '#E3E1DC',
  accent: '#8A5A44',
  accentSoft: '#EFE5DE',
  onAccent: '#FAF9F6',
  ink: '#222222',
  onInk: '#FAF9F6',
  danger: '#B3261E',
  success: '#3B6E4F',
} as const;

export type ColorToken = keyof typeof colors;

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

export const radius = {
  sm: 8,
  md: 14,
  lg: 20,
  xl: 28,
  pill: 999,
} as const;

const serif = Platform.select({ ios: 'ui-serif', android: 'serif', default: 'Georgia, serif' });
const sans = Platform.select({ ios: 'system-ui', android: 'sans-serif', default: 'system-ui, sans-serif' });

export const fonts = { serif, sans } as const;

export const typography = {
  display: { fontFamily: serif, fontSize: 40, lineHeight: 46, letterSpacing: -0.5, fontWeight: '400' },
  title: { fontFamily: serif, fontSize: 28, lineHeight: 34, letterSpacing: -0.3, fontWeight: '400' },
  heading: { fontFamily: sans, fontSize: 18, lineHeight: 24, fontWeight: '600' },
  body: { fontFamily: sans, fontSize: 16, lineHeight: 23, fontWeight: '400' },
  bodyStrong: { fontFamily: sans, fontSize: 16, lineHeight: 23, fontWeight: '600' },
  caption: { fontFamily: sans, fontSize: 13, lineHeight: 18, fontWeight: '400' },
  overline: {
    fontFamily: sans,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '600',
    letterSpacing: 1.6,
    textTransform: 'uppercase',
  },
} as const;

export type TypographyVariant = keyof typeof typography;

export const shadow = {
  card: Platform.select({
    ios: { shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 12, shadowOffset: { width: 0, height: 4 } },
    android: { elevation: 2 },
    default: { boxShadow: '0 4px 12px rgba(0,0,0,0.06)' },
  }),
} as const;

/** Minimum touch target recommended by Apple HIG and Material guidelines. */
export const minTouchTarget = 44;
