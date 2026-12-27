import { similarity, type GarmentEmbedding } from '@/ml/embeddings/embedding';

/**
 * "You already own something similar": owned items that look like a new garment.
 *
 * Image similarity alone cannot tell the same item from a near-identical one (many plain tees look alike). On 390
 * product photos, a 0.92 cosine threshold caught 92 % of re-shoots of the same garment but also matched a different
 * product for 18 % of items. Requiring the same category and the same main colour as well keeps the matches to
 * clothes that genuinely look alike, which is what the user wants to know before saving or buying.
 */
export const SIMILAR_THRESHOLD = 0.92;

export type OwnedItem = {
  id: string;
  name: string;
  category: string;
  primaryColor: string | null;
  embedding: GarmentEmbedding;
};

export type SimilarItem = { id: string; name: string; similarity: number };

export function findSimilarOwned(
  embedding: GarmentEmbedding | null,
  candidate: { category: string | null; primaryColor: string | null },
  owned: OwnedItem[],
  limit = 3,
): SimilarItem[] {
  if (!embedding || !candidate.category) return [];
  const out: SimilarItem[] = [];
  for (const item of owned) {
    if (item.category !== candidate.category) continue;
    if (candidate.primaryColor && item.primaryColor && item.primaryColor !== candidate.primaryColor) continue;
    const sim = similarity(embedding, item.embedding);
    if (sim !== null && sim >= SIMILAR_THRESHOLD) out.push({ id: item.id, name: item.name, similarity: sim });
  }
  return out.sort((a, b) => b.similarity - a.similarity).slice(0, limit);
}
