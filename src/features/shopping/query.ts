/** German search terms, so German shops return the right products. */
const CATEGORY_DE: Record<string, { men: string; women: string }> = {
  tshirt: { men: 'T-Shirt', women: 'T-Shirt' },
  shirt: { men: 'Hemd', women: 'Bluse' },
  polo: { men: 'Poloshirt', women: 'Poloshirt' },
  hoodie: { men: 'Hoodie', women: 'Hoodie' },
  sweater: { men: 'Pullover', women: 'Pullover' },
  jeans: { men: 'Jeans', women: 'Jeans' },
  trousers: { men: 'Chino Hose', women: 'Stoffhose' },
  shorts: { men: 'Shorts', women: 'Shorts' },
  skirt: { men: 'Rock', women: 'Rock' },
  dress: { men: 'Kleid', women: 'Kleid' },
  jacket: { men: 'Jacke', women: 'Jacke' },
  coat: { men: 'Mantel', women: 'Mantel' },
  sneakers: { men: 'Sneaker', women: 'Sneaker' },
  'formal-shoes': { men: 'Anzugschuhe', women: 'Pumps' },
  boots: { men: 'Stiefel', women: 'Stiefeletten' },
  sandals: { men: 'Sandalen', women: 'Sandalen' },
  accessory: { men: 'Accessoire', women: 'Accessoire' },
};

const COLOR_DE: Record<string, string> = {
  black: 'schwarz',
  white: 'weiß',
  grey: 'grau',
  navy: 'navy',
  beige: 'beige',
  cream: 'creme',
  brown: 'braun',
  olive: 'oliv',
  green: 'grün',
  blue: 'blau',
  burgundy: 'bordeaux',
  red: 'rot',
  pink: 'rosa',
  yellow: 'gelb',
  orange: 'orange',
  purple: 'lila',
  multicolour: 'bunt',
};

export type Gender = 'men' | 'women' | null;

/** "menswear"/"womenswear" from the style preferences; unisex or both means no gender term. */
export function genderFrom(clothingPreferences: readonly string[]): Gender {
  const men = clothingPreferences.includes('menswear');
  const women = clothingPreferences.includes('womenswear');
  return men && !women ? 'men' : women && !men ? 'women' : null;
}

/** E.g. "Herren T-Shirt schwarz". Unknown ids are left out rather than guessed. */
export function searchQuery(parts: {
  category?: string | null;
  color?: string | null;
  gender?: Gender;
  extra?: string;
}) {
  const g = parts.gender ?? null;
  const cat = parts.category ? CATEGORY_DE[parts.category] : undefined;
  return [
    g === 'men' ? 'Herren' : g === 'women' ? 'Damen' : null,
    cat ? cat[g === 'women' ? 'women' : 'men'] : null,
    parts.color ? COLOR_DE[parts.color] : null,
    parts.extra?.trim() || null,
  ]
    .filter(Boolean)
    .join(' ');
}
