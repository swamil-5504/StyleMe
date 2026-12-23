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

describe('wardrobeRepository', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createWardrobeRepository } = require('@/database/repositories/wardrobeRepository');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { validateDraft, EMPTY_DRAFT } = require('@/features/wardrobe/model');

  const draft = (overrides = {}) => {
    const r = validateDraft({ ...EMPTY_DRAFT, category: 'tshirt', primaryColor: 'navy', ...overrides });
    if (!r.ok) throw new Error('invalid draft');
    return r.value;
  };
  const images = (id: string) => ({
    originalPath: `wardrobe/${id}/original.jpg`,
    thumbnailPath: `wardrobe/${id}/thumb.jpg`,
    width: 800,
    height: 1000,
  });

  async function setup() {
    const db = await freshDb();
    const profiles = createProfileRepository(db);
    await profiles.ensureUser({ id: 'u1', email: null, isGuest: true });
    await profiles.ensureUser({ id: 'u2', email: null, isGuest: true });
    return { db, repo: createWardrobeRepository(db), profiles };
  }

  it('creates items with a completed ingestion job and reads them back', async () => {
    const { db, repo } = await setup();
    const item = await repo.createItem('u1', 'c1', draft({ seasons: ['winter'], tags: ['gift'] }), images('c1'), 'j1');
    expect(item).toMatchObject({
      id: 'c1',
      name: 'Navy t-shirt',
      seasons: ['winter'],
      tags: ['gift'],
      isFavorite: false,
    });
    const job = await db.getFirstAsync<{ status: string }>(
      'SELECT status FROM processing_jobs WHERE clothing_item_id = ?',
      'c1',
    );
    expect(job?.status).toBe('completed');
    expect((await repo.listItems('u1')).map((i: { id: string }) => i.id)).toEqual(['c1']);
  });

  it('stores processed images, confidence and the processing record', async () => {
    const { repo } = await setup();
    const item = await repo.createItem(
      'u1',
      'c1',
      draft(),
      { ...images('c1'), transparentPath: 'wardrobe/c1/master.png', previewPath: 'wardrobe/c1/preview.jpg' },
      { id: 'j1', stage: 'processed', status: 'completed' },
      1.7,
    );
    expect(item.transparentImagePath).toBe('wardrobe/c1/master.png');
    expect(item.classificationConfidence).toBe(1);
    expect(await repo.latestJob('u1', 'c1')).toEqual({ stage: 'processed', status: 'completed', error: null });
    await repo.replaceImages('u1', 'c1', images('c1-v2'), {
      id: 'j2',
      stage: 'background-removal',
      status: 'failed',
      error: 'unreachable',
    });
    expect(await repo.latestJob('u1', 'c1')).toMatchObject({ status: 'failed', error: 'unreachable' });
    expect(await repo.latestJob('u2', 'c1')).toBeNull();
  });

  it('scopes every operation to the owning user', async () => {
    const { repo } = await setup();
    await repo.createItem('u1', 'c1', draft(), images('c1'), 'j1');
    expect(await repo.getItem('u2', 'c1')).toBeNull();
    expect(await repo.listItems('u2')).toEqual([]);
    await expect(repo.updateItem('u2', 'c1', draft({ name: 'stolen' }))).rejects.toThrow();
    expect(await repo.deleteItems('u2', ['c1'])).toEqual([]);
    expect(await repo.getItem('u1', 'c1')).not.toBeNull();
  });

  it('updates attributes and favourites', async () => {
    const { repo } = await setup();
    await repo.createItem('u1', 'c1', draft(), images('c1'), 'j1');
    const updated = await repo.updateItem('u1', 'c1', draft({ name: 'Weekend tee', category: 'polo' }));
    expect(updated).toMatchObject({ name: 'Weekend tee', category: 'polo' });
    await repo.setFavorite('u1', ['c1'], true);
    expect((await repo.getItem('u1', 'c1')).isFavorite).toBe(true);
  });

  it('replaces images and returns the old paths for cleanup', async () => {
    const { repo } = await setup();
    await repo.createItem('u1', 'c1', draft(), images('c1'), 'j1');
    const old = await repo.replaceImages('u1', 'c1', { ...images('c1-v2') }, 'j2');
    expect(old.sort()).toEqual(['wardrobe/c1/original.jpg', 'wardrobe/c1/thumb.jpg']);
    expect((await repo.getItem('u1', 'c1')).originalImagePath).toBe('wardrobe/c1-v2/original.jpg');
  });

  it('bulk deletes items, cascades jobs and returns image paths', async () => {
    const { db, repo } = await setup();
    await repo.createItem('u1', 'c1', draft(), images('c1'), 'j1');
    await repo.createItem('u1', 'c2', draft(), images('c2'), 'j2');
    const paths = await repo.deleteItems('u1', ['c1', 'c2', 'missing']);
    expect(paths).toHaveLength(4);
    expect(await repo.listItems('u1')).toEqual([]);
    const jobs = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM processing_jobs');
    expect(jobs?.n).toBe(0);
  });

  it('deleting a user removes their wardrobe', async () => {
    const { repo, profiles } = await setup();
    await repo.createItem('u1', 'c1', draft(), images('c1'), 'j1');
    await profiles.deleteUser('u1');
    expect(await repo.listItems('u1')).toEqual([]);
  });

  it('rejects invalid rows at the database level', async () => {
    const { db } = await setup();
    await expect(
      db.runAsync(
        `INSERT INTO clothing_items (id, user_id, name, category, original_image_path, formality_score)
         VALUES ('x', 'u1', 'X', 'tshirt', 'p', 9)`,
      ),
    ).rejects.toThrow();
    await expect(
      db.runAsync(
        `INSERT INTO clothing_items (id, user_id, name, category, original_image_path) VALUES ('y', 'nobody', 'Y', 'tshirt', 'p')`,
      ),
    ).rejects.toThrow();
  });
});

