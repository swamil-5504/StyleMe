/**
 * Local-data regression guard. People already have StyleMe databases and persisted sessions on their phones;
 * an update must open them without losing anything.
 *
 * - Shipped migrations are frozen: their SQL may never change (add a new migration instead).
 * - Upgrading a database written by an older release keeps every existing row.
 * - Persisted store keys and versions stay readable.
 *
 * If one of these fails, the change would break existing installs. Fix the change, not the test.
 */
import { createHash } from 'node:crypto';

import { LATEST_SCHEMA_VERSION, migrateDatabase, migrations, type MigratableDatabase } from '@/database/migrations';
import { createProfileRepository } from '@/database/repositories/profileRepository';
import { useSessionStore } from '@/store/sessionStore';

import { createTestDatabase } from '../helpers/nodeSqlite';

jest.mock('@/services/storage/keyValueStore', () => ({
  keyValueStore: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
}));

/** sha256 of each SHIPPED migration's SQL. Append an entry when a release ships a new migration; never edit one. */
const SHIPPED_MIGRATIONS: Record<number, { name: string; sha256: string }> = {
  1: { name: 'users_and_preferences', sha256: 'fdcb8fa725455b75754e73b7fee0978c3ef07f551497f57f104f2b14c26be4a8' },
  2: { name: 'wardrobe', sha256: '6234e69bddce4039a3eec4500e354503d2ab323b5a5cc4ca4b1ac17100bcd606' },
};

const sha256 = (sql: string) => createHash('sha256').update(sql.replace(/\r\n/g, '\n')).digest('hex');

/** Builds a database exactly as an older release left it: migrations applied up to `version`, nothing more. */
async function databaseAtVersion(version: number) {
  const db = createTestDatabase();
  for (const m of migrations.filter((x) => x.version <= version)) await db.execAsync(m.sql);
  await db.execAsync(`PRAGMA user_version = ${version}`);
  return db;
}

describe('regression: shipped migrations are never edited', () => {
  it.each(Object.entries(SHIPPED_MIGRATIONS))('migration v%s is unchanged', (version, shipped) => {
    const migration = migrations.find((m) => m.version === Number(version));
    expect(migration).toBeDefined();
    expect(migration?.name).toBe(shipped.name);
    expect(sha256(migration!.sql)).toBe(shipped.sha256);
  });

  it('versions are contiguous, ascending and never removed', () => {
    expect(migrations.map((m) => m.version)).toEqual(migrations.map((_, i) => i + 1));
    expect(LATEST_SCHEMA_VERSION).toBeGreaterThanOrEqual(Math.max(...Object.keys(SHIPPED_MIGRATIONS).map(Number)));
  });

  it('new migrations do not drop or rename existing tables or columns', () => {
    const shippedMax = Math.max(...Object.keys(SHIPPED_MIGRATIONS).map(Number));
    for (const m of migrations.filter((x) => x.version > shippedMax)) {
      expect(m.sql).not.toMatch(/\bDROP\s+TABLE\b/i);
      expect(m.sql).not.toMatch(/\bDROP\s+COLUMN\b/i);
      expect(m.sql).not.toMatch(/\bRENAME\s+(TO|COLUMN)\b/i);
    }
  });
});

describe('regression: upgrading keeps existing user data', () => {
  it('a v1 database (0.1–0.2) keeps its users and preferences', async () => {
    const db = await databaseAtVersion(1);
    await db.runAsync(`INSERT INTO users (id, email, display_name, is_guest) VALUES ('g1', NULL, 'Sam', 1)`);
    await db.runAsync(
      `INSERT INTO user_preferences (id, user_id, preferred_styles, preferred_colors) VALUES ('p1', 'g1', '["minimalist"]', '["navy"]')`,
    );

    expect(await migrateDatabase(db as unknown as MigratableDatabase)).toBe(LATEST_SCHEMA_VERSION);

    const profile = await createProfileRepository(db).getProfile('g1');
    expect(profile?.user).toMatchObject({ id: 'g1', isGuest: true, displayName: 'Sam' });
    expect(profile?.preferences.preferredStyles).toEqual(['minimalist']);
    expect(profile?.preferences.preferredColors).toEqual(['navy']);
  });

  it('a v2 database (0.3–0.5) keeps its wardrobe items and processing jobs', async () => {
    const db = await databaseAtVersion(2);
    await db.runAsync(`INSERT INTO users (id, is_guest) VALUES ('g1', 1)`);
    await db.runAsync(
      `INSERT INTO clothing_items (id, user_id, name, category, primary_color, original_image_path, is_favorite)
       VALUES ('c1', 'g1', 'White tee', 'tshirt', 'white', 'wardrobe/c1/original.jpg', 1)`,
    );
    await db.runAsync(
      `INSERT INTO processing_jobs (id, clothing_item_id, status, processing_stage) VALUES ('j1', 'c1', 'completed', 'done')`,
    );

    await migrateDatabase(db as unknown as MigratableDatabase);

    const item = await db.getFirstAsync<Record<string, unknown>>(`SELECT * FROM clothing_items WHERE id = 'c1'`);
    expect(item).toMatchObject({
      user_id: 'g1',
      name: 'White tee',
      category: 'tshirt',
      primary_color: 'white',
      original_image_path: 'wardrobe/c1/original.jpg',
      is_favorite: 1,
    });
    const job = await db.getFirstAsync<{ status: string }>(`SELECT status FROM processing_jobs WHERE id = 'j1'`);
    expect(job?.status).toBe('completed');
  });

  it('re-running migrations on an up-to-date database changes nothing', async () => {
    const db = await databaseAtVersion(LATEST_SCHEMA_VERSION);
    await db.runAsync(`INSERT INTO users (id, is_guest) VALUES ('g1', 1)`);
    await migrateDatabase(db as unknown as MigratableDatabase);
    await migrateDatabase(db as unknown as MigratableDatabase);
    const rows = await db.getAllAsync<{ id: string }>('SELECT id FROM users');
    expect(rows).toEqual([{ id: 'g1' }]);
  });
});

describe('regression: persisted session stays readable', () => {
  it('keeps the storage key and schema version existing installs use', () => {
    const options = useSessionStore.persist.getOptions();
    expect(options.name).toBe('styleme.session');
    expect(options.version).toBe(2);
  });

  it('restores a v2 guest session written by an earlier build', () => {
    const persisted = {
      mode: 'guest',
      userId: 'guest-1',
      email: null,
      guestId: 'guest-1',
      onboarded: { 'guest-1': true },
    };
    const migrate = useSessionStore.persist.getOptions().migrate!;
    expect(migrate(persisted, 2)).toMatchObject(persisted);
  });

  it('sends a v1 (0.1.0) session back to Welcome instead of crashing', () => {
    const migrate = useSessionStore.persist.getOptions().migrate!;
    expect(migrate({ mode: 'guest' }, 1)).toMatchObject({ mode: 'none', userId: null });
  });
});
