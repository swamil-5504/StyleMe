import type { Database } from '@/database/types';
import type { FeedbackEvent, FeedbackSignal, OutfitRole, Recommendation } from '@/ml/recommendations/types';

export type SavedOutfit = {
  id: string;
  signature: string;
  name: string;
  occasion: string | null;
  season: string | null;
  overallScore: number | null;
  colorScore: number | null;
  compatibilityScore: number | null;
  styleScore: number | null;
  formalityScore: number | null;
  seasonalScore: number | null;
  explanation: string;
  isFavorite: boolean;
  createdAt: string;
  items: { clothingItemId: string; role: OutfitRole }[];
  /** Pieces the user does not own (shop products as saved, or ideas). */
  extras: SavedExtra[];
};

export type SavedExtra = {
  pieceId: string;
  role: OutfitRole;
  kind: 'product' | 'idea';
  title: string;
  category: string;
  color: string | null;
  price: number | null;
  shipping: number | null;
  currency: string | null;
  imageUrl: string | null;
  productUrl: string | null;
  store: string | null;
  fetchedAt: string | null;
  maxPrice: number | null;
};

type ExtraRow = {
  outfit_id: string;
  piece_id: string;
  role: OutfitRole;
  kind: 'product' | 'idea';
  title: string;
  category: string;
  color: string | null;
  price: number | null;
  shipping: number | null;
  currency: string | null;
  image_url: string | null;
  product_url: string | null;
  store: string | null;
  fetched_at: string | null;
  max_price: number | null;
};

type OutfitRow = {
  id: string;
  signature: string;
  name: string;
  occasion: string | null;
  season: string | null;
  overall_score: number | null;
  color_score: number | null;
  compatibility_score: number | null;
  style_score: number | null;
  formality_score: number | null;
  seasonal_score: number | null;
  explanation: string;
  is_favorite: number;
  created_at: string;
};

const ROLE_ORDER =
  "CASE role WHEN 'outerwear' THEN 0 WHEN 'top' THEN 1 WHEN 'dress' THEN 2 WHEN 'bottom' THEN 3 WHEN 'shoes' THEN 4 ELSE 5 END";
const placeholders = (n: number) => new Array(n).fill('?').join(', ');

export type SaveOutfitInput = {
  id: string;
  recommendation: Recommendation;
  occasion: string | null;
  season: string | null;
  /** Ids for the outfit_items / outfit_extras rows, one per piece. */
  pieceIds: string[];
  /** Pieces that are not closet items, keyed by their piece (item) id in the recommendation. */
  extras?: Omit<SavedExtra, 'role'>[];
};