describe('migration from v1 keeps existing data', () => {
  it('upgrades a v1 database without losing users', async () => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { migrations } = require('@/database/migrations');
    const db = createTestDatabase();
    await db.execAsync(migrations[0].sql);
    await db.execAsync('PRAGMA user_version = 1');
    await db.runAsync(`INSERT INTO users (id, display_name) VALUES ('old', 'Old guest')`);
    await migrateDatabase(db as unknown as MigratableDatabase);
    const user = await db.getFirstAsync<{ display_name: string }>('SELECT display_name FROM users WHERE id = ?', 'old');
    expect(user?.display_name).toBe('Old guest');
    const tables = await db.getAllAsync<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`,
    );
    expect(tables.map((t) => t.name)).toEqual(expect.arrayContaining(['clothing_items', 'processing_jobs']));
  });
});

describe('outfitRepository', () => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { createWardrobeRepository } = require('@/database/repositories/wardrobeRepository');
  const { createOutfitRepository } = require('@/database/repositories/outfitRepository');
  const { validateDraft, EMPTY_DRAFT } = require('@/features/wardrobe/model');
  const { DeterministicEngine } = require('@/ml/recommendations/engine');
  /* eslint-enable @typescript-eslint/no-require-imports */

  const draft = (category: string, primaryColor: string) => {
    const r = validateDraft({ ...EMPTY_DRAFT, category, primaryColor });
    if (!r.ok) throw new Error('invalid draft');
    return r.value;
  };
  const images = (id: string) => ({ originalPath: `wardrobe/${id}/o.jpg`, thumbnailPath: null, width: 1, height: 1 });

  async function setup() {
    const db = await freshDb();
    const profiles = createProfileRepository(db);
    await profiles.ensureUser({ id: 'u1', email: null, isGuest: true });
    await profiles.ensureUser({ id: 'u2', email: null, isGuest: true });
    const wardrobe = createWardrobeRepository(db);
    for (const [id, cat, color] of [
      ['top', 'shirt', 'navy'],
      ['bottom', 'trousers', 'beige'],
      ['shoes', 'sneakers', 'white'],
    ]) {
      await wardrobe.createItem('u1', id, draft(cat, color), images(id), `job-${id}`);
    }
    const items = await wardrobe.listItems('u1');
    const [rec] = new DeterministicEngine().recommend(items, { occasion: null, season: null });
    return { db, wardrobe, outfits: createOutfitRepository(db), rec };
  }

  it('saves a mixed outfit: owned items plus a shop product snapshot and an idea', async () => {
    const { outfits, rec, wardrobe } = await setup();
    const top = rec.pieces.find((p: { role: string }) => p.role === 'top');
    const product = { ...top.item, id: 'shop:ebay:1', name: 'Hemd weiß' };
    const idea = { ...rec.pieces.find((p: { role: string }) => p.role === 'shoes').item, id: 'idea:sneakers:white' };
    const pieces = rec.pieces.map((p: { role: string; item: { id: string } }) =>
      p.role === 'top' ? { ...p, item: product } : p.role === 'shoes' ? { ...p, item: idea } : p,
    );
    const mixed = {
      ...rec,
      pieces,
      signature: pieces
        .map((p: { item: { id: string } }) => p.item.id)
        .sort()
        .join('+'),
    };
    const extra = (pieceId: string, kind: 'product' | 'idea') => ({
      pieceId,
      kind,
      title: kind === 'product' ? 'Hemd weiß' : 'White sneakers',
      category: kind === 'product' ? 'shirt' : 'sneakers',
      color: 'white',
      price: kind === 'product' ? 7.5 : null,
      shipping: kind === 'product' ? 2 : null,
      currency: kind === 'product' ? 'EUR' : null,
      imageUrl: kind === 'product' ? 'https://i.ebayimg.com/1.jpg' : null,
      productUrl: kind === 'product' ? 'https://www.ebay.de/itm/1' : null,
      store: kind === 'product' ? 'eBay' : null,
      fetchedAt: kind === 'product' ? '2026-12-23T10:00:00Z' : null,
      maxPrice: kind === 'idea' ? 10 : null,
    });
    await outfits.saveOutfit('u1', {
      id: 'm1',
      recommendation: mixed,
      occasion: null,
      season: null,
      pieceIds: ['a', 'b', 'c'],
      extras: [extra('shop:ebay:1', 'product'), extra('idea:sneakers:white', 'idea')],
    });
    const [saved] = await outfits.listOutfits('u1');
    expect(saved.items.map((i: { clothingItemId: string }) => i.clothingItemId)).toEqual(['bottom']);
    expect(saved.extras.map((e: { kind: string; role: string }) => `${e.kind}:${e.role}`)).toEqual([
      'product:top',
      'idea:shoes',
    ]);
    expect(saved.extras[0]).toMatchObject({ price: 7.5, shipping: 2, productUrl: 'https://www.ebay.de/itm/1' });
    // Shop products are never added to the closet.
    expect((await wardrobe.listItems('u1')).map((i: { id: string }) => i.id).sort()).toEqual([
      'bottom',
      'shoes',
      'top',
    ]);
    // A piece that is neither owned nor described as an extra is refused.
    await expect(
      outfits.saveOutfit('u1', {
        id: 'm2',
        recommendation: { ...mixed, signature: 'other' },
        occasion: null,
        season: null,
        pieceIds: ['x', 'y', 'z'],
        extras: [],
      }),
    ).rejects.toThrow('only contain items from your closet');
    // Deleting the outfit removes its extras.
    await outfits.deleteOutfit('u1', 'm1');
    expect(await outfits.listOutfits('u1')).toEqual([]);
  });

  it('saves a recommendation with its scores and items, once per combination', async () => {
    const { outfits, rec } = await setup();
    const id = await outfits.saveOutfit('u1', {
      id: 'o1',
      recommendation: rec,
      occasion: 'work',
      season: null,
      pieceIds: ['p1', 'p2', 'p3'],
    });
    expect(id).toBe('o1');
    const again = await outfits.saveOutfit('u1', {
      id: 'o2',
      recommendation: rec,
      occasion: null,
      season: null,
      pieceIds: ['p4', 'p5', 'p6'],
    });
    expect(again).toBe('o1');
    const [saved] = await outfits.listOutfits('u1');
    expect(saved.overallScore).toBe(rec.scores.overall);
    expect(saved.items.map((i: { role: string }) => i.role)).toEqual(['top', 'bottom', 'shoes']);
    await outfits.setFavorite('u1', 'o1', true);
    expect((await outfits.getOutfit('u1', 'o1')).isFavorite).toBe(true);
  });

  it('refuses outfits with items the user does not own', async () => {
    const { outfits, rec } = await setup();
    await expect(
      outfits.saveOutfit('u2', {
        id: 'o1',
        recommendation: rec,
        occasion: null,
        season: null,
        pieceIds: ['a', 'b', 'c'],
      }),
    ).rejects.toThrow(/your closet/);
  });

  it('removes saved outfits when one of their items is deleted', async () => {
    const { db, wardrobe, outfits, rec } = await setup();
    await outfits.saveOutfit('u1', {
      id: 'o1',
      recommendation: rec,
      occasion: null,
      season: null,
      pieceIds: ['p1', 'p2', 'p3'],
    });
    await wardrobe.deleteItems('u1', ['bottom']);
    expect(await outfits.listOutfits('u1')).toEqual([]);
    const dangling = await db.getFirstAsync(
      'SELECT COUNT(*) AS n FROM outfit_items oi LEFT JOIN clothing_items c ON c.id = oi.clothing_item_id WHERE c.id IS NULL',
    );
    expect(dangling).toEqual({ n: 0 });
  });

  it('records feedback in the shape the engine learns from', async () => {
    const { outfits, rec } = await setup();
    const itemIds = rec.pieces.map((p: { item: { id: string } }) => p.item.id);
    await outfits.addFeedback('u1', { id: 'f1', signature: rec.signature, itemIds, type: 'like' });
    await outfits.addFeedback('u1', {
      id: 'f2',
      signature: rec.signature,
      itemIds,
      type: 'dislike',
      context: { occasion: 'work' },
    });
    expect(await outfits.listFeedback('u1')).toEqual([
      { signature: rec.signature, itemIds, type: 'like' },
      { signature: rec.signature, itemIds, type: 'dislike' },
    ]);
    expect(await outfits.listFeedback('u2')).toEqual([]);
  });
});
