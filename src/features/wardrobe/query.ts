import { CATEGORIES, CATEGORY_GROUPS, WARDROBE_COLORS, type CategoryGroupId } from '@/features/wardrobe/catalog';
import type { ClothingItem } from '@/features/wardrobe/model';
import { labelFor } from '@/features/profile/preferences';

export type WardrobeSort = 'recent' | 'category' | 'color';

export type WardrobeFilters = {
  search: string;
  group: CategoryGroupId | 'all';
  colors: string[];
  seasons: string[];
  styles: string[];
  formality: number[];
  patterns: string[];
  favoritesOnly: boolean;
  sort: WardrobeSort;
};

export const DEFAULT_FILTERS: WardrobeFilters = {
  search: '',
  group: 'all',
  colors: [],
  seasons: [],
  styles: [],
  formality: [],
  patterns: [],
  favoritesOnly: false,
  sort: 'recent',
};

/** Number of sheet filters in use (search, group and sort are shown elsewhere). */
export function activeFilterCount(f: WardrobeFilters): number {
  return (
    f.colors.length +
    f.seasons.length +
    f.styles.length +
    f.formality.length +
    f.patterns.length +
    (f.favoritesOnly ? 1 : 0)
  );
}

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

function searchableText(item: ClothingItem): string {
  const category = CATEGORIES.find((c) => c.id === item.category);
  return fold(
    [
      item.name,
      item.subcategory ?? '',
      category?.label ?? '',
      category ? labelFor(CATEGORY_GROUPS, category.group) : '',
      ...[item.primaryColor, ...item.secondaryColors].map((c) => (c ? labelFor(WARDROBE_COLORS, c) : '')),
      item.pattern ?? '',
      item.material ?? '',
      ...item.tags,
    ].join(' '),
  );
}

const anyOf = <T>(selected: T[], values: T[]) => selected.length === 0 || selected.some((s) => values.includes(s));

/** Items matching every active facet (OR within a facet, AND across facets) and every search word. */
export function filterItems(items: readonly ClothingItem[], f: WardrobeFilters): ClothingItem[] {
  const words = fold(f.search).split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    if (f.favoritesOnly && !item.isFavorite) return false;
    if (f.group !== 'all' && CATEGORIES.find((c) => c.id === item.category)?.group !== f.group) return false;
    const colors = [item.primaryColor, ...item.secondaryColors].filter((c): c is string => !!c);
    if (!anyOf(f.colors, colors)) return false;
    if (!anyOf(f.seasons, item.seasons)) return false;
    if (!anyOf(f.styles, item.styleTags)) return false;
    if (!anyOf(f.patterns, item.pattern ? [item.pattern] : [])) return false;
    if (!anyOf(f.formality, item.formality ? [item.formality] : [])) return false;
    if (words.length) {
      const text = searchableText(item);
      if (!words.every((w) => text.includes(w))) return false;
    }
    return true;
  });
}

const groupRank = (id: string) => {
  const cat = CATEGORIES.find((c) => c.id === id);
  const g = CATEGORY_GROUPS.findIndex((x) => x.id === cat?.group);
  return (g < 0 ? 99 : g) * 100 + CATEGORIES.findIndex((c) => c.id === id);
};
const colorRank = (id: string | null) => {
  const i = WARDROBE_COLORS.findIndex((c) => c.id === id);
  return i < 0 ? 999 : i;
};
const byRecent = (a: ClothingItem, b: ClothingItem) =>
  b.createdAt.localeCompare(a.createdAt) || a.name.localeCompare(b.name);

export function sortItems(items: readonly ClothingItem[], sort: WardrobeSort): ClothingItem[] {
  const copy = [...items];
  if (sort === 'recent') return copy.sort(byRecent);
  if (sort === 'category') return copy.sort((a, b) => groupRank(a.category) - groupRank(b.category) || byRecent(a, b));
  return copy.sort((a, b) => colorRank(a.primaryColor) - colorRank(b.primaryColor) || byRecent(a, b));
}

export function applyWardrobeQuery(items: readonly ClothingItem[], f: WardrobeFilters): ClothingItem[] {
  return sortItems(filterItems(items, f), f.sort);
}

export type WardrobeStats = {
  total: number;
  byGroup: Record<CategoryGroupId, number>;
  favorites: number;
  topColors: { id: string; count: number }[];
};

export function wardrobeStats(items: readonly ClothingItem[]): WardrobeStats {
  const byGroup = Object.fromEntries(CATEGORY_GROUPS.map((g) => [g.id, 0])) as Record<CategoryGroupId, number>;
  const colors = new Map<string, number>();
  for (const item of items) {
    const group = CATEGORIES.find((c) => c.id === item.category)?.group;
    if (group) byGroup[group] += 1;
    if (item.primaryColor) colors.set(item.primaryColor, (colors.get(item.primaryColor) ?? 0) + 1);
  }
  const topColors = [...colors.entries()]
    .map(([id, count]) => ({ id, count }))
    .sort((a, b) => b.count - a.count || colorRank(a.id) - colorRank(b.id))
    .slice(0, 3);
  return { total: items.length, byGroup, favorites: items.filter((i) => i.isFavorite).length, topColors };
}
