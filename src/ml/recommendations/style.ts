import { AESTHETICS } from '@/features/profile/preferences';

import type { FactorResult, OutfitPiece, RecommendationContext } from './types';
import { clamp, mean } from './util';

/** Aesthetics that sit close together; anything in the same family mixes well. */
const FAMILIES: readonly (readonly string[])[] = [
  ['minimalist', 'scandinavian', 'contemporary', 'classic'],
  ['smart-casual', 'business-casual', 'classic', 'old-money', 'formal'],
  ['streetwear', 'athleisure', 'casual'],
  ['casual', 'smart-casual', 'minimalist', 'vintage'],
  ['vintage', 'old-money', 'classic'],
];
/** Pairs that clearly fight each other. */
const CLASHES = new Set([
  'athleisure|formal',
  'athleisure|old-money',
  'streetwear|formal',
  'athleisure|business-casual',
]);

const LABELS: Record<string, string> = Object.fromEntries(AESTHETICS.map((a) => [a.id, a.label]));
export const styleLabel = (id: string) => LABELS[id] ?? id;
const withArticle = (word: string) => `${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word}`;

/** Similarity of two aesthetics, 0–1 (exported for tests). */
export function styleAffinity(a: string, b: string): number {
  if (a === b) return 1;
  if (CLASHES.has(`${a}|${b}`) || CLASHES.has(`${b}|${a}`)) return 0;
  return FAMILIES.some((f) => f.includes(a) && f.includes(b)) ? 0.65 : 0.3;
}

function tagAffinity(a: readonly string[], b: readonly string[]): number {
  let best = 0;
  for (const x of a) for (const y of b) best = Math.max(best, styleAffinity(x, y));
  return best;
}

/** The most common aesthetic across the pieces (ties broken alphabetically, so it is deterministic). */
export function dominantStyle(pieces: readonly OutfitPiece[]): string | null {
  const counts = new Map<string, number>();
  for (const p of pieces) for (const t of p.item.styleTags) counts.set(t, (counts.get(t) ?? 0) + 1);
  let best: string | null = null;
  let n = 0;
  for (const [tag, c] of [...counts].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (c > n) [best, n] = [tag, c];
  }
  return best;
}

export function styleConsistency(pieces: readonly OutfitPiece[], ctx: RecommendationContext): FactorResult {
  const tagged = pieces.filter((p) => p.item.styleTags.length > 0);
  const reasons: string[] = [];
  const caveats: string[] = [];
  let score: number;
  if (tagged.length < 2) {
    score = 72; // not enough information: neither reward nor punish
  } else {
    const sims: number[] = [];
    for (let i = 0; i < tagged.length; i++) {
      for (let j = i + 1; j < tagged.length; j++)
        sims.push(tagAffinity(tagged[i].item.styleTags, tagged[j].item.styleTags));
    }
    const m = mean(sims);
    score = 45 + 50 * m;
    const dom = dominantStyle(pieces);
    if (m >= 0.8 && dom) reasons.push(`The pieces share ${withArticle(styleLabel(dom).toLowerCase())} feel`);
    else if (m >= 0.6) reasons.push('The pieces share a consistent style');
    else if (Math.min(...sims) === 0) caveats.push('Some pieces come from clashing styles');
  }

  const tags = new Set(pieces.flatMap((p) => p.item.styleTags));
  const liked = (ctx.preferredStyles ?? []).filter((s) => tags.has(s));
  if (liked.length) {
    score += Math.min(8, 4 * liked.length);
    reasons.push(`Matches your ${styleLabel(liked[0]).toLowerCase()} preference`);
  }
  const disliked = (ctx.dislikedStyles ?? []).filter((s) => tags.has(s));
  if (disliked.length) {
    score -= 10;
    caveats.push(`Includes ${styleLabel(disliked[0]).toLowerCase()}, which you said is not for you`);
  }
  if (ctx.styleFocus) {
    const fits = pieces.filter((p) => p.item.styleTags.some((t) => styleAffinity(t, ctx.styleFocus!) >= 0.65)).length;
    score += fits >= Math.ceil(pieces.length / 2) ? 8 : -8;
  }
  return { score: clamp(score), reasons, caveats };
}
