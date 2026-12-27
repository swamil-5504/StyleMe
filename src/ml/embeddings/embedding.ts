import { base64ToBytes } from '@/utils/base64';

/**
 * An image embedding of one garment from the processing server's tagger (Marqo-FashionSigLIP by default), stored
 * per item. Vectors are L2-normalised, so their dot product is the cosine similarity. Vectors from different models
 * live in different spaces and must never be compared: always check `model` first.
 */
export type GarmentEmbedding = { model: string; dims: number; vector: Float32Array };

/** The wire / storage form: float16 little-endian, base64. */
export type EncodedEmbedding = { model: string; dims: number; f16: string };

function halfToFloat(h: number): number {
  const sign = h & 0x8000 ? -1 : 1;
  const exponent = (h >> 10) & 0x1f;
  const fraction = h & 0x03ff;
  if (exponent === 0) return sign * 2 ** -14 * (fraction / 1024);
  if (exponent === 0x1f) return fraction ? NaN : sign * Infinity;
  return sign * 2 ** (exponent - 15) * (1 + fraction / 1024);
}

/** Decodes a float16 embedding; returns null when it is malformed (wrong length, not finite, zero). */
export function decodeEmbedding(e: EncodedEmbedding | null | undefined): GarmentEmbedding | null {
  if (!e || !e.model || !Number.isInteger(e.dims) || e.dims <= 0) return null;
  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(e.f16);
  } catch {
    return null;
  }
  if (bytes.length !== e.dims * 2) return null;
  const vector = new Float32Array(e.dims);
  let norm = 0;
  for (let i = 0; i < e.dims; i++) {
    const v = halfToFloat(bytes[2 * i] | (bytes[2 * i + 1] << 8));
    if (!Number.isFinite(v)) return null;
    vector[i] = v;
    norm += v * v;
  }
  if (norm < 1e-6) return null;
  norm = Math.sqrt(norm);
  for (let i = 0; i < e.dims; i++) vector[i] /= norm; // re-normalise after float16 rounding
  return { model: e.model, dims: e.dims, vector };
}

/** Cosine similarity of two embeddings from the same model, or null when they cannot be compared. */
export function similarity(a: GarmentEmbedding, b: GarmentEmbedding): number | null {
  if (a.model !== b.model || a.dims !== b.dims) return null;
  let dot = 0;
  for (let i = 0; i < a.dims; i++) dot += a.vector[i] * b.vector[i];
  return dot;
}
