import {
  activeFilterCount,
  DEFAULT_FILTERS,
  styleAround,
  useDiscoverFilters,
  wardrobeFilters,
  type DiscoverFilters,
} from '@/features/discover/filters';
import { isSample, sampleCatalog } from '@/features/discover/sampleCatalog';
import { boardLayout } from '@/features/stylist/components/OutfitComposition';
import { generateLooks, MIN_IDEA_PRICE, replaceOptions } from '@/features/discover/generate';
import { classifyProduct, type ClassifiedProduct } from '@/features/discover/products';
import type { StylistItem } from '@/ml/recommendations/types';
import type { ShopProduct } from '@/services/processing/client';

jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: null } }));

// Test data only (shape of the server's product response); never shown in the app.
function product(id: string, title: string, price: number, shipping: number | null): ShopProduct {
  return {
    id,
    title,
    price,
    currency: 'EUR',
    shipping,
    total: shipping === null ? null : Math.round((price + shipping) * 100) / 100,
    image: `https://img.test/${id}.jpg`,
    url: `https://shop.test/${id}`,
    seller: null,
    condition: 'Neu',
    source: 'Test shop',
    fetched_at: '2026-12-23T10:00:00Z',
  };
}
const classified = (p: ShopProduct, category: string, color: string): ClassifiedProduct => ({
  product: p,
  category,
  color,
  styleTags: [],
});
function item(id: string, category: string, primaryColor: string): StylistItem {
  return {
    id,
    name: id,
    category,
    primaryColor,
    secondaryColors: [],
    pattern: 'solid',
    material: null,
    fit: null,
    sleeveLength: null,
    seasons: [],
    styleTags: [],
    formality: null,
    isFavorite: false,
  };
}

const closet = [
  item('black-jeans', 'jeans', 'black'),
  item('white-sneakers', 'sneakers', 'white'),
  item('grey-tee', 'tshirt', 'grey'),
  item('beige-chinos', 'trousers', 'beige'),
];
const products = [
  classified(product('shirt-8', 'Hemd weiß', 7.5, 2), 'shirt', 'white'), // 9.50 total
  classified(product('tee-6', 'T-Shirt navy', 6, 0), 'tshirt', 'navy'), // 6.00
  classified(product('tee-unknown', 'T-Shirt schwarz', 5, null), 'tshirt', 'black'), // 5 + shipping unknown
  classified(product('shirt-15', 'Hemd blau', 15, 0), 'shirt', 'blue'), // over a 10 budget
  classified(product('jacket-40', 'Jacke schwarz', 40, 0), 'jacket', 'black'),
];
const ctx = { occasion: null, season: null };
const filters = (patch: Partial<DiscoverFilters> = {}): DiscoverFilters => ({ ...DEFAULT_FILTERS, ...patch });
const ids = (look: { pieces: { item: { id: string } }[] }) => look.pieces.map((p) => p.item.id);

describe('product classification', () => {
  it('reads category and colour from the shop text', () => {
    const c = (title: string, extra: Partial<ShopProduct> = {}) =>
      classifyProduct({ ...product('x', title, 10, 0), ...extra });
    expect(c('Herren Jeansjacke blau')).toMatchObject({ category: 'jacket', color: 'blue' });
    expect(c('Slim Fit Jeans schwarz')).toMatchObject({ category: 'jeans', color: 'black' });
    expect(c('Oxford Hemd weiß')).toMatchObject({ category: 'shirt', color: 'white' });
    expect(c('Basic Poloshirt')).toMatchObject({ category: 'polo', color: null });
    expect(c('Oversized T-Shirt', { color: 'Navy' })).toMatchObject({ category: 'tshirt', color: 'navy' });
    expect(c('Oversized T-Shirt')!.styleTags).toContain('streetwear');
  });

  it('uses the searched category only when the shop text names none', () => {
    expect(classifyProduct(product('x', 'Classic Fit', 10, 0), { category: 'jeans', color: 'blue' })).toMatchObject({
      category: 'jeans',
      color: 'blue',
    });
    expect(classifyProduct(product('x', 'Something', 10, 0))).toBeNull();
  });
});

