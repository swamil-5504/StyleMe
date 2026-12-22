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
