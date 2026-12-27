import { COLORS } from '@/features/profile/preferences';
import { hexToLch, hueDistance, type LCh } from '@/ml/color/colorMath';
import { NEUTRAL_COLORS } from '@/ml/color/palette';

import { MAIN_ROLES } from './roles';
import type { FactorResult, OutfitPiece, OutfitRole } from './types';
import { clamp, weightedMean } from './util';

/**
 * Colour harmony (0–100). Pairwise colour relations between the main pieces, weighted by how much the two pieces
 * are seen together, plus outfit-level rules (number of saturated colours, bold patterns). Neutrals are treated
 * differently from saturated colours: they pair with almost anything. Colour relations use CIELAB LCh, so "hue
 * distance" matches perceived colour rather than RGB.
 */

const LABEL: Record<string, string> = Object.fromEntries(COLORS.map((c) => [c.id, c.label.toLowerCase()]));
const LCH: Record<string, LCh> = Object.fromEntries(COLORS.map((c) => [c.id, hexToLch(c.hex)]));

/** Well-known pairs, both orders. Scores reflect how established the pairing is in menswear and womenswear. */
const CLASSIC: Record<string, [number, string]> = {};
function classic(a: string, b: string, score: number, reason: string) {
  CLASSIC[`${a}|${b}`] = [score, reason];
  CLASSIC[`${b}|${a}`] = [score, reason];
}
classic('navy', 'beige', 95, 'Navy and beige are a classic, balanced pairing');
classic('black', 'white', 93, 'Black and white give a crisp, high-contrast look');
classic('navy', 'white', 93, 'Navy and white are clean and timeless');
classic('brown', 'cream', 92, 'Brown and cream make a warm, tonal pairing');
classic('grey', 'black', 89, 'Grey and black keep it sleek and understated');
classic('beige', 'white', 89, 'Beige and white keep it light and fresh');
classic('navy', 'grey', 87, 'Navy and grey are a quiet, polished combination');
classic('brown', 'beige', 88, 'Brown and beige build an earthy, tonal look');
classic('olive', 'beige', 90, 'Olive and beige are a relaxed earth-tone pairing');
classic('olive', 'black', 86, 'Olive and black feel utilitarian and modern');
classic('olive', 'white', 87, 'Olive and white keep earth tones fresh');
classic('burgundy', 'navy', 88, 'Burgundy and navy are rich and refined');
classic('burgundy', 'grey', 87, 'Burgundy adds depth against grey');
classic('blue', 'white', 91, 'Blue and white are fresh and easy');
classic('blue', 'beige', 89, 'Blue and beige are a soft, warm-cool balance');
classic('blue', 'navy', 85, 'Blue and navy build a tonal blue look');
classic('pink', 'navy', 87, 'Pink lifts navy without clashing');
classic('pink', 'grey', 86, 'Pink and grey are soft and modern');
classic('cream', 'black', 88, 'Cream softens black');
classic('brown', 'black', 66, 'Brown and black can look muddy together');
classic('navy', 'black', 70, 'Navy and black are close in depth and can read as a mismatch');

/** Denim blue counts as a neutral: blue jeans pair like a neutral. */
function isNeutral(color: string, category: string | undefined): boolean {
  return NEUTRAL_COLORS.has(color) || (color === 'blue' && category === 'jeans');
}

/** How much each pair of roles is seen together. */
const PAIR_WEIGHT: Partial<Record<`${OutfitRole}|${OutfitRole}`, number>> = {
  'top|bottom': 1,
  'outerwear|top': 0.8,
  'outerwear|bottom': 0.7,
  'outerwear|dress': 0.9,
  'top|shoes': 0.4,
  'bottom|shoes': 0.7,
  'dress|shoes': 0.8,
  'outerwear|shoes': 0.5,
};
function pairWeight(a: OutfitRole, b: OutfitRole): number {
  return PAIR_WEIGHT[`${a}|${b}`] ?? PAIR_WEIGHT[`${b}|${a}`] ?? 0.3;
}

type Pair = { score: number; reason?: string; caveat?: string };

const label = (id: string, category?: string) =>
  id === 'blue' && category === 'jeans' ? 'denim blue' : (LABEL[id] ?? id);

