import type { ClothingDraft } from '@/features/wardrobe/model';
import { EMPTY_DRAFT } from '@/features/wardrobe/model';
import type { Classification } from '@/ml/classification/types';

/** Prefills the editable form from a classification. The user can change every field before saving. */
export function draftFromClassification(c: Classification): ClothingDraft {
  return {
    ...EMPTY_DRAFT,
    category: c.category,
    primaryColor: c.primaryColor,
    secondaryColors: c.secondaryColors.filter((s) => s !== c.primaryColor),
    pattern: c.pattern,
    material: c.material,
    fit: c.fit,
    sleeveLength: c.sleeveLength,
    seasons: c.seasons,
    styleTags: c.styleTags,
    formality: c.formality,
  };
}
