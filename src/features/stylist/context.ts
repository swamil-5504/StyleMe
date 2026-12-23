import { create } from 'zustand';

import type { RecommendationContext } from '@/ml/recommendations/types';

/** Meteorological season for the northern hemisphere (Germany), from the date. */
export function seasonFor(date: Date): 'spring' | 'summer' | 'autumn' | 'winter' {
  const m = date.getMonth() + 1;
  if (m >= 3 && m <= 5) return 'spring';
  if (m >= 6 && m <= 8) return 'summer';
  if (m >= 9 && m <= 11) return 'autumn';
  return 'winter';
}

type StylistState = {
  occasion: string | null;
  season: string | null;
  /** Signatures currently on screen; "Regenerate" asks for different ones. */
  shown: string[];
  setOccasion: (occasion: string | null) => void;
  setSeason: (season: string | null) => void;
  setShown: (signatures: string[]) => void;
};

/** The AI Stylist's filters for this session. */
export const useStylistContext = create<StylistState>((set) => ({
  occasion: null,
  season: seasonFor(new Date()),
  shown: [],
  setOccasion: (occasion) => set({ occasion, shown: [] }),
  setSeason: (season) => set({ season, shown: [] }),
  setShown: (shown) => set({ shown }),
}));

export function contextOf(
  state: Pick<StylistState, 'occasion' | 'season'>,
  prefs?: { preferredStyles: string[]; dislikedStyles: string[] } | null,
): RecommendationContext {
  return {
    occasion: state.occasion,
    season: state.season,
    preferredStyles: prefs?.preferredStyles ?? [],
    dislikedStyles: prefs?.dislikedStyles ?? [],
  };
}
