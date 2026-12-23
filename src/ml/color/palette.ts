import { hexToRgb, rgbToLab, type Lab } from '@/ml/color/colorMath';

/**
 * Reference shades for each named wardrobe colour. Several anchors per name cover how a colour really photographs
 * (a white shirt in shade, washed denim, light blue), so nearest-anchor matching names the garment's colour the
 * way a person would. Ids match the wardrobe catalogue.
 */
const ANCHORS: Record<string, string[]> = {
  black: ['#111111', '#1F1F1F', '#2B2B2E', '#26282C'],
  white: ['#FFFFFF', '#F4F4F2', '#E9EAEC', '#DCDDE0'],
  grey: ['#9A9A9A', '#7A7B7E', '#B9BABC', '#5E5F62', '#C9CACC'],
  navy: ['#1F2A44', '#232F4F', '#1B2338', '#2C3A5E'],
  beige: ['#D8C8AE', '#C9B79A', '#D3C2A1', '#BFAE8E'],
  cream: ['#F1E9D8', '#EDE3CC', '#F5EEDD', '#E6DCC4'],
  brown: ['#6B4A35', '#7F5A3E', '#5A3B2A', '#8F6A4A', '#4A3226'],
  olive: ['#6B6B3A', '#5D6238', '#77744A', '#4F5230'],
  green: ['#3E7B4F', '#2E6B3F', '#5B9A6A', '#1F5233', '#7FB38C'],
  blue: ['#3F6FB5', '#5C7FA8', '#8FB2D9', '#4A6E96', '#36598A', '#6F8FB3'],
  burgundy: ['#6D1F2F', '#5A1A28', '#7E2A3A'],
  red: ['#C0392B', '#D33A2F', '#A8322A', '#E04B45'],
  pink: ['#E8A3B5', '#F0B8C6', '#D9879E', '#F4C9D3'],
  yellow: ['#E6C24A', '#F0D55E', '#D9B23A', '#F3E28F'],
  orange: ['#D9772B', '#E68A3A', '#C8652A'],
  purple: ['#6E4C9A', '#8A6BB0', '#5A3C80', '#B39BD0'],
};

export type PaletteAnchor = { id: string; lab: Lab };

export const PALETTE_ANCHORS: readonly PaletteAnchor[] = Object.entries(ANCHORS).flatMap(([id, hexes]) =>
  hexes.map((hex) => ({ id, lab: rgbToLab(hexToRgb(hex)) })),
);

/** Colours that pair with almost anything (treated differently from saturated colours by the stylist). */
export const NEUTRAL_COLORS: ReadonlySet<string> = new Set([
  'black',
  'white',
  'grey',
  'navy',
  'beige',
  'cream',
  'brown',
]);
