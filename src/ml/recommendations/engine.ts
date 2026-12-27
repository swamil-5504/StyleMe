import { OCCASION_FORMALITY, formalityOf } from './formality';
import { features, latestLabels, predict, train, type PersonalModel } from './personal';
import { roleOf, signatureOf, sortPieces } from './roles';
import { COLD, HOT } from './season';
import { DEFAULT_WEIGHTS, blend, breakdown, explain, outfitTitle } from './score';
import type {
  FeedbackEvent,
  OutfitPiece,
  OutfitRecommendationEngine,
  OutfitRole,
  Recommendation,
  RecommendationContext,
  RecommendOptions,
  ScoreBreakdown,
  StylistItem,
  Weights,
} from './types';
import { round1 } from './util';

export type EngineOptions = {
  weights?: Weights;
  /** The user's outfit feedback, oldest first. */
  feedback?: readonly FeedbackEvent[];
  /** Partial outfits kept at each step of the beam search. */
  beamWidth?: number;
};

/** Context used for personal-model features, so learned tastes do not depend on the occasion picked that day. */
const NEUTRAL_CONTEXT: RecommendationContext = { occasion: null, season: null };
/** How strongly a recommendation sharing items with one already chosen is pushed down (diversity). */
const OVERLAP_PENALTY = 18;
const RECENT_PENALTY = 6;
/** Per use of a piece already in a picked outfit (share of the outfit), so one jacket does not star in every look. */
export const REPEAT_PENALTY = 10;
/** Ranking bonus per favourite piece (capped), so loved clothes come up more often. Scores are not changed. */
const FAVOURITE_BONUS = 1.5;
const MAX_FAVOURITE_BONUS = 3;
/** Minimum feedback samples before the personal model is used at all. */
const MIN_SAMPLES = 3;

type Candidate = { pieces: OutfitPiece[]; scores: ScoreBreakdown; signature: string };

/**
 * Deterministic outfit recommender. Combines ONLY the items it is given (the user's closet) into outfits:
 * top + bottom (+ shoes) or dress (+ shoes), optionally with outerwear and one accessory. Every outfit is scored by
 * explainable rules (colour, compatibility, style, formality, season), optionally blended with a personal model
 * trained on the user's feedback, then picked for variety. The same items, context and feedback always give the
 * same result.
 */
export class DeterministicEngine implements OutfitRecommendationEngine {
  private readonly weights: Weights;
  private readonly feedback: readonly FeedbackEvent[];
  private readonly beam: number;
  private model: { key: string; model: PersonalModel | null } | null = null;

  constructor(options: EngineOptions = {}) {
    this.weights = options.weights ?? DEFAULT_WEIGHTS;
    this.feedback = options.feedback ?? [];
    this.beam = options.beamWidth ?? 40;
  }

  score(pieces: readonly OutfitPiece[], context: RecommendationContext): ScoreBreakdown {
    return this.scoreWith(pieces, context, null);
  }

  /** Scores, titles and explains a given outfit (e.g. a saved one, or one the user edited). */
  describe(
    pieces: readonly OutfitPiece[],
    context: RecommendationContext,
    items: readonly StylistItem[] = [],
  ): Recommendation {
    const sorted = sortPieces(pieces);
    const model = items.length ? this.personalModel(items) : null;
    return this.toRecommendation(
      { pieces: sorted, scores: this.scoreWith(sorted, context, model), signature: signatureOf(sorted) },
      context,
    );
  }

