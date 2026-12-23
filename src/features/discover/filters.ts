import { create } from 'zustand';

import type { CategoryGroupId } from '@/features/wardrobe/catalog';

/** One filter set for the whole stylist: closet outfits, online products, or both. */
export type DiscoverFilters = {
  occasion: string | null;
  style: string | null;
  season: string | null;
  /** Which kinds of pieces outfits are made of. */
  groups: CategoryGroupId[];
  /** Outfits must contain at least one piece in one of these colours (empty = any). */
  colors: string[];
  /** Maximum extra shopping cost in EUR (owned clothes cost 0); null = no limit. */
  budget: number | null;
  useWardrobe: boolean;
  useWeb: boolean;
  /** Outfits must contain this owned item ("Style this item"). */
  anchorItemId: string | null;
};

export const DEFAULT_FILTERS: DiscoverFilters = {
  occasion: null,
  style: null,
  season: null,
  groups: ['tops', 'bottoms', 'dresses', 'shoes', 'outerwear'],
  colors: [],
  budget: 50,
  useWardrobe: true,
  useWeb: true,
  anchorItemId: null,
};

export const BUDGET_OPTIONS = [10, 20, 50, 100] as const;

type State = {
  filters: DiscoverFilters;
  /** Looks already shown in this session; "Regenerate" skips them and shows the next best. */
  shown: string[];
  setFilters: (patch: Partial<DiscoverFilters>) => void;
  reset: () => void;
  regenerate: (seen: readonly string[]) => void;
  startOver: () => void;
};

export const useDiscoverFilters = create<State>((set) => ({
  filters: DEFAULT_FILTERS,
  shown: [],
  setFilters: (patch) => set((s) => ({ filters: { ...s.filters, ...patch }, shown: [] })),
  reset: () => set({ filters: DEFAULT_FILTERS, shown: [] }),
  regenerate: (seen) => set((s) => ({ shown: [...new Set([...s.shown, ...seen])] })),
  startOver: () => set({ shown: [] }),
}));

/** Number of filters changed from the defaults, for the "Filters (3)" button. */
export function activeFilterCount(f: DiscoverFilters): number {
  const d = DEFAULT_FILTERS;
  return [
    f.occasion !== d.occasion,
    f.style !== d.style,
    f.season !== d.season,
    [...f.groups].sort().join() !== [...d.groups].sort().join(),
    f.colors.length > 0,
    f.budget !== d.budget,
    f.useWardrobe !== d.useWardrobe,
    f.useWeb !== d.useWeb,
    f.anchorItemId !== null,
  ].filter(Boolean).length;
}
