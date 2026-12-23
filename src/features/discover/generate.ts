import type { DiscoverFilters } from '@/features/discover/filters';
import type { ClassifiedProduct } from '@/features/discover/products';
import { costOf } from '@/features/shopping/budget';
import { groupOf, type CategoryGroupId } from '@/features/wardrobe/catalog';
import { DeterministicEngine, repeats, REPEAT_PENALTY } from '@/ml/recommendations/engine';
import type {
  OutfitPiece,
  OutfitRole,
  Recommendation,
  RecommendationContext,
  StylistItem,
} from '@/ml/recommendations/types';
import type { ShopProduct } from '@/services/processing/client';

/**
 * Unified outfit generator: one set of filters, outfits made of
 * - clothes the user owns (cost 0),
 * - real shop products returned by a configured provider (their real price + shipping), and/or
 * - "ideas": a piece to look for (category + colour) when no live product data is available. An idea has no price
 *   and no product; it comes with shop searches limited to the budget that is left. It is never shown as a product.
 * All of them are scored by the same closet engine, and no look ever exceeds the budget.
 */
export type PieceSource =
  | { kind: 'owned' }
  | { kind: 'product'; product: ShopProduct }
  | { kind: 'idea'; category: string; color: string | null };

export type LookPiece = OutfitPiece & {
  source: PieceSource;
  /** For ideas: the most it may cost. */ maxPrice?: number | null;
};

export type LookCost = {
  /** Sum of product prices. */
  items: number;
  /** Sum of shipping costs the shops stated. */
  shipping: number;
  /** Products whose shipping cost the shop did not state (not included in the total). */
  shippingUnknown: number;
  /** items + shipping: the extra money this look costs. Owned pieces count 0. */
  total: number;
  ideas: number;
};

export type Look = {
  id: string;
  recommendation: Recommendation;
  pieces: LookPiece[];
  kind: 'owned' | 'mixed' | 'new';
  cost: LookCost;
};

export type Pool = { items: StylistItem[]; sources: Map<string, PieceSource> };

export type GenerateInput = {
  closet: readonly StylistItem[];
  /** Live products, or null when no shop provider is available (then ideas are used). */
  products: readonly ClassifiedProduct[] | null;
  filters: DiscoverFilters;
  context: RecommendationContext;
  skip?: readonly string[];
  limit?: number;
  engine?: DeterministicEngine;
  /** Narrower engine for the many "closet + one new piece" searches (same feedback as `engine`). */
  quickEngine?: DeterministicEngine;
};

export type GenerateResult = { looks: Look[]; pool: Pool; reason: EmptyReason | null };

export type EmptyReason = 'nothing-selected' | 'no-pieces' | 'no-products-in-budget' | 'no-match';

/** A cheaper share than this per idea piece is not a realistic garment price, so such looks are not suggested. */
export const MIN_IDEA_PRICE = 5;
const PRODUCTS_PER_GROUP = 12;
const MAX_IDEAS_WITH_CLOSET = 2;

export const IDEA_CATEGORIES: Partial<Record<CategoryGroupId, string[]>> = {
  tops: ['tshirt', 'shirt'],
  bottoms: ['jeans', 'trousers'],
  dresses: ['dress'],
  shoes: ['sneakers'],
  outerwear: ['jacket'],
};
const VERSATILE_COLORS = ['white', 'black', 'navy', 'beige', 'grey', 'blue'];

export const productItemId = (p: ShopProduct) => `shop:${p.id}`;
export const ideaItemId = (category: string, color: string | null) => `idea:${category}:${color ?? 'any'}`;

function baseItem(id: string, name: string, category: string, color: string | null): StylistItem {
  return {
    id,
    name,
    category,
    primaryColor: color,
    secondaryColors: [],
    pattern: 'solid',
    material: category === 'jeans' ? 'denim' : null,
    fit: null,
    sleeveLength: null,
    seasons: [],
    styleTags: [],
    formality: null,
    isFavorite: false,
  };
}

