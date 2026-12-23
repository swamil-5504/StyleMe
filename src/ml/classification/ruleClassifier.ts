import { SLEEVED_GROUPS, groupOf } from '@/features/wardrobe/catalog';
import type { Classification, ClassifierInput, ClothingClassifier, ScoredOption } from '@/ml/classification/types';

/** Thresholds below which a tagger answer is either flagged for checking or not used at all. */
export const CONFIDENT = { category: 0.6, pattern: 0.6, material: 0.55, sleeve: 0.6, fit: 0.7, color: 0.55 };
const USABLE = { pattern: 0.35, material: 0.4, sleeve: 0.4, fit: 0.55, style: 0.2 };

/** Typical formality (1 very casual … 5 formal) of each category before style and material adjust it. */
const BASE_FORMALITY: Record<string, number> = {
  tshirt: 1.6, shirt: 3.4, polo: 2.4, hoodie: 1.2, sweater: 2.4,
  jeans: 2, trousers: 3.4, shorts: 1.3, skirt: 2.6, dress: 3,
  jacket: 2.6, coat: 3.6, sneakers: 1.6, 'formal-shoes': 4.6, boots: 2.8, sandals: 1.2, accessory: 2.5,
}; // prettier-ignore

const STYLE_SHIFT: Record<string, number> = {
  formal: 1.2, 'business-casual': 0.6, 'old-money': 0.6, classic: 0.3, 'smart-casual': 0.3,
  streetwear: -0.6, athleisure: -0.8, casual: -0.3,
}; // prettier-ignore

const MATERIAL_SHIFT: Record<string, number> = {
  wool: 0.4,
  silk: 0.5,
  leather: 0.3,
  linen: 0,
  denim: -0.3,
  knit: 0,
  suede: 0.2,
  synthetic: -0.2,
  cotton: 0,
};

/** Seasons a category / material / sleeve combination suits; empty means all-season. */
export function seasonsFor(category: string | null, material: string | null, sleeve: string | null): string[] {
  const set = new Set<string>();
  if (category === 'shorts' || category === 'sandals' || sleeve === 'sleeveless' || material === 'linen') {
    ['spring', 'summer'].forEach((s) => set.add(s));
  } else if (category === 'coat' || category === 'boots' || material === 'wool') {
    ['autumn', 'winter'].forEach((s) => set.add(s));
  } else if (category === 'sweater' || category === 'hoodie' || material === 'knit') {
    ['autumn', 'winter', 'spring'].forEach((s) => set.add(s));
  } else if (category === 'jacket') {
    ['spring', 'autumn'].forEach((s) => set.add(s));
  } else if (sleeve === 'short' && (category === 'tshirt' || category === 'polo' || category === 'shirt')) {
    ['spring', 'summer'].forEach((s) => set.add(s));
  }
  return [...set];
}

export function formalityFor(category: string | null, styles: string[], material: string | null): number | null {
  if (!category || !(category in BASE_FORMALITY)) return null;
  const style = styles.reduce((s, id) => s + (STYLE_SHIFT[id] ?? 0), 0) / Math.max(1, styles.length);
  const value = BASE_FORMALITY[category] + style + (material ? (MATERIAL_SHIFT[material] ?? 0) : 0);
  return Math.min(5, Math.max(1, Math.round(value)));
}

const top = (options: ScoredOption[] | undefined): ScoredOption | null => options?.[0] ?? null;

/** Combines tagger probabilities and colour analysis with transparent, rule-based mapping. */
export const ruleClassifier: ClothingClassifier = {
  classify({ tags, colors }: ClassifierInput): Classification {
    const check: string[] = [];
    const cat = top(tags?.category);
    const category = cat?.id ?? null;
    if (!cat || cat.p < CONFIDENT.category) check.push('category');

    const pick = (key: 'pattern' | 'material' | 'sleeve' | 'fit'): string | null => {
      const t = top(tags?.[key]);
      if (!t || t.p < USABLE[key]) return null;
      if (t.p < CONFIDENT[key]) check.push(key === 'sleeve' ? 'sleeveLength' : key);
      return t.id;
    };
    const pattern = pick('pattern');
    const material = pick('material');
    const group = category ? groupOf(category) : undefined;
    const sleeveLength = group && SLEEVED_GROUPS.includes(group) ? pick('sleeve') : null;
    const fit = pick('fit');
    const styleTags = (tags?.style ?? [])
      .filter((s) => s.p >= USABLE.style)
      .slice(0, 2)
      .map((s) => s.id);

    if (colors?.primary && colors.confidence < CONFIDENT.color) check.push('primaryColor');

    return {
      category,
      categoryConfidence: cat?.p ?? 0,
      primaryColor: colors?.primary ?? null,
      secondaryColors: colors?.secondary ?? [],
      pattern,
      material,
      sleeveLength,
      fit,
      styleTags,
      formality: formalityFor(category, styleTags, material),
      seasons: seasonsFor(category, material, sleeveLength),
      check,
    };
  },
};
