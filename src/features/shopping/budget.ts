import type { ShopProduct } from '@/services/processing/client';

/**
 * Cost of a product: price + shipping. When the shop did not state shipping, the cost is the item price and is
 * flagged as incomplete; it is never guessed.
 */
export type Cost = { amount: number; shippingKnown: boolean };

export function costOf(p: Pick<ShopProduct, 'price' | 'total'>): Cost {
  return p.total !== null ? { amount: p.total, shippingKnown: true } : { amount: p.price, shippingKnown: false };
}

/** Products within a budget, cheapest first. With `strict`, products with unknown shipping are left out. */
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
