import { create } from 'zustand';

import { CATEGORY_GROUPS, type CategoryGroupId } from '@/features/wardrobe/catalog';

export type Gender = 'men' | 'women';

/** One filter set for generating looks: closet outfits, online products, or both. */
export type DiscoverFilters = {
  occasion: string | null;
  style: string | null;
  season: string | null;
  /** Clothing preference for online products (null = the profile's preference, else everything). */
  gender: Gender | null;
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
  gender: null,
  groups: ['tops', 'bottoms', 'dresses', 'shoes', 'outerwear'],
  colors: [],
  budget: 50,
  useWardrobe: true,
  useWeb: true,
  anchorItemId: null,
};

export const BUDGET_OPTIONS = [10, 20, 50, 100] as const;

/** The "My wardrobe" tab: only what the user owns, no budget, no web. */
export type WardrobeFilters = Pick<DiscoverFilters, 'occasion' | 'season' | 'style' | 'anchorItemId'>;

/** Meteorological season for a date in the northern hemisphere. */
export function currentSeason(date = new Date()): 'spring' | 'summer' | 'autumn' | 'winter' {
  const m = date.getMonth();
  return m >= 2 && m <= 4 ? 'spring' : m >= 5 && m <= 7 ? 'summer' : m >= 8 && m <= 10 ? 'autumn' : 'winter';
}

export const DEFAULT_WARDROBE: WardrobeFilters = {
  occasion: null,
  season: currentSeason(),
  style: null,
  anchorItemId: null,
};

export function wardrobeFilters(w: WardrobeFilters): DiscoverFilters {
  return {
    ...DEFAULT_FILTERS,
    ...w,
    groups: CATEGORY_GROUPS.map((g) => g.id),
    budget: null,
    useWardrobe: true,
    useWeb: false,
  };
}

export type StylistTab = 'wardrobe' | 'explore';

type State = {
  tab: StylistTab;
  setTab: (tab: StylistTab) => void;

  wardrobe: WardrobeFilters;
  /** Looks already shown in the wardrobe tab; "Regenerate" skips them. */
  wardrobeShown: string[];
  setWardrobe: (patch: Partial<WardrobeFilters>) => void;
  regenerateWardrobe: (seen: readonly string[]) => void;

  /** Explore: filters being edited ... */
  filters: DiscoverFilters;
  /** ... and the ones the shown looks were generated with ("Generate outfits"); null before the first time. */
  applied: DiscoverFilters | null;
  shown: string[];
  setFilters: (patch: Partial<DiscoverFilters>) => void;
  generate: () => void;
  reset: () => void;
  regenerate: (seen: readonly string[]) => void;
  startOver: () => void;
};

export const useDiscoverFilters = create<State>((set) => ({
  tab: 'wardrobe',
  setTab: (tab) => set({ tab }),

  wardrobe: DEFAULT_WARDROBE,
  wardrobeShown: [],
  setWardrobe: (patch) => set((s) => ({ wardrobe: { ...s.wardrobe, ...patch }, wardrobeShown: [] })),
  regenerateWardrobe: (seen) => set((s) => ({ wardrobeShown: [...new Set([...s.wardrobeShown, ...seen])] })),

  filters: DEFAULT_FILTERS,
  applied: null,
  shown: [],
  setFilters: (patch) => set((s) => ({ filters: { ...s.filters, ...patch } })),
  generate: () => set((s) => ({ applied: s.filters, shown: [] })),
  reset: () => set({ filters: DEFAULT_FILTERS }),
  regenerate: (seen) => set((s) => ({ shown: [...new Set([...s.shown, ...seen])] })),
  startOver: () => set({ shown: [] }),
}));

/** "Style this item": open the wardrobe tab with looks built around one owned item. */
export function styleAround(itemId: string) {
  useDiscoverFilters.setState((s) => ({
    tab: 'wardrobe',
    wardrobe: { ...s.wardrobe, anchorItemId: itemId },
    wardrobeShown: [],
  }));
}

/** Number of Explore filters changed from the defaults, for the "More filters · 3" button. */
export function activeFilterCount(f: DiscoverFilters): number {
  const d = DEFAULT_FILTERS;
  return [
    f.occasion !== d.occasion,
    f.style !== d.style,
    f.season !== d.season,
    f.gender !== d.gender,
    [...f.groups].sort().join() !== [...d.groups].sort().join(),
    f.colors.length > 0,
    f.budget !== d.budget,
    f.useWardrobe !== d.useWardrobe,
    f.useWeb !== d.useWeb,
    f.anchorItemId !== null,
  ].filter(Boolean).length;
}
