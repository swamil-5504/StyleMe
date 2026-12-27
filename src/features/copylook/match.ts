import type { AccessoryKind, TrendPiece } from '@/features/copylook/trends';
import { COLORS } from '@/features/profile/preferences';
import type { ClothingItem } from '@/features/wardrobe/model';
import { deltaE2000, hexToRgb, rgbToLab, type Lab } from '@/ml/color/colorMath';
import { colorHarmony } from '@/ml/recommendations/color';
import { formalityOf } from '@/ml/recommendations/formality';
import { roleOf } from '@/ml/recommendations/roles';
import type { OutfitPiece, StylistItem } from '@/ml/recommendations/types';

/**
 * Compares the pieces of a trend look with the closet. Pure and deterministic.
 *
 * "match" = the same garment in the same colour, "close" = gives the same effect. When nothing in the closet comes
 * close, "swap" is the item of the same kind that goes best with the rest of the look, and is labelled as different.
 */
export type ClosetItem = StylistItem & Pick<ClothingItem, 'subcategory' | 'tags'>;
export type MatchLevel = 'match' | 'close' | 'swap';
export type Option<T extends ClosetItem = ClosetItem> = { item: T; score: number; level: MatchLevel };
export type PieceMatch<T extends ClosetItem = ClosetItem> = {
  piece: TrendPiece;
  /** The closet item used for this piece, or null when nothing fits. */
  best: Option<T> | null;
  /** Everything in the closet that could take this place, best first (includes `best`). */
  options: Option<T>[];
};

const MATCH = 0.82;
const CLOSE = 0.62;
/** Below this the colour is too far off to give the look's effect, whatever the garment is. */
const MIN_COLOR = 0.5;
/** A "match" needs practically the same colour: cream for beige, but not black for navy. */
const MATCH_COLOR = 0.7;
/** A swap must go with the rest of the look at least this well (colour harmony, 0-100) and be a similar garment. */
const MIN_HARMONY = 72;
const MIN_SWAP_GARMENT = 0.3;

/** Garments that replace each other well; others with the same role (e.g. a hoodie for a shirt) count less. */
const SIMILAR: readonly (readonly string[])[] = [
  ['tshirt', 'polo'],
  ['shirt', 'polo'],
  ['hoodie', 'sweater'],
  ['jeans', 'trousers'],
  ['jacket', 'coat'],
];
/** Worn as a layer or as a top, and easily confused in a photo: a heavy shirt or an open cardigan is also a jacket. */
const LAYERS: readonly (readonly string[])[] = [
  ['shirt', 'jacket'],
  ['sweater', 'jacket'],
  ['hoodie', 'jacket'],
];

const ACCESSORY_WORDS: Record<AccessoryKind, RegExp> = {
  hat: /\b(hat|cap|beanie|beret|fedora)s?\b|mütze|\bhut\b|kappe/i,
  bag: /bag|backpack|clutch|purse|tote|tasche|rucksack/i,
  scarf: /scarf|scarves|shawl|schal|tuch/i,
};

const LAB: Record<string, Lab> = Object.fromEntries(COLORS.map((c) => [c.id, rgbToLab(hexToRgb(c.hex))]));

const paired = (list: readonly (readonly string[])[], a: string, b: string) =>
  list.some((s) => s.includes(a) && s.includes(b));

function categoryScore(wanted: string, have: string): number {
  if (wanted === have) return 1;
  if (paired(SIMILAR, wanted, have)) return 0.75;
  if (paired(LAYERS, wanted, have)) return 0.5;
  return roleOf(wanted) === roleOf(have) ? 0.35 : 0;
}

/**
 * How well the item's garment type fits, 0 = another place in the outfit. A photo often leaves two types open
 * ("70 % jacket, 25 % shirt"), so each type the model considered counts by its probability.
 */
function garmentScore(piece: TrendPiece, item: ClosetItem): number {
  const types = piece.types.length ? piece.types : [{ id: piece.category, p: 1 }];
  const total = types.reduce((sum, t) => sum + t.p, 0);
  return types.reduce((sum, t) => sum + t.p * categoryScore(t.id, item.category), 0) / total;
}

/** The catalogue has a single "accessory" category: a beanie must not stand in for a bag. */
const sameAccessory = (piece: TrendPiece, item: ClosetItem) =>
  !piece.accessory || ACCESSORY_WORDS[piece.accessory].test([item.name, item.subcategory, ...item.tags].join(' '));

/** 1 = same colour, 0 = clearly different. An unknown colour gets a middling score, never a "match". */
export function colorScore(wanted: string | null, have: string | null): number {
  if (!wanted || !have) return MIN_COLOR;
  if (wanted === have) return 1;
  const a = LAB[wanted];
  const b = LAB[have];
  return a && b ? Math.max(0, 1 - deltaE2000(a, b) / 35) : 0;
}

/** The item's main colour counts fully, a second colour (stripes, a two-tone jacket) a little less. */
const itemColorScore = (piece: TrendPiece, item: ClosetItem) =>
  Math.max(
    colorScore(piece.color, item.primaryColor),
    ...item.secondaryColors.map((c) => (piece.color ? 0.8 * colorScore(piece.color, c) : 0)),
  );

