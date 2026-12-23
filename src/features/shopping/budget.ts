import { DeterministicEngine } from '@/ml/recommendations/engine';
import type { Recommendation, RecommendationContext, StylistItem } from '@/ml/recommendations/types';
import type { ShopProduct } from '@/services/processing/client';

/**
 * Budget rules. The cost of a product is price + shipping. When the shop did not state shipping, the cost is
 * unknown: with `strict` (the default) such products are left out, otherwise they count at their item price and
 * are flagged "shipping unknown". Nothing over the budget is ever returned.
 */
export type Cost = { amount: number; shippingKnown: boolean };

export function costOf(p: Pick<ShopProduct, 'price' | 'total'>): Cost {
  return p.total !== null ? { amount: p.total, shippingKnown: true } : { amount: p.price, shippingKnown: false };
}

export function withinBudget<T extends Pick<ShopProduct, 'price' | 'total'>>(
  products: readonly T[],
  budget: number | null,
  strict = true,
): T[] {
  return products
    .filter((p) => {
      const c = costOf(p);
      if (strict && !c.shippingKnown) return false;
      return budget === null || c.amount <= budget + 1e-9;
    })
    .sort((a, b) => costOf(a).amount - costOf(b).amount);
}

export type ProductSlot = { category: string; color: string | null; products: readonly ShopProduct[] };

/** A shop product shown as a virtual garment, so the closet engine can score it. Never stored in the closet. */
export function virtualItem(
  product: ShopProduct,
  category: string,
  color: string | null,
): StylistItem & { thumbnailPath: string | null } {
  return {
    thumbnailPath: product.image,
    id: `shop:${product.id}`,
    name: product.title,
    category,
    primaryColor: color,
    secondaryColors: [],
    pattern: null,
    material: category === 'jeans' ? 'denim' : null,
    fit: null,
    sleeveLength: null,
    seasons: [],
    styleTags: [],
    formality: null,
    isFavorite: false,
  };
}

export type BudgetOutfit = {
  outfit: Recommendation;
  products: ShopProduct[];
  total: number;
  shippingKnown: boolean;
};

/**
 * "Complete it with my closet": one affordable product plus clothes the user owns. For each product within the
 * budget (cheapest first), the engine builds the best outfit that includes it from the user's own items.
 */
export function completeWithCloset(
  closet: readonly StylistItem[],
  slots: readonly ProductSlot[],
  budget: number,
  context: RecommendationContext,
  { strict = true, perSlot = 5, minScore = 70 } = {},
): BudgetOutfit[] {
  const engine = new DeterministicEngine({ beamWidth: 20 });
  const results: BudgetOutfit[] = [];
  for (const slot of slots) {
    for (const product of withinBudget(slot.products, budget, strict).slice(0, perSlot)) {
      const v = virtualItem(product, slot.category, slot.color);
      const [best] = engine.recommend([...closet, v], { ...context, mustInclude: [v.id] }, { limit: 1 });
      if (!best || best.scores.rule < minScore) continue;
      const c = costOf(product);
      results.push({ outfit: best, products: [product], total: c.amount, shippingKnown: c.shippingKnown });
    }
  }
  return results.sort((a, b) => a.total - b.total || b.outfit.scores.overall - a.outfit.scores.overall);
}

/**
 * A whole new outfit from shop products (top + bottom + shoes slots), every combination whose total is within the
 * budget, scored by the same engine; cheapest first.
 */
export function newOutfitsOnBudget(
  slots: readonly ProductSlot[],
  budget: number,
  context: RecommendationContext,
  { strict = true, perSlot = 6, limit = 10 } = {},
): BudgetOutfit[] {
  const engine = new DeterministicEngine();
  const options = slots.map((s) =>
    withinBudget(s.products, budget, strict)
      .slice(0, perSlot)
      .map((p) => ({ p, s })),
  );
  if (options.some((o) => o.length === 0)) return [];
  const results: BudgetOutfit[] = [];
  const walk = (i: number, chosen: { p: ShopProduct; s: ProductSlot }[], spent: number) => {
    if (spent > budget + 1e-9) return;
    if (i === options.length) {
      const items = chosen.map(({ p, s }) => virtualItem(p, s.category, s.color));
      const [outfit] = engine.recommend(items, context, { limit: 1 });
      if (!outfit || outfit.pieces.length !== items.length) return;
      results.push({
        outfit,
        products: chosen.map((c) => c.p),
        total: Math.round(spent * 100) / 100,
        shippingKnown: chosen.every((c) => costOf(c.p).shippingKnown),
      });
      return;
    }
    for (const o of options[i]) walk(i + 1, [...chosen, o], spent + costOf(o.p).amount);
  };
  walk(0, [], 0);
  return results.sort((a, b) => a.total - b.total || b.outfit.scores.overall - a.outfit.scores.overall).slice(0, limit);
}
