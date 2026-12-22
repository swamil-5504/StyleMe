import { AESTHETICS, COLORS, FITS, SEASONS, type ColorOption, type Option } from '@/features/profile/preferences';

/**
 * Wardrobe attribute catalogue. Ids are stored in SQLite: never rename an id, only its label.
 * Colours, fits, seasons and style aesthetics are shared with the onboarding preferences.
 */
export type CategoryGroupId = 'tops' | 'bottoms' | 'dresses' | 'outerwear' | 'shoes' | 'accessories';
export type CategoryOption = Option & { group: CategoryGroupId };

export const CATEGORY_GROUPS: readonly (Option & { id: CategoryGroupId })[] = [
  { id: 'tops', label: 'Tops' },
  { id: 'bottoms', label: 'Bottoms' },
  { id: 'dresses', label: 'Dresses' },
  { id: 'outerwear', label: 'Outerwear' },
  { id: 'shoes', label: 'Shoes' },
  { id: 'accessories', label: 'Accessories' },
];

export const CATEGORIES: readonly CategoryOption[] = [
  { id: 'tshirt', label: 'T-shirt', group: 'tops' },
  { id: 'shirt', label: 'Shirt', group: 'tops' },
  { id: 'polo', label: 'Polo shirt', group: 'tops' },
  { id: 'hoodie', label: 'Hoodie', group: 'tops' },
  { id: 'sweater', label: 'Sweater', group: 'tops' },
  { id: 'jeans', label: 'Jeans', group: 'bottoms' },
  { id: 'trousers', label: 'Trousers', group: 'bottoms' },
  { id: 'shorts', label: 'Shorts', group: 'bottoms' },
  { id: 'skirt', label: 'Skirt', group: 'bottoms' },
  { id: 'dress', label: 'Dress', group: 'dresses' },
  { id: 'jacket', label: 'Jacket', group: 'outerwear' },
  { id: 'coat', label: 'Coat', group: 'outerwear' },
  { id: 'sneakers', label: 'Sneakers', group: 'shoes' },
  { id: 'formal-shoes', label: 'Formal shoes', group: 'shoes' },
  { id: 'boots', label: 'Boots', group: 'shoes' },
  { id: 'sandals', label: 'Sandals', group: 'shoes' },
  { id: 'accessory', label: 'Accessory', group: 'accessories' },
];

export const WARDROBE_COLORS: readonly ColorOption[] = [
  ...COLORS,
  { id: 'multicolour', label: 'Multicolour', hex: 'conic' },
];

export const PATTERNS: readonly Option[] = [
  { id: 'solid', label: 'Solid' },
  { id: 'striped', label: 'Striped' },
  { id: 'checked', label: 'Checked' },
  { id: 'floral', label: 'Floral' },
  { id: 'graphic', label: 'Graphic' },
  { id: 'printed', label: 'Printed' },
  { id: 'textured', label: 'Textured' },
];

export const MATERIALS: readonly Option[] = [
  { id: 'cotton', label: 'Cotton' },
  { id: 'denim', label: 'Denim' },
  { id: 'linen', label: 'Linen' },
  { id: 'wool', label: 'Wool' },
  { id: 'knit', label: 'Knit' },
  { id: 'leather', label: 'Leather' },
  { id: 'suede', label: 'Suede' },
  { id: 'silk', label: 'Silk' },
  { id: 'synthetic', label: 'Synthetic' },
];

export const SLEEVE_LENGTHS: readonly Option[] = [
  { id: 'sleeveless', label: 'Sleeveless' },
  { id: 'short', label: 'Short' },
  { id: 'three-quarter', label: '3/4' },
  { id: 'long', label: 'Long' },
];

export const FORMALITY_LEVELS: readonly { value: number; label: string }[] = [
  { value: 1, label: 'Very casual' },
  { value: 2, label: 'Casual' },
  { value: 3, label: 'Smart casual' },
  { value: 4, label: 'Smart' },
  { value: 5, label: 'Formal' },
];

export const ITEM_FITS = FITS;
export const ITEM_SEASONS = SEASONS;
export const ITEM_STYLES = AESTHETICS;

/** Groups where sleeve length is meaningful. */
export const SLEEVED_GROUPS: readonly CategoryGroupId[] = ['tops', 'dresses', 'outerwear'];

export function categoryFor(id: string | null | undefined): CategoryOption | undefined {
  return CATEGORIES.find((c) => c.id === id);
}

export function groupOf(categoryId: string): CategoryGroupId | undefined {
  return categoryFor(categoryId)?.group;
}

export function colorFor(id: string | null | undefined): ColorOption | undefined {
  return WARDROBE_COLORS.find((c) => c.id === id);
}

export function formalityLabel(value: number | null): string | undefined {
  return FORMALITY_LEVELS.find((f) => f.value === value)?.label;
}
