import { cropFrame } from '@/features/copylook/components/PhotoCrop';
import { colorScore, matchLook, ownedCount, scoreItem } from '@/features/copylook/match';
import { lensUrl, shopQuery, trendsFrom, type TrendLook, type TrendPiece } from '@/features/copylook/trends';
import { outfitOf } from '@/features/copylook/useCopyLook';
import { extrasOf } from '@/features/discover/useDiscover';
import { DeterministicEngine } from '@/ml/recommendations/engine';
import type { TrendLookData, TrendPieceData } from '@/services/processing/types';

import { makeItem } from './fixtures/clothing';

jest.mock('@/database/database', () => ({ getDatabase: jest.fn() }));
jest.mock('@/services/images/imageStore', () => ({ deleteImageFiles: jest.fn() }));
jest.mock('expo-crypto', () => ({ randomUUID: jest.fn(() => 'uuid') }));
jest.mock('@/services/storage/keyValueStore', () => ({
  keyValueStore: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined },
}));

const BLACK = [20, 20, 20];
const BROWN = [110, 70, 40];

/** A garment as the server sends it, in one flat colour. */
function garment(
  kind: TrendPieceData['kind'],
  category: string,
  rgb: number[],
  tags: TrendPieceData['tags'] = {},
  p = 0.95,
): TrendPieceData {
  const rgba = Buffer.from(Array.from({ length: 256 }, () => [...rgb, 255]).flat()).toString('base64');
  return {
    kind,
    box: [0.2, 0.1, 0.5, 0.4],
    tags: { category: [{ id: category, p }], ...tags },
    sample: { width: 16, height: 16, rgba },
  };
}

function lookData(id: string, pieces: TrendPieceData[], gender: 'women' | 'men' = 'men'): TrendLookData {
  return {
    id,
    title: 'Leather and denim',
    gender,
    image: { url: 'https://img.test/look 1.jpg?w=2&h=3', width: 800, height: 1200, alt: '' },
    article: {
      title: 'Winter trends',
      summary: 'What to wear.',
      url: 'https://mag.test/a',
      source: 'Test Magazine',
      published: '2026-12-20T00:00:00Z',
    },
    pieces,
    products: [],
  };
}

const parse = (...looks: TrendLookData[]) =>
  trendsFrom({ looks, updated_at: null, refreshing: false, error: null }).looks;

const look: TrendLook = parse(
  lookData('main', [
    garment('top', 'jacket', BLACK, { material: [{ id: 'leather', p: 0.99 }], pattern: [{ id: 'solid', p: 0.99 }] }),
    garment('bottom', 'jeans', BLACK, { material: [{ id: 'denim', p: 0.99 }] }),
    garment('bag', 'accessory', BROWN),
  ]),
)[0];
const [jacketPiece, , bagPiece] = look.pieces;

describe('looks from the server', () => {
  it('names each piece by colour, material and garment', () => {
    expect(look.pieces.map((p) => p.label)).toEqual(['Black leather jacket', 'Black jeans', 'Brown bag']);
    expect(look).toMatchObject({ source: 'Test Magazine', articleUrl: 'https://mag.test/a' });
  });

  it('does not state a garment type or detail the model is unsure about', () => {
    const [unsure] = parse(
      lookData('unsure', [
        garment('shoes', 'sandals', BLACK, { material: [{ id: 'leather', p: 0.3 }] }, 0.45),
        garment('top', 'shirt', BLACK),
      ]),
    );
    expect(unsure.pieces[0]).toMatchObject({ label: 'Black shoes', sure: false, material: null });
    expect(shopQuery(unsure, unsure.pieces[0])).toBe('Herren schwarz Schuhe');
  });

  it('skips a look with fewer than two recognised pieces', () => {
    expect(parse(lookData('single', [garment('top', 'shirt', BLACK), garment('bag', 'unknown', BLACK)]))).toEqual([]);
  });
});

