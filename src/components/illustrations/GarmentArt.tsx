import Svg, { Defs, Ellipse, G, LinearGradient, Path, Stop } from 'react-native-svg';

/**
 * Flat-lay fashion illustrations of a garment type in a given colour. Used for pieces that are not photos: ideas
 * ("to find") and sample-catalogue items. Always shown with a label saying what they are, never as a product photo.
 */
export type ArtKind =
  | 'tee'
  | 'shirt'
  | 'polo'
  | 'hoodie'
  | 'sweater'
  | 'jacket'
  | 'coat'
  | 'jeans'
  | 'trousers'
  | 'shorts'
  | 'skirt'
  | 'dress'
  | 'sneakers'
  | 'boots'
  | 'formal'
  | 'sandals'
  | 'bag';

const CATEGORY_ART: Record<string, ArtKind> = {
  tshirt: 'tee',
  shirt: 'shirt',
  polo: 'polo',
  hoodie: 'hoodie',
  sweater: 'sweater',
  jacket: 'jacket',
  coat: 'coat',
  jeans: 'jeans',
  trousers: 'trousers',
  shorts: 'shorts',
  skirt: 'skirt',
  dress: 'dress',
  sneakers: 'sneakers',
  boots: 'boots',
  'formal-shoes': 'formal',
  sandals: 'sandals',
  accessory: 'bag',
};

export const artFor = (category: string): ArtKind => CATEGORY_ART[category] ?? 'tee';

/** Body outline (filled) and detail lines (seams, pockets, collars) in a 100 × 110 box. */
const ART: Record<ArtKind, { body: string; details: string[] }> = {
  tee: {
    body: 'M36 14 Q50 22 64 14 L84 22 L94 40 L80 46 L76 40 L76 98 Q50 101 24 98 L24 40 L20 46 L6 40 L16 22 Z',
    details: ['M36 14 Q50 26 64 14', 'M24 40 L24 46', 'M76 40 L76 46'],
  },
  shirt: {
    body: 'M38 12 L50 20 L62 12 L82 20 L94 60 L82 63 L76 40 L76 100 L24 100 L24 40 L18 63 L6 60 L18 20 Z',
    details: [
      'M38 12 L44 24 L50 20 L56 24 L62 12',
      'M50 22 L50 100',
      'M50 34 h0.1 M50 48 h0.1 M50 62 h0.1 M50 76 h0.1 M50 90 h0.1',
      'M30 34 h10 v8 h-10 z',
    ],
  },
  polo: {
    body: 'M37 13 L50 19 L63 13 L84 22 L94 40 L80 46 L76 40 L76 98 L24 98 L24 40 L20 46 L6 40 L16 22 Z',
    details: ['M37 13 L43 22 L50 19 L57 22 L63 13', 'M50 20 L50 36', 'M50 26 h0.1 M50 32 h0.1'],
  },
  hoodie: {
    body: 'M34 16 Q34 2 50 2 Q66 2 66 16 L84 24 L96 84 L84 86 L76 46 L76 100 L24 100 L24 46 L16 86 L4 84 L16 24 Z',
    details: ['M38 18 Q50 30 62 18', 'M44 24 L44 40 M56 24 L56 40', 'M34 72 L66 72 L62 90 L38 90 Z', 'M24 96 L76 96'],
  },
  sweater: {
    body: 'M36 12 Q50 20 64 12 L84 22 L96 88 L84 90 L76 44 L76 100 L24 100 L24 44 L16 90 L4 88 L16 22 Z',
    details: ['M36 12 Q50 24 64 12', 'M24 94 L76 94', 'M5 84 L16 86 M95 84 L84 86', 'M50 30 L50 30.1'],
  },
  jacket: {
    body: 'M36 10 L50 26 L64 10 L84 18 L96 86 L84 88 L76 46 L78 102 L22 102 L24 46 L16 88 L4 86 L16 18 Z',
    details: [
      'M36 10 L44 40 L50 26 L56 40 L64 10',
      'M50 26 L50 102',
      'M28 64 h12 M60 64 h12',
      'M54 50 h0.1 M54 66 h0.1 M54 82 h0.1',
    ],
  },
  coat: {
    body: 'M36 6 L50 22 L64 6 L84 14 L96 90 L84 92 L78 46 L82 108 L18 108 L22 46 L16 92 L4 90 L16 14 Z',
    details: ['M36 6 L44 38 L50 22 L56 38 L64 6', 'M52 22 L52 108', 'M26 70 h12 M62 70 h12', 'M30 46 L70 46'],
  },
  jeans: {
    body: 'M24 4 L76 4 L84 104 L58 104 L50 34 L42 104 L16 104 Z',
    details: [
      'M24 12 L76 12',
      'M50 12 L50 34',
      'M28 12 Q30 24 42 24',
      'M72 12 Q70 24 58 24',
      'M20 96 L42 96 M58 96 L80 96',
    ],
  },
  trousers: {
    body: 'M26 4 L74 4 L82 106 L58 106 L50 32 L42 106 L18 106 Z',
    details: ['M26 11 L74 11', 'M50 11 L50 32', 'M36 14 L32 106 M64 14 L68 106'],
  },
  shorts: {
    body: 'M20 22 L80 22 L88 80 L56 84 L50 52 L44 84 L12 80 Z',
    details: ['M20 30 L80 30', 'M50 30 L50 52', 'M24 30 Q28 42 40 42 M76 30 Q72 42 60 42'],
  },
  skirt: {
    body: 'M30 18 L70 18 L90 92 Q50 100 10 92 Z',
    details: ['M30 26 L70 26', 'M42 26 L34 94 M58 26 L66 94'],
  },
  dress: {
    body: 'M38 4 L44 4 Q50 14 56 4 L62 4 L64 26 Q72 36 70 46 L90 104 Q50 110 10 104 L30 46 Q28 36 36 26 Z',
    details: ['M30 46 Q50 52 70 46', 'M44 4 Q50 16 56 4'],
  },
  sneakers: {
    body: 'M6 70 L8 50 Q22 52 32 42 L44 44 Q56 60 82 62 Q96 64 96 76 L96 82 L6 82 Z',
    details: ['M6 76 L96 76', 'M34 48 L42 58 M40 46 L48 56 M46 50 L52 58', 'M60 64 Q66 70 78 68'],
  },
  boots: {
    body: 'M20 10 L48 10 L50 56 Q66 62 86 66 Q96 70 96 82 L96 90 L18 90 L18 60 Z',
    details: ['M18 84 L96 84', 'M20 22 L48 22', 'M46 30 L46 56'],
  },
  formal: {
    body: 'M6 72 L10 58 Q26 60 36 52 L48 54 Q62 64 86 64 Q98 66 96 78 L94 84 L8 84 Z',
    details: ['M8 80 L94 80', 'M36 54 Q44 62 52 60', 'M20 84 L20 90 L30 90 L30 84'],
  },
  sandals: {
    body: 'M8 74 Q8 66 20 66 L84 66 Q96 66 96 74 L96 82 L8 82 Z',
    details: ['M30 66 Q40 46 54 50 Q66 54 70 66', 'M44 66 L52 52'],
  },
  bag: {
    body: 'M18 40 L82 40 L90 100 L10 100 Z',
    details: ['M34 40 Q34 14 50 14 Q66 14 66 40', 'M18 52 L82 52', 'M46 58 h8 v6 h-8 z'],
  },
};

