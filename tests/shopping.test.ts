import { completeWithCloset, costOf, newOutfitsOnBudget, withinBudget } from '@/features/shopping/budget';
import { closetGaps } from '@/features/shopping/gaps';
import { genderFrom, searchQuery } from '@/features/shopping/query';
import { SHOPS } from '@/features/shopping/shops';
import type { StylistItem } from '@/ml/recommendations/types';
import type { ShopProduct } from '@/services/processing/client';

jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: null } }));

/** Test data in the shape the server returns. Never shown to users. */
function product(id: string, price: number, shipping: number | null): ShopProduct {
  return {
    id,
    title: id,
    price,
    currency: 'EUR',
    shipping,
    total: shipping === null ? null : Math.round((price + shipping) * 100) / 100,
    image: null,
    url: `https://www.ebay.de/itm/${id}`,
    seller: null,
    condition: 'Neu',
    source: 'eBay',
    fetched_at: '2026-12-23T10:00:00Z',
  };
}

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

describe('shop links', () => {
  it('puts the query and the maximum price into links that support it', () => {
    const search = { query: 'Herren T-Shirt schwarz', maxPrice: 10 };
    const url = (id: string) => SHOPS.find((s) => s.id === id)!.url(search);
    expect(url('ebay')).toContain('_udhi=10');
    expect(url('ebay')).toContain('_nkw=Herren%20T-Shirt%20schwarz');
    expect(url('amazon')).toContain(encodeURIComponent('p_36:-1000'));
    expect(url('vinted')).toContain('price_to=10');
    expect(url('google-shopping')).toContain('ppr_max:10');
    for (const shop of SHOPS) {
      expect(shop.url(search).startsWith('https://')).toBe(true);
      if (!shop.priceInLink) expect(shop.url(search)).not.toMatch(/price|_udhi|p_36/);
    }
  });

  it('omits the price when there is no budget', () => {
    expect(SHOPS.find((s) => s.id === 'ebay')!.url({ query: 'jeans', maxPrice: null })).not.toContain('_udhi');
  });
});

describe('search queries', () => {
  it('builds German terms and never guesses unknown ids', () => {
    expect(searchQuery({ category: 'tshirt', color: 'black', gender: 'men' })).toBe('Herren T-Shirt schwarz');
    expect(searchQuery({ category: 'shirt', color: 'white', gender: 'women' })).toBe('Damen Bluse weiß');
    expect(searchQuery({ category: 'nope', color: 'nope', gender: null, extra: 'oversize' })).toBe('oversize');
    expect(genderFrom(['menswear'])).toBe('men');
    expect(genderFrom(['menswear', 'womenswear'])).toBeNull();
  });
});

describe('closet gaps', () => {
  it('suggests pieces that unlock outfits with what is owned', () => {
    const closet = [item('tee', 'tshirt', 'black'), item('chino', 'trousers', 'beige')];
    const gaps = closetGaps(closet, { occasion: null, season: null });
    expect(gaps.length).toBeGreaterThan(0);
    expect(gaps.some((g) => g.role === 'shoes')).toBe(true);
    gaps.forEach((g) => expect(g.unlocks).toBeGreaterThan(0));
    // Already owned combinations are not suggested again.
    expect(gaps.some((g) => g.category === 'tshirt' && g.color === 'black')).toBe(false);
  });
});

describe('budget', () => {
  const ctx = { occasion: null, season: null };

  it('counts shipping and never exceeds the budget', () => {
    const list = [product('a', 8, 2.5), product('b', 9.5, 0), product('c', 6, null), product('d', 11, 0)];
    expect(withinBudget(list, 10).map((p) => p.id)).toEqual(['b']); // a = 10.50 with shipping, c unknown
    expect(withinBudget(list, 10, false).map((p) => p.id)).toEqual(['c', 'b']); // unknown shipping allowed
    expect(costOf(list[2])).toEqual({ amount: 6, shippingKnown: false });
  });

  it('completes an outfit with owned clothes within a €10 budget', () => {
    const closet = [item('jeans', 'jeans', 'blue'), item('sneakers', 'sneakers', 'white')];
    const results = completeWithCloset(
      closet,
      [{ category: 'tshirt', color: 'black', products: [product('tee', 7.99, 2), product('tee2', 15, 0)] }],
      10,
      ctx,
    );
    expect(results.length).toBe(1);
    expect(results[0].total).toBeCloseTo(9.99);
    const ids = results[0].outfit.pieces.map((p) => p.item.id).sort();
    expect(ids).toEqual(['jeans', 'shop:tee', 'sneakers']);
  });

  it('builds whole outfits only when the total fits, cheapest first, and says when nothing fits', () => {
    const slots = [
      { category: 'tshirt', color: 'white', products: [product('t1', 5, 0), product('t2', 9, 0)] },
      { category: 'jeans', color: 'blue', products: [product('j1', 12, 0), product('j2', 20, 0)] },
      { category: 'sneakers', color: 'white', products: [product('s1', 15, 0)] },
    ];
    const ok = newOutfitsOnBudget(slots, 40, ctx);
    expect(ok.length).toBeGreaterThan(0);
    ok.forEach((o) => expect(o.total).toBeLessThanOrEqual(40));
    expect(ok[0].total).toBe(32);
    expect(newOutfitsOnBudget(slots, 20, ctx)).toEqual([]);
  });
});
