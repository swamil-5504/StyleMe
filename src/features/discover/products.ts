import type { ShopProduct } from '@/services/processing/client';

/**
 * Places a real shop product in the outfit model (category, colour, style hints) from what the SHOP says: its title,
 * category names and colour field. Words are matched in German and English. When the product does not say, the
 * value stays null rather than being guessed; a product whose category cannot be told is not used in outfits.
 */
export type ClassifiedProduct = {
  product: ShopProduct;
  category: string;
  color: string | null;
  styleTags: string[];
};

// Order matters: more specific words first (e.g. "Poloshirt" before "Shirt", "Jeansjacke" before "Jeans").
const CATEGORY_WORDS: readonly [string, RegExp][] = [
  ['jacket', /jeansjacke|denim jacket|lederjacke|bomber|blouson|übergangsjacke|jacke|jacket|blazer|sakko|weste\b/],
  ['coat', /mantel|parka|trenchcoat|\bcoat\b/],
  ['polo', /polo/],
  ['hoodie', /hoodie|kapuzenpullover|kapuzensweat|sweatjacke/],
  ['sweater', /pullover|strickpulli|sweater|sweatshirt|cardigan|strickjacke|\bpulli\b|jumper/],
  ['dress', /kleid|\bdress\b/],
  ['skirt', /\brock\b|minirock|midirock|\bskirt\b/],
  ['shorts', /shorts|bermuda|kurze hose/],
  ['jeans', /jeans|denim/],
  ['trousers', /hose|chino|trousers|pants|cargo|jogginghose|anzughose/],
  ['sneakers', /sneaker|turnschuh|trainers|laufschuh/],
  ['boots', /stiefel|boots?\b|chelsea/],
  ['sandals', /sandale|sandal|slides|badeschuh/],
  ['formal-shoes', /anzugschuh|oxford schuh|derby|loafer|halbschuh|pumps|slipper/],
  ['tshirt', /t-shirt|tshirt|\btee\b|longsleeve|top\b|tanktop/],
  ['shirt', /hemd|bluse|\bshirt\b|oxford|button[- ]down/],
  ['accessory', /gürtel|belt|mütze|beanie|\bcap\b|schal|scarf|tasche|\bbag\b|rucksack|sonnenbrille|uhr\b|watch/],
];

const COLOR_WORDS: readonly [string, RegExp][] = [
  ['navy', /navy|marine|dunkelblau|dark blue/],
  ['burgundy', /bordeaux|burgund|weinrot|burgundy|maroon/],
  ['olive', /oliv|khaki|olive/],
  ['cream', /creme|cream|ecru|offwhite|off-white|wollweiß|natur(?:weiß)?/],
  ['beige', /beige|sand|camel|taupe/],
  ['brown', /braun|brown|cognac|mokka/],
  ['black', /schwarz|black/],
  ['white', /weiß|weiss|white/],
  ['grey', /grau|grey|gray|anthrazit|silber/],
  ['blue', /blau|blue|jeansblau|indigo|hellblau/],
  ['green', /grün|gruen|green|mint/],
  ['red', /\brot\b|\bred\b/],
  ['pink', /rosa|pink|rose/],
  ['yellow', /gelb|yellow|senf|mustard/],
  ['orange', /orange/],
  ['purple', /lila|violett|purple|flieder/],
  ['multicolour', /bunt|gestreift|kariert|multicolou?r|print/],
];

const STYLE_WORDS: readonly [string, RegExp][] = [
  ['streetwear', /oversize|oversized|cargo|graphic|baggy|streetwear/],
  ['minimalist', /basic|essential|clean|minimal/],
  ['old-money', /oxford|kaschmir|cashmere|merino|leinen|linen|chino|loafer|polo/],
  ['athleisure', /sport|jogger|training|performance|running/],
  ['formal', /anzug|business|bügelfrei|slim fit hemd|sakko/],
  ['vintage', /vintage|retro|washed/],
];

const match = <T extends string>(text: string, table: readonly [T, RegExp][]) =>
  table.find(([, re]) => re.test(text))?.[0] ?? null;

export function categoryFromText(text: string): string | null {
  return match(text.toLowerCase(), CATEGORY_WORDS as readonly [string, RegExp][]);
}

export function colorFromText(text: string | null | undefined): string | null {
  return text ? match(text.toLowerCase(), COLOR_WORDS as readonly [string, RegExp][]) : null;
}

/**
 * `searched` is the category the product was searched for: used when the shop's text names no category, and
 * overruled when it clearly names a different one (e.g. a "Jeansjacke" found when searching jeans).
 */
export function classifyProduct(
  product: ShopProduct,
  searched: { category: string | null; color: string | null } = { category: null, color: null },
): ClassifiedProduct | null {
  const text = [product.title, ...(product.categories ?? [])].join(' ');
  const category = categoryFromText(text) ?? searched.category;
  if (!category) return null;
  const color = colorFromText(product.color) ?? colorFromText(product.title) ?? searched.color;
  const lower = text.toLowerCase();
  const styleTags = STYLE_WORDS.filter(([, re]) => re.test(lower)).map(([s]) => s);
  return { product, category, color, styleTags };
}
