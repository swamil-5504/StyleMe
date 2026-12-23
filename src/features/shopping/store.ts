import { create } from 'zustand';

export type WebSearch = {
  text: string;
  category: string | null;
  color: string | null;
  gender: 'men' | 'women' | null | 'auto';
  maxPrice: number | null;
  /** Leave out products whose shipping cost the shop did not state (budget stays exact). */
  strictShipping: boolean;
};

type State = WebSearch & {
  mode: 'wardrobe' | 'web';
  setMode: (mode: State['mode']) => void;
  update: (patch: Partial<WebSearch>) => void;
  /** Opens "Check on web" prefilled, e.g. from "Find similar on the web" on a closet item. */
  searchFor: (patch: Partial<WebSearch>) => void;
};

export const useWebSearch = create<State>((set) => ({
  mode: 'wardrobe',
  text: '',
  category: null,
  color: null,
  gender: 'auto',
  maxPrice: null,
  strictShipping: true,
  setMode: (mode) => set({ mode }),
  update: (patch) => set(patch),
  searchFor: (patch) => set({ text: '', category: null, color: null, ...patch, mode: 'web' }),
}));
