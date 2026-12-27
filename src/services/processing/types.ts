import type { GarmentTags } from '@/ml/classification/types';
import type { EncodedEmbedding } from '@/ml/embeddings/embedding';

export type ProcessingQuality = 'fast' | 'quality';
export type ProcessingMode = 'single' | 'outfit';
/** How hard the clean-up irons out creases, lint and frizzy edges on single garments. */
export type ProcessingFinish = 'standard' | 'strong';

export type ProcessingConfig = {
  url: string;
  token: string;
  quality: ProcessingQuality;
  enhance: boolean;
  finish: ProcessingFinish;
  straighten: boolean;
};

/** Parser group a garment was cut from ("item" when the photo showed one garment without a person). */
export type GarmentKind = 'item' | 'top' | 'bottom' | 'dress' | 'shoes' | 'hat' | 'bag' | 'scarf';

export type ProcessedGarment = {
  kind: GarmentKind;
  master: { png: string; width: number; height: number };
  preview: { jpeg: string; width: number; height: number };
  thumbnail: { jpeg: string; width: number; height: number };
  sample: { width: number; height: number; rgba: string };
  tags: GarmentTags;
  steps: {
    coverage: number;
    partial: boolean;
    enhanced: boolean;
    finish?: ProcessingFinish | 'off';
    view?: 'product' | 'on_model';
    low_resolution?: boolean;
    straighten?: { applied: boolean; angle: number; symmetry: number };
    /** Per-channel gains that removed the room light's colour cast from `sample` (null: no clear cast). */
    white_balance?: [number, number, number] | null;
  };
  /** Image embedding of the garment alone. Absent from older servers: everything then works as before. */
  embedding?: EncodedEmbedding;
};

export type ProcessResponse = {
  mode: 'single' | 'worn' | 'flatlay';
  garments: ProcessedGarment[];
  timings: Record<string, number>;
};

export type ServerHealth = { ok: boolean; version: string; ready: boolean; error: string | null };

export type ProcessingErrorCode =
  'not_configured' | 'unreachable' | 'unauthorised' | 'timeout' | 'invalid_image' | 'failed';

export class ProcessingError extends Error {
  constructor(
    readonly code: ProcessingErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ProcessingError';
  }
}

/** Accepts "192.168.1.20", "192.168.1.20:8765" or a full http(s) URL; returns a normalised base URL or null. */
export function normaliseServerUrl(input: string): string | null {
  const trimmed = input.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  const match = /^(https?):\/\/([A-Za-z0-9.-]+|\[[0-9a-fA-F:]+\])(:\d{1,5})?$/.exec(withScheme);
  if (!match) return null;
  const port = match[3] ?? (match[1].toLowerCase() === 'http' ? ':8765' : '');
  return `${match[1].toLowerCase()}://${match[2]}${port}`;
}

/** Parses the QR code the server prints: {"styleme":1,"url":"http://…","token":"…"}. */
export function parsePairingCode(data: string): { url: string; token: string } | null {
  try {
    const v = JSON.parse(data) as { styleme?: unknown; url?: unknown; token?: unknown };
    if (v.styleme !== 1 || typeof v.url !== 'string' || typeof v.token !== 'string') return null;
    const url = normaliseServerUrl(v.url);
    return url && v.token.length >= 16 ? { url, token: v.token } : null;
  } catch {
    return null;
  }
}

/** One garment the server detected in a trend photo. */
export type TrendPieceData = {
  kind: Exclude<GarmentKind, 'item'>;
  /** Left, top, width, height as fractions of the photo. */
  box: [number, number, number, number];
  tags: GarmentTags;
  sample: { width: number; height: number; rgba: string };
};

/** An outfit photo from a fashion magazine's feed. Only its address is passed on; the photo stays at the source. */
export type TrendLookData = {
  id: string;
  title: string;
  gender: 'women' | 'men';
  image: { url: string; width: number; height: number; alt: string };
  article: { title: string; summary: string; url: string; source: string; published: string };
  pieces: TrendPieceData[];
  /** Products the article lists with the photo, with the magazine's own shop links. */
  products: { title: string; brand: string; url: string; image: string | null }[];
};

export type TrendsResponse = {
  looks: TrendLookData[];
  updated_at: string | null;
  refreshing: boolean;
  error: string | null;
};
