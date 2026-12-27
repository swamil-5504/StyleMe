import {
  ProcessingError,
  type ProcessResponse,
  type ProcessingConfig,
  type ProcessingMode,
  type ServerHealth,
  type TrendsResponse,
} from '@/services/processing/types';

async function request<T>(
  config: Pick<ProcessingConfig, 'url' | 'token'>,
  path: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${config.url}${path}`, {
      ...init,
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json', 'X-StyleMe-Token': config.token, ...(init.headers ?? {}) },
    });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new ProcessingError(
        path === '/v1/health' ? 'unreachable' : 'timeout',
        path === '/v1/health'
          ? 'No answer from your PC.'
          : path.startsWith('/v1/shop')
            ? 'The shop search took too long. Try again.'
            : path === '/v1/trends'
              ? 'Your PC took too long to answer.'
              : 'Your PC took too long to process the photo.',
      );
    }
    console.warn('[processing] request failed', error);
    throw new ProcessingError(
      'unreachable',
      "Couldn't reach the StyleMe server on your PC. Check it is running and that the phone is on the same Wi-Fi.",
    );
  } finally {
    clearTimeout(timer);
  }
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // fall through to the status check
  }
  if (response.ok) return body as T;
  const message = (body as { message?: string } | null)?.message;
  const code = (body as { error?: string } | null)?.error;
  if (response.status === 502 && code === 'unreachable') {
    throw new ProcessingError('unreachable', message ?? 'The processing server is not running on the PC.');
  }
  if (response.status === 503 && code === 'not_configured') {
    throw new ProcessingError('not_configured', message ?? 'Not set up on the PC yet.');
  }
  if (response.status === 401)
    throw new ProcessingError('unauthorised', 'The pairing code is wrong. Pair again in Settings.');
  if (response.status === 422) throw new ProcessingError('invalid_image', message ?? 'This photo could not be read.');
  throw new ProcessingError('failed', message ?? `The server returned an error (${response.status}).`);
}

export function checkServer(config: Pick<ProcessingConfig, 'url' | 'token'>, timeoutMs = 8000): Promise<ServerHealth> {
  return request<ServerHealth>(config, '/v1/health', { method: 'GET' }, timeoutMs);
}

/** Trending looks the PC found on the web; `refreshing` means more are on the way. */
export function fetchTrends(config: Pick<ProcessingConfig, 'url' | 'token'>): Promise<TrendsResponse> {
  return request<TrendsResponse>(config, '/v1/trends', { method: 'GET' }, 20_000);
}

/** Sends one JPEG (base64) for background removal, garment extraction and tagging. */
export function processPhoto(
  config: ProcessingConfig,
  jpegBase64: string,
  mode: ProcessingMode,
): Promise<ProcessResponse> {
  return request<ProcessResponse>(
    config,
    '/v1/process',
    {
      method: 'POST',
      body: JSON.stringify({
        image: jpegBase64,
        mode,
        quality: config.quality,
        enhance: config.enhance,
        finish: config.finish,
        straighten: config.straighten,
      }),
    },
    config.quality === 'quality' ? 180_000 : 90_000,
  );
}

/** A real product returned by a shop API through the PC server (never invented by StyleMe). */
export type ShopProduct = {
  id: string;
  title: string;
  price: number;
  currency: 'EUR';
  /** null = the shop did not state shipping. */
  shipping: number | null;
  /** price + shipping, null when shipping is unknown. */
  total: number | null;
  image: string | null;
  url: string;
  seller: string | null;
  condition: string | null;
  source: string;
  fetched_at: string;
  /** The shop's own category names, brand, colour and stock text (optional; providers differ). */
  categories?: string[];
  brand?: string | null;
  color?: string | null;
  availability?: string | null;
};

export type ShopStatus = { providers: { id: string; name: string; configured: boolean }[] };

export function shopStatus(config: Pick<ProcessingConfig, 'url' | 'token'>): Promise<ShopStatus> {
  return request<ShopStatus>(config, '/v1/shop/status', { method: 'GET' }, 8000);
}

export function shopSearch(
  config: Pick<ProcessingConfig, 'url' | 'token'>,
  search: { query: string; maxPrice: number | null; limit?: number; condition?: 'new' | 'used' | null },
): Promise<{ products: ShopProduct[] }> {
  return request<{ products: ShopProduct[] }>(
    config,
    '/v1/shop/search',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'all', limit: 30, ...search }),
    },
    30000,
  );
}
