import { COLORS } from '@/features/profile/preferences';
import { searchQuery } from '@/features/shopping/query';
import { categoryFor, colorFor, PATTERNS } from '@/features/wardrobe/catalog';
import { ruleClassifier } from '@/ml/classification/ruleClassifier';
import { extractColors } from '@/ml/color/extractColors';
import type { TrendLookData, TrendPieceData, TrendsResponse } from '@/services/processing/types';
import { base64ToBytes } from '@/utils/base64';

/**
 * Trend looks as the app uses them. The PC server finds the photos in fashion magazines' feeds and detects the
 * clothes; the colour of each piece is named here, by the same code that names the colours of closet items, so the
 * two can be compared. Nothing about the looks is built into the app.
 */

/** Part of the photo as fractions of its width and height: [left, top, width, height]. */
export type Box = readonly [number, number, number, number];

export type TrendPiece = {
  id: string;
  /** "Brown leather jacket" */
  label: string;
  /** Wardrobe catalogue ids. */
  category: string;
  /** The model's best guesses for the garment type with their probability, best first. */
  types: { id: string; p: number }[];
  /** False when the garment type is a guess: it is then named and compared by its place in the outfit. */
  sure: boolean;
  color: string | null;
  pattern: string | null;
  material: string | null;
  /** 1 very casual … 5 formal, estimated from the garment. */
  formality: number | null;
  /** Accessories: which kind, as the catalogue has a single accessory category. */
  accessory: AccessoryKind | null;
  box: Box;
};

export type AccessoryKind = 'hat' | 'bag' | 'scarf';

export type TrendProduct = TrendLookData['products'][number];

export type TrendLook = {
  id: string;
  title: string;
  gender: 'women' | 'men';
  summary: string;
  source: string;
  articleUrl: string;
  published: string;
  photo: { url: string; aspect: number };
  pieces: TrendPiece[];
  /** Products the magazine lists with this photo. */
  products: TrendProduct[];
};

export type Trends = { looks: TrendLook[]; updatedAt: string | null };

const ACCESSORY: Record<AccessoryKind, { label: string; de: string }> = {
  hat: { label: 'hat', de: 'Mütze Hut' },
  bag: { label: 'bag', de: 'Tasche' },
  scarf: { label: 'scarf', de: 'Schal' },
};
const isAccessory = (kind: string): kind is AccessoryKind => kind in ACCESSORY;

/** Materials worth naming: they define the piece, and shops can be searched by them. */
const MATERIAL: Record<string, { label: string; de: string }> = {
  leather: { label: 'leather', de: 'Leder' },
  suede: { label: 'suede', de: 'Wildleder' },
  denim: { label: 'denim', de: 'Jeans' },
  silk: { label: 'satin', de: 'Satin' },
  linen: { label: 'linen', de: 'Leinen' },
  knit: { label: 'knit', de: 'Strick' },
};
const PATTERN_DE: Record<string, string> = {
  striped: 'gestreift',
  checked: 'kariert',
  floral: 'geblümt',
  printed: 'gemustert',
};
/** Material words that would only repeat the garment ("denim jeans", "knit sweater"). */
const IMPLIED: Record<string, string> = { jeans: 'denim', sweater: 'knit' };

/** Below this the detected garment type is wrong too often to state it (heels and flats, for example). */
const SURE = 0.6;
const GENERIC: Partial<Record<TrendPieceData['kind'], { label: string; de: string }>> = {
  top: { label: 'top', de: 'Oberteil' },
  bottom: { label: 'bottoms', de: 'Hose' },
  shoes: { label: 'shoes', de: 'Schuhe' },
};
const genericOf = (p: Pick<TrendPiece, 'id' | 'sure'>) =>
  p.sure ? undefined : GENERIC[p.id as TrendPieceData['kind']];

const materialOf = (p: Pick<TrendPiece, 'category' | 'material'>) =>
  p.material && IMPLIED[p.category] !== p.material ? MATERIAL[p.material] : undefined;

function labelOf(p: Omit<TrendPiece, 'label' | 'box' | 'types' | 'formality'>): string {
  const color = colorFor(p.color)?.label;
  const pattern = p.pattern && p.pattern in PATTERN_DE ? PATTERNS.find((x) => x.id === p.pattern)?.label : undefined;
  const noun = p.accessory
    ? ACCESSORY[p.accessory].label
    : (genericOf(p)?.label ?? categoryFor(p.category)?.label ?? p.category);
  const words = [color, pattern, materialOf(p)?.label, noun].filter(Boolean).join(' ').toLowerCase();
  return (words.charAt(0).toUpperCase() + words.slice(1)).replace('t-shirt', 'T-shirt');
}

export function pieceFrom(data: TrendPieceData): TrendPiece | null {
  const { sample } = data;
  const colors = extractColors({
    width: sample.width,
    height: sample.height,
    data: base64ToBytes(sample.rgba),
    hasAlpha: true,
  });
  const c = ruleClassifier.classify({ tags: data.tags, colors });
  if (!c.category || !categoryFor(c.category)) return null;
  const piece = {
    id: data.kind,
    category: c.category,
    sure: c.categoryConfidence >= SURE,
    color: c.primaryColor,
    // The tagger is less sure about details on a worn garment: only name them when it is confident.
    pattern: c.check.includes('pattern') ? null : c.pattern,
    material: c.check.includes('material') ? null : c.material,
    accessory: isAccessory(data.kind) ? data.kind : null,
  };
  const types = (data.tags.category ?? []).filter((t) => t.p >= 0.05 && categoryFor(t.id));
  return { ...piece, types, formality: c.formality, label: labelOf(piece), box: data.box };
}

/** Looks never change, so each is worked out once even though the list is fetched again while the PC adds more. */
const known = new Map<string, TrendPiece[]>();
function piecesOf(look: TrendLookData): TrendPiece[] {
  const pieces = known.get(look.id) ?? look.pieces.flatMap((p) => pieceFrom(p) ?? []);
  known.set(look.id, pieces);
  return pieces;
}

export function trendsFrom(response: TrendsResponse): Trends {
  const current = new Set(response.looks.map((l) => l.id));
  for (const id of known.keys()) if (!current.has(id)) known.delete(id);
  const looks = response.looks.flatMap((l): TrendLook[] => {
    const pieces = piecesOf(l);
    if (pieces.length < 2) return [];
    return [
      {
        id: l.id,
        title: l.title,
        gender: l.gender,
        summary: l.article.summary,
        source: l.article.source,
        articleUrl: l.article.url,
        published: l.article.published,
        photo: { url: l.image.url, aspect: l.image.width / l.image.height },
        pieces,
        products: l.products,
      },
    ];
  });
  return { looks, updatedAt: response.updated_at };
}

/** Google Lens on the look's public photo: finds the same clothes or the closest ones, with shop links. */
export const lensUrl = (photoUrl: string) => `https://lens.google.com/uploadbyurl?url=${encodeURIComponent(photoUrl)}`;

/** German shop search for a piece, e.g. "Damen Jacke braun Leder". */
export function shopQuery(look: Pick<TrendLook, 'gender'>, piece: TrendPiece): string {
  const details = [
    piece.accessory ? ACCESSORY[piece.accessory].de : genericOf(piece)?.de,
    materialOf(piece)?.de,
    piece.pattern ? PATTERN_DE[piece.pattern] : null,
  ];
  return searchQuery({
    category: piece.accessory || genericOf(piece) ? null : piece.category,
    color: COLORS.some((c) => c.id === piece.color) ? piece.color : null,
    gender: look.gender,
    extra: details.filter(Boolean).join(' '),
  });
}
