/**
 * Versioned schema migrations. Each migration runs once, in order, inside a transaction together with the
 * `PRAGMA user_version` bump, so a failure rolls back both. Never edit a shipped migration: add a new one.
 */
export type Migration = { version: number; name: string; sql: string };

const now = `(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

export const migrations: Migration[] = [
  {
    version: 1,
    name: 'users_and_preferences',
    sql: `
      CREATE TABLE users (
        id TEXT PRIMARY KEY NOT NULL,
        email TEXT,
        display_name TEXT,
        is_guest INTEGER NOT NULL DEFAULT 1 CHECK (is_guest IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT ${now},
        updated_at TEXT NOT NULL DEFAULT ${now}
      );
      CREATE UNIQUE INDEX idx_users_email ON users (email) WHERE email IS NOT NULL;

      CREATE TABLE user_preferences (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL UNIQUE REFERENCES users (id) ON DELETE CASCADE,
        preferred_styles TEXT NOT NULL DEFAULT '[]',
        preferred_colors TEXT NOT NULL DEFAULT '[]',
        disliked_styles TEXT NOT NULL DEFAULT '[]',
        preferred_occasions TEXT NOT NULL DEFAULT '[]',
        preferred_seasons TEXT NOT NULL DEFAULT '[]',
        preferred_fit TEXT,
        clothing_preferences TEXT NOT NULL DEFAULT '[]',
        favorite_outfit_types TEXT NOT NULL DEFAULT '[]',
        sizes TEXT NOT NULL DEFAULT '{}',
        updated_at TEXT NOT NULL DEFAULT ${now}
      );
    `,
  },
  {
    version: 2,
    name: 'wardrobe',
    sql: `
      CREATE TABLE clothing_items (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
        category TEXT NOT NULL,
        subcategory TEXT,
        primary_color TEXT,
        secondary_colors TEXT NOT NULL DEFAULT '[]',
        pattern TEXT,
        material TEXT,
        fit TEXT,
        sleeve_length TEXT,
        season TEXT NOT NULL DEFAULT '[]',
        style_tags TEXT NOT NULL DEFAULT '[]',
        tags TEXT NOT NULL DEFAULT '[]',
        formality_score INTEGER CHECK (formality_score BETWEEN 1 AND 5),
        classification_confidence REAL CHECK (classification_confidence BETWEEN 0 AND 1),
        original_image_path TEXT NOT NULL,
        transparent_image_path TEXT,
        preview_image_path TEXT,
        thumbnail_path TEXT,
        image_width INTEGER,
        image_height INTEGER,
        is_favorite INTEGER NOT NULL DEFAULT 0 CHECK (is_favorite IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT ${now},
        updated_at TEXT NOT NULL DEFAULT ${now}
      );
      CREATE INDEX idx_clothing_user_created ON clothing_items (user_id, created_at DESC);
      CREATE INDEX idx_clothing_user_category ON clothing_items (user_id, category);

      CREATE TABLE processing_jobs (
        id TEXT PRIMARY KEY NOT NULL,
        clothing_item_id TEXT NOT NULL REFERENCES clothing_items (id) ON DELETE CASCADE,
        status TEXT NOT NULL CHECK (status IN ('pending', 'running', 'completed', 'failed')),
        processing_stage TEXT NOT NULL,
        error_message TEXT,
        created_at TEXT NOT NULL DEFAULT ${now},
        updated_at TEXT NOT NULL DEFAULT ${now}
      );
      CREATE INDEX idx_processing_jobs_item ON processing_jobs (clothing_item_id);
    `,
  },
  {
    version: 3,
    name: 'outfits',
    sql: `
      CREATE TABLE outfits (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        signature TEXT NOT NULL,
        name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
        occasion TEXT,
        season TEXT,
        overall_score REAL CHECK (overall_score BETWEEN 0 AND 100),
        color_score REAL CHECK (color_score BETWEEN 0 AND 100),
        compatibility_score REAL CHECK (compatibility_score BETWEEN 0 AND 100),
        style_score REAL CHECK (style_score BETWEEN 0 AND 100),
        formality_score REAL CHECK (formality_score BETWEEN 0 AND 100),
        seasonal_score REAL CHECK (seasonal_score BETWEEN 0 AND 100),
        explanation TEXT NOT NULL DEFAULT '',
        is_favorite INTEGER NOT NULL DEFAULT 0 CHECK (is_favorite IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT ${now},
        UNIQUE (user_id, signature)
      );
      CREATE INDEX idx_outfits_user_created ON outfits (user_id, created_at DESC);

      CREATE TABLE outfit_items (
        id TEXT PRIMARY KEY NOT NULL,
        outfit_id TEXT NOT NULL REFERENCES outfits (id) ON DELETE CASCADE,
        clothing_item_id TEXT NOT NULL REFERENCES clothing_items (id) ON DELETE CASCADE,
        role TEXT NOT NULL CHECK (role IN ('top', 'bottom', 'dress', 'outerwear', 'shoes', 'accessory')),
        UNIQUE (outfit_id, clothing_item_id)
      );
      CREATE INDEX idx_outfit_items_outfit ON outfit_items (outfit_id);
      CREATE INDEX idx_outfit_items_item ON outfit_items (clothing_item_id);

      -- An outfit that lost a garment (the item was deleted) no longer exists: remove it, so no saved outfit ever
      -- points at a missing or incomplete set of clothes.
      CREATE TRIGGER trg_outfit_item_removed AFTER DELETE ON outfit_items
      BEGIN
        DELETE FROM outfits WHERE id = OLD.outfit_id;
      END;

      CREATE TABLE outfit_feedback (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
        signature TEXT NOT NULL,
        item_ids TEXT NOT NULL,
        feedback_type TEXT NOT NULL
          CHECK (feedback_type IN ('like', 'dislike', 'save', 'wear', 'skip', 'replace')),
        context TEXT NOT NULL DEFAULT '{}',
        created_at TEXT NOT NULL DEFAULT ${now}
      );
      CREATE INDEX idx_outfit_feedback_user ON outfit_feedback (user_id, created_at);
    `,
  },
  {
    version: 4,
    name: 'outfit_extras',
    sql: `
      -- Pieces of a saved outfit that the user does not own: a shop product (snapshot of the real listing at the time
      -- it was saved: price, shipping, image, link) or an idea (a piece to look for). They are NOT closet items and
      -- are never turned into one without the user adding them.
      CREATE TABLE outfit_extras (
        id TEXT PRIMARY KEY NOT NULL,
        outfit_id TEXT NOT NULL REFERENCES outfits (id) ON DELETE CASCADE,
        piece_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('top', 'bottom', 'dress', 'outerwear', 'shoes', 'accessory')),
        kind TEXT NOT NULL CHECK (kind IN ('product', 'idea')),
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        color TEXT,
        price REAL CHECK (price IS NULL OR price >= 0),
        shipping REAL CHECK (shipping IS NULL OR shipping >= 0),
        currency TEXT,
        image_url TEXT,
        product_url TEXT,
        store TEXT,
        fetched_at TEXT,
        max_price REAL,
        UNIQUE (outfit_id, piece_id),
        CHECK (kind = 'idea' OR (price IS NOT NULL AND product_url IS NOT NULL))
      );
      CREATE INDEX idx_outfit_extras_outfit ON outfit_extras (outfit_id);
    `,
  },
  {
    version: 5,
    name: 'item_embeddings',
    sql: `
      -- The tagger's image embedding of an item's garment (float16, base64), computed on the user's own PC. Used on
      -- the phone to learn from the user's saved and corrected items and to spot clothes they already own. Only
      -- vectors from the same model are ever compared, so the model is stored with each one.
      CREATE TABLE item_embeddings (
        clothing_item_id TEXT PRIMARY KEY NOT NULL REFERENCES clothing_items (id) ON DELETE CASCADE,
        model TEXT NOT NULL,
        dims INTEGER NOT NULL CHECK (dims > 0),
        vector TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
      );
      CREATE INDEX idx_item_embeddings_model ON item_embeddings (model);
    `,
  },
];

export const LATEST_SCHEMA_VERSION = migrations[migrations.length - 1].version;

/** The subset of the expo-sqlite database API the migrator needs (kept small so it can be tested with a fake). */
export type MigratableDatabase = {
  execAsync(source: string): Promise<void>;
  getFirstAsync<T>(source: string): Promise<T | null>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
};

export async function migrateDatabase(db: MigratableDatabase): Promise<number> {
  // Connection settings must be applied outside the migration transaction.
  await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  if (row === null) throw new Error('Could not read the database schema version');
  const current = row.user_version;
  if (current > LATEST_SCHEMA_VERSION) {
    throw new Error(`Database schema v${current} is newer than this app supports (v${LATEST_SCHEMA_VERSION})`);
  }

  const pending = migrations.filter((m) => m.version > current);
  if (pending.length === 0) return current;

  await db.withTransactionAsync(async () => {
    for (const m of pending) {
      await db.execAsync(m.sql);
    }
    await db.execAsync(`PRAGMA user_version = ${LATEST_SCHEMA_VERSION}`);
  });
  return LATEST_SCHEMA_VERSION;
}
