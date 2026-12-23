import type { ClassifiedProduct } from '@/features/discover/products';
import type { ShopProduct } from '@/services/processing/client';

/**
 * SAMPLE CATALOGUE (demo data). Not real products: no shop, no link, no photo. Prices are typical example prices so
 * the budget logic can be tried before a real product feed is connected. Every sample piece is labelled "Sample"
 * in the app and drawn as an illustration, and the Explore tab says when samples are shown.
 */
export const SAMPLE_SOURCE = 'Sample catalogue';

type Row = [
  id: string,
  title: string,
  category: string,
  color: string,
  gender: 'men' | 'women' | 'unisex',
  price: number,
  shipping: number,
  styles: string[],
];

const ROWS: Row[] = [
  ['tee-white', 'Organic cotton tee', 'tshirt', 'white', 'unisex', 7.99, 0, ['minimalist', 'casual']],
  ['tee-black', 'Heavyweight boxy tee', 'tshirt', 'black', 'unisex', 9.99, 0, ['streetwear']],
  ['tee-navy', 'Slub jersey tee', 'tshirt', 'navy', 'men', 8.5, 0, ['casual', 'scandinavian']],
  ['tee-cream', 'Ribbed fitted tee', 'tshirt', 'cream', 'women', 8.99, 0, ['minimalist']],
  ['tee-olive', 'Garment-dyed tee', 'tshirt', 'olive', 'unisex', 11.99, 2.95, ['streetwear', 'casual']],
  [
    'shirt-white',
    'Oxford button-down shirt',
    'shirt',
    'white',
    'men',
    24.99,
    0,
    ['old-money', 'smart-casual', 'classic'],
  ],
  ['shirt-blue', 'Poplin shirt', 'shirt', 'blue', 'men', 19.99, 3.95, ['business-casual', 'classic']],
  ['shirt-beige', 'Linen shirt', 'shirt', 'beige', 'unisex', 27.99, 0, ['old-money', 'scandinavian']],
  ['blouse-cream', 'Satin blouse', 'shirt', 'cream', 'women', 22.99, 0, ['contemporary', 'smart-casual']],
  ['polo-navy', 'Knitted polo', 'polo', 'navy', 'men', 29.99, 0, ['old-money', 'smart-casual']],
  ['polo-cream', 'Piqué polo', 'polo', 'cream', 'unisex', 17.99, 3.95, ['old-money', 'classic']],
  ['hoodie-grey', 'Fleece hoodie', 'hoodie', 'grey', 'unisex', 24.99, 0, ['streetwear', 'athleisure']],
  ['hoodie-black', 'Oversized hoodie', 'hoodie', 'black', 'unisex', 29.99, 0, ['streetwear']],
  ['sweater-beige', 'Merino crew-neck sweater', 'sweater', 'beige', 'unisex', 34.99, 0, ['old-money', 'minimalist']],
  ['sweater-navy', 'Cable-knit sweater', 'sweater', 'navy', 'men', 39.99, 0, ['old-money', 'classic']],
  ['sweater-cream', 'Chunky knit sweater', 'sweater', 'cream', 'women', 32.99, 0, ['scandinavian', 'casual']],
  ['jeans-blue', 'Straight-leg jeans', 'jeans', 'blue', 'unisex', 29.99, 0, ['casual', 'classic']],
  ['jeans-black', 'Slim black jeans', 'jeans', 'black', 'men', 34.99, 0, ['streetwear', 'contemporary']],
  ['jeans-light', 'Wide-leg jeans', 'jeans', 'blue', 'women', 32.99, 0, ['contemporary', 'vintage']],
  ['chino-beige', 'Slim chinos', 'trousers', 'beige', 'men', 24.99, 3.95, ['smart-casual', 'old-money']],
  ['chino-navy', 'Tapered chinos', 'trousers', 'navy', 'men', 24.99, 3.95, ['business-casual']],
  ['trousers-black', 'Tailored trousers', 'trousers', 'black', 'women', 29.99, 0, ['formal', 'business-casual']],
  ['trousers-grey', 'Pleated wool-blend trousers', 'trousers', 'grey', 'unisex', 39.99, 0, ['old-money', 'formal']],
  ['cargo-olive', 'Relaxed cargo trousers', 'trousers', 'olive', 'unisex', 27.99, 0, ['streetwear']],
  ['shorts-beige', 'Chino shorts', 'shorts', 'beige', 'men', 14.99, 2.95, ['casual']],
  ['skirt-black', 'Pleated midi skirt', 'skirt', 'black', 'women', 22.99, 0, ['contemporary', 'smart-casual']],
  ['skirt-beige', 'A-line skirt', 'skirt', 'beige', 'women', 19.99, 3.95, ['classic']],
  ['dress-black', 'Slip midi dress', 'dress', 'black', 'women', 29.99, 0, ['contemporary', 'formal']],
  ['dress-navy', 'Shirt dress', 'dress', 'navy', 'women', 34.99, 0, ['smart-casual', 'classic']],
  ['dress-cream', 'Linen summer dress', 'dress', 'cream', 'women', 27.99, 0, ['scandinavian', 'casual']],
  ['jacket-denim', 'Denim jacket', 'jacket', 'blue', 'unisex', 34.99, 0, ['casual', 'vintage']],
  ['jacket-black', 'Faux-leather biker jacket', 'jacket', 'black', 'unisex', 44.99, 0, ['streetwear', 'contemporary']],
  ['blazer-navy', 'Unstructured blazer', 'jacket', 'navy', 'men', 59.99, 0, ['smart-casual', 'old-money']],
  ['blazer-beige', 'Oversized blazer', 'jacket', 'beige', 'women', 49.99, 0, ['contemporary', 'business-casual']],
  ['coat-camel', 'Wool-blend overcoat', 'coat', 'beige', 'unisex', 89.99, 0, ['old-money', 'classic']],
  ['coat-black', 'Long coat', 'coat', 'black', 'women', 79.99, 0, ['minimalist', 'formal']],
  ['sneakers-white', 'Leather court sneakers', 'sneakers', 'white', 'unisex', 39.99, 0, ['minimalist', 'casual']],
  ['sneakers-canvas', 'Canvas low-tops', 'sneakers', 'white', 'unisex', 14.99, 4.95, ['casual', 'vintage']],
  ['sneakers-black', 'Chunky sneakers', 'sneakers', 'black', 'unisex', 44.99, 0, ['streetwear']],
  ['boots-brown', 'Suede Chelsea boots', 'boots', 'brown', 'men', 59.99, 0, ['old-money', 'smart-casual']],
  ['boots-black', 'Leather ankle boots', 'boots', 'black', 'women', 54.99, 0, ['contemporary']],
  ['loafers-brown', 'Penny loafers', 'formal-shoes', 'brown', 'unisex', 49.99, 0, ['old-money', 'classic']],
  ['derby-black', 'Leather derby shoes', 'formal-shoes', 'black', 'men', 54.99, 0, ['formal', 'business-casual']],
  ['sandals-beige', 'Leather slides', 'sandals', 'beige', 'unisex', 19.99, 3.95, ['casual']],
  ['bag-black', 'Leather tote bag', 'accessory', 'black', 'women', 34.99, 0, ['minimalist', 'contemporary']],
  ['bag-brown', 'Canvas weekender', 'accessory', 'brown', 'unisex', 29.99, 0, ['old-money', 'casual']],
  ['belt-brown', 'Leather belt', 'accessory', 'brown', 'men', 12.99, 2.95, ['classic']],
  ['cap-navy', 'Cotton cap', 'accessory', 'navy', 'unisex', 6.99, 2.95, ['streetwear', 'casual']],
];

export function sampleProduct([id, title, , , , price, shipping]: Row): ShopProduct {
  return {
    id: `sample:${id}`,
    title,
    price,
    currency: 'EUR',
    shipping,
    total: Math.round((price + shipping) * 100) / 100,
    image: null,
    url: '',
    seller: null,
    condition: null,
    source: SAMPLE_SOURCE,
    fetched_at: '',
  };
}

export const isSample = (p: Pick<ShopProduct, 'source'>) => p.source === SAMPLE_SOURCE;

/** The sample catalogue as classified products, filtered by gender (unisex pieces are always included). */
export function sampleCatalog(gender: 'men' | 'women' | null): ClassifiedProduct[] {
  return ROWS.filter((r) => !gender || r[4] === 'unisex' || r[4] === gender).map((r) => ({
    product: sampleProduct(r),
    category: r[2],
    color: r[3],
    styleTags: r[7],
  }));
}
