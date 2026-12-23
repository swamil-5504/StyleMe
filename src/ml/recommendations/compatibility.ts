import type { FactorResult, OutfitPiece, OutfitRole, StylistItem } from './types';
import { clamp } from './util';

/**
 * Clothing compatibility (0–100): flexible garment-to-garment rules about silhouette, layering, footwear and fabric.
 * Each rule nudges the score and explains itself; none forbids a combination outright.
 */
type Rule = (
  get: (role: OutfitRole) => StylistItem | undefined,
  all: readonly OutfitPiece[],
) => {
  delta: number;
  reason?: string;
  caveat?: string;
} | null;

const is = (item: StylistItem | undefined, ...categories: string[]) => !!item && categories.includes(item.category);
const loose = (item: StylistItem | undefined) => item?.fit === 'oversized' || item?.fit === 'relaxed';

const RULES: Rule[] = [
  // Footwear
  (get) =>
    is(get('shoes'), 'formal-shoes') && is(get('bottom'), 'shorts')
      ? { delta: -20, caveat: 'Formal shoes look out of place with shorts' }
      : null,
  (get) =>
    is(get('shoes'), 'formal-shoes') && is(get('top'), 'hoodie')
      ? { delta: -15, caveat: 'Formal shoes and a hoodie pull in opposite directions' }
      : null,
  (get) =>
    is(get('shoes'), 'formal-shoes') && is(get('bottom'), 'trousers')
      ? { delta: 8, reason: 'Formal shoes finish tailored trousers properly' }
      : null,
  (get) =>
    is(get('shoes'), 'sneakers') && (get('bottom')?.formality ?? 0) >= 5
      ? { delta: -10, caveat: 'Sneakers dress down very formal trousers' }
      : null,
  (get) =>
    is(get('shoes'), 'sneakers') && is(get('bottom'), 'jeans', 'shorts')
      ? { delta: 5, reason: 'Sneakers keep denim and casual pieces relaxed' }
      : null,
  (get) =>
    is(get('shoes'), 'boots') && is(get('bottom'), 'jeans', 'trousers')
      ? { delta: 4, reason: 'Boots sit well under jeans and trousers' }
      : null,
  (get) =>
    is(get('shoes'), 'boots') && is(get('bottom'), 'shorts')
      ? { delta: -8, caveat: 'Boots with shorts is a hard look to pull off' }
      : null,
  (get) =>
    is(get('shoes'), 'sandals') && is(get('outerwear'), 'coat')
      ? { delta: -15, caveat: 'Sandals and a coat suit different weather' }
      : null,
  (get) =>
    is(get('shoes'), 'sandals') && is(get('top'), 'sweater', 'hoodie')
      ? { delta: -8, caveat: 'Sandals with knitwear mixes summer and winter' }
      : null,
  // Silhouette
  (get) => {
    const top = get('top');
    const bottom = get('bottom');
    if (!top || !bottom) return null;
    if (top.fit === 'oversized' && loose(bottom)) {
      return { delta: -8, caveat: 'A loose top over loose bottoms can look shapeless' };
    }
    if (top.fit === 'oversized' && bottom.fit === 'slim') {
      return { delta: 6, reason: 'The oversized top is balanced by a slim bottom' };
    }
    if (top.fit === 'slim' && loose(bottom)) {
      return { delta: 4, reason: 'A fitted top balances relaxed bottoms' };
    }
    return null;
  },
  // Layering
  (get) =>
    is(get('outerwear'), 'coat') && is(get('bottom'), 'shorts')
      ? { delta: -15, caveat: 'A coat with shorts mixes seasons' }
      : null,
  (get) =>
    is(get('outerwear'), 'coat') && is(get('top'), 'hoodie')
      ? { delta: -5, caveat: 'A hoodie under a tailored coat is bulky' }
      : null,
  (get) =>
    is(get('outerwear'), 'jacket') && is(get('top'), 'tshirt', 'shirt', 'polo')
      ? { delta: 4, reason: 'The jacket layers easily over a lighter top' }
      : null,
  (get) =>
    get('outerwear')?.material === 'leather' && get('bottom')?.material === 'denim'
      ? { delta: 4, reason: 'Leather and denim are a proven texture pairing' }
      : null,
  (get) =>
    get('outerwear')?.material === 'denim' && get('bottom')?.material === 'denim'
      ? { delta: -6, caveat: 'Denim on denim needs clearly different washes' }
      : null,
  // Fabric / season mismatch inside the outfit
  (get, all) => {
    const summer = all.some((p) => p.item.material === 'linen' || is(p.item, 'shorts', 'sandals'));
    const winter = all.some((p) => p.item.material === 'wool' || is(p.item, 'coat'));
    return summer && winter ? { delta: -8, caveat: 'Summer and winter fabrics are mixed' } : null;
  },
  // Dress specifics
  (get) =>
    get('dress') && is(get('shoes'), 'sneakers')
      ? { delta: 2, reason: 'Sneakers make the dress easy to wear every day' }
      : null,
];

export function clothingCompatibility(pieces: readonly OutfitPiece[]): FactorResult {
  const byRole = new Map(pieces.map((p) => [p.role, p.item] as const));
  const get = (role: OutfitRole) => byRole.get(role);
  let score = 82;
  const reasons: string[] = [];
  const caveats: string[] = [];
  for (const rule of RULES) {
    const r = rule(get, pieces);
    if (!r) continue;
    score += r.delta;
    if (r.reason) reasons.push(r.reason);
    if (r.caveat) caveats.push(r.caveat);
  }
  // A complete outfit (footwear included) is more useful than a partial one.
  if (!byRole.has('shoes')) score -= 6;
  return { score: clamp(score), reasons, caveats };
}