/** The pieces outfits may be made of, given the filters. */
export function buildPool(input: Pick<GenerateInput, 'closet' | 'products' | 'filters'>): Pool {
  const { closet, products, filters: f } = input;
  const groups = new Set(f.groups);
  const inGroups = (category: string) => {
    const g = groupOf(category);
    return !!g && groups.has(g);
  };
  const items: StylistItem[] = [];
  const sources = new Map<string, PieceSource>();

  if (f.useWardrobe || f.anchorItemId) {
    for (const item of closet) {
      if (item.id === f.anchorItemId || (f.useWardrobe && inGroups(item.category))) {
        items.push(item);
        sources.set(item.id, { kind: 'owned' });
      }
    }
  }

  if (f.useWeb && products) {
    // Real products: each must fit the budget on its own; cheapest first, a limited number per group.
    const perGroup = new Map<string, number>();
    const affordable = products
      .filter((p) => inGroups(p.category))
      .filter((p) => f.budget === null || costOf(p.product).amount <= f.budget + 1e-9)
      .sort((a, b) => costOf(a.product).amount - costOf(b.product).amount);
    const seen = new Set<string>();
    for (const p of affordable) {
      const id = productItemId(p.product);
      if (seen.has(id)) continue;
      const g = groupOf(p.category)!;
      if ((perGroup.get(g) ?? 0) >= PRODUCTS_PER_GROUP) continue;
      perGroup.set(g, (perGroup.get(g) ?? 0) + 1);
      seen.add(id);
      items.push({
        ...baseItem(id, p.product.title, p.category, p.color),
        styleTags: p.styleTags,
        thumbnailPath: p.product.image,
      } as StylistItem);
      sources.set(id, { kind: 'product', product: p.product });
    }
  } else if (f.useWeb) {
    // No live product data: suggest what to look for instead, never a made-up product.
    const owned = new Set(closet.map((i) => `${i.category}|${i.primaryColor}`));
    const colors = f.colors.length ? [...new Set([...f.colors, 'white', 'black'])] : VERSATILE_COLORS;
    for (const group of f.groups) {
      for (const category of IDEA_CATEGORIES[group] ?? []) {
        for (const color of colors) {
          if (owned.has(`${category}|${color}`)) continue;
          const id = ideaItemId(category, color);
          items.push(baseItem(id, `${color} ${category}`, category, color));
          sources.set(id, { kind: 'idea', category, color });
        }
      }
    }
  }
  return { items, sources };
}

/** Turns a scored outfit into a look with sources and the budget split. Null when it breaks the budget. */
export function toLook(rec: Recommendation, pool: Pool, budget: number | null): Look | null {
  let items = 0;
  let shipping = 0;
  let shippingUnknown = 0;
  let ideas = 0;
  let owned = 0;
  for (const p of rec.pieces) {
    const source = pool.sources.get(p.item.id) ?? { kind: 'owned' };
    if (source.kind === 'product') {
      items += source.product.price;
      if (source.product.shipping === null) shippingUnknown += 1;
      else shipping += source.product.shipping;
    } else if (source.kind === 'idea') ideas += 1;
    else owned += 1;
  }
  const round = (n: number) => Math.round(n * 100) / 100;
  const total = round(items + shipping);
  if (budget !== null && total > budget + 1e-9) return null;
  const left = budget === null ? null : budget - total;
  const perIdea = left === null || ideas === 0 ? null : Math.floor(left / ideas);
  if (perIdea !== null && perIdea < MIN_IDEA_PRICE) return null;
  const pieces: LookPiece[] = rec.pieces.map((p) => {
    const source = pool.sources.get(p.item.id) ?? { kind: 'owned' };
    return source.kind === 'idea' ? { ...p, source, maxPrice: perIdea } : { ...p, source };
  });
  return {
    id: rec.signature,
    recommendation: rec,
    pieces,
    kind: owned === rec.pieces.length ? 'owned' : owned === 0 ? 'new' : 'mixed',
    cost: { items: round(items), shipping: round(shipping), shippingUnknown, total, ideas },
  };
}

const hasColor = (look: Look, colors: readonly string[]) =>
  !colors.length || look.pieces.some((p) => p.item.primaryColor && colors.includes(p.item.primaryColor));

function acceptable(look: Look, f: DiscoverFilters, hasCloset: boolean): boolean {
  if (look.pieces.length < 2) return false; // a lone dress or top is not an outfit
  if (!hasColor(look, f.colors)) return false;
  if (f.useWardrobe && hasCloset && look.cost.ideas > MAX_IDEAS_WITH_CLOSET) return false;
  return true;
}

/** Alternates owned / mixed / new looks (when both sources are on), keeping each kind best first. */
function interleave(looks: Look[], f: DiscoverFilters): Look[] {
  if (!(f.useWardrobe && f.useWeb)) return looks;
  const order: Look['kind'][] = ['mixed', 'owned', 'new'];
  const queues = order.map((k) => looks.filter((l) => l.kind === k));
  const out: Look[] = [];
  while (queues.some((q) => q.length)) for (const q of queues) if (q.length) out.push(q.shift()!);
  return out;
}

