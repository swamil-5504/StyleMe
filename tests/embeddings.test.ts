import { LATEST_SCHEMA_VERSION, migrateDatabase, type MigratableDatabase } from '@/database/migrations';
import { createProfileRepository } from '@/database/repositories/profileRepository';
import { createWardrobeRepository } from '@/database/repositories/wardrobeRepository';
import { EMPTY_DRAFT, validateDraft } from '@/features/wardrobe/model';
import { candidateFromGarment, similarMessage, type WardrobeKnowledge } from '@/features/wardrobe/photoAnalysis';
import {
  decodeEmbedding,
  similarity,
  type EncodedEmbedding,
  type GarmentEmbedding,
} from '@/ml/embeddings/embedding';
import { personalizeTags, type LabelledExample } from '@/ml/embeddings/personalTagger';
import { SIMILAR_THRESHOLD, findSimilarOwned, type OwnedItem } from '@/ml/embeddings/similarItems';
import type { ProcessedGarment } from '@/services/processing/types';

import { createTestDatabase } from './helpers/nodeSqlite';

const DIMS = 16;

/** Float32 -> float16 bits (round to nearest), enough for test vectors in [-1, 1]. */
function toHalf(v: number): number {
  const f = new Float32Array([v]);
  const u = new Uint32Array(f.buffer)[0];
  const sign = (u >>> 16) & 0x8000;
  const exp = ((u >>> 23) & 0xff) - 127 + 15;
  const mant = u & 0x7fffff;
  if (exp <= 0) return sign;
  return sign | (exp << 10) | Math.round(mant / 0x2000);
}

function encode(values: number[], model = 'fashion-siglip'): EncodedEmbedding {
  const bytes = Buffer.alloc(values.length * 2);
  values.forEach((v, i) => bytes.writeUInt16LE(toHalf(v), i * 2));
  return { model, dims: values.length, f16: bytes.toString('base64') };
}

/** A unit vector mostly along `axis`, tilted towards `towards` by `mix` (0 = pure axis). */
function vec(axis: number, mix = 0, towards = (axis + 1) % DIMS): number[] {
  const v = new Array(DIMS).fill(0);
  v[axis] = 1 - mix;
  v[towards] += mix;
  const n = Math.hypot(...v);
  return v.map((x) => x / n);
}

const emb = (values: number[], model?: string) => decodeEmbedding(encode(values, model)) as GarmentEmbedding;

describe('decodeEmbedding', () => {
  it('decodes float16 base64 into a unit vector that matches the original', () => {
    const original = vec(2, 0.3);
    const e = emb(original);
    expect(e.dims).toBe(DIMS);
    expect(Math.hypot(...e.vector)).toBeCloseTo(1, 5);
    const dot = original.reduce((s, x, i) => s + x * e.vector[i], 0);
    expect(dot).toBeGreaterThan(0.9999);
  });

  it('rejects malformed embeddings instead of guessing', () => {
    expect(decodeEmbedding(null)).toBeNull();
    expect(decodeEmbedding({ ...encode(vec(0)), dims: DIMS + 1 })).toBeNull(); // wrong length
    expect(decodeEmbedding(encode(new Array(DIMS).fill(0)))).toBeNull(); // zero vector
    expect(decodeEmbedding({ ...encode(vec(0)), model: '' })).toBeNull();
  });

  it('never compares vectors from different models', () => {
    expect(similarity(emb(vec(0)), emb(vec(0), 'fashion-clip'))).toBeNull();
    expect(similarity(emb(vec(0)), emb(vec(0)))).toBeCloseTo(1, 4);
  });
});

