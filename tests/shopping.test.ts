import { costOf, withinBudget } from '@/features/shopping/budget';
import { genderFrom, searchQuery } from '@/features/shopping/query';
import { SHOPS } from '@/features/shopping/shops';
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

describe('budget', () => {
  it('counts shipping and never exceeds the budget', () => {
    const list = [product('a', 8, 2.5), product('b', 9.5, 0), product('c', 6, null), product('d', 11, 0)];
    expect(withinBudget(list, 10).map((p) => p.id)).toEqual(['b']); // a = 10.50 with shipping, c unknown
    expect(withinBudget(list, 10, false).map((p) => p.id)).toEqual(['c', 'b']); // unknown shipping allowed
    expect(costOf(list[2])).toEqual({ amount: 6, shippingKnown: false });
  });
});
