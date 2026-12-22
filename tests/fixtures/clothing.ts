import type { ClothingItem } from '@/features/wardrobe/model';

let n = 0;
export function makeItem(overrides: Partial<ClothingItem> = {}): ClothingItem {
  n += 1;
  return {
    id: `item-${n}`,
    userId: 'u1',
    name: `Item ${n}`,
    category: 'tshirt',
    subcategory: null,
    primaryColor: null,
    secondaryColors: [],
    pattern: null,
    material: null,
    fit: null,
    sleeveLength: null,
    seasons: [],
    styleTags: [],
    tags: [],
    formality: null,
    classificationConfidence: null,
    originalImagePath: `wardrobe/item-${n}/original.jpg`,
    transparentImagePath: null,
    previewImagePath: null,
    thumbnailPath: `wardrobe/item-${n}/thumb.jpg`,
    imageWidth: 1000,
    imageHeight: 1333,
    isFavorite: false,
    createdAt: `2026-12-${String(n).padStart(2, '0')}T10:00:00.000Z`,
    updatedAt: `2026-12-${String(n).padStart(2, '0')}T10:00:00.000Z`,
    ...overrides,
  };
}
