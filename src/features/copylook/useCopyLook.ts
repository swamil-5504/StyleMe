import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { PieceMatch } from '@/features/copylook/match';
import { shopQuery, trendsFrom, type TrendLook, type TrendPiece, type Trends } from '@/features/copylook/trends';
import { classifyProduct } from '@/features/discover/products';
import { ideaItemId, toLook, type Look, type PieceSource } from '@/features/discover/generate';
import { useShopStatus } from '@/features/discover/useDiscover';
import type { DeterministicEngine } from '@/ml/recommendations/engine';
import { roleOf } from '@/ml/recommendations/roles';
import type { OutfitPiece, RecommendationContext, StylistItem } from '@/ml/recommendations/types';
import { fetchTrends, shopSearch } from '@/services/processing/client';
import { useProcessingConfig } from '@/services/processing/settingsStore';
import { keyValueStore } from '@/services/storage/keyValueStore';

const CACHE_KEY = 'styleme.trends.v2';

/** The looks from last time, so the tab works at once and while the PC is off. */
function cachedTrends(): Trends | undefined {
  try {
    const raw = keyValueStore.getItem(CACHE_KEY);
    return typeof raw === 'string' ? (JSON.parse(raw) as Trends) : undefined;
  } catch {
    return undefined;
  }
}

/** Trending looks from the paired PC. Asks again every 10 seconds while the PC is still finding looks. */
export function useTrends() {
  const config = useProcessingConfig();
  const cached = useMemo(() => cachedTrends(), []);
  const query = useQuery({
    queryKey: ['trends', config?.url, config?.token],
    enabled: !!config,
    retry: false,
    staleTime: 10 * 60_000,
    refetchInterval: (q) => (q.state.data?.refreshing ? 10_000 : false),
    queryFn: async () => {
      const response = await fetchTrends(config!);
      const trends = trendsFrom(response);
      if (trends.looks.length) void keyValueStore.setItem(CACHE_KEY, JSON.stringify(trends));
      return { ...trends, refreshing: response.refreshing, serverError: response.error };
    },
  });
  const fresh = query.data?.looks.length ? query.data : undefined;
  return {
    looks: fresh?.looks ?? cached?.looks ?? [],
    paired: !!config,
    /** Still working on the first looks, or adding more. */
    searching: query.isLoading || !!query.data?.refreshing,
    error: query.error?.message ?? query.data?.serverError ?? null,
    refetch: query.refetch,
  };
}

/** The look as an outfit that can be saved: your clothes where they fit, "to find" pieces for the rest. */
export function outfitOf(
  look: TrendLook,
  matches: readonly PieceMatch<StylistItem & PieceMatch['options'][number]['item']>[],
  engine: DeterministicEngine,
  context: RecommendationContext,
): Look | null {
  const sources = new Map<string, PieceSource>();
  const pieces: OutfitPiece[] = [];
  for (const { piece, best } of matches) {
    const role = roleOf(piece.category);
    if (!role) continue;
    const item = best?.item ?? ideaItem(piece);
    pieces.push({ role, item });
    sources.set(item.id, best ? { kind: 'owned' } : { kind: 'idea', category: piece.category, color: piece.color });
  }
  const rec = engine.describe(pieces, context);
  return toLook({ ...rec, title: look.title }, { items: pieces.map((p) => p.item), sources }, null);
}

function ideaItem(piece: TrendPiece): StylistItem {
  return {
    id: `${ideaItemId(piece.category, piece.color)}:${piece.id}`, // a bag and a hat are both accessories
    name: piece.label,
    category: piece.category,
    primaryColor: piece.color,
    secondaryColors: [],
    pattern: piece.pattern ?? 'solid',
    material: piece.material ?? null,
    fit: null,
    sleeveLength: null,
    seasons: [],
    styleTags: [],
    formality: null,
    isFavorite: false,
  };
}

/** Real listings for one piece from the shops connected on the PC server; empty when none is connected. */
export function useShopListings(look: TrendLook, piece: TrendPiece) {
  const { config, providers } = useShopStatus();
  const query = shopQuery(look, piece);
  return useQuery({
    queryKey: ['shop-search', config?.url, query, null],
    enabled: !!config && providers.length > 0,
    staleTime: 30 * 60_000,
    retry: 1,
    queryFn: () => shopSearch(config!, { query, maxPrice: null, limit: 20 }),
    // Shops also return loosely related items: keep those that are the same kind of garment.
    select: ({ products }) =>
      products
        .filter(
          (p) => classifyProduct(p, { category: piece.category, color: piece.color })?.category === piece.category,
        )
        .slice(0, 3),
  });
}
