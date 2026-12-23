import type { ColorAnalysis } from '@/ml/color/extractColors';

/** One scored option from the zero-shot tagger (FashionCLIP on the processing server). */
export type ScoredOption = { id: string; p: number };

/** Tagger output per attribute, best first. Ids match the wardrobe catalogue. */
export type GarmentTags = Partial<
  Record<'category' | 'pattern' | 'material' | 'sleeve' | 'fit' | 'style', ScoredOption[]>
>;

/** What a classifier sees: tags when the PC server processed the photo, colours whenever pixels are available. */
export type ClassifierInput = {
  tags?: GarmentTags | null;
  colors?: ColorAnalysis | null;
};

export type FieldConfidence = 'confident' | 'check';

export type Classification = {
  category: string | null;
  categoryConfidence: number;
  primaryColor: string | null;
  secondaryColors: string[];
  pattern: string | null;
  material: string | null;
  sleeveLength: string | null;
  fit: string | null;
  styleTags: string[];
  formality: number | null;
  seasons: string[];
  /** Fields the user should look at because the evidence was weak. */
  check: string[];
};

/** Turns raw evidence into catalogue attributes. Implementations must be deterministic. */
export interface ClothingClassifier {
  classify(input: ClassifierInput): Classification;
}