function shade(hex: string, amount: number): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const ch = (v: number) =>
    Math.max(0, Math.min(255, Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount)));
  const r = ch((n >> 16) & 255);
  const g = ch((n >> 8) & 255);
  const b = ch(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

const luminance = (hex: string) => {
  const n = parseInt(hex.replace('#', ''), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};

type Props = { kind: ArtKind; color: string; size?: number; id: string };

export function GarmentArt({ kind, color, size = 120, id }: Props) {
  const art = ART[kind];
  const light = luminance(color) > 0.8;
  const outline = light ? '#B9B4AC' : shade(color, -0.35);
  const detail = luminance(color) < 0.25 ? shade(color, 0.35) : shade(color, -0.25);
  const gid = `g-${id.replace(/[^a-zA-Z0-9]/g, '')}`;
  return (
    <Svg width={size} height={size * 1.1} viewBox="0 0 100 110">
      <Defs>
        <LinearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={shade(color, 0.12)} />
          <Stop offset="1" stopColor={shade(color, -0.12)} />
        </LinearGradient>
      </Defs>
      <Ellipse cx="50" cy="106" rx="34" ry="3" fill="#000" opacity={0.08} />
      <G>
        <Path d={art.body} fill={`url(#${gid})`} stroke={outline} strokeWidth={1.2} strokeLinejoin="round" />
        {art.details.map((d) => (
          <Path key={d} d={d} fill="none" stroke={detail} strokeWidth={1} strokeLinecap="round" opacity={0.75} />
        ))}
      </G>
    </Svg>
  );
}
