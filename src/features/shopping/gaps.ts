import { DeterministicEngine } from '@/ml/recommendations/engine';
import { roleOf } from '@/ml/recommendations/roles';
import type { OutfitRole, RecommendationContext, StylistItem } from '@/ml/recommendations/types';

export type ClosetGap = {
  role: OutfitRole;
  category: string;
  color: string;
  /** New outfits scoring at least GOOD that this one piece would make possible with clothes already owned. */
  unlocks: number;
  /** Best outfit score it would reach. */
  best: number;
};

const GOOD = 75;

/** Hypothetical pieces worth checking: versatile colours in the roles that make outfits complete. */
const CANDIDATES: readonly { role: OutfitRole; category: string }[] = [
  { role: 'top', category: 'tshirt' },
  { role: 'top', category: 'shirt' },
  { role: 'bottom', category: 'jeans' },
  { role: 'bottom', category: 'trousers' },
  { role: 'shoes', category: 'sneakers' },
  { role: 'outerwear', category: 'jacket' },
];
const COLORS = ['white', 'black', 'navy', 'beige', 'grey', 'blue', 'olive', 'brown'];

/**
 * Which single piece would add the most good outfits to this closet? Each candidate is added to the closet as a
 * virtual item and the real outfit engine counts the outfits it would take part in. Nothing is bought or stored:
 * this only suggests what to look for.
 */
export function closetGaps(items: readonly StylistItem[], context: RecommendationContext, limit = 6): ClosetGap[] {
  const engine = new DeterministicEngine({ beamWidth: 20 });
  const owned = new Set(items.map((i) => `${i.category}|${i.primaryColor}`));
  const gaps: ClosetGap[] = [];
  for (const { role, category } of CANDIDATES) {
    for (const color of COLORS) {
      if (owned.has(`${category}|${color}`)) continue;
      const virtual: StylistItem = {
        id: `virtual:${category}:${color}`,
        name: `${color} ${category}`,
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
      if (roleOf(category) !== role) continue;
      const outfits = engine.recommend([...items, virtual], { ...context, mustInclude: [virtual.id] }, { limit: 20 });
      const good = outfits.filter((o) => o.scores.rule >= GOOD);
      if (good.length) {
        gaps.push({ role, category, color, unlocks: good.length, best: Math.max(...good.map((o) => o.scores.rule)) });
      }
    }
  }
  // Most new outfits first; one suggestion per category so the list stays varied.
  gaps.sort(
    (a, b) => b.unlocks - a.unlocks || b.best - a.best || (a.category + a.color < b.category + b.color ? -1 : 1),
  );
  const seen = new Set<string>();
  return gaps.filter((g) => (seen.has(g.category) ? false : (seen.add(g.category), true))).slice(0, limit);
}
