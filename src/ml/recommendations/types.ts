import type { ClothingItem } from '@/features/wardrobe/model';

/** The slot a garment fills in an outfit. */
export type OutfitRole = 'top' | 'bottom' | 'dress' | 'outerwear' | 'shoes' | 'accessory';

/** The attributes the stylist reads. Always a real clothing item from the user's closet. */
export type StylistItem = Pick<
  ClothingItem,
  | 'id'
  | 'name'
  | 'category'
  | 'primaryColor'
  | 'secondaryColors'
  | 'pattern'
  | 'material'
  | 'fit'
  | 'sleeveLength'
  | 'seasons'
  | 'styleTags'
  | 'formality'
  | 'isFavorite'
>;

export type OutfitPiece = { role: OutfitRole; item: StylistItem };

export type FactorKey = 'color' | 'compatibility' | 'style' | 'formality' | 'season';

/** One factor's score (0–100) and the human-readable reasons behind it. */
export type FactorResult = { score: number; reasons: string[]; caveats: string[] };

export type ScoreBreakdown = {
  factors: Record<FactorKey, FactorResult>;
  /** Weighted rule score, 0–100. */
  rule: number;
  /** Personal model's like probability (0–1), or null before there is enough feedback. */
  personal: number | null;
  /** Final ranking score, 0–100: the rule score blended with the personal model. */
  overall: number;
};

export type Weights = Record<FactorKey, number>;

export type RecommendationContext = {
  occasion: string | null;
  season: string | null;
  /** Current temperature in °C when weather is enabled. */
  temperatureC?: number | null;
  /** Soft boost for one aesthetic (e.g. 'minimalist'). */
  styleFocus?: string | null;
  preferredStyles?: readonly string[];
  dislikedStyles?: readonly string[];
  /** Hard filters. */
  mustInclude?: readonly string[];
  exclude?: readonly string[];
  favouritesOnly?: boolean;
};

export type Recommendation = {
  /** Sorted item ids joined with '+': identifies the combination regardless of order. */
  signature: string;
  pieces: OutfitPiece[];
  scores: ScoreBreakdown;
  title: string;
  explanation: string;
};

export type FeedbackSignal = 'like' | 'dislike' | 'save' | 'wear' | 'skip' | 'replace';

export type FeedbackEvent = { signature: string; itemIds: string[]; type: FeedbackSignal };

export type RecommendOptions = {
  limit?: number;
  /** Signatures shown recently; down-ranked unless liked, for variety. */
  recentlyShown?: readonly string[];
  /** Signatures to leave out ("Regenerate"); ignored when that would leave no outfit at all. */
  skip?: readonly string[];
};

export interface OutfitRecommendationEngine {
  recommend(
    items: readonly StylistItem[],
    context: RecommendationContext,
    options?: RecommendOptions,
  ): Recommendation[];
  score(pieces: readonly OutfitPiece[], context: RecommendationContext): ScoreBreakdown;
  /** Owned items that could replace the piece in `role`, best first. */
  alternatives(
    outfit: Recommendation,
    role: OutfitRole,
    items: readonly StylistItem[],
    context: RecommendationContext,
  ): Recommendation[];
}
