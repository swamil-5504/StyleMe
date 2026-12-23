import { colorHarmony } from './color';
import { clothingCompatibility } from './compatibility';
import { formalityFit, occasionLabel } from './formality';
import { seasonFit } from './season';
import { dominantStyle, styleConsistency, styleLabel } from './style';
import type { FactorKey, FactorResult, OutfitPiece, RecommendationContext, ScoreBreakdown, Weights } from './types';
import { clamp, round1 } from './util';

/** Default weights from the product spec. Configurable; they are normalised, so they need not sum to 1. */
export const DEFAULT_WEIGHTS: Weights = {
  color: 0.3,
  compatibility: 0.25,
  style: 0.2,
  formality: 0.15,
  season: 0.1,
};

export const FACTOR_LABELS: Record<FactorKey, string> = {
  color: 'Colour harmony',
  compatibility: 'Clothing compatibility',
  style: 'Style consistency',
  formality: 'Formality',
  season: 'Season',
};

export function factorScores(
  pieces: readonly OutfitPiece[],
  ctx: RecommendationContext,
): Record<FactorKey, FactorResult> {
  return {
    color: colorHarmony(pieces),
    compatibility: clothingCompatibility(pieces),
    style: styleConsistency(pieces, ctx),
    formality: formalityFit(pieces, ctx),
    season: seasonFit(pieces, ctx),
  };
}

/** overall = Σ wᵢ·sᵢ / Σ wᵢ, rounded to one decimal. */
export function ruleScore(factors: Record<FactorKey, FactorResult>, weights: Weights = DEFAULT_WEIGHTS): number {
  const keys = Object.keys(weights) as FactorKey[];
  const total = keys.reduce((s, k) => s + weights[k], 0);
  return round1(keys.reduce((s, k) => s + weights[k] * factors[k].score, 0) / total);
}

/**
 * Blends the rule score with the personal model's like probability. The personal share grows with the amount of
 * feedback (α = min(0.5, n/100)), so a new user gets the pure, explainable rule score.
 */
export function blend(rule: number, personal: number | null, feedbackCount: number): number {
  if (personal === null || feedbackCount === 0) return rule;
  const alpha = Math.min(0.5, feedbackCount / 100);
  return round1(clamp((1 - alpha) * rule + alpha * 100 * personal));
}

export function breakdown(
  pieces: readonly OutfitPiece[],
  ctx: RecommendationContext,
  weights: Weights = DEFAULT_WEIGHTS,
): ScoreBreakdown {
  const factors = factorScores(pieces, ctx);
  for (const k of Object.keys(factors) as FactorKey[]) factors[k].score = round1(factors[k].score);
  const rule = ruleScore(factors, weights);
  return { factors, rule, personal: null, overall: rule };
}

/** E.g. "Minimalist casual", "Smart work look", "Everyday outfit". */
export function outfitTitle(pieces: readonly OutfitPiece[], ctx: RecommendationContext): string {
  const style = dominantStyle(pieces);
  const occasion = ctx.occasion ? occasionLabel(ctx.occasion) : null;
  if (style && occasion && !styleLabel(style).toLowerCase().includes(occasion)) {
    return `${styleLabel(style)} ${occasion}`;
  }
  if (style) return `${styleLabel(style)} look`;
  if (occasion) return `${occasion.charAt(0).toUpperCase()}${occasion.slice(1)} outfit`;
  return 'Outfit';
}

/** Two strongest reasons (colour first, it is the heaviest factor) and, for weaker outfits, one caveat. */
export function explain(scores: ScoreBreakdown, weights: Weights = DEFAULT_WEIGHTS): string {
  const keys = (Object.keys(weights) as FactorKey[]).sort(
    (a, b) => weights[b] * scores.factors[b].score - weights[a] * scores.factors[a].score,
  );
  const reasons = keys.flatMap((k) => scores.factors[k].reasons.slice(0, 1)).slice(0, 2);
  const parts = reasons.map((r) => (r.endsWith('.') ? r : `${r}.`));
  if (scores.rule < 75) {
    const worst = [...keys].reverse().find((k) => scores.factors[k].caveats.length);
    if (worst)
      parts.push(
        `Note: ${scores.factors[worst].caveats[0].charAt(0).toLowerCase()}${scores.factors[worst].caveats[0].slice(1)}.`,
      );
  }
  return parts.join(' ') || 'A simple, wearable combination from your closet.';
}
