import { deltaE2000, labToRgb, rgbToHex, rgbToLab, type Lab } from '@/ml/color/colorMath';
import { PALETTE_ANCHORS } from '@/ml/color/palette';

/** Small RGBA image of the garment. With `hasAlpha`, transparent pixels are background and are ignored. */
export type PixelSample = { width: number; height: number; data: Uint8Array; hasAlpha: boolean };

export type ColorShare = { id: string; share: number; hex: string; distance: number };

export type ColorAnalysis = {
  primary: string | null;
  secondary: string[];
  shares: ColorShare[];
  multicolour: boolean;
  /** 0–1: how dominant and how unambiguous the primary colour is. */
  confidence: number;
};

const EMPTY: ColorAnalysis = { primary: null, secondary: [], shares: [], multicolour: false, confidence: 0 };

function garmentPixels(sample: PixelSample): Lab[] {
  const { width, height, data, hasAlpha } = sample;
  const labs: Lab[] = [];
  if (hasAlpha) {
    for (let i = 0; i < width * height; i++) {
      if (data[i * 4 + 3] >= 200) labs.push(rgbToLab([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]));
    }
    return labs;
  }
  // No cut-out: estimate the background from the photo's border and keep central pixels that differ from it.
  const ring = Math.max(1, Math.round(Math.min(width, height) * 0.08));
  const border: Lab[] = [];
  const centre: { lab: Lab }[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const lab = rgbToLab([data[i], data[i + 1], data[i + 2]]);
      if (x < ring || y < ring || x >= width - ring || y >= height - ring) border.push(lab);
      else if (x > width * 0.2 && x < width * 0.8 && y > height * 0.2 && y < height * 0.8) centre.push({ lab });
    }
  }
  const median = (k: 0 | 1 | 2) => border.map((b) => b[k]).sort((a, b) => a - b)[Math.floor(border.length / 2)] ?? 0;
  const bg: Lab = [median(0), median(1), median(2)];
  const fg = centre.filter((p) => deltaE2000(p.lab, bg) > 12).map((p) => p.lab);
  return fg.length >= centre.length * 0.15 ? fg : centre.map((p) => p.lab);
}

/** Deterministic k-means in CIELAB (initial centres at lightness quantiles, so results never vary run to run). */
function kmeans(points: Lab[], k: number, iterations = 12): { centre: Lab; count: number }[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  let centres: Lab[] = Array.from({ length: k }, (_, i) => sorted[Math.floor(((i + 0.5) / k) * sorted.length)]);
  let assignment = new Array<number>(points.length).fill(0);
  for (let it = 0; it < iterations; it++) {
    assignment = points.map((p) => {
      let best = 0;
      let bestD = Infinity;
      centres.forEach((c, j) => {
        const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2;
        if (d < bestD) {
          bestD = d;
          best = j;
        }
      });
      return best;
    });
    centres = centres.map((c, j) => {
      let n = 0;
      let l = 0;
      let a = 0;
      let b = 0;
      points.forEach((p, i) => {
        if (assignment[i] === j) {
          n++;
          l += p[0];
          a += p[1];
          b += p[2];
        }
      });
      return n ? ([l / n, a / n, b / n] as Lab) : c;
    });
  }
  return centres
    .map((centre, j) => ({ centre, count: assignment.filter((a) => a === j).length }))
    .filter((c) => c.count > 0);
}

function nearestName(lab: Lab): { id: string; distance: number } {
  let best = { id: 'grey', distance: Infinity };
  for (const anchor of PALETTE_ANCHORS) {
    const d = deltaE2000(lab, anchor.lab);
    if (d < best.distance) best = { id: anchor.id, distance: d };
  }
  return best;
}

/** Names the garment's colours using clustering in CIELAB rather than an average (which would mix in shadows). */
export function extractColors(sample: PixelSample): ColorAnalysis {
  let pixels = garmentPixels(sample);
  if (pixels.length < 20) return EMPTY;
  if (pixels.length > 4096) {
    const step = pixels.length / 4096;
    pixels = Array.from({ length: 4096 }, (_, i) => pixels[Math.floor(i * step)]);
  }
  const clusters = kmeans(pixels, Math.min(5, pixels.length)).sort((a, b) => b.count - a.count);
  const total = clusters.reduce((s, c) => s + c.count, 0);

  // Fold shading into the colour it belongs to: a darker or lighter cluster with the same chroma direction as a
  // bigger one is the same fabric in shadow or highlight (navy in shade is not black; white in shade is not grey).
  const named = clusters.map((c) => ({ ...c, ...nearestName(c.centre) }));
  for (let i = 1; i < named.length; i++) {
    for (let j = 0; j < i; j++) {
      const big = named[j];
      const small = named[i];
      const dab = Math.hypot(big.centre[1] - small.centre[1], big.centre[2] - small.centre[2]);
      const dl = Math.abs(big.centre[0] - small.centre[0]);
      if (small.id !== big.id && dab < 7 && dl < 28 && big.count >= small.count) {
        small.id = big.id;
        small.distance = big.distance;
        break;
      }
    }
  }

  const byId = new Map<string, { count: number; l: number; a: number; b: number; distance: number }>();
  for (const c of named) {
    const prev = byId.get(c.id) ?? { count: 0, l: 0, a: 0, b: 0, distance: 0 };
    byId.set(c.id, {
      count: prev.count + c.count,
      l: prev.l + c.centre[0] * c.count,
      a: prev.a + c.centre[1] * c.count,
      b: prev.b + c.centre[2] * c.count,
      distance: prev.distance + c.distance * c.count,
    });
  }
  const shares: ColorShare[] = [...byId.entries()]
    .map(([id, v]) => ({
      id,
      share: v.count / total,
      hex: rgbToHex(labToRgb([v.l / v.count, v.a / v.count, v.b / v.count])),
      distance: v.distance / v.count,
    }))
    .sort((a, b) => b.share - a.share || a.id.localeCompare(b.id));

  const significant = shares.filter((s) => s.share >= 0.15);
  const multicolour = significant.length >= 3;
  const top = shares[0];
  const secondary = shares
    .slice(1)
    .filter((s) => s.share >= 0.12)
    .slice(0, multicolour ? 3 : 2)
    .map((s) => s.id);
  const confidence = Math.min(1, top.share / 0.6) * (1 - Math.min(top.distance, 30) / 45);
  return {
    primary: multicolour ? 'multicolour' : top.id,
    secondary: multicolour ? [top.id, ...secondary].slice(0, 3) : secondary,
    shares,
    multicolour,
    confidence: Math.round(confidence * 100) / 100,
  };
}
