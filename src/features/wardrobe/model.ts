import {
  CATEGORIES,
  ITEM_FITS,
  ITEM_SEASONS,
  ITEM_STYLES,
  MATERIALS,
  PATTERNS,
  SLEEVE_LENGTHS,
  SLEEVED_GROUPS,
  WARDROBE_COLORS,
  categoryFor,
  colorFor,
} from '@/features/wardrobe/catalog';

export type ClothingItem = {
  id: string;
  userId: string;
  name: string;
  category: string;
  subcategory: string | null;
  primaryColor: string | null;
  secondaryColors: string[];
  pattern: string | null;
  material: string | null;
  fit: string | null;
  sleeveLength: string | null;
  seasons: string[];
  styleTags: string[];
  tags: string[];
  formality: number | null;
  classificationConfidence: number | null;
  originalImagePath: string;
  transparentImagePath: string | null;
  previewImagePath: string | null;
  thumbnailPath: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
  isFavorite: boolean;
  createdAt: string;
  updatedAt: string;
};

/** The user-editable attributes of a clothing item. */
export type ClothingDraft = {
  name: string;
  category: string | null;
  subcategory: string;
  primaryColor: string | null;
  secondaryColors: string[];
  pattern: string | null;
  material: string | null;
  fit: string | null;
  sleeveLength: string | null;
  seasons: string[];
  styleTags: string[];
  tags: string[];
  formality: number | null;
};

export type ValidDraft = Omit<ClothingDraft, 'category' | 'subcategory'> & {
  category: string;
  subcategory: string | null;
};

export const EMPTY_DRAFT: ClothingDraft = {
  name: '',
  category: null,
  subcategory: '',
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
};

export const MAX_NAME_LENGTH = 60;
export const MAX_TAGS = 12;
const MAX_TAG_LENGTH = 24;
const MAX_SUBCATEGORY_LENGTH = 40;

export function draftFromItem(item: ClothingItem): ClothingDraft {
  return {
    name: item.name,
    category: item.category,
    subcategory: item.subcategory ?? '',
    primaryColor: item.primaryColor,
    secondaryColors: item.secondaryColors,
    pattern: item.pattern,
    material: item.material,
    fit: item.fit,
    sleeveLength: item.sleeveLength,
    seasons: item.seasons,
    styleTags: item.styleTags,
    tags: item.tags,
    formality: item.formality,
  };
}

/** "Navy T-shirt", or just "T-shirt" when no colour is set. */
export function suggestedName(category: string | null, primaryColor: string | null): string {
  const cat = categoryFor(category)?.label ?? 'Item';
  const color = primaryColor && primaryColor !== 'multicolour' ? colorFor(primaryColor)?.label : undefined;
  return color ? `${color} ${cat.charAt(0).toLowerCase()}${cat.slice(1)}` : cat;
}

/** Parses "linen, summer, gift" into clean, unique tags. */
export function parseTags(input: string): string[] {
  const tags = input
    .split(',')
    .map((t) => t.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, MAX_TAG_LENGTH))
    .filter(Boolean);
  return [...new Set(tags)].slice(0, MAX_TAGS);
}

const known = (ids: readonly { id: string }[]) => new Set(ids.map((o) => o.id));
const KNOWN = {
  colors: known(WARDROBE_COLORS),
  patterns: known(PATTERNS),
  materials: known(MATERIALS),
  fits: known(ITEM_FITS),
  sleeves: known(SLEEVE_LENGTHS),
  seasons: known(ITEM_SEASONS),
  styles: known(ITEM_STYLES),
};

const one = (value: string | null | undefined, set: Set<string>) => (value && set.has(value) ? value : null);
const many = (values: readonly string[] | undefined, set: Set<string>) => [
  ...new Set((values ?? []).filter((v) => set.has(v))),
];

export type DraftErrors = Partial<Record<'name' | 'category', string>>;

/**
 * Validates and normalises a draft. A blank name falls back to a suggested one; unknown attribute ids are
 * dropped; sleeve length is cleared for categories where it does not apply.
 */
export function validateDraft(
  draft: ClothingDraft,
): { ok: true; value: ValidDraft } | { ok: false; errors: DraftErrors } {
  const category = categoryFor(draft.category);
  if (!category) return { ok: false, errors: { category: 'Choose a category.' } };
  const name = (draft.name.replace(/\s+/g, ' ').trim() || suggestedName(category.id, draft.primaryColor)).slice(
    0,
    MAX_NAME_LENGTH,
  );
  const primaryColor = one(draft.primaryColor, KNOWN.colors);
  const formality =
    draft.formality !== null && Number.isInteger(draft.formality) && draft.formality >= 1 && draft.formality <= 5
      ? draft.formality
      : null;
  return {
    ok: true,
    value: {
      name,
      category: category.id,
      subcategory: draft.subcategory.trim().slice(0, MAX_SUBCATEGORY_LENGTH) || null,
      primaryColor,
      secondaryColors: many(draft.secondaryColors, KNOWN.colors).filter((c) => c !== primaryColor),
      pattern: one(draft.pattern, KNOWN.patterns),
      material: one(draft.material, KNOWN.materials),
      fit: one(draft.fit, KNOWN.fits),
      sleeveLength: SLEEVED_GROUPS.includes(category.group) ? one(draft.sleeveLength, KNOWN.sleeves) : null,
      seasons: many(draft.seasons, KNOWN.seasons),
      styleTags: many(draft.styleTags, KNOWN.styles),
      tags: parseTags(draft.tags.join(',')),
      formality,
    },
  };
}

export const ALL_CATEGORY_IDS = CATEGORIES.map((c) => c.id);