describe('matching a look with the closet', () => {
  it('finds the same garment in the same colour', () => {
    const jacket = makeItem({ category: 'jacket', primaryColor: 'black', pattern: 'solid', material: 'leather' });
    const m = matchLook(look.pieces, [jacket]);
    expect(m[0].best).toMatchObject({ item: { id: jacket.id }, level: 'match' });
    expect(ownedCount(m)).toBe(1);
  });

  it('calls a similar garment close, not a match', () => {
    const coat = makeItem({ category: 'coat', primaryColor: 'black', pattern: 'solid' });
    expect(matchLook(look.pieces, [coat])[0].best?.level).toBe('close');
  });

  it('reports a piece as missing rather than using a clearly different colour or garment', () => {
    const closet = [
      makeItem({ category: 'jacket', primaryColor: 'white' }),
      makeItem({ category: 'jeans', primaryColor: 'red' }),
      makeItem({ category: 'dress', primaryColor: 'black' }),
    ];
    expect(ownedCount(matchLook(look.pieces, closet))).toBe(0);
  });

  it('is never a "match" when the colour or the garment type is unknown', () => {
    const noColor = makeItem({ category: 'jacket', primaryColor: null, pattern: 'solid', material: 'leather' });
    expect(matchLook(look.pieces, [noColor])[0].best?.level).not.toBe('match');
    const guess: TrendPiece = { ...jacketPiece, sure: false };
    const same = makeItem({ category: 'jacket', primaryColor: 'black', pattern: 'solid', material: 'leather' });
    expect(matchLook([guess], [same])[0].best?.level).toBe('close');
  });

  it('does not use one item for two pieces', () => {
    const jacket = makeItem({ category: 'jacket', primaryColor: 'black' });
    expect(ownedCount(matchLook([jacketPiece, { ...jacketPiece, id: 'second' }], [jacket]))).toBe(1);
  });

  it('only accepts the right kind of accessory', () => {
    const accessory = (name: string) => makeItem({ category: 'accessory', primaryColor: 'brown', name });
    expect(scoreItem(bagPiece, accessory('Brown beanie'))).toBe(0);
    expect(scoreItem(bagPiece, accessory('Leather backpack'))).toBeGreaterThan(0.8);
  });

  it("uses the user's own pick when there is one", () => {
    const a = makeItem({ category: 'jacket', primaryColor: 'black', pattern: 'solid' });
    const b = makeItem({ category: 'coat', primaryColor: 'black', pattern: 'solid' });
    expect(matchLook(look.pieces, [a, b])[0].best?.item.id).toBe(a.id);
    expect(matchLook(look.pieces, [a, b], { top: b.id })[0].best?.item.id).toBe(b.id);
  });

  it('rates colours by how close they look', () => {
    expect(colorScore('black', 'black')).toBe(1);
    expect(colorScore('beige', 'cream')).toBeGreaterThan(colorScore('beige', 'blue'));
    expect(colorScore('white', 'black')).toBeLessThan(0.35);
  });

  describe('trousers in a tan-trouser look', () => {
    const tan: TrendPiece = {
      ...jacketPiece,
      id: 'bottom',
      category: 'trousers',
      types: [],
      color: 'brown',
      material: null,
    };
    const trousers = (primaryColor: string, secondaryColors: string[] = []) =>
      makeItem({ category: 'trousers', primaryColor, secondaryColors, pattern: 'solid' });

    it('accepts a neighbouring colour', () => {
      expect(matchLook([{ ...tan, color: 'navy' }], [trousers('black')])[0].best?.level).toBe('close');
    });

    it('offers a clearly different colour only as a stand-in, which is not counted as owned', () => {
      const m = matchLook([jacketPiece, tan], [trousers('black')]);
      expect(m[1].best?.level).toBe('swap');
      expect(ownedCount(m)).toBe(0);
    });

    it('counts the same owned pieces when stand-ins are left out', () => {
      const closet = [trousers('black'), makeItem({ category: 'jacket', primaryColor: 'black' })];
      const quick = matchLook([jacketPiece, tan], closet, {}, { swaps: false });
      expect(quick[1].best).toBeNull();
      expect(ownedCount(quick)).toBe(ownedCount(matchLook([jacketPiece, tan], closet)));
    });

    it('offers no stand-in that clashes with the rest of the look', () => {
      const red: TrendPiece = { ...jacketPiece, color: 'red' };
      const clash = matchLook([red, tan], [trousers('pink'), trousers('green')]);
      expect(clash[1].options.every((o) => o.item.primaryColor !== 'green')).toBe(true);
    });

    it('prefers a close piece to a stand-in, unless the user picks the stand-in', () => {
      const [black, brown] = [trousers('black'), trousers('brown')];
      expect(matchLook([jacketPiece, tan], [black, brown])[1].best?.item.id).toBe(brown.id);
      const picked = matchLook([jacketPiece, tan], [black, brown], { bottom: black.id })[1];
      expect(picked.best).toMatchObject({ item: { id: black.id }, level: 'swap' });
    });

    it('takes a second colour into account', () => {
      expect(scoreItem(tan, trousers('black', ['brown']))).toBeGreaterThan(0.6);
      expect(scoreItem(tan, trousers('black'))).toBe(0);
    });
  });

  it('considers every garment type the model thought possible', () => {
    const shirt = makeItem({ category: 'shirt', primaryColor: 'black', pattern: 'solid', material: 'cotton' });
    const jacketOnly: TrendPiece = { ...jacketPiece, material: null, types: [{ id: 'jacket', p: 1 }] };
    const maybeShirt = {
      ...jacketOnly,
      types: [
        { id: 'jacket', p: 0.5 },
        { id: 'shirt', p: 0.45 },
      ],
    };
    expect(scoreItem(maybeShirt, shirt)).toBeGreaterThan(scoreItem(jacketOnly, shirt));
  });
});

