import { deltaE2000, hexToRgb, rgbToLab } from '@/ml/color/colorMath';
import { extractColors, type PixelSample } from '@/ml/color/extractColors';
import { base64ToBytes } from '@/utils/base64';

/** Builds a sample from a function giving each pixel's RGB (or null for transparent). */
function sample(
  w: number,
  h: number,
  px: (x: number, y: number) => [number, number, number] | null,
  hasAlpha = true,
): PixelSample {
  const data = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = px(x, y);
      const i = (y * w + x) * 4;
      if (c) {
        data.set(c, i);
        data[i + 3] = 255;
      }
    }
  return { width: w, height: h, data, hasAlpha };
}

const shade = (hex: string, k: number) => hexToRgb(hex).map((v) => Math.round(v * k)) as [number, number, number];

describe('colour maths', () => {
  it('matches CIEDE2000 reference values (Sharma et al. test data)', () => {
    expect(deltaE2000([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 3);
    expect(deltaE2000([50, -1, 2], [50, 0, 0])).toBeCloseTo(2.3669, 3);
    expect(deltaE2000([2.0776, 0.0795, -1.135], [0.9033, -0.0636, -0.5514])).toBeCloseTo(0.9082, 3);
  });
  it('converts white to L=100', () => {
    expect(rgbToLab([255, 255, 255])[0]).toBeCloseTo(100, 1);
  });
});

describe('extractColors', () => {
  it('names a navy garment navy even with shadow folds', () => {
    const r = extractColors(
      sample(40, 50, (x, y) => (y % 10 < 3 ? shade('#232F4F', 0.6) : (hexToRgb('#232F4F') as never))),
    );
    expect(r.primary).toBe('navy');
    expect(r.secondary).not.toContain('black');
  });

  it('names a white shirt white despite grey shading', () => {
    const r = extractColors(sample(40, 50, (x) => (x < 12 ? shade('#F4F4F2', 0.82) : (hexToRgb('#F4F4F2') as never))));
    expect(r.primary).toBe('white');
  });

  it('names washed denim blue', () => {
    expect(extractColors(sample(30, 60, () => hexToRgb('#5C7FA8') as never)).primary).toBe('blue');
  });

  it('reports two colours for a black-and-white stripe', () => {
    const r = extractColors(sample(40, 40, (_x, y) => (y % 8 < 4 ? [20, 20, 20] : [245, 245, 245])));
    expect(new Set([r.primary, ...r.secondary])).toEqual(new Set(['black', 'white']));
  });

  it('ignores transparent background pixels', () => {
    const r = extractColors(sample(40, 40, (x) => (x < 20 ? (hexToRgb('#C0392B') as never) : null)));
    expect(r.primary).toBe('red');
    expect(r.confidence).toBeGreaterThan(0.8);
  });

  it('without a cut-out, ignores the background around the garment', () => {
    const r = extractColors(
      sample(
        60,
        60,
        (x, y) => (x > 15 && x < 45 && y > 12 && y < 48 ? (hexToRgb('#3E7B4F') as never) : [214, 201, 178]),
        false,
      ),
    );
    expect(r.primary).toBe('green');
  });

  it('flags many-coloured garments as multicolour', () => {
    const palette = ['#C0392B', '#3F6FB5', '#E6C24A', '#3E7B4F'];
    const r = extractColors(sample(40, 40, (x) => hexToRgb(palette[Math.floor(x / 10)]) as never));
    expect(r.primary).toBe('multicolour');
    expect(r.multicolour).toBe(true);
  });

  it('is deterministic', () => {
    const s = sample(32, 32, (x, y) => [(x * 7) % 255, (y * 5) % 255, 120]);
    expect(extractColors(s)).toEqual(extractColors(s));
  });

  it('returns nothing for an empty cut-out', () => {
    expect(extractColors(sample(10, 10, () => null)).primary).toBeNull();
  });
});

describe('base64ToBytes', () => {
  it('decodes with and without padding', () => {
    expect([...base64ToBytes('AQID')]).toEqual([1, 2, 3]);
    expect([...base64ToBytes('AQIDBA==')]).toEqual([1, 2, 3, 4]);
    expect([...base64ToBytes('AQIDBAU')]).toEqual([1, 2, 3, 4, 5]);
  });
});
