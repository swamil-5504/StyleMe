/**
 * Style-preference catalogue and validation. Option ids are stored in SQLite, so never rename an id:
 * change only its label.
 */
export type Option = { id: string; label: string };
export type ColorOption = Option & { hex: string };

export const AESTHETICS: readonly Option[] = [
  { id: 'minimalist', label: 'Minimalist' },
  { id: 'streetwear', label: 'Streetwear' },
  { id: 'old-money', label: 'Old money' },
  { id: 'smart-casual', label: 'Smart casual' },
  { id: 'formal', label: 'Formal' },
  { id: 'casual', label: 'Casual' },
  { id: 'athleisure', label: 'Athleisure' },
  { id: 'vintage', label: 'Vintage' },
  { id: 'contemporary', label: 'Contemporary' },
  { id: 'scandinavian', label: 'Scandinavian' },
  { id: 'classic', label: 'Classic' },
  { id: 'business-casual', label: 'Business casual' },
];

export const COLORS: readonly ColorOption[] = [
  { id: 'black', label: 'Black', hex: '#1F1F1F' },
  { id: 'white', label: 'White', hex: '#FFFFFF' },
  { id: 'grey', label: 'Grey', hex: '#9A9A9A' },
  { id: 'navy', label: 'Navy', hex: '#1F2A44' },
  { id: 'beige', label: 'Beige', hex: '#D8C8AE' },
  { id: 'cream', label: 'Cream', hex: '#F1E9D8' },
  { id: 'brown', label: 'Brown', hex: '#6B4A35' },
  { id: 'olive', label: 'Olive', hex: '#6B6B3A' },
  { id: 'green', label: 'Green', hex: '#3E7B4F' },
  { id: 'blue', label: 'Blue', hex: '#3F6FB5' },
  { id: 'burgundy', label: 'Burgundy', hex: '#6D1F2F' },
  { id: 'red', label: 'Red', hex: '#C0392B' },
  { id: 'pink', label: 'Pink', hex: '#E8A3B5' },
  { id: 'yellow', label: 'Yellow', hex: '#E6C24A' },
  { id: 'orange', label: 'Orange', hex: '#D9772B' },
  { id: 'purple', label: 'Purple', hex: '#6E4C9A' },
];

export const CLOTHING_PREFERENCES: readonly Option[] = [
  { id: 'menswear', label: 'Menswear' },
  { id: 'womenswear', label: 'Womenswear' },
  { id: 'unisex', label: 'Unisex' },
];

export const FITS: readonly Option[] = [
  { id: 'slim', label: 'Slim' },
  { id: 'regular', label: 'Regular' },
  { id: 'relaxed', label: 'Relaxed' },
  { id: 'oversized', label: 'Oversized' },
];

export const OUTFIT_TYPES: readonly Option[] = [
  { id: 'tee-jeans', label: 'Tee & jeans' },
  { id: 'shirt-chinos', label: 'Shirt & chinos' },
  { id: 'layered', label: 'Layered looks' },
  { id: 'monochrome', label: 'Monochrome' },
  { id: 'suit', label: 'Tailoring' },
  { id: 'dress', label: 'Dresses' },
  { id: 'sporty', label: 'Sporty sets' },
];

export const OCCASIONS: readonly Option[] = [
  { id: 'university', label: 'University' },
  { id: 'work', label: 'Work' },
  { id: 'casual', label: 'Casual' },
  { id: 'smart-casual', label: 'Smart casual' },
  { id: 'formal', label: 'Formal' },
  { id: 'party', label: 'Party' },
  { id: 'date', label: 'Date' },
  { id: 'travel', label: 'Travel' },
  { id: 'sporty', label: 'Sporty' },
  { id: 'everyday', label: 'Everyday' },
];

export const SEASONS: readonly Option[] = [
  { id: 'spring', label: 'Spring' },
  { id: 'summer', label: 'Summer' },
  { id: 'autumn', label: 'Autumn' },
  { id: 'winter', label: 'Winter' },
];

export const SIZE_FIELDS = [
  { id: 'top', label: 'Tops', placeholder: 'e.g. M' },
  { id: 'bottom', label: 'Bottoms', placeholder: 'e.g. 32 / M' },
  { id: 'shoe', label: 'Shoes', placeholder: 'e.g. UK 9' },
] as const;

export type SizeField = (typeof SIZE_FIELDS)[number]['id'];

export type UserPreferences = {
  preferredStyles: string[];
  dislikedStyles: string[];
  preferredColors: string[];
  clothingPreferences: string[];
  preferredFit: string | null;
  favoriteOutfitTypes: string[];
  preferredOccasions: string[];
  preferredSeasons: string[];
  sizes: Partial<Record<SizeField, string>>;
};

export const EMPTY_PREFERENCES: UserPreferences = {
  preferredStyles: [],
  dislikedStyles: [],
  preferredColors: [],
  clothingPreferences: [],
  preferredFit: null,
  favoriteOutfitTypes: [],
  preferredOccasions: [],
  preferredSeasons: [],
  sizes: {},
};

export const MAX_DISPLAY_NAME_LENGTH = 40;
const MAX_SIZE_LENGTH = 16;

function onlyKnown(values: unknown, catalogue: readonly Option[]): string[] {
  if (!Array.isArray(values)) return [];
  const known = new Set(catalogue.map((o) => o.id));
  return [...new Set(values.filter((v): v is string => typeof v === 'string' && known.has(v)))];
}

/** Drops unknown ids, duplicates and malformed values so only valid data is stored. */
export function normalizePreferences(input: Partial<Record<keyof UserPreferences, unknown>>): UserPreferences {
  const preferredStyles = onlyKnown(input.preferredStyles, AESTHETICS);
  const fit = typeof input.preferredFit === 'string' && FITS.some((f) => f.id === input.preferredFit);
  const sizes: UserPreferences['sizes'] = {};
  if (input.sizes && typeof input.sizes === 'object') {
    for (const field of SIZE_FIELDS) {
      const raw = (input.sizes as Record<string, unknown>)[field.id];
      if (typeof raw === 'string' && raw.trim()) sizes[field.id] = raw.trim().slice(0, MAX_SIZE_LENGTH);
    }
  }
  return {
    preferredStyles,
    // A style cannot be both liked and disliked; the explicit like wins.
    dislikedStyles: onlyKnown(input.dislikedStyles, AESTHETICS).filter((s) => !preferredStyles.includes(s)),
    preferredColors: onlyKnown(input.preferredColors, COLORS),
    clothingPreferences: onlyKnown(input.clothingPreferences, CLOTHING_PREFERENCES),
    preferredFit: fit ? (input.preferredFit as string) : null,
    favoriteOutfitTypes: onlyKnown(input.favoriteOutfitTypes, OUTFIT_TYPES),
    preferredOccasions: onlyKnown(input.preferredOccasions, OCCASIONS),
    preferredSeasons: onlyKnown(input.preferredSeasons, SEASONS),
    sizes,
  };
}

export function normalizeDisplayName(name: string): string | null {
  const trimmed = name.replace(/\s+/g, ' ').trim().slice(0, MAX_DISPLAY_NAME_LENGTH);
  return trimmed.length > 0 ? trimmed : null;
}

export function labelFor(catalogue: readonly Option[], id: string): string {
  return catalogue.find((o) => o.id === id)?.label ?? id;
}
