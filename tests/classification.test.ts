import { formalityFor, ruleClassifier, seasonsFor } from '@/ml/classification/ruleClassifier';
import { normaliseServerUrl, parsePairingCode } from '@/services/processing/types';

jest.mock('@/services/images/imageStore', () => ({}));
jest.mock('@/services/processing/client', () => ({}));

// eslint-disable-next-line import/first
import { candidateFromGarment } from '@/features/wardrobe/photoAnalysis';

const colors = { primary: 'navy', secondary: ['white'], shares: [], multicolour: false, confidence: 0.9 };

describe('ruleClassifier', () => {
  it('maps confident tags straight into attributes', () => {
    const c = ruleClassifier.classify({
      tags: {
        category: [{ id: 'tshirt', p: 0.97 }],
        pattern: [{ id: 'solid', p: 0.9 }],
        material: [{ id: 'cotton', p: 0.8 }],
        sleeve: [{ id: 'short', p: 0.95 }],
        fit: [{ id: 'regular', p: 0.4 }],
        style: [
          { id: 'casual', p: 0.5 },
          { id: 'minimalist', p: 0.3 },
          { id: 'formal', p: 0.05 },
        ],
      },
      colors,
    });
    expect(c).toMatchObject({
      category: 'tshirt',
      primaryColor: 'navy',
      secondaryColors: ['white'],
      pattern: 'solid',
      material: 'cotton',
      sleeveLength: 'short',
      fit: null, // too uncertain to suggest
      styleTags: ['casual', 'minimalist'],
      seasons: ['spring', 'summer'],
    });
    expect(c.check).toEqual([]);
    expect(c.formality).toBe(1);
  });

  it('flags weak answers for the user to check', () => {
    const c = ruleClassifier.classify({
      tags: { category: [{ id: 'shirt', p: 0.41 }], pattern: [{ id: 'striped', p: 0.5 }] },
      colors: { ...colors, confidence: 0.3 },
    });
    expect(c.check).toEqual(expect.arrayContaining(['category', 'pattern', 'primaryColor']));
  });

  it('never invents a category without tagger evidence', () => {
    const c = ruleClassifier.classify({ colors });
    expect(c.category).toBeNull();
    expect(c.check).toContain('category');
    expect(c.primaryColor).toBe('navy');
  });

  it('drops sleeve length for groups without sleeves', () => {
    const c = ruleClassifier.classify({
      tags: { category: [{ id: 'jeans', p: 0.99 }], sleeve: [{ id: 'long', p: 0.9 }] },
    });
    expect(c.sleeveLength).toBeNull();
  });

  it('derives formality and seasons from category, style and material', () => {
    expect(formalityFor('formal-shoes', [], 'leather')).toBe(5);
    expect(formalityFor('hoodie', ['streetwear'], null)).toBe(1);
    expect(formalityFor(null, [], null)).toBeNull();
    expect(seasonsFor('coat', null, null)).toEqual(['autumn', 'winter']);
    expect(seasonsFor('jeans', null, null)).toEqual([]);
  });
});

describe('candidateFromGarment', () => {
  it('builds a processed candidate with notes and colours from the cut-out sample', () => {
    const rgba = new Uint8Array(16 * 16 * 4);
    for (let i = 0; i < 16 * 16; i++) rgba.set([31, 42, 68, 255], i * 4);
    let b64 = '';
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    for (let i = 0; i < rgba.length; i += 3) {
      const n = (rgba[i] << 16) | ((rgba[i + 1] ?? 0) << 8) | (rgba[i + 2] ?? 0);
      b64 +=
        chars[(n >> 18) & 63] +
        chars[(n >> 12) & 63] +
        (i + 1 < rgba.length ? chars[(n >> 6) & 63] : '=') +
        (i + 2 < rgba.length ? chars[n & 63] : '=');
    }
    const c = candidateFromGarment(
      {
        kind: 'bottom',
        master: { png: 'P', width: 10, height: 20 },
        preview: { jpeg: 'J', width: 1024, height: 1280 },
        thumbnail: { jpeg: 'T', width: 512, height: 640 },
        sample: { width: 16, height: 16, rgba: b64 },
        tags: { category: [{ id: 'jeans', p: 0.99 }] },
        steps: { coverage: 0.1, partial: true, enhanced: true, low_resolution: false },
      },
      1,
    );
    expect(c.key).toBe('bottom-1');
    expect(c.previewUri).toBe('data:image/jpeg;base64,J');
    expect(c.processed).toMatchObject({ masterPng: 'P', width: 1024, height: 1280 });
    expect(c.classification.category).toBe('jeans');
    expect(c.classification.primaryColor).toBe('navy');
    expect(c.notes[0]).toMatch(/partly/);
  });
});

describe('pairing', () => {
  it('normalises server addresses', () => {
    expect(normaliseServerUrl('192.168.1.20')).toBe('http://192.168.1.20:8765');
    expect(normaliseServerUrl('192.168.1.20:9000/')).toBe('http://192.168.1.20:9000');
    expect(normaliseServerUrl('https://pc.local')).toBe('https://pc.local');
    expect(normaliseServerUrl('not a url!')).toBeNull();
    expect(normaliseServerUrl('')).toBeNull();
  });

  it('accepts only StyleMe pairing QR codes', () => {
    const token = 'abcdefghijklmnopqrstuvwx';
    expect(parsePairingCode(JSON.stringify({ styleme: 1, url: 'http://10.0.0.2:8765', token }))).toEqual({
      url: 'http://10.0.0.2:8765',
      token,
    });
    expect(parsePairingCode('https://example.com')).toBeNull();
    expect(parsePairingCode(JSON.stringify({ styleme: 1, url: 'http://10.0.0.2', token: 'short' }))).toBeNull();
  });
});
