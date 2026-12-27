import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { create } from 'zustand';

import type { SavedExtra, SavedOutfit, SaveOutfitInput } from '@/database/repositories/outfitRepository';
import {
  useDiscoverFilters,
  wardrobeFilters,
  type DiscoverFilters,
  type Gender,
  type StylistTab,
} from '@/features/discover/filters';
import {
  generateLooks,
  IDEA_CATEGORIES,
  toLook,
  type GenerateResult,
  type Look,
  type PieceSource,
  type Pool,
} from '@/features/discover/generate';
import { classifyProduct, type ClassifiedProduct } from '@/features/discover/products';
import { sampleCatalog } from '@/features/discover/sampleCatalog';
import { useProfile } from '@/features/profile/useProfile';
import { genderFrom, searchQuery } from '@/features/shopping/query';
import { useOutfitFeedback, useRecommendationContext } from '@/features/stylist/useStylist';
import { useWardrobeItems } from '@/features/wardrobe/useWardrobe';
import { DeterministicEngine } from '@/ml/recommendations/engine';
import { roleOf, signatureOf, sortPieces } from '@/ml/recommendations/roles';
import type { OutfitPiece, RecommendationContext, StylistItem } from '@/ml/recommendations/types';
import { shopSearch, shopStatus, type ShopProduct } from '@/services/processing/client';
import { useProcessingConfig } from '@/services/processing/settingsStore';

/** Where online pieces come from right now. */
export type WebState =
  | { kind: 'off' }
  | { kind: 'sample'; why: 'not-paired' | 'no-provider' | 'pc-offline' | 'search-failed'; message?: string }
  | { kind: 'loading' }
  | { kind: 'live'; providers: string[] };

/** Is a shop provider (product feeds / eBay / Tradedoubler) configured on the paired PC? */
export function useShopStatus() {
  const config = useProcessingConfig();
  const status = useQuery({
    queryKey: ['shop-status', config?.url, config?.token],
    enabled: !!config,
    retry: false,
    staleTime: 60_000,
    queryFn: () => shopStatus(config!),
  });
  const providers = status.data?.providers.filter((p) => p.configured).map((p) => p.name) ?? [];
  return { config, status, providers };
}

type Search = { query: string; category: string; color: string | null };

/** The searches for the chosen pieces: one per category of each selected group (and colour, when 1–2 are chosen). */
export function searchesFor(filters: DiscoverFilters, gender: Gender | null): Search[] {
  const colors: (string | null)[] = filters.colors.length && filters.colors.length <= 2 ? filters.colors : [null];
  const out: Search[] = [];
  for (const group of filters.groups) {
    for (const category of IDEA_CATEGORIES[group] ?? []) {
      for (const color of colors) out.push({ query: searchQuery({ category, color, gender }), category, color });
    }
  }
  return out;
}

/** The filter's clothing preference, else the profile's (only when it names exactly one of men / women). */
export function useGender(filters: DiscoverFilters | null): Gender | null {
  const { data: profile } = useProfile();
  return filters?.gender ?? genderFrom(profile?.preferences.clothingPreferences ?? []);
}