describe('personalizeTags', () => {
  // Two "kinds" of garment in embedding space: axis 0 = the user's hooded sweatshirts, axis 5 = their tees.
  const hoodies: LabelledExample[] = [0.05, 0.1, 0.15].map((m) => ({
    embedding: emb(vec(0, m)),
    values: { category: 'hoodie', pattern: 'solid' },
  }));
  const tees: LabelledExample[] = [0.05, 0.1, 0.15].map((m) => ({
    embedding: emb(vec(5, m)),
    values: { category: 'tshirt', pattern: 'graphic' },
  }));
  const zeroShot = {
    category: [
      { id: 'sweater', p: 0.55 },
      { id: 'hoodie', p: 0.4 },
      { id: 'tshirt', p: 0.05 },
    ],
  };

  it('moves the answer towards what the user saved similar clothes as', () => {
    const many = Array.from({ length: 10 }, () => [...hoodies, ...tees]).flat(); // a grown wardrobe
    const out = personalizeTags(zeroShot, emb(vec(0, 0.08)), many);
    expect(out?.category?.[0].id).toBe('hoodie');
    expect(out?.pattern?.[0].id).toBe('solid');
  });

  it('trusts a small wardrobe only a little', () => {
    const out = personalizeTags(zeroShot, emb(vec(0, 0.08)), hoodies.slice(0, 1));
    expect(out?.category?.[0].id).toBe('sweater'); // one example cannot overturn a clear zero-shot answer
    expect(out?.category?.find((o) => o.id === 'hoodie')?.p).toBeGreaterThan(0.4); // but it does nudge
  });

  it('returns the tags unchanged without an embedding, examples, or a comparable model', () => {
    expect(personalizeTags(zeroShot, null, hoodies)).toBe(zeroShot);
    expect(personalizeTags(zeroShot, emb(vec(0)), [])).toBe(zeroShot);
    expect(personalizeTags(zeroShot, emb(vec(0), 'fashion-clip'), hoodies)).toEqual(zeroShot);
  });

  it('keeps probabilities valid: at most 3 options, sorted, summing to at most 1', () => {
    const out = personalizeTags(zeroShot, emb(vec(5)), [...hoodies, ...tees]);
    const cat = out?.category ?? [];
    expect(cat.length).toBeLessThanOrEqual(3);
    expect(cat.map((o) => o.p)).toEqual([...cat.map((o) => o.p)].sort((a, b) => b - a));
    expect(cat.reduce((s, o) => s + o.p, 0)).toBeLessThanOrEqual(1.0001);
  });
});

describe('findSimilarOwned', () => {
  const owned: OwnedItem[] = [
    { id: 'a', name: 'Black tee', category: 'tshirt', primaryColor: 'black', embedding: emb(vec(0, 0.02)) },
    // cosine ~0.88 with the query: a different black tee that only loosely resembles it
    { id: 'b', name: 'Black tee (old)', category: 'tshirt', primaryColor: 'black', embedding: emb(vec(0, 0.35)) },
    { id: 'c', name: 'White tee', category: 'tshirt', primaryColor: 'white', embedding: emb(vec(0, 0.01)) },
    { id: 'd', name: 'Black jeans', category: 'jeans', primaryColor: 'black', embedding: emb(vec(0, 0.01)) },
  ];
  const black = { category: 'tshirt', primaryColor: 'black' };

  it('finds owned clothes of the same category and colour that look very alike', () => {
    const hits = findSimilarOwned(emb(vec(0)), black, owned);
    expect(hits.map((h) => h.id)).toEqual(['a']);
    expect(hits[0].similarity).toBeGreaterThanOrEqual(SIMILAR_THRESHOLD);
  });

  it('ignores loosely similar items, other colours and other categories', () => {
    const ids = findSimilarOwned(emb(vec(0)), black, owned).map((h) => h.id);
    expect(ids).not.toContain('b'); // below the threshold
    expect(ids).not.toContain('c'); // white
    expect(ids).not.toContain('d'); // jeans
  });

  it('finds nothing without an embedding or a category', () => {
    expect(findSimilarOwned(null, black, owned)).toEqual([]);
    expect(findSimilarOwned(emb(vec(0)), { category: null, primaryColor: 'black' }, owned)).toEqual([]);
  });

  it('words the notice honestly', () => {
    expect(similarMessage(['Black tee'])).toMatch(/^Looks similar to “Black tee” in your closet\./);
    expect(similarMessage(['A', 'B'])).toMatch(/“A” and “B”/);
    expect(similarMessage(['A', 'B', 'C', 'D'])).toMatch(/“A”, “B” and 2 more/);
  });
});

