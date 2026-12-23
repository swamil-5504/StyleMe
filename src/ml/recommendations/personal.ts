import { COLORS, AESTHETICS } from '@/features/profile/preferences';
import { NEUTRAL_COLORS } from '@/ml/color/palette';

import type { FeedbackEvent, FeedbackSignal, OutfitPiece, ScoreBreakdown } from './types';

/**
 * Personal ranking model: L2-regularised logistic regression on the user's own feedback, trained on the phone.
 * Small, fast, deterministic (zero initialisation, fixed number of full-batch gradient steps) and explainable: each
 * weight belongs to a named feature, so the app can say "you tend to like navy" or "you skip streetwear".
 */

const COLOR_IDS = COLORS.map((c) => c.id);
const STYLE_IDS = AESTHETICS.map((a) => a.id);

export const FEATURE_NAMES: readonly string[] = [
  'bias',
  'score:color',
  'score:compatibility',
  'score:style',
  'score:formality',
  'score:season',
  'palette:neutral-only',
  'palette:has-accent',
  ...COLOR_IDS.map((c) => `color:${c}`),
  ...STYLE_IDS.map((s) => `style:${s}`),
];

export function features(pieces: readonly OutfitPiece[], scores: ScoreBreakdown): number[] {
  const colors = new Set(pieces.map((p) => p.item.primaryColor).filter((c): c is string => !!c));
  const styles = new Set(pieces.flatMap((p) => p.item.styleTags));
  const accent = [...colors].some((c) => !NEUTRAL_COLORS.has(c));
  const f = scores.factors;
  return [
    1,
    f.color.score / 100,
    f.compatibility.score / 100,
    f.style.score / 100,
    f.formality.score / 100,
    f.season.score / 100,
    colors.size > 0 && !accent ? 1 : 0,
    accent ? 1 : 0,
    ...COLOR_IDS.map((c) => (colors.has(c) ? 1 : 0)),
    ...STYLE_IDS.map((s) => (styles.has(s) ? 1 : 0)),
  ];
}

const POSITIVE: ReadonlySet<FeedbackSignal> = new Set(['like', 'save', 'wear']);
const NEGATIVE: ReadonlySet<FeedbackSignal> = new Set(['dislike', 'skip']);

/** 1 for like/save/wear, 0 for dislike/skip; other signals (replace) are not used as labels. */
export function labelOf(type: FeedbackSignal): 0 | 1 | null {
  if (POSITIVE.has(type)) return 1;
  if (NEGATIVE.has(type)) return 0;
  return null;
}

export type PersonalModel = { weights: number[]; samples: number };

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));
const dot = (w: readonly number[], x: readonly number[]) => w.reduce((s, wi, i) => s + wi * (x[i] ?? 0), 0);

export function train(
  samples: readonly { x: number[]; y: 0 | 1 }[],
  { steps = 300, rate = 0.5, l2 = 0.02 } = {},
): PersonalModel {
  const dim = FEATURE_NAMES.length;
  const w = new Array<number>(dim).fill(0);
  if (!samples.length) return { weights: w, samples: 0 };
  const n = samples.length;
  for (let s = 0; s < steps; s++) {
    const grad = new Array<number>(dim).fill(0);
    for (const { x, y } of samples) {
      const err = sigmoid(dot(w, x)) - y;
      for (let i = 0; i < dim; i++) grad[i] += err * x[i];
    }
    for (let i = 0; i < dim; i++) w[i] -= rate * (grad[i] / n + (i === 0 ? 0 : l2 * w[i]));
  }
  return { weights: w, samples: n };
}

export function predict(model: PersonalModel, x: readonly number[]): number {
  return sigmoid(dot(model.weights, x));
}

/** The strongest learned preferences, for "you tend to like…" explanations. */
export function topPreferences(model: PersonalModel, count = 3): { feature: string; weight: number }[] {
  return FEATURE_NAMES.map((feature, i) => ({ feature, weight: model.weights[i] }))
    .filter((f) => f.feature.startsWith('color:') || f.feature.startsWith('style:'))
    .filter((f) => Math.abs(f.weight) > 0.15)
    .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))
    .slice(0, count);
}

/** Latest label per outfit signature (a later "like" overrides an earlier "skip"). */
export function latestLabels(events: readonly FeedbackEvent[]): Map<string, { itemIds: string[]; y: 0 | 1 }> {
  const out = new Map<string, { itemIds: string[]; y: 0 | 1 }>();
  for (const e of events) {
    const y = labelOf(e.type);
    if (y !== null) out.set(e.signature, { itemIds: e.itemIds, y });
  }
  return out;
}
