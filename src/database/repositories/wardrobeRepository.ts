import type { Database } from '@/database/types';
import type { ClothingItem, ValidDraft } from '@/features/wardrobe/model';
import type { EncodedEmbedding } from '@/ml/embeddings/embedding';

/** An item with a stored garment embedding, and the attribute values the user confirmed for it. */
export type EmbeddedItem = {
  id: string;
  name: string;
  category: string;
  primaryColor: string | null;
  pattern: string | null;
  material: string | null;
  embedding: EncodedEmbedding;
};

type EmbeddedRow = {
  id: string;
  name: string;
  category: string;
  primary_color: string | null;
  pattern: string | null;
  material: string | null;
  model: string;
  dims: number;
  vector: string;
};

/** Image files for an item, as paths relative to the app's document directory. */
export type ItemImages = {
  originalPath: string;
  thumbnailPath: string | null;
  transparentPath?: string | null;
  previewPath?: string | null;
  width: number | null;
  height: number | null;
};

/** The processing record stored with an image change. A bare id means a completed local ingest. */
export type JobInput = string | { id: string; stage: string; status: 'completed' | 'failed'; error?: string | null };

function jobRecord(job: JobInput) {
  return typeof job === 'string'
    ? { id: job, stage: 'ingest', status: 'completed' as const, error: null }
    : { error: null, ...job };
}

type ItemRow = {
  id: string;
  user_id: string;
  name: string;
  category: string;
  subcategory: string | null;
  primary_color: string | null;
  secondary_colors: string;
  pattern: string | null;
  material: string | null;
  fit: string | null;
  sleeve_length: string | null;
  season: string;
  style_tags: string;
  tags: string;
  formality_score: number | null;
  classification_confidence: number | null;
  original_image_path: string;
  transparent_image_path: string | null;
  preview_image_path: string | null;
  thumbnail_path: string | null;
  image_width: number | null;
  image_height: number | null;
  is_favorite: number;
  created_at: string;
  updated_at: string;
};