/** Pure colour relation between two named colours (exported for tests). */
export function colorPair(a: string, b: string, catA?: string, catB?: string): Pair {
  if (a === 'multicolour' || b === 'multicolour') {
    const other = a === 'multicolour' ? b : a;
    const otherCat = a === 'multicolour' ? catB : catA;
    return isNeutral(other, otherCat)
      ? { score: 82, reason: `A neutral ${label(other, otherCat)} grounds the multicolour piece` }
      : { score: 62, caveat: 'A multicolour piece with another strong colour can look busy' };
  }
  const known = CLASSIC[`${a}|${b}`];
  if (known) {
    return known[0] >= 80 ? { score: known[0], reason: known[1] } : { score: known[0], caveat: known[1] };
  }
  const nA = isNeutral(a, catA);
  const nB = isNeutral(b, catB);
  if (a === b) {
    return nA
      ? { score: 84, reason: `All-${label(a, catA)} pieces give a clean tonal look` }
      : { score: 80, reason: `Head-to-toe ${label(a, catA)} makes a bold monochrome statement` };
  }
  if (nA && nB) return { score: 85, reason: 'A neutral palette keeps it balanced' };
  if (nA || nB) {
    const [neutral, accent, nCat, aCat] = nA ? [a, b, catA, catB] : [b, a, catB, catA];
    return {
      score: 87,
      reason: `The ${label(accent, aCat)} piece stands out against ${label(neutral, nCat)}`,
    };
  }
  const la = LCH[a];
  const lb = LCH[b];
  if (!la || !lb) return { score: 70 };
  const dh = hueDistance(la.h, lb.h);
  const muted = Math.min(la.c, lb.c) < 40;
  if (dh < 30) return { score: 82, reason: `${cap(label(a))} and ${label(b)} sit side by side on the colour wheel` };
  if (dh > 150) {
    return muted
      ? { score: 76, reason: `${cap(label(a))} and ${label(b)} are complementary; the muted one keeps it wearable` }
      : { score: 64, caveat: `${cap(label(a))} and ${label(b)} are both strong complementary colours` };
  }
  if (dh >= 100 && dh <= 140) return { score: 70, reason: `${cap(label(a))} and ${label(b)} form a triadic accent` };
  return { score: 56, caveat: `${cap(label(a))} and ${label(b)} compete for attention` };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const BOLD_PATTERNS = new Set(['striped', 'checked', 'floral', 'graphic', 'printed']);

export function colorHarmony(pieces: readonly OutfitPiece[]): FactorResult {
  const main = pieces.filter((p) => MAIN_ROLES.has(p.role));
  const reasons: string[] = [];
  const caveats: string[] = [];
  const pairs: [number, number][] = [];
  const seen = new Set<string>();

  for (let i = 0; i < main.length; i++) {
    for (let j = i + 1; j < main.length; j++) {
      const a = main[i];
      const b = main[j];
      const ca = a.item.primaryColor;
      const cb = b.item.primaryColor;
      const w = pairWeight(a.role, b.role);
      if (!ca || !cb) {
        pairs.push([72, w * 0.5]); // unknown colour: neutral evidence, low weight
        continue;
      }
      const pair = colorPair(ca, cb, a.item.category, b.item.category);
      pairs.push([pair.score, w]);
      // Collect the reasons of the pairs that matter most (heavier pairs first).
      const text = pair.reason ?? pair.caveat;
      if (text && !seen.has(text) && w >= 0.7) {
        seen.add(text);
        (pair.reason ? reasons : caveats).push(text);
      }
    }
  }

  // Accessories: a light check against the outfit's main colours.
  for (const acc of pieces.filter((p) => p.role === 'accessory')) {
    if (!acc.item.primaryColor) continue;
    const vs = main.map((m) =>
      m.item.primaryColor
        ? colorPair(acc.item.primaryColor!, m.item.primaryColor, acc.item.category, m.item.category).score
        : 72,
    );
    if (vs.length) pairs.push([Math.max(...vs), 0.3]);
  }

  let score = pairs.length ? weightedMean(pairs) : 75;

  // Outfit-level: how many saturated colours compete.
  const saturated = new Set(
    main
      .map((p) => p.item.primaryColor)
      .filter((c, k): c is string => !!c && c !== 'multicolour' && !isNeutral(c, main[k].item.category)),
  );
  if (saturated.size > 2) {
    score -= 10 * (saturated.size - 2);
    caveats.push('More than two strong colours compete for attention');
  } else if (saturated.size === 0 && main.length >= 2 && main.every((p) => p.item.primaryColor)) {
    score += 3;
  }

  // At most one bold pattern.
  const patterned = main.filter((p) => p.item.pattern && BOLD_PATTERNS.has(p.item.pattern));
  if (patterned.length > 1) {
    score -= 12 * (patterned.length - 1);
    caveats.push('Two bold patterns clash; one patterned piece is usually enough');
  } else if (patterned.length === 1 && main.length >= 2) {
    reasons.push(`The ${patterned[0].item.pattern} piece is the focal point; the rest stays plain`);
  }

  return { score: clamp(score), reasons, caveats };
}
