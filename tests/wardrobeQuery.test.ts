import {
  DEFAULT_FILTERS,
  activeFilterCount,
  applyWardrobeQuery,
  filterItems,
  wardrobeStats,
} from '@/features/wardrobe/query';

import { makeItem } from './fixtures/clothing';

const tee = makeItem({ name: 'Black oversized tee', category: 'tshirt', primaryColor: 'black', seasons: ['summer'] });
const jeans = makeItem({
  name: 'Straight jeans',
  category: 'jeans',
  primaryColor: 'blue',
  material: 'denim',
  tags: ['weekend'],
});
const sneakers = makeItem({ name: 'Court sneakers', category: 'sneakers', primaryColor: 'white', isFavorite: true });
const jacket = makeItem({
  name: 'Denim jacket',
  category: 'jacket',
  primaryColor: 'black',
  secondaryColors: ['white'],
  formality: 2,
});
const trousers = makeItem({
  name: 'Pleated trousers',
  category: 'trousers',
  primaryColor: 'beige',
  styleTags: ['smart-casual'],
  formality: 4,
});
const all = [tee, jeans, sneakers, jacket, trousers];

const ids = (items: { id: string }[]) => items.map((i) => i.id);

describe('wardrobe filtering', () => {
  it('returns everything with default filters, newest first', () => {
    expect(ids(applyWardrobeQuery(all, DEFAULT_FILTERS))).toEqual(ids([trousers, jacket, sneakers, jeans, tee]));
  });

  it('filters by category group', () => {
    expect(ids(filterItems(all, { ...DEFAULT_FILTERS, group: 'bottoms' }))).toEqual(ids([jeans, trousers]));
    expect(ids(filterItems(all, { ...DEFAULT_FILTERS, group: 'outerwear' }))).toEqual(ids([jacket]));
  });

  it('matches colours against primary and secondary colours (OR within facet)', () => {
    expect(ids(filterItems(all, { ...DEFAULT_FILTERS, colors: ['white'] }))).toEqual(ids([sneakers, jacket]));
    expect(ids(filterItems(all, { ...DEFAULT_FILTERS, colors: ['beige', 'blue'] }))).toEqual(ids([jeans, trousers]));
  });

  it('combines facets with AND', () => {
    const f = { ...DEFAULT_FILTERS, colors: ['black'], formality: [2] };
    expect(ids(filterItems(all, f))).toEqual(ids([jacket]));
  });

  it('searches names, categories, colours, materials and tags; every word must match', () => {
    expect(ids(filterItems(all, { ...DEFAULT_FILTERS, search: 'denim' }))).toEqual(ids([jeans, jacket]));
    expect(ids(filterItems(all, { ...DEFAULT_FILTERS, search: 'black jacket' }))).toEqual(ids([jacket]));
    expect(ids(filterItems(all, { ...DEFAULT_FILTERS, search: 'WEEKEND' }))).toEqual(ids([jeans]));
    expect(ids(filterItems(all, { ...DEFAULT_FILTERS, search: 'shoes' }))).toEqual(ids([sneakers]));
  });

  it('filters favourites and counts active filters', () => {
    const f = { ...DEFAULT_FILTERS, favoritesOnly: true, seasons: ['summer'] };
    expect(filterItems(all, { ...DEFAULT_FILTERS, favoritesOnly: true })).toEqual([sneakers]);
    expect(activeFilterCount(f)).toBe(2);
  });

  it('sorts by category group and by colour', () => {
    expect(ids(applyWardrobeQuery(all, { ...DEFAULT_FILTERS, sort: 'category' }))).toEqual(
      ids([tee, jeans, trousers, jacket, sneakers]),
    );
    expect(ids(applyWardrobeQuery(all, { ...DEFAULT_FILTERS, sort: 'color' }))[0]).toBe(jacket.id);
  });

  it('computes stats', () => {
    const s = wardrobeStats(all);
    expect(s.total).toBe(5);
    expect(s.byGroup).toMatchObject({ tops: 1, bottoms: 2, shoes: 1, outerwear: 1, dresses: 0 });
    expect(s.favorites).toBe(1);
    expect(s.topColors[0]).toEqual({ id: 'black', count: 2 });
  });
});