describe('candidateFromGarment with wardrobe knowledge', () => {
  const sample = Buffer.from(new Uint8Array(4 * 4 * 4).fill(200)).toString('base64');
  const garment = (embedding?: EncodedEmbedding): ProcessedGarment => ({
    kind: 'item',
    master: { png: 'P', width: 10, height: 10 },
    preview: { jpeg: 'J', width: 10, height: 10 },
    thumbnail: { jpeg: 'T', width: 10, height: 10 },
    sample: { width: 4, height: 4, rgba: sample },
    tags: { category: [{ id: 'sweater', p: 0.5 }, { id: 'hoodie', p: 0.45 }] },
    steps: { coverage: 0.4, partial: false, enhanced: true },
    embedding,
  });

  it('applies what the wardrobe taught and keeps the embedding for saving', () => {
    const knowledge: WardrobeKnowledge = {
      examples: Array.from({ length: 60 }, (_, i) => ({
        embedding: emb(vec(0, 0.01 * (i % 5))),
        values: { category: 'hoodie' },
      })),
      owned: [],
    };
    const c = candidateFromGarment(garment(encode(vec(0, 0.02))), 0, knowledge);
    expect(c.classification.category).toBe('hoodie');
    expect(c.embedding?.model).toBe('fashion-siglip');
  });

  it('works exactly as before with an older server that sends no embedding', () => {
    const c = candidateFromGarment(garment(undefined), 0);
    expect(c.classification.category).toBe('sweater');
    expect(c.embedding).toBeNull();
    expect(c.similar).toEqual([]);
  });

  it('drops a malformed embedding instead of storing it', () => {
    const c = candidateFromGarment(garment({ model: 'fashion-siglip', dims: 768, f16: 'AAAA' }), 0);
    expect(c.embedding).toBeNull();
  });
});

describe('item embeddings in the database', () => {
  const draft = (overrides = {}) => {
    const r = validateDraft({ ...EMPTY_DRAFT, category: 'hoodie', primaryColor: 'grey', ...overrides });
    if (!r.ok) throw new Error('invalid draft');
    return r.value;
  };
  const images = (id: string) => ({ originalPath: `w/${id}.jpg`, thumbnailPath: null, width: 1, height: 1 });

  async function setup() {
    const db = createTestDatabase();
    expect(await migrateDatabase(db as unknown as MigratableDatabase)).toBe(LATEST_SCHEMA_VERSION);
    const profiles = createProfileRepository(db);
    await profiles.ensureUser({ id: 'u1', email: null, isGuest: true });
    await profiles.ensureUser({ id: 'u2', email: null, isGuest: true });
    return { db, repo: createWardrobeRepository(db) };
  }

  it('stores, replaces and lists embeddings with the values the user holds now', async () => {
    const { repo } = await setup();
    await repo.createItem('u1', 'c1', draft(), images('c1'), 'j1');
    await repo.setEmbedding('u1', 'c1', encode(vec(0)));
    await repo.setEmbedding('u1', 'c1', encode(vec(3))); // a re-processed photo replaces the vector
    await repo.updateItem('u1', 'c1', draft({ category: 'sweater' })); // the user corrects the category later
    const rows = await repo.listEmbedded('u1');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: 'c1', category: 'sweater', primaryColor: 'grey' });
    expect(decodeEmbedding(rows[0].embedding)?.vector[3]).toBeCloseTo(1, 3);
  });

  it('removes a stale embedding, and deleting the item deletes its embedding', async () => {
    const { db, repo } = await setup();
    await repo.createItem('u1', 'c1', draft(), images('c1'), 'j1');
    await repo.setEmbedding('u1', 'c1', encode(vec(0)));
    await repo.setEmbedding('u1', 'c1', null);
    expect(await repo.listEmbedded('u1')).toEqual([]);
    await repo.setEmbedding('u1', 'c1', encode(vec(0)));
    await repo.deleteItems('u1', ['c1']);
    const left = await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM item_embeddings');
    expect(left?.n).toBe(0);
  });

  it("keeps users apart: no reading or writing another user's item embeddings", async () => {
    const { repo } = await setup();
    await repo.createItem('u1', 'c1', draft(), images('c1'), 'j1');
    await repo.setEmbedding('u1', 'c1', encode(vec(0)));
    await expect(repo.setEmbedding('u2', 'c1', encode(vec(1)))).rejects.toThrow(/not found/);
    expect(await repo.listEmbedded('u2')).toEqual([]);
  });
});
