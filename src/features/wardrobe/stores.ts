import { create } from 'zustand';

import { DEFAULT_FILTERS, type WardrobeFilters } from '@/features/wardrobe/query';
import type { PickedPhoto } from '@/services/images/types';
import type { ProcessingMode } from '@/services/processing/types';

type AddQueueState = {
  photos: PickedPhoto[];
  index: number;
  /** When set, the next captured photo replaces this item's image instead of creating a new item. */
  replaceItemId: string | null;
  /** "single": one garment per photo; "outfit": a worn outfit or several garments to split into items. */
  mode: ProcessingMode;
  setMode: (mode: ProcessingMode) => void;
  start: (photos: PickedPhoto[]) => void;
  advance: () => void;
  setReplaceTarget: (id: string | null) => void;
  clear: () => void;
};

/** Photos waiting for their details to be filled in (supports adding several photos in one go). */
export const useAddQueue = create<AddQueueState>()((set) => ({
  photos: [],
  index: 0,
  replaceItemId: null,
  mode: 'single',
  setMode: (mode) => set({ mode }),
  start: (photos) => set({ photos, index: 0 }),
  advance: () => set((s) => ({ index: s.index + 1 })),
  setReplaceTarget: (replaceItemId) => set({ replaceItemId }),
  clear: () => set({ photos: [], index: 0, replaceItemId: null }),
}));

type FilterState = {
  filters: WardrobeFilters;
  update: (patch: Partial<WardrobeFilters>) => void;
  toggle: <K extends 'colors' | 'seasons' | 'styles' | 'patterns' | 'formality'>(
    key: K,
    value: WardrobeFilters[K][number],
  ) => void;
  resetSheet: () => void;
};

export const useWardrobeFilters = create<FilterState>()((set) => ({
  filters: DEFAULT_FILTERS,
  update: (patch) => set((s) => ({ filters: { ...s.filters, ...patch } })),
  toggle: (key, value) =>
    set((s) => {
      const list = s.filters[key] as (string | number)[];
      const next = list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
      return { filters: { ...s.filters, [key]: next } };
    }),
  resetSheet: () =>
    set((s) => ({
      filters: { ...DEFAULT_FILTERS, search: s.filters.search, group: s.filters.group, sort: s.filters.sort },
    })),
}));