  recommend(
    items: readonly StylistItem[],
    context: RecommendationContext,
    { limit = 10, recentlyShown = [], skip = [] }: RecommendOptions = {},
  ): Recommendation[] {
    const model = this.personalModel(items);
    const labels = latestLabels(this.feedback);
    const recent = new Set(recentlyShown);

    const liked = this.generate(items, context, model).filter((c) => labels.get(c.signature)?.y !== 0);
    const skipped = new Set(skip);
    const fresh = liked.filter((c) => !skipped.has(c.signature));
    const candidates = fresh.length ? fresh : liked;
    // Variety: gently push down what was shown recently, unless the user liked it.
    const adjusted = candidates.map((c) => ({
      ...c,
      rank:
        c.scores.overall -
        (recent.has(c.signature) && labels.get(c.signature)?.y !== 1 ? RECENT_PENALTY : 0) +
        Math.min(MAX_FAVOURITE_BONUS, FAVOURITE_BONUS * c.pieces.filter((p) => p.item.isFavorite).length),
    }));

    // Maximal marginal relevance: each pick is the best remaining outfit after a penalty for sharing items with
    // the outfits already picked.
    const chosen: typeof adjusted = [];
    const remaining = [...adjusted];
    const uses = new Map<string, number>();
    while (chosen.length < limit && remaining.length) {
      let bestIndex = -1;
      let bestValue = -Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const c = remaining[i];
        const overlap = chosen.reduce((m, o) => Math.max(m, sharedShare(c.pieces, o.pieces)), 0);
        const value = c.rank - OVERLAP_PENALTY * overlap - REPEAT_PENALTY * repeats(c.pieces, uses);
        if (value > bestValue || (value === bestValue && c.signature < remaining[bestIndex].signature)) {
          bestValue = value;
          bestIndex = i;
        }
      }
      const pick = remaining.splice(bestIndex, 1)[0];
      for (const p of pick.pieces) uses.set(p.item.id, (uses.get(p.item.id) ?? 0) + 1);
      chosen.push(pick);
    }
    // Diversity decides WHICH outfits are shown; they are presented best first.
    chosen.sort((a, b) => b.scores.overall - a.scores.overall || (a.signature < b.signature ? -1 : 1));
    return chosen.map((c) => this.toRecommendation(c, context));
  }

  alternatives(
    outfit: Recommendation,
    role: OutfitRole,
    items: readonly StylistItem[],
    context: RecommendationContext,
  ): Recommendation[] {
    const model = this.personalModel(items);
    const current = outfit.pieces.find((p) => p.role === role)?.item.id;
    const inOutfit = new Set(outfit.pieces.map((p) => p.item.id));
    const others = outfit.pieces.filter((p) => p.role !== role);
    return items
      .filter((i) => roleOf(i.category) === role && i.id !== current && !inOutfit.has(i.id))
      .map((item) => {
        const pieces = sortPieces([...others, { role, item }]);
        return { pieces, scores: this.scoreWith(pieces, context, model), signature: signatureOf(pieces) };
      })
      .sort((a, b) => b.scores.overall - a.scores.overall || (a.signature < b.signature ? -1 : 1))
      .map((c) => this.toRecommendation(c, context));
  }

  // ---------------------------------------------------------------------------------------------------------------

  private scoreWith(
    pieces: readonly OutfitPiece[],
    context: RecommendationContext,
    model: PersonalModel | null,
  ): ScoreBreakdown {
    const scores = breakdown(pieces, context, this.weights);
    if (!model) return scores;
    const personal = predict(model, features(pieces, breakdown(pieces, NEUTRAL_CONTEXT, this.weights)));
    return {
      ...scores,
      personal: round1(personal * 1000) / 1000,
      overall: blend(scores.rule, personal, model.samples),
    };
  }

  private toRecommendation(c: Candidate, context: RecommendationContext): Recommendation {
    return {
      signature: c.signature,
      pieces: c.pieces,
      scores: c.scores,
      title: outfitTitle(c.pieces, context),
      explanation: explain(c.scores, this.weights),
    };
  }

  /** Trains (and caches) the personal model from feedback on outfits whose items still exist. */
  private personalModel(items: readonly StylistItem[]): PersonalModel | null {
    const key = `${this.feedback.length}:${items.length}`;
    if (this.model?.key === key) return this.model.model;
    const byId = new Map(items.map((i) => [i.id, i]));
    const samples: { x: number[]; y: 0 | 1 }[] = [];
    for (const { itemIds, y } of latestLabels(this.feedback).values()) {
      const owned = itemIds.map((id) => byId.get(id));
      if (owned.some((i) => !i)) continue; // an item was deleted: that outfit no longer exists
      const pieces = toPieces(owned as StylistItem[]);
      samples.push({ x: features(pieces, breakdown(pieces, NEUTRAL_CONTEXT, this.weights)), y });
    }
    const model = samples.length >= MIN_SAMPLES ? train(samples) : null;
    this.model = { key, model };
    return model;
  }

  private generate(
    items: readonly StylistItem[],
    ctx: RecommendationContext,
    model: PersonalModel | null,
  ): Candidate[] {
    const buckets = bucketItems(items, ctx);
    const score = (pieces: OutfitPiece[]): Candidate => {
      const sorted = sortPieces(pieces);
      return { pieces: sorted, scores: this.scoreWith(sorted, ctx, model), signature: signatureOf(sorted) };
    };
    const keepBest = (list: Candidate[]) =>
      dedupe(list)
        .sort((a, b) => b.scores.overall - a.scores.overall || (a.signature < b.signature ? -1 : 1))
        .slice(0, this.beam);

    // 1. Bases: every top × bottom pair, and every dress on its own.
    let current = keepBest([
      ...buckets.top.flatMap((top) =>
        buckets.bottom.map((bottom) =>
          score([
            { role: 'top', item: top },
            { role: 'bottom', item: bottom },
          ]),
        ),
      ),
      ...buckets.dress.map((dress) => score([{ role: 'dress', item: dress }])),
    ]);
    if (!current.length) return [];

    // 2. Shoes, when the user owns any.
    if (buckets.shoes.length) {
      current = keepBest(
        current.flatMap((c) => buckets.shoes.map((item) => score([...c.pieces, { role: 'shoes', item }]))),
      );
    }

    // 3. Optional outerwear (required in cold weather when the user owns some).
    if (buckets.outerwear.length) {
      const cold = typeof ctx.temperatureC === 'number' && ctx.temperatureC <= COLD;
      current = keepBest(
        current.flatMap((c) => [
          ...(cold ? [] : [c]),
          ...buckets.outerwear.map((item) => score([...c.pieces, { role: 'outerwear', item }])),
        ]),
      );
    }

    // 4. One accessory, only where it improves the outfit.
    if (buckets.accessory.length) {
      current = keepBest(
        current.map((c) => {
          const options = buckets.accessory.map((item) => score([...c.pieces, { role: 'accessory', item }]));
          const best = options.sort((a, b) => b.scores.overall - a.scores.overall)[0];
          return best && best.scores.overall > c.scores.overall ? best : c;
        }),
      );
    }

    // Outfits must contain every "must include" item.
    const must = ctx.mustInclude ?? [];
    return current.filter((c) => must.every((id) => c.pieces.some((p) => p.item.id === id)));
  }
}

