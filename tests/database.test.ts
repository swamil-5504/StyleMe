import { LATEST_SCHEMA_VERSION, migrateDatabase, type MigratableDatabase } from '@/database/migrations';
import { createProfileRepository } from '@/database/repositories/profileRepository';

import { createTestDatabase } from './helpers/nodeSqlite';

let counter = 0;
const newId = () => `id-${++counter}`;

async function freshDb() {
  const db = createTestDatabase();
  await migrateDatabase(db as unknown as MigratableDatabase);
  return db;
}

describe('migrations', () => {
  it('migrates a new database to the latest version and is idempotent', async () => {
    const db = createTestDatabase();
    const m = db as unknown as MigratableDatabase;
    expect(await migrateDatabase(m)).toBe(LATEST_SCHEMA_VERSION);
    expect(await migrateDatabase(m)).toBe(LATEST_SCHEMA_VERSION);
    const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    expect(row?.user_version).toBe(LATEST_SCHEMA_VERSION);
  });

  it('refuses a database newer than the app', async () => {
    const db = createTestDatabase();
    await db.execAsync(`PRAGMA user_version = ${LATEST_SCHEMA_VERSION + 1}`);
    await expect(migrateDatabase(db as unknown as MigratableDatabase)).rejects.toThrow(/newer than this app/);
  });
});

describe('profileRepository', () => {
  it('creates a guest user and returns empty preferences', async () => {
    const repo = createProfileRepository(await freshDb());
    await repo.ensureUser({ id: 'g1', email: null, isGuest: true });
    const profile = await repo.getProfile('g1');
    expect(profile?.user).toMatchObject({ id: 'g1', isGuest: true, displayName: null });
    expect(profile?.preferences.preferredStyles).toEqual([]);
  });

  it('saves and reloads normalised preferences', async () => {
    const repo = createProfileRepository(await freshDb());
    await repo.ensureUser({ id: 'u1', email: 'a@b.co', isGuest: false });
    const saved = await repo.saveProfile(
      'u1',
      {
        displayName: '  Swa   mi ',
        preferences: {
          preferredStyles: ['minimalist', 'nope', 'minimalist'],
          dislikedStyles: ['minimalist', 'streetwear'],
          preferredColors: ['navy', 'beige'],
          preferredFit: 'relaxed',
          sizes: { top: ' M ', shoe: '' },
        },
      },
      newId,
    );
    expect(saved.user.displayName).toBe('Swa mi');
    expect(saved.preferences).toMatchObject({
      preferredStyles: ['minimalist'],
      dislikedStyles: ['streetwear'],
      preferredColors: ['navy', 'beige'],
      preferredFit: 'relaxed',
      sizes: { top: 'M' },
    });

    // second save updates the same row rather than inserting a duplicate
    await repo.saveProfile('u1', { displayName: 'S', preferences: { preferredColors: ['black'] } }, newId);
    const again = await repo.getProfile('u1');
    expect(again?.preferences.preferredColors).toEqual(['black']);
    expect(again?.preferences.preferredStyles).toEqual([]);
  });

  it('rejects saving for a missing user without writing preferences', async () => {
    const db = await freshDb();
    const repo = createProfileRepository(db);
    await expect(repo.saveProfile('ghost', { displayName: 'x', preferences: {} }, newId)).rejects.toThrow();
    const count = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM user_preferences');
    expect(count?.n).toBe(0);
  });

  it('cascades preference deletion when a user is deleted', async () => {
    const db = await freshDb();
    const repo = createProfileRepository(db);
    await repo.ensureUser({ id: 'u2', email: null, isGuest: true });
    await repo.saveProfile('u2', { displayName: 'A', preferences: { preferredSeasons: ['winter'] } }, newId);
    await repo.deleteUser('u2');
    const count = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM user_preferences');
    expect(count?.n).toBe(0);
  });

  it('keeps account emails unique', async () => {
    const repo = createProfileRepository(await freshDb());
    await repo.ensureUser({ id: 'a', email: 'same@x.io', isGuest: false });
    await expect(repo.ensureUser({ id: 'b', email: 'same@x.io', isGuest: false })).rejects.toThrow();
  });
});