export function scoreItem(piece: TrendPiece, item: ClosetItem): number {
  const garment = garmentScore(piece, item);
  if (!garment || !sameAccessory(piece, item)) return 0;
  const color = itemColorScore(piece, item);
  if (color < MIN_COLOR) return 0;
  const wantedPattern = piece.pattern ?? 'solid';
  const pattern = !item.pattern ? 0.7 : item.pattern === wantedPattern ? 1 : 0.2;
  const material = !piece.material || !item.material ? 0.7 : item.material === piece.material ? 1 : 0.2;
  const formality = piece.formality === null ? 0.7 : Math.max(0, 1 - Math.abs(piece.formality - formalityOf(item)) / 3);
  return 0.4 * garment + 0.35 * color + 0.09 * pattern + 0.09 * material + 0.07 * formality;
}

/** The look's own piece as an item, to judge what goes with it. */
const asWorn = (piece: TrendPiece): StylistItem => ({
  id: piece.id,
  name: piece.label,
  category: piece.category,
  primaryColor: piece.color,
  secondaryColors: [],
  pattern: piece.pattern,
  material: piece.material,
  fit: null,
  sleeveLength: null,
  seasons: [],
  styleTags: [],
  formality: piece.formality,
  isFavorite: false,
});

/**
 * The best closet item for every piece. Each item is used once, strongest pairs first. `chosen` holds the user's own
 * picks (piece id → item id), which win over the automatic choice. `swaps: false` leaves out the search for stand-ins,
 * which is most of the work, for lists of looks that only need `ownedCount`.
 */
export function matchLook<T extends ClosetItem>(
  pieces: readonly TrendPiece[],
  closet: readonly T[],
  chosen: Readonly<Record<string, string>> = {},
  { swaps: withSwaps = true }: { swaps?: boolean } = {},
): PieceMatch<T>[] {
  const options = pieces.map((piece) =>
    closet
      .map((item): Option<T> => {
        const score = scoreItem(piece, item);
        // Only the same type of garment in the same colour can be a "match", however well the rest fits.
        const same =
          piece.sure && piece.category === item.category && colorScore(piece.color, item.primaryColor) >= MATCH_COLOR;
        return { item, score, level: same && score >= MATCH ? 'match' : 'close' };
      })
      .filter((o) => o.score >= CLOSE)
      .sort(byScore),
  );
  const best: (Option<T> | null)[] = pieces.map(() => null);
  const used = new Set<string>();
  const take = (i: number, o: Option<T>) => {
    if (best[i] || used.has(o.item.id)) return;
    best[i] = o;
    used.add(o.item.id);
  };
  /** The user's own picks go first, then the strongest pairs. */
  const assign = (lists: Option<T>[][]) => {
    pieces.forEach((p, i) => {
      const pick = lists[i].find((o) => o.item.id === chosen[p.id]);
      if (pick) take(i, pick);
    });
    lists
      .flatMap((list, i) => list.map((o) => ({ i, o })))
      .sort((a, b) => b.o.score - a.o.score || a.i - b.i)
      .forEach(({ i, o }) => take(i, o));
  };

  if (!withSwaps) {
    assign(options);
    return pieces.map((piece, i) => ({ piece, best: best[i], options: options[i] }));
  }

  // What else would go with the look, judged against the pieces as they will really be worn.
  const swapsFor = (i: number): Option<T>[] => {
    const rest = pieces.flatMap((p, k): OutfitPiece[] => {
      const item = best[k]?.item ?? asWorn(p);
      const role = roleOf(item.category);
      return k !== i && role ? [{ role, item }] : [];
    });
    return closet
      .flatMap((item): Option<T>[] => {
        const garment = garmentScore(pieces[i], item);
        const role = roleOf(item.category);
        if (!role || !item.primaryColor || garment < MIN_SWAP_GARMENT || !sameAccessory(pieces[i], item)) return [];
        if (options[i].some((o) => o.item.id === item.id)) return [];
        const harmony = colorHarmony([...rest, { role, item }]).score;
        // Always below CLOSE, so a swap never outranks a piece that is really close.
        return harmony < MIN_HARMONY
          ? []
          : [{ item, level: 'swap', score: CLOSE * (0.5 * garment + (0.5 * harmony) / 100) }];
      })
      .sort(byScore);
  };

  // A pick may be a swap: honour it before the automatic choice fills its place.
  const swapPicks = pieces.map((p, i) =>
    chosen[p.id] && !options[i].some((o) => o.item.id === chosen[p.id])
      ? swapsFor(i).filter((o) => o.item.id === chosen[p.id])
      : [],
  );
  swapPicks.forEach((list, i) => list.forEach((o) => take(i, o)));
  assign(options);
  const swaps = pieces.map((_, i) => swapsFor(i));
  assign(swaps);
  return pieces.map((piece, i) => ({ piece, best: best[i], options: [...options[i], ...swaps[i]] }));
}

const byScore = (a: Option, b: Option) => b.score - a.score || a.item.id.localeCompare(b.item.id);

/** Pieces the user really has: a stand-in does not count. */
export const ownedCount = (matches: readonly PieceMatch[]) =>
  matches.filter((m) => m.best && m.best.level !== 'swap').length;