function toPieces(items: readonly StylistItem[]): OutfitPiece[] {
  return sortPieces(
    items.flatMap((item) => {
      const role = roleOf(item.category);
      return role ? [{ role, item }] : [];
    }),
  );
}

/** How often the outfit's pieces were already used on the page, per piece (e.g. 2 of 4 pieces used once = 0.5). */
export function repeats(pieces: readonly OutfitPiece[], uses: ReadonlyMap<string, number>): number {
  return pieces.reduce((s, p) => s + (uses.get(p.item.id) ?? 0), 0) / Math.max(1, pieces.length);
}

/** Share of the smaller outfit's items that the two outfits have in common (0–1). */
function sharedShare(a: readonly OutfitPiece[], b: readonly OutfitPiece[]): number {
  const ids = new Set(a.map((p) => p.item.id));
  const shared = b.filter((p) => ids.has(p.item.id)).length;
  return shared / Math.min(a.length, b.length);
}

function dedupe(list: Candidate[]): Candidate[] {
  const seen = new Set<string>();
  return list.filter((c) => (seen.has(c.signature) ? false : (seen.add(c.signature), true)));
}

type Buckets = Record<OutfitRole, StylistItem[]>;

/**
 * Splits the closet by role and applies the hard filters: excluded items, favourites only, "must include" (that
 * role is restricted to the chosen item), items far too casual/formal for the occasion, and clearly wrong items
 * for the temperature. A filter that would empty a role is skipped for that role, so the user still gets outfits.
 */
export function bucketItems(items: readonly StylistItem[], ctx: RecommendationContext): Buckets {
  const buckets: Buckets = { top: [], bottom: [], dress: [], outerwear: [], shoes: [], accessory: [] };
  const exclude = new Set(ctx.exclude ?? []);
  for (const item of items) {
    const role = roleOf(item.category);
    if (!role || exclude.has(item.id)) continue;
    if (ctx.favouritesOnly && !item.isFavorite) continue;
    buckets[role].push(item);
  }
  const must = new Set(ctx.mustInclude ?? []);
  const target = ctx.occasion ? OCCASION_FORMALITY[ctx.occasion] : undefined;
  const t = ctx.temperatureC;
  for (const role of Object.keys(buckets) as OutfitRole[]) {
    let list = buckets[role];
    const forced = list.filter((i) => must.has(i.id));
    if (forced.length) {
      buckets[role] = forced;
      continue;
    }
    const narrow = (keep: (i: StylistItem) => boolean) => {
      const kept = list.filter(keep);
      if (kept.length) list = kept;
    };
    if (target !== undefined) narrow((i) => Math.abs(formalityOf(i) - target) < 2.5);
    if (typeof t === 'number' && t >= HOT) narrow((i) => i.category !== 'coat');
    if (typeof t === 'number' && t <= COLD) narrow((i) => !['shorts', 'sandals'].includes(i.category));
    // Stable order so ties always resolve the same way.
    buckets[role] = [...list].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
  // A dress outfit and a top+bottom outfit both need their main pieces; "must include" a dress removes separates.
  if ([...must].some((id) => buckets.dress.some((d) => d.id === id))) {
    buckets.top = [];
    buckets.bottom = [];
  }
  if ([...must].some((id) => [...buckets.top, ...buckets.bottom].some((i) => i.id === id))) buckets.dress = [];
  return buckets;
}