describe('unified outfit generation', () => {
  it('wardrobe only: every piece is owned and costs nothing', () => {
    const { looks } = generateLooks({ closet, products, filters: filters({ useWeb: false }), context: ctx });
    expect(looks.length).toBeGreaterThan(0);
    for (const l of looks) {
      expect(l.kind).toBe('owned');
      expect(l.cost.total).toBe(0);
      expect(l.pieces.every((p) => p.source.kind === 'owned')).toBe(true);
    }
  });

  it('mixes owned clothes with real products and never exceeds a 10 € budget', () => {
    const { looks } = generateLooks({ closet, products, filters: filters({ budget: 10 }), context: ctx });
    expect(looks.some((l) => l.kind === 'mixed')).toBe(true);
    for (const l of looks) {
      expect(l.cost.total).toBeLessThanOrEqual(10);
      expect(ids(l)).not.toContain('shop:shirt-15');
      expect(ids(l)).not.toContain('shop:jacket-40');
      // Owned pieces are 0 €, so the total is exactly the products' price plus stated shipping.
      const expected = l.pieces
        .filter((p) => p.source.kind === 'product')
        .reduce(
          (s, p) => s + (p.source.kind === 'product' ? p.source.product.price + (p.source.product.shipping ?? 0) : 0),
          0,
        );
      expect(l.cost.total).toBeCloseTo(expected);
    }
    const shirtLook = looks.find((l) => ids(l).includes('shop:shirt-8'));
    if (shirtLook) expect(shirtLook.cost).toMatchObject({ items: 7.5, shipping: 2, total: 9.5 });
  });

  it('counts shipping: 7.50 € + 2 € shipping does not fit a 9 € budget', () => {
    const { looks } = generateLooks({ closet, products, filters: filters({ budget: 9 }), context: ctx });
    looks.forEach((l) => expect(ids(l)).not.toContain('shop:shirt-8'));
  });

  it('flags unknown shipping instead of guessing it', () => {
    const { looks } = generateLooks({
      closet,
      products,
      filters: filters({ budget: 10, colors: ['black'] }),
      context: ctx,
    });
    const unknown = looks.find((l) => ids(l).includes('shop:tee-unknown'));
    expect(unknown?.cost.shippingUnknown).toBe(1);
  });

  it('web only: no owned pieces', () => {
    const { looks } = generateLooks({
      closet,
      products: [...products, classified(product('jeans-9', 'Jeans blau', 9, 0), 'jeans', 'blue')],
      filters: filters({ useWardrobe: false, budget: 100 }),
      context: ctx,
    });
    expect(looks.length).toBeGreaterThan(0);
    looks.forEach((l) => expect(l.pieces.every((p) => p.source.kind === 'product')).toBe(true));
  });

  it('without live product data suggests ideas with a budget share, never products', () => {
    const { looks } = generateLooks({ closet, products: null, filters: filters({ budget: 20 }), context: ctx });
    const withIdeas = looks.filter((l) => l.cost.ideas > 0);
    expect(withIdeas.length).toBeGreaterThan(0);
    for (const l of withIdeas) {
      expect(l.cost.total).toBe(0);
      for (const p of l.pieces.filter((x) => x.source.kind === 'idea')) {
        expect(p.maxPrice).toBeGreaterThanOrEqual(MIN_IDEA_PRICE);
        expect(p.maxPrice! * l.cost.ideas).toBeLessThanOrEqual(20);
      }
      expect(l.pieces.some((p) => p.source.kind === 'product')).toBe(false);
    }
  });

  it('applies colour, category and anchor filters', () => {
    const byColor = generateLooks({ closet, products, filters: filters({ colors: ['navy'] }), context: ctx }).looks;
    byColor.forEach((l) => expect(l.pieces.some((p) => p.item.primaryColor === 'navy')).toBe(true));

    const noShoes = generateLooks({
      closet,
      products,
      filters: filters({ groups: ['tops', 'bottoms'] }),
      context: ctx,
    }).looks;
    noShoes.forEach((l) => expect(l.pieces.some((p) => p.role === 'shoes')).toBe(false));

    const anchored = generateLooks({
      closet,
      products,
      filters: filters({ anchorItemId: 'beige-chinos' }),
      context: ctx,
    }).looks;
    expect(anchored.length).toBeGreaterThan(0);
    anchored.forEach((l) => expect(ids(l)).toContain('beige-chinos'));
  });

  it('regenerating with the shown looks skipped gives different looks', () => {
    const first = generateLooks({ closet, products, filters: filters(), context: ctx, limit: 3 }).looks;
    const next = generateLooks({
      closet,
      products,
      filters: filters(),
      context: ctx,
      limit: 3,
      skip: first.map((l) => l.id),
    }).looks;
    expect(next.length).toBeGreaterThan(0);
    next.forEach((l) => expect(first.map((f) => f.id)).not.toContain(l.id));
  });

  it('is deterministic', () => {
    const a = generateLooks({ closet, products, filters: filters(), context: ctx }).looks.map((l) => l.id);
    const b = generateLooks({ closet, products, filters: filters(), context: ctx }).looks.map((l) => l.id);
    expect(a).toEqual(b);
  });

  it('explains why nothing is shown', () => {
    expect(
      generateLooks({ closet, products, filters: filters({ useWardrobe: false, useWeb: false }), context: ctx }).reason,
    ).toBe('nothing-selected');
    expect(generateLooks({ closet: [], products: [], filters: filters(), context: ctx }).reason).toBe('no-pieces');
  });

  it('replacement options keep the budget and change only that piece', () => {
    const f = filters({ budget: 10 });
    const { looks, pool } = generateLooks({ closet, products, filters: f, context: ctx });
    const look = looks.find((l) => l.pieces.some((p) => p.role === 'top'))!;
    const options = replaceOptions(look, 'top', pool, f, ctx);
    expect(options.length).toBeGreaterThan(0);
    for (const o of options) {
      expect(o.cost.total).toBeLessThanOrEqual(10);
      const others = (l: typeof look) => ids({ pieces: l.pieces.filter((p) => p.role !== 'top') }).sort();
      expect(others(o)).toEqual(others(look));
    }
  });

  it('counts changed filters', () => {
    expect(activeFilterCount(DEFAULT_FILTERS)).toBe(0);
    expect(activeFilterCount({ ...DEFAULT_FILTERS, budget: 10, colors: ['red'] })).toBe(2);
  });
});

