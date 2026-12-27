import type { GarmentTags, ScoredOption } from '@/ml/classification/types';
import { similarity, type GarmentEmbedding } from '@/ml/embeddings/embedding';

/**
 * Learning from the user's own wardrobe.
 *
 * The server's tagger is zero-shot: it compares a photo with text descriptions and never sees the user's clothes.
 * Every item the user saves (after reviewing, and possibly correcting, its category, pattern and material) is a
 * labelled example in the same embedding space. A new garment's nearest saved items vote on its attributes, and the
 * vote is blended with the zero-shot answer, trusting the vote more as the wardrobe grows.
 *
 * Measured on 390 labelled product photos (FashionSigLIP; see server/eval/README.md), category top-1 accuracy:
 * zero-shot 79 %; with 3 saved items per category 81 %; with 5, 84 %; with 10, 89 %. With a single example the
 * blend was never worse than zero-shot.
 */

export const PERSONAL_ATTRIBUTES = ['category', 'pattern', 'material'] as const;
export type PersonalAttribute = (typeof PERSONAL_ATTRIBUTES)[number];

/** A saved item as a labelled example: its embedding and the values the user confirmed. */
export type LabelledExample = {
  embedding: GarmentEmbedding;
  values: Partial<Record<PersonalAttribute, string | null>>;
};

const NEIGHBOURS = 7;
/** Sharpness of the similarity weighting: close neighbours count far more than loosely similar ones. */
const SHARPNESS = 20;
/** The vote never fully overrides the tagger, and reaches full trust only after this many labelled examples. */
const MAX_VOTE_WEIGHT = 0.7;
const FULL_TRUST_AFTER = 60;

function vote(query: GarmentEmbedding, examples: LabelledExample[], attribute: PersonalAttribute) {
  const scored: { value: string; sim: number }[] = [];
  for (const ex of examples) {
    const value = ex.values[attribute];
    if (!value) continue;
    const sim = similarity(query, ex.embedding);
    if (sim !== null) scored.push({ value, sim });
  }
  if (scored.length === 0) return null;
  scored.sort((a, b) => b.sim - a.sim);
  const votes = new Map<string, number>();
  let total = 0;
  for (const { value, sim } of scored.slice(0, NEIGHBOURS)) {
    const w = Math.exp(sim * SHARPNESS);
    votes.set(value, (votes.get(value) ?? 0) + w);
    total += w;
  }
  return { votes, total, labelled: scored.length };
}

/** Blends one attribute's zero-shot options with the wardrobe vote. Returns the top 3, best first. */
function blend(
  zeroShot: ScoredOption[] | undefined,
  query: GarmentEmbedding,
  examples: LabelledExample[],
  attribute: PersonalAttribute,
): ScoredOption[] | undefined {
  const v = vote(query, examples, attribute);
  if (!v) return zeroShot;
  const weight = MAX_VOTE_WEIGHT * Math.min(1, v.labelled / FULL_TRUST_AFTER);
  const combined = new Map<string, number>();
  for (const o of zeroShot ?? []) combined.set(o.id, (1 - weight) * o.p);
  for (const [id, w] of v.votes) combined.set(id, (combined.get(id) ?? 0) + (weight * w) / v.total);
  return [...combined.entries()]
    .map(([id, p]) => ({ id, p: Math.round(p * 10000) / 10000 }))
    .sort((a, b) => b.p - a.p || a.id.localeCompare(b.id))
    .slice(0, 3);
}

/**
 * The tagger's answers adjusted by the user's own saved items. Deterministic; returns `tags` unchanged when there
 * is no embedding or no comparable example (different model), so it is always safe to call.
 */
export function personalizeTags(
  tags: GarmentTags | null | undefined,
  embedding: GarmentEmbedding | null,
  examples: LabelledExample[],
): GarmentTags | null | undefined {
  if (!tags || !embedding || examples.length === 0) return tags;
  const out: GarmentTags = { ...tags };
  for (const attribute of PERSONAL_ATTRIBUTES) {
    const next = blend(tags[attribute], embedding, examples, attribute);
    if (next) out[attribute] = next;
  }
  return out;
}