function list(text: string): string[] {
  try {
    const v: unknown = JSON.parse(text);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function toItem(r: ItemRow): ClothingItem {
  return {
    id: r.id,
    userId: r.user_id,
    name: r.name,
    category: r.category,
    subcategory: r.subcategory,
    primaryColor: r.primary_color,
    secondaryColors: list(r.secondary_colors),
    pattern: r.pattern,
    material: r.material,
    fit: r.fit,
    sleeveLength: r.sleeve_length,
    seasons: list(r.season),
    styleTags: list(r.style_tags),
    tags: list(r.tags),
    formality: r.formality_score,
    classificationConfidence: r.classification_confidence,
    originalImagePath: r.original_image_path,
    transparentImagePath: r.transparent_image_path,
    previewImagePath: r.preview_image_path,
    thumbnailPath: r.thumbnail_path,
    imageWidth: r.image_width,
    imageHeight: r.image_height,
    isFavorite: r.is_favorite === 1,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function imagePathsOf(
  item: Pick<ClothingItem, 'originalImagePath' | 'thumbnailPath' | 'transparentImagePath' | 'previewImagePath'>,
): string[] {
  return [item.originalImagePath, item.thumbnailPath, item.transparentImagePath, item.previewImagePath].filter(
    (p): p is string => !!p,
  );
}

const NOW = `strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`;
const placeholders = (n: number) => Array.from({ length: n }, () => '?').join(', ');

/** Every query is scoped to a user id, so one user's session can never read or change another's items. */
export function createWardrobeRepository(db: Database) {
  async function getItem(userId: string, id: string): Promise<ClothingItem | null> {
    const row = await db.getFirstAsync<ItemRow>(
      'SELECT * FROM clothing_items WHERE id = ? AND user_id = ?',
      id,
      userId,
    );
    return row ? toItem(row) : null;
  }

  async function itemsByIds(userId: string, ids: string[]): Promise<ClothingItem[]> {
    if (ids.length === 0) return [];
    const rows = await db.getAllAsync<ItemRow>(
      `SELECT * FROM clothing_items WHERE user_id = ? AND id IN (${placeholders(ids.length)})`,
      userId,
      ...ids,
    );
    return rows.map(toItem);
  }

  return {
    getItem,

    async listItems(userId: string): Promise<ClothingItem[]> {
      const rows = await db.getAllAsync<ItemRow>(
        'SELECT * FROM clothing_items WHERE user_id = ? ORDER BY created_at DESC, id',
        userId,
      );
      return rows.map(toItem);
    },

    /** Inserts the item and its completed ingestion job in one transaction. */
    async createItem(
      userId: string,
      id: string,
      draft: ValidDraft,
      images: ItemImages,
      job: JobInput,
      confidence: number | null = null,
    ): Promise<ClothingItem> {
      const j = jobRecord(job);
      await db.withTransactionAsync(async () => {
        await db.runAsync(
          `INSERT INTO clothing_items (
             id, user_id, name, category, subcategory, primary_color, secondary_colors, pattern, material, fit,
             sleeve_length, season, style_tags, tags, formality_score, original_image_path, transparent_image_path,
             preview_image_path, thumbnail_path, image_width, image_height, classification_confidence
           ) VALUES (${placeholders(22)})`,
          id,
          userId,
          draft.name,
          draft.category,
          draft.subcategory,
          draft.primaryColor,
          JSON.stringify(draft.secondaryColors),
          draft.pattern,
          draft.material,
          draft.fit,
          draft.sleeveLength,
          JSON.stringify(draft.seasons),
          JSON.stringify(draft.styleTags),
          JSON.stringify(draft.tags),
          draft.formality,
          images.originalPath,
          images.transparentPath ?? null,
          images.previewPath ?? null,
          images.thumbnailPath,
          images.width,
          images.height,
          confidence === null ? null : Math.min(1, Math.max(0, confidence)),
        );
        await db.runAsync(
          `INSERT INTO processing_jobs (id, clothing_item_id, status, processing_stage, error_message) VALUES (?, ?, ?, ?, ?)`,
          j.id,
          id,
          j.status,
          j.stage,
          j.error,
        );
      });
      const created = await getItem(userId, id);
      if (!created) throw new Error('Item was not saved');
      return created;
    },

    async updateItem(userId: string, id: string, draft: ValidDraft): Promise<ClothingItem> {
      const result = await db.runAsync(
        `UPDATE clothing_items SET
           name = ?, category = ?, subcategory = ?, primary_color = ?, secondary_colors = ?, pattern = ?,
           material = ?, fit = ?, sleeve_length = ?, season = ?, style_tags = ?, tags = ?, formality_score = ?,
           updated_at = ${NOW}
         WHERE id = ? AND user_id = ?`,
        draft.name,
        draft.category,
        draft.subcategory,
        draft.primaryColor,
        JSON.stringify(draft.secondaryColors),
        draft.pattern,
        draft.material,
        draft.fit,
        draft.sleeveLength,
        JSON.stringify(draft.seasons),
        JSON.stringify(draft.styleTags),
        JSON.stringify(draft.tags),
        draft.formality,
        id,
        userId,
      );
      if (result.changes === 0) throw new Error('Item not found');
      const updated = await getItem(userId, id);
      if (!updated) throw new Error('Item not found');
      return updated;
    },

    /** Points the item at new image files. Returns the previous paths so the caller can delete those files. */
    async replaceImages(userId: string, id: string, images: ItemImages, job: JobInput): Promise<string[]> {
      const j = jobRecord(job);
      const before = await getItem(userId, id);
      if (!before) throw new Error('Item not found');
      await db.withTransactionAsync(async () => {
        await db.runAsync(
          `UPDATE clothing_items SET original_image_path = ?, thumbnail_path = ?, transparent_image_path = ?,
             preview_image_path = ?, image_width = ?, image_height = ?, updated_at = ${NOW}
           WHERE id = ? AND user_id = ?`,
          images.originalPath,
          images.thumbnailPath,
          images.transparentPath ?? null,
          images.previewPath ?? null,
          images.width,
          images.height,
          id,
          userId,
        );
        await db.runAsync(
          `INSERT INTO processing_jobs (id, clothing_item_id, status, processing_stage, error_message) VALUES (?, ?, ?, ?, ?)`,
          j.id,
          id,
          j.status,
          j.stage,
          j.error,
        );
      });
      const next = new Set([images.originalPath, images.thumbnailPath, images.transparentPath, images.previewPath]);
      return imagePathsOf(before).filter((p) => !next.has(p));
    },

    async setFavorite(userId: string, ids: string[], favorite: boolean): Promise<void> {
      if (ids.length === 0) return;
      await db.runAsync(
        `UPDATE clothing_items SET is_favorite = ?, updated_at = ${NOW}
         WHERE user_id = ? AND id IN (${placeholders(ids.length)})`,
        favorite ? 1 : 0,
        userId,
        ...ids,
      );
    },

    /**
     * Deletes items (their processing jobs cascade) in one transaction.
     * Returns the image paths of the deleted items for file cleanup.
     */
    async deleteItems(userId: string, ids: string[]): Promise<string[]> {
      const items = await itemsByIds(userId, ids);
      if (items.length === 0) return [];
      await db.withTransactionAsync(async () => {
        await db.runAsync(
          `DELETE FROM clothing_items WHERE user_id = ? AND id IN (${placeholders(items.length)})`,
          userId,
          ...items.map((i) => i.id),
        );
      });
      return items.flatMap(imagePathsOf);
    },

    /** The latest processing record of an item (to show whether its photo was processed). */
    async latestJob(
      userId: string,
      id: string,
    ): Promise<{ stage: string; status: string; error: string | null } | null> {
      return db.getFirstAsync<{ stage: string; status: string; error: string | null }>(
        `SELECT j.processing_stage AS stage, j.status AS status, j.error_message AS error
           FROM processing_jobs j JOIN clothing_items c ON c.id = j.clothing_item_id
          WHERE c.user_id = ? AND c.id = ? ORDER BY j.created_at DESC, j.rowid DESC LIMIT 1`,
        userId,
        id,
      );
    },

    /**
     * Stores (or replaces) the garment embedding of one of the user's items. A null embedding removes the stored
     * one, e.g. after the photo was replaced by one the server did not embed, so a stale vector never lingers.
     */
    async setEmbedding(userId: string, id: string, embedding: EncodedEmbedding | null): Promise<void> {
      const owned = await db.getFirstAsync<{ id: string }>(
        'SELECT id FROM clothing_items WHERE id = ? AND user_id = ?',
        id,
        userId,
      );
      if (!owned) throw new Error('Item not found');
      if (!embedding) {
        await db.runAsync('DELETE FROM item_embeddings WHERE clothing_item_id = ?', id);
        return;
      }
      await db.runAsync(
        `INSERT INTO item_embeddings (clothing_item_id, model, dims, vector) VALUES (?, ?, ?, ?)
         ON CONFLICT (clothing_item_id) DO UPDATE SET
           model = excluded.model, dims = excluded.dims, vector = excluded.vector, created_at = ${NOW}`,
        id,
        embedding.model,
        embedding.dims,
        embedding.f16,
      );
    },

    /**
     * The user's items that have an embedding, with the values they currently hold: edits made later (a corrected
     * category) are what the app learns from. Callers compare only vectors of the same model.
     */
    async listEmbedded(userId: string): Promise<EmbeddedItem[]> {
      const rows = await db.getAllAsync<EmbeddedRow>(
        `SELECT c.id, c.name, c.category, c.primary_color, c.pattern, c.material, e.model, e.dims, e.vector
           FROM item_embeddings e JOIN clothing_items c ON c.id = e.clothing_item_id
          WHERE c.user_id = ?
          ORDER BY c.created_at, c.id`,
        userId,
      );
      return rows.map((r) => ({
        id: r.id,
        name: r.name,
        category: r.category,
        primaryColor: r.primary_color,
        pattern: r.pattern,
        material: r.material,
        embedding: { model: r.model, dims: r.dims, f16: r.vector },
      }));
    },

    /** All image paths owned by a user (used when deleting their on-device data). */
    async allImagePaths(userId: string): Promise<string[]> {
      return (await this.listItems(userId)).flatMap(imagePathsOf);
    },
  };
}

export type WardrobeRepository = ReturnType<typeof createWardrobeRepository>;