const OVERLAP_PENALTY = 18;

/** Picks a varied set: each pick is the best remaining look after a penalty for sharing pieces with earlier picks. */
function diverse(looks: Look[], limit: number): Look[] {
  const chosen: Look[] = [];
  const remaining = [...looks];
  const share = (a: Look, b: Look) => {
    const ids = new Set(b.pieces.map((p) => p.item.id));
    return a.pieces.filter((p) => ids.has(p.item.id)).length / Math.max(a.pieces.length, b.pieces.length);
  };
  const uses = new Map<string, number>();
  while (chosen.length < limit && remaining.length) {
    let best = 0;
    let bestValue = -Infinity;
    remaining.forEach((l, i) => {
      const overlap = chosen.reduce((m, c) => Math.max(m, share(l, c)), 0);
      const value =
        l.recommendation.scores.overall - OVERLAP_PENALTY * overlap - REPEAT_PENALTY * repeats(l.pieces, uses);
      if (value > bestValue) {
        bestValue = value;
        best = i;
      }
    });
    const pick = remaining.splice(best, 1)[0];
    for (const p of pick.pieces) uses.set(p.item.id, (uses.get(p.item.id) ?? 0) + 1);
    chosen.push(pick);
  }
  return chosen;
}

export function generateLooks(input: GenerateInput): GenerateResult {
  const { filters: f, context, skip = [], limit = 8 } = input;
  const pool = buildPool(input);
  if (!f.useWardrobe && !f.useWeb && !f.anchorItemId) return { looks: [], pool, reason: 'nothing-selected' };
  if (!pool.items.length) {
    const reason = f.useWeb && input.products?.length && !f.useWardrobe ? 'no-products-in-budget' : 'no-pieces';
    return { looks: [], pool, reason };
  }
  const engine = input.engine ?? new DeterministicEngine();
  const quick = input.quickEngine ?? new DeterministicEngine({ beamWidth: 12 });
  const anchor = f.anchorItemId ? [f.anchorItemId] : [];
  const ctx: RecommendationContext = {
    ...context,
    occasion: f.occasion,
    season: f.season,
    styleFocus: f.style,
    mustInclude: anchor,
  };
  const owned = pool.items.filter((i) => pool.sources.get(i.id)?.kind === 'owned');
  const fresh = pool.items.filter((i) => pool.sources.get(i.id)?.kind !== 'owned');
  const hasCloset = input.closet.length > 0;
  const candidates = new Map<string, Look>();
  const add = (recs: readonly Recommendation[]) => {
    for (const r of recs) {
      if (candidates.has(r.signature)) continue;
      const look = toLook(r, pool, f.budget);
      if (look && acceptable(look, f, hasCloset)) candidates.set(r.signature, look);
    }
  };
  const opts = { limit: Math.max(12, limit * 2), skip };

  // 1. Clothes the user owns.
  if (owned.length) add(engine.recommend(owned, ctx, opts));
  if (fresh.length) {
    if (owned.length) {
      // 2. The closet plus ONE new piece: each new piece gets its best outfit with what is owned.
      for (const n of fresh)
        add(quick.recommend([...owned, n], { ...ctx, mustInclude: [...anchor, n.id] }, { limit: 2, skip }));
    }
    // 3. Several new pieces (a whole new look, or filling several gaps in a small closet).
    if (!f.useWardrobe || candidates.size < limit)
      add(engine.recommend([...owned, ...fresh], ctx, { limit: 40, skip }));
  }
  const ranked = [...candidates.values()].sort(
    (a, b) => b.recommendation.scores.overall - a.recommendation.scores.overall || (a.id < b.id ? -1 : 1),
  );
  const picked = diverse(ranked, Math.max(limit * 2, limit));
  const ordered = interleave(picked, f).slice(0, limit);
  return { looks: ordered, pool, reason: ordered.length ? null : 'no-match' };
}

/** Other pieces for one role of a look, from the same pool and within the same budget; best first. */
export function replaceOptions(
  look: Look,
  role: OutfitRole,
  pool: Pool,
  filters: DiscoverFilters,
  context: RecommendationContext,
  engine: DeterministicEngine = new DeterministicEngine(),
  limit = 8,
): Look[] {
  const ctx: RecommendationContext = {
    ...context,
    occasion: filters.occasion,
    season: filters.season,
    styleFocus: filters.style,
  };
  return engine
    .alternatives(look.recommendation, role, pool.items, ctx)
    .map((r) => toLook(r, pool, filters.budget))
    .filter((l): l is Look => !!l)
    .slice(0, limit);
}