describe('saving a copied look', () => {
  it('keeps owned clothes and stores every missing piece as a piece to find', () => {
    const withHat = parse(
      lookData('hat-and-bag', [
        garment('top', 'jacket', BLACK),
        garment('bottom', 'jeans', BLACK),
        garment('bag', 'accessory', BLACK),
        garment('hat', 'accessory', BLACK),
      ]),
    )[0];
    const jacket = makeItem({ category: 'jacket', primaryColor: 'black' });
    const outfit = outfitOf(withHat, matchLook(withHat.pieces, [jacket]), new DeterministicEngine(), {
      occasion: null,
      season: 'winter',
    })!;
    expect(outfit.recommendation.title).toBe(withHat.title);
    expect(outfit.pieces.filter((p) => p.source.kind === 'owned').map((p) => p.item.id)).toEqual([jacket.id]);
    // The bag and the hat share category and colour but are two pieces.
    expect(extrasOf(outfit)).toHaveLength(3);
    expect(extrasOf(outfit).every((e) => e.kind === 'idea' && e.price === null && e.productUrl === null)).toBe(true);
  });
});

describe('finding the pieces', () => {
  it('passes the whole photo address to the visual search', () => {
    expect(new URL(lensUrl(look.photo.url)).searchParams.get('url')).toBe(look.photo.url);
  });

  it('searches shops with the gender, colour and material', () => {
    expect(shopQuery(look, jacketPiece)).toBe('Herren Jacke schwarz Leder');
    expect(shopQuery(look, bagPiece)).toBe('Herren braun Tasche');
  });

  it('keeps the tile covered by the photo, also for pieces at the edge', () => {
    for (const box of [
      [0, 0, 0.2, 0.1],
      [0.9, 0.9, 0.1, 0.1],
      [0, 0, 1, 1],
      [0.4, 0.2, 0.1, 0.7],
    ] as const) {
      const f = cropFrame(box, look.photo.aspect, 88);
      expect(f.left).toBeLessThanOrEqual(0.001);
      expect(f.top).toBeLessThanOrEqual(0.001);
      expect(f.left + f.width).toBeGreaterThanOrEqual(87.999);
      expect(f.top + f.height).toBeGreaterThanOrEqual(87.999);
    }
  });
});
