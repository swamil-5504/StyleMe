import { OCCASIONS } from '@/features/profile/preferences';
import { formalityFor } from '@/ml/classification/ruleClassifier';

import type { FactorResult, OutfitPiece, RecommendationContext, StylistItem } from './types';
import { clamp, mean } from './util';

/** Target formality (1 very casual … 5 formal) per occasion. */
export const OCCASION_FORMALITY: Record<string, number> = {
  university: 2,
  work: 3.5,
  casual: 2,
  'smart-casual': 3,
  formal: 4.6,
  party: 3,
  date: 3,
  travel: 2,
  sporty: 1.2,
  everyday: 2,
};

const OCCASION_LABEL: Record<string, string> = Object.fromEntries(OCCASIONS.map((o) => [o.id, o.label.toLowerCase()]));
export const occasionLabel = (id: string) => OCCASION_LABEL[id] ?? id;

/** The item's formality, or an estimate from its category, style and material. */
export function formalityOf(item: StylistItem): number {
  return item.formality ?? formalityFor(item.category, item.styleTags, item.material) ?? 2;
}

export function formalityFit(pieces: readonly OutfitPiece[], ctx: RecommendationContext): FactorResult {
  const levels = pieces.filter((p) => p.role !== 'accessory').map((p) => formalityOf(p.item));
  if (!levels.length) return { score: 70, reasons: [], caveats: [] };
  const avg = mean(levels);
  const spread = Math.max(...levels) - Math.min(...levels);
  const reasons: string[] = [];
  const caveats: string[] = [];
  let score = 100 - 12 * Math.max(0, spread - 1);
  if (spread >= 3) caveats.push('Mixes very casual and very formal pieces');

  const target = ctx.occasion ? OCCASION_FORMALITY[ctx.occasion] : undefined;
  if (target !== undefined) {
    const gap = Math.abs(avg - target);
    score -= 18 * gap;
    const name = occasionLabel(ctx.occasion!);
    if (gap <= 0.6) reasons.push(`The formality is right for ${name}`);
    else if (avg < target) caveats.push(`A little too casual for ${name}`);
    else caveats.push(`A little too dressy for ${name}`);
  } else if (spread <= 1) {
    reasons.push('All pieces sit at the same level of formality');
  }
  return { score: clamp(score), reasons, caveats };
}