export function createOutfitRepository(db: Database) {
  async function withItems(rows: OutfitRow[]): Promise<SavedOutfit[]> {
    if (!rows.length) return [];
    const items = await db.getAllAsync<{ outfit_id: string; clothing_item_id: string; role: OutfitRole }>(
      `SELECT outfit_id, clothing_item_id, role FROM outfit_items
       WHERE outfit_id IN (${placeholders(rows.length)}) ORDER BY ${ROLE_ORDER}`,
      ...rows.map((r) => r.id),
    );
    const extras = await db.getAllAsync<ExtraRow>(
      `SELECT * FROM outfit_extras WHERE outfit_id IN (${placeholders(rows.length)}) ORDER BY ${ROLE_ORDER}`,
      ...rows.map((r) => r.id),
    );
    return rows.map((r) => ({
      id: r.id,
      signature: r.signature,
      name: r.name,
      occasion: r.occasion,
      season: r.season,
      overallScore: r.overall_score,
      colorScore: r.color_score,
      compatibilityScore: r.compatibility_score,
      styleScore: r.style_score,
      formalityScore: r.formality_score,
      seasonalScore: r.seasonal_score,
      explanation: r.explanation,
      isFavorite: r.is_favorite === 1,
      createdAt: r.created_at,
      items: items
        .filter((i) => i.outfit_id === r.id)
        .map((i) => ({ clothingItemId: i.clothing_item_id, role: i.role })),
      extras: extras
        .filter((e) => e.outfit_id === r.id)
        .map((e) => ({
          pieceId: e.piece_id,
          role: e.role,
          kind: e.kind,
          title: e.title,
          category: e.category,
          color: e.color,
          price: e.price,
          shipping: e.shipping,
          currency: e.currency,
          imageUrl: e.image_url,
          productUrl: e.product_url,
          store: e.store,
          fetchedAt: e.fetched_at,
          maxPrice: e.max_price,
        })),
    }));
  }

  return {
    async listOutfits(userId: string): Promise<SavedOutfit[]> {
      const rows = await db.getAllAsync<OutfitRow>(
        'SELECT * FROM outfits WHERE user_id = ? ORDER BY is_favorite DESC, created_at DESC, id',
        userId,
      );
      return withItems(rows);
    },

    async getOutfit(userId: string, id: string): Promise<SavedOutfit | null> {
      const row = await db.getFirstAsync<OutfitRow>('SELECT * FROM outfits WHERE id = ? AND user_id = ?', id, userId);
      return row ? (await withItems([row]))[0] : null;
    },

    async savedSignatures(userId: string): Promise<Map<string, string>> {
      const rows = await db.getAllAsync<{ id: string; signature: string }>(
        'SELECT id, signature FROM outfits WHERE user_id = ?',
        userId,
      );
      return new Map(rows.map((r) => [r.signature, r.id]));
    },

    /**
     * Saves a recommendation. Only items that exist in this user's closet are accepted, so a saved outfit can
     * never reference clothing the user does not own. Saving the same combination again returns the existing id.
     */
    async saveOutfit(userId: string, input: SaveOutfitInput): Promise<string> {
      const { recommendation: rec } = input;
      const existing = await db.getFirstAsync<{ id: string }>(
        'SELECT id FROM outfits WHERE user_id = ? AND signature = ?',
        userId,
        rec.signature,
      );
      if (existing) return existing.id;
      const extras = new Map((input.extras ?? []).map((e) => [e.pieceId, e]));
      const itemIds = rec.pieces.map((p) => p.item.id).filter((id) => !extras.has(id));
      const owned = itemIds.length
        ? await db.getAllAsync<{ id: string }>(
            `SELECT id FROM clothing_items WHERE user_id = ? AND id IN (${placeholders(itemIds.length)})`,
            userId,
            ...itemIds,
          )
        : [];
      // Every piece is either a closet item of this user or an explicitly described extra (product or idea).
      if (owned.length !== new Set(itemIds).size) throw new Error('An outfit can only contain items from your closet');
      if (input.pieceIds.length !== rec.pieces.length) throw new Error('One id is needed per outfit piece');
      const f = rec.scores.factors;
      await db.withTransactionAsync(async () => {
        await db.runAsync(
          `INSERT INTO outfits (id, user_id, signature, name, occasion, season, overall_score, color_score,
             compatibility_score, style_score, formality_score, seasonal_score, explanation)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          input.id,
          userId,
          rec.signature,
          rec.title.slice(0, 80) || 'Outfit',
          input.occasion,
          input.season,
          rec.scores.overall,
          f.color.score,
          f.compatibility.score,
          f.style.score,
          f.formality.score,
          f.season.score,
          rec.explanation,
        );
        for (let i = 0; i < rec.pieces.length; i++) {
          const extra = extras.get(rec.pieces[i].item.id);
          if (extra) {
            await db.runAsync(
              `INSERT INTO outfit_extras (id, outfit_id, piece_id, role, kind, title, category, color, price, shipping,
                 currency, image_url, product_url, store, fetched_at, max_price)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              input.pieceIds[i],
              input.id,
              extra.pieceId,
              rec.pieces[i].role,
              extra.kind,
              extra.title.slice(0, 200),
              extra.category,
              extra.color,
              extra.price,
              extra.shipping,
              extra.currency,
              extra.imageUrl,
              extra.productUrl,
              extra.store,
              extra.fetchedAt,
              extra.maxPrice,
            );
            continue;
          }
          await db.runAsync(
            'INSERT INTO outfit_items (id, outfit_id, clothing_item_id, role) VALUES (?, ?, ?, ?)',
            input.pieceIds[i],
            input.id,
            rec.pieces[i].item.id,
            rec.pieces[i].role,
          );
        }
      });
      return input.id;
    },

    async setFavorite(userId: string, id: string, favorite: boolean): Promise<void> {
      await db.runAsync(
        'UPDATE outfits SET is_favorite = ? WHERE id = ? AND user_id = ?',
        favorite ? 1 : 0,
        id,
        userId,
      );
    },

    async rename(userId: string, id: string, name: string): Promise<void> {
      const clean = name.trim().replace(/\s+/g, ' ').slice(0, 80);
      if (!clean) throw new Error('Name the outfit');
      await db.runAsync('UPDATE outfits SET name = ? WHERE id = ? AND user_id = ?', clean, id, userId);
    },

    async deleteOutfit(userId: string, id: string): Promise<void> {
      await db.runAsync('DELETE FROM outfits WHERE id = ? AND user_id = ?', id, userId);
    },

    async addFeedback(
      userId: string,
      event: { id: string; signature: string; itemIds: string[]; type: FeedbackSignal; context?: object },
    ): Promise<void> {
      await db.runAsync(
        'INSERT INTO outfit_feedback (id, user_id, signature, item_ids, feedback_type, context) VALUES (?, ?, ?, ?, ?, ?)',
        event.id,
        userId,
        event.signature,
        JSON.stringify(event.itemIds),
        event.type,
        JSON.stringify(event.context ?? {}),
      );
    },

    /** All feedback, oldest first, in the shape the recommendation engine learns from. */
    async listFeedback(userId: string): Promise<FeedbackEvent[]> {
      const rows = await db.getAllAsync<{ signature: string; item_ids: string; feedback_type: FeedbackSignal }>(
        'SELECT signature, item_ids, feedback_type FROM outfit_feedback WHERE user_id = ? ORDER BY created_at, rowid',
        userId,
      );
      return rows.map((r) => {
        let itemIds: string[] = [];
        try {
          const v: unknown = JSON.parse(r.item_ids);
          if (Array.isArray(v)) itemIds = v.filter((x): x is string => typeof x === 'string');
        } catch {
          // ignore a malformed row
        }
        return { signature: r.signature, itemIds, type: r.feedback_type };
      });
    },
  };
}

export type OutfitRepository = ReturnType<typeof createOutfitRepository>;