function useWebProducts(filters: DiscoverFilters | null): { products: ClassifiedProduct[] | null; state: WebState } {
  const { config, status, providers } = useShopStatus();
  const gender = useGender(filters);
  const wanted = !!filters?.useWeb;
  const live = wanted && !!config && providers.length > 0;
  const searches = useMemo(() => (live && filters ? searchesFor(filters, gender) : []), [live, filters, gender]);
  const results = useQueries({
    queries: searches.map((s) => ({
      queryKey: ['shop-search', config?.url, s.query, filters?.budget ?? null],
      staleTime: 30 * 60_000,
      retry: 1,
      queryFn: () => shopSearch(config!, { query: s.query, maxPrice: filters?.budget ?? null, limit: 20 }),
    })),
  });
  const data = results.map((r) => r.data);
  const dataKey = results.map((r) => r.dataUpdatedAt).join(',');
  const products = useMemo(() => {
    if (!live) return null;
    const out: ClassifiedProduct[] = [];
    data.forEach((d, i) => {
      for (const p of d?.products ?? []) {
        const c = classifyProduct(p, { category: searches[i].category, color: searches[i].color });
        if (c) out.push(c);
      }
    });
    return out;
    // `data` is a new array every render; `dataKey` changes exactly when one of the results does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, searches, dataKey]);
  const samples = useMemo(() => sampleCatalog(gender), [gender]);

  if (!wanted) return { products: null, state: { kind: 'off' } };
  const sample = (why: Extract<WebState, { kind: 'sample' }>['why'], message?: string) => ({
    products: samples,
    state: { kind: 'sample' as const, why, message },
  });
  if (!config) return sample('not-paired');
  if (status.isLoading) return { products: null, state: { kind: 'loading' } };
  if (status.isError) return sample('pc-offline');
  if (!providers.length) return sample('no-provider');
  if (results.some((r) => r.isLoading)) return { products: null, state: { kind: 'loading' } };
  if (results.length && results.every((r) => r.isError)) {
    return sample('search-failed', (results[0].error as Error | null)?.message);
  }
  return { products, state: { kind: 'live', providers } };
}

/** The current generation, kept so the look detail screen can show and edit a look. */
type LookStore = {
  looks: Record<string, Look>;
  pool: Pool | null;
  filters: DiscoverFilters | null;
  context: RecommendationContext | null;
  publish: (r: GenerateResult, filters: DiscoverFilters, context: RecommendationContext) => void;
  put: (look: Look) => void;
};

export const useLookStore = create<LookStore>((set) => ({
  looks: {},
  pool: null,
  filters: null,
  context: null,
  publish: (r, filters, context) =>
    set((s) => ({
      looks: { ...s.looks, ...Object.fromEntries(r.looks.map((l) => [l.id, l])) },
      pool: r.pool,
      filters,
      context,
    })),
  put: (look) => set((s) => ({ looks: { ...s.looks, [look.id]: look } })),
}));

export function useEngines() {
  const { data: feedback } = useOutfitFeedback();
  return useMemo(
    () => ({
      engine: new DeterministicEngine({ feedback: feedback ?? [] }),
      quick: new DeterministicEngine({ feedback: feedback ?? [], beamWidth: 12 }),
    }),
    [feedback],
  );
}

/**
 * Looks for one stylist tab. "wardrobe": only owned clothes, filters apply at once. "explore": the filters applied
 * with "Generate outfits" (null before the first time), real products or the labelled sample catalogue.
 */
export function useDiscover(mode: StylistTab, limit = 8) {
  const wardrobe = useDiscoverFilters((s) => s.wardrobe);
  const applied = useDiscoverFilters((s) => s.applied);
  const shown = useDiscoverFilters((s) => (mode === 'wardrobe' ? s.wardrobeShown : s.shown));
  const filters = useMemo(() => (mode === 'wardrobe' ? wardrobeFilters(wardrobe) : applied), [mode, wardrobe, applied]);
  const baseContext = useRecommendationContext();
  const closet = useWardrobeItems();
  const { engine, quick } = useEngines();
  const web = useWebProducts(filters);
  const waiting = closet.isLoading || web.state.kind === 'loading';
  const result = useMemo(
    () =>
      waiting || !filters
        ? null
        : generateLooks({
            closet: closet.data ?? [],
            products: web.products,
            filters,
            context: baseContext,
            skip: shown,
            limit,
            engine,
            quickEngine: quick,
          }),
    [waiting, closet.data, web.products, filters, baseContext, shown, limit, engine, quick],
  );
  return { result, filters, web: web.state, closet: closet.data ?? [], context: baseContext, loading: waiting };
}

/** Rebuilds a saved outfit (owned items + saved product snapshots / ideas) as a look. Null if an item is gone. */
export function lookFromSaved(
  saved: SavedOutfit,
  closet: readonly StylistItem[],
  engine: DeterministicEngine,
): Look | null {
  const byId = new Map(closet.map((i) => [i.id, i]));
  const sources = new Map<string, PieceSource>();
  const pieces: OutfitPiece[] = [];
  for (const i of saved.items) {
    const item = byId.get(i.clothingItemId);
    if (!item) return null;
    pieces.push({ role: i.role, item });
    sources.set(item.id, { kind: 'owned' });
  }
  for (const e of saved.extras) {
    pieces.push({ role: e.role, item: extraItem(e) });
    sources.set(e.pieceId, extraSource(e));
  }
  const rec = engine.describe(sortPieces(pieces), { occasion: saved.occasion, season: saved.season });
  const look = toLook({ ...rec, title: saved.name }, { items: pieces.map((p) => p.item), sources }, null);
  if (!look) return null;
  return {
    ...look,
    id: saved.signature,
    pieces: look.pieces.map((p) =>
      p.source.kind === 'idea'
        ? { ...p, maxPrice: saved.extras.find((e) => e.pieceId === p.item.id)?.maxPrice ?? null }
        : p,
    ),
  };
}

function extraItem(e: SavedExtra): StylistItem {
  return {
    id: e.pieceId,
    name: e.title,
    category: e.category,
    primaryColor: e.color,
    secondaryColors: [],
    pattern: 'solid',
    material: null,
    fit: null,
    sleeveLength: null,
    seasons: [],
    styleTags: [],
    formality: null,
    isFavorite: false,
    thumbnailPath: e.imageUrl,
  } as StylistItem;
}

function extraSource(e: SavedExtra): PieceSource {
  if (e.kind === 'idea') return { kind: 'idea', category: e.category, color: e.color };
  const product: ShopProduct = {
    id: e.pieceId.replace(/^shop:/, ''),
    title: e.title,
    price: e.price ?? 0,
    currency: 'EUR',
    shipping: e.shipping,
    total: e.shipping === null || e.price === null ? null : Math.round((e.price + e.shipping) * 100) / 100,
    image: e.imageUrl,
    url: e.productUrl ?? '',
    seller: null,
    condition: null,
    source: e.store ?? 'Shop',
    fetched_at: e.fetchedAt ?? '',
  };
  return { kind: 'product', product };
}

/** The rows that describe a look's non-closet pieces when it is saved. */
type Extra = NonNullable<SaveOutfitInput['extras']>[number];

export function extrasOf(look: Look): Extra[] {
  return look.pieces.flatMap((p): Extra[] => {
    if (p.source.kind === 'owned') return [];
    if (p.source.kind === 'idea') {
      return [
        {
          pieceId: p.item.id,
          kind: 'idea' as const,
          title: p.item.name,
          category: p.source.category,
          color: p.source.color,
          price: null,
          shipping: null,
          currency: null,
          imageUrl: null,
          productUrl: null,
          store: null,
          fetchedAt: null,
          maxPrice: p.maxPrice ?? null,
        },
      ];
    }
    const pr = p.source.product;
    return [
      {
        pieceId: p.item.id,
        kind: 'product' as const,
        title: pr.title,
        category: p.item.category,
        color: p.item.primaryColor,
        price: pr.price,
        shipping: pr.shipping,
        currency: pr.currency,
        imageUrl: pr.image,
        productUrl: pr.url,
        store: pr.source,
        fetchedAt: pr.fetched_at,
        maxPrice: null,
      },
    ];
  });
}

export { roleOf, signatureOf };
