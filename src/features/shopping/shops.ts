/**
 * Online shops that deliver to Germany, opened with the user's search in the shop's own site (or app). StyleMe
 * shows no product, price or availability itself here: the shop shows its real, current listings. A maximum price
 * is put into the link only for shops whose search links take one (`priceInLink`); for the others the user sets
 * the price filter in the shop.
 */
export type ShopKind = 'compare' | 'retail' | 'marketplace' | 'second-hand';

export type Shop = {
  id: string;
  name: string;
  kind: ShopKind;
  /** One line about what the user finds there. */
  note: string;
  /** The link applies the maximum price and sorts cheapest first. */
  priceInLink: boolean;
  url: (search: { query: string; maxPrice: number | null }) => string;
};

const q = encodeURIComponent;

export const SHOPS: readonly Shop[] = [
  {
    id: 'google-shopping',
    name: 'Google Shopping',
    kind: 'compare',
    note: 'Compares prices across many German shops',
    priceInLink: true,
    url: ({ query, maxPrice }) =>
      `https://www.google.de/search?udm=28&q=${q(query)}&tbs=mr:1,p_ord:p${maxPrice ? `,price:1,ppr_max:${Math.floor(maxPrice)}` : ''}`,
  },
  {
    id: 'ebay',
    name: 'eBay',
    kind: 'marketplace',
    note: 'New and used, buy it now, cheapest incl. shipping first',
    priceInLink: true,
    url: ({ query, maxPrice }) =>
      `https://www.ebay.de/sch/i.html?_nkw=${q(query)}&LH_BIN=1&_sop=15${maxPrice ? `&_udhi=${Math.floor(maxPrice)}` : ''}`,
  },
  {
    id: 'amazon',
    name: 'Amazon',
    kind: 'retail',
    note: 'Cheapest first',
    priceInLink: true,
    url: ({ query, maxPrice }) =>
      `https://www.amazon.de/s?k=${q(query)}&s=price-asc-rank${maxPrice ? `&rh=${q(`p_36:-${Math.floor(maxPrice) * 100}`)}` : ''}`,
  },
  {
    id: 'vinted',
    name: 'Vinted',
    kind: 'second-hand',
    note: 'Second-hand, often the cheapest',
    priceInLink: true,
    url: ({ query, maxPrice }) =>
      `https://www.vinted.de/catalog?search_text=${q(query)}&order=price_low_to_high${maxPrice ? `&price_to=${Math.floor(maxPrice)}` : ''}`,
  },
  {
    id: 'zalando',
    name: 'Zalando',
    kind: 'retail',
    note: 'Fashion retailer; set the price filter in the shop',
    priceInLink: false,
    url: ({ query }) => `https://www.zalando.de/katalog/?q=${q(query)}`,
  },
  {
    id: 'aboutyou',
    name: 'About You',
    kind: 'retail',
    note: 'Fashion retailer; set the price filter in the shop',
    priceInLink: false,
    url: ({ query }) => `https://www.aboutyou.de/suche?term=${q(query)}`,
  },
  {
    id: 'hm',
    name: 'H&M',
    kind: 'retail',
    note: 'Affordable basics; set the price filter in the shop',
    priceInLink: false,
    url: ({ query }) => `https://www2.hm.com/de_de/search-results.html?q=${q(query)}`,
  },
];

export const BUDGETS = [10, 20, 50, 100] as const;