describe('two stylist tabs', () => {
  beforeEach(() => useDiscoverFilters.setState(useDiscoverFilters.getInitialState(), true));

  it('wardrobe filters use only owned clothes, all categories, no budget', () => {
    const f = wardrobeFilters({ occasion: 'work', season: null, style: null, anchorItemId: null });
    expect(f).toMatchObject({ useWardrobe: true, useWeb: false, budget: null, occasion: 'work' });
    const { looks } = generateLooks({ closet, products, filters: f, context: ctx });
    expect(looks.length).toBeGreaterThan(0);
    for (const l of looks) expect(l.pieces.every((p) => p.source.kind === 'owned')).toBe(true);
  });

  it('explore applies filters only when generating', () => {
    const s = useDiscoverFilters.getState();
    expect(s.applied).toBeNull();
    s.setFilters({ budget: 10 });
    expect(useDiscoverFilters.getState().applied).toBeNull();
    useDiscoverFilters.getState().generate();
    expect(useDiscoverFilters.getState().applied?.budget).toBe(10);
    useDiscoverFilters.getState().setFilters({ budget: 20 });
    expect(useDiscoverFilters.getState().applied?.budget).toBe(10);
  });

  it('"Style this item" opens the wardrobe tab around the item', () => {
    useDiscoverFilters.getState().setTab('explore');
    styleAround('beige-chinos');
    const s = useDiscoverFilters.getState();
    expect(s.tab).toBe('wardrobe');
    expect(s.wardrobe.anchorItemId).toBe('beige-chinos');
  });

  it('counts the gender filter as changed', () => {
    expect(activeFilterCount({ ...DEFAULT_FILTERS, gender: 'women' })).toBe(1);
  });
});

describe('sample catalogue', () => {
  it('is labelled sample, has no link or photo, and filters by gender', () => {
    const all = sampleCatalog(null);
    expect(all.every((c) => isSample(c.product) && !c.product.url && c.product.image === null)).toBe(true);
    const men = sampleCatalog('men');
    expect(men.length).toBeLessThan(all.length);
    expect(men.some((c) => c.category === 'dress')).toBe(false);
  });

  it('builds looks within a 10 € budget, mixing with the closet', () => {
    const { looks } = generateLooks({
      closet,
      products: sampleCatalog(null),
      filters: filters({ budget: 10 }),
      context: ctx,
    });
    expect(looks.length).toBeGreaterThan(0);
    for (const l of looks) expect(l.cost.total).toBeLessThanOrEqual(10);
    expect(looks.some((l) => l.kind === 'mixed')).toBe(true);
  });

  it('web-only looks are made of sample pieces and stay within budget', () => {
    const { looks } = generateLooks({
      closet,
      products: sampleCatalog('women'),
      filters: filters({ budget: 100, useWardrobe: false }),
      context: ctx,
    });
    expect(looks.length).toBeGreaterThan(1);
    for (const l of looks) {
      expect(l.kind).toBe('new');
      expect(l.cost.total).toBeLessThanOrEqual(100);
    }
  });
});

describe('lookbook board', () => {
  const piece = (role: string) => ({ role, item: { id: role } }) as never;
  const inside = (t: ReturnType<typeof boardLayout>[number]) =>
    t.left >= 0 && t.top >= 0 && t.left + t.width <= 100.001 && t.top + t.height <= 100.001;
  const overlap = (a: ReturnType<typeof boardLayout>[number], b: ReturnType<typeof boardLayout>[number]) =>
    a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;

  it.each([
    [['top', 'bottom']],
    [['top', 'bottom', 'shoes']],
    [['outerwear', 'top', 'bottom', 'shoes']],
    [['dress', 'shoes', 'accessory']],
    [['top', 'bottom', 'shoes', 'outerwear', 'accessory']],
    [['shoes', 'accessory', 'outerwear', 'top']],
  ])('places %j in tiles that fit and never overlap', (roles) => {
    const tiles = boardLayout(roles.map(piece));
    expect(tiles).toHaveLength(roles.length);
    for (const t of tiles) expect(inside(t)).toBe(true);
    for (let i = 0; i < tiles.length; i++) {
      for (let j = i + 1; j < tiles.length; j++) expect(overlap(tiles[i], tiles[j])).toBe(false);
    }
  });

  it('puts body pieces in the wide column, head to toe', () => {
    const tiles = boardLayout(['shoes', 'bottom', 'top'].map(piece));
    const top = tiles.find((t) => t.piece.role === 'top')!;
    const bottom = tiles.find((t) => t.piece.role === 'bottom')!;
    const shoes = tiles.find((t) => t.piece.role === 'shoes')!;
    expect(top.top).toBeLessThan(bottom.top);
    expect(top.width).toBeGreaterThan(shoes.width);
  });
});

describe('model refinements', () => {
  it('names outfits by style and palette', () => {
    const { looks } = generateLooks({ closet, products, filters: filters({ useWeb: false }), context: ctx });
    expect(looks.some((l) => / in /.test(l.recommendation.title))).toBe(true);
  });

  it('does not let one piece star in every look', () => {
    const big = [
      ...closet,
      item('navy-shirt', 'shirt', 'navy'),
      item('white-tee', 'tshirt', 'white'),
      item('blue-jeans', 'jeans', 'blue'),
      item('brown-boots', 'boots', 'brown'),
      item('black-jacket', 'jacket', 'black'),
    ];
    const { looks } = generateLooks({
      closet: big,
      products,
      filters: filters({ useWeb: false }),
      context: ctx,
      limit: 6,
    });
    expect(looks.length).toBe(6);
    const uses = new Map<string, number>();
    for (const l of looks) for (const p of l.pieces) uses.set(p.item.id, (uses.get(p.item.id) ?? 0) + 1);
    expect(Math.max(...uses.values())).toBeLessThan(looks.length);
  });

  it('starts the wardrobe tab on the current season', () => {
    const { currentSeason } = jest.requireActual('@/features/discover/filters');
    expect(currentSeason(new Date(2026, 11, 23))).toBe('winter');
    expect(currentSeason(new Date(2026, 6, 1))).toBe('summer');
  });
});
