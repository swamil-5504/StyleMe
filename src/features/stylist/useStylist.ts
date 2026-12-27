import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';
import { useMemo } from 'react';

import { getDatabase } from '@/database/database';
import {
  createOutfitRepository,
  type SaveOutfitInput,
  type SavedOutfit,
} from '@/database/repositories/outfitRepository';
import { useProfile } from '@/features/profile/useProfile';
import { contextOf, useStylistContext } from '@/features/stylist/context';
import { useWardrobeItems } from '@/features/wardrobe/useWardrobe';
import { DeterministicEngine } from '@/ml/recommendations/engine';
import { roleOf, signatureOf, sortPieces } from '@/ml/recommendations/roles';
import type {
  FeedbackSignal,
  OutfitPiece,
  Recommendation,
  RecommendationContext,
  StylistItem,
} from '@/ml/recommendations/types';
import { useSessionStore } from '@/store/sessionStore';

const outfitsKey = (userId: string | null) => ['outfits', userId] as const;
const feedbackKey = (userId: string | null) => ['outfit-feedback', userId] as const;

async function repository() {
  return createOutfitRepository(await getDatabase());
}

function useUserId() {
  return useSessionStore((s) => s.userId);
}

function requireUser(userId: string | null): string {
  if (!userId) throw new Error('No active session');
  return userId;
}

export function useSavedOutfits() {
  const userId = useUserId();
  return useQuery({
    queryKey: outfitsKey(userId),
    enabled: !!userId,
    queryFn: async (): Promise<SavedOutfit[]> => (userId ? (await repository()).listOutfits(userId) : []),
  });
}

export function useOutfitFeedback() {
  const userId = useUserId();
  return useQuery({
    queryKey: feedbackKey(userId),
    enabled: !!userId,
    queryFn: async () => (userId ? (await repository()).listFeedback(userId) : []),
  });
}

/** One engine per feedback snapshot, so the personal model is trained once and reused. */
export function useEngine() {
  const { data: feedback } = useOutfitFeedback();
  return useMemo(() => new DeterministicEngine({ feedback: feedback ?? [] }), [feedback]);
}

/** The stylist's current context: chosen occasion/season plus the user's style preferences. */
export function useRecommendationContext(): RecommendationContext {
  const occasion = useStylistContext((s) => s.occasion);
  const season = useStylistContext((s) => s.season);
  const { data: profile } = useProfile();
  return useMemo(() => contextOf({ occasion, season }, profile?.preferences), [occasion, season, profile]);
}

/** Ranked outfits built only from the user's own closet. */
export function useRecommendations(context: RecommendationContext, limit = 10, skip: readonly string[] = []) {
  const items = useWardrobeItems();
  const feedback = useOutfitFeedback();
  const engine = useEngine();
  const data = useMemo(
    () => (items.data && feedback.data ? engine.recommend(items.data, context, { limit, skip }) : undefined),
    [items.data, feedback.data, engine, context, limit, skip],
  );
  return { data, isLoading: items.isLoading || feedback.isLoading, items: items.data ?? [] };
}

/**
 * Rebuilds an outfit from its signature (the item ids), using only items that still exist in the closet.
 * Returns null when any item is gone.
 */
export function outfitFromSignature(signature: string, items: readonly StylistItem[]): OutfitPiece[] | null {
  const byId = new Map(items.map((i) => [i.id, i]));
  const pieces: OutfitPiece[] = [];
  for (const id of signature.split('+')) {
    const item = byId.get(id);
    const role = item ? roleOf(item.category) : null;
    if (!item || !role) return null;
    pieces.push({ role, item });
  }
  return sortPieces(pieces);
}

/** The outfit for a signature, scored in the given context; null when it can no longer be built. */
export function useOutfit(signature: string | undefined, context: RecommendationContext) {
  const { data: items, isLoading } = useWardrobeItems();
  const engine = useEngine();
  const outfit = useMemo((): Recommendation | null => {
    if (!signature || !items) return null;
    const pieces = outfitFromSignature(signature, items);
    if (!pieces) return null;
    return engine.describe(pieces, context, items);
  }, [signature, items, engine, context]);
  return { outfit, items: items ?? [], isLoading, engine };
}

function useInvalidateOutfits() {
  const client = useQueryClient();
  const userId = useUserId();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: outfitsKey(userId) }),
      client.invalidateQueries({ queryKey: feedbackKey(userId) }),
    ]);
}

export function useOutfitFeedbackMutation() {
  const userId = useUserId();
  const invalidate = useInvalidateOutfits();
  return useMutation({
    mutationFn: async ({
      outfit,
      type,
      context,
    }: {
      outfit: Recommendation;
      type: FeedbackSignal;
      context: RecommendationContext;
    }) =>
      (await repository()).addFeedback(requireUser(userId), {
        id: Crypto.randomUUID(),
        signature: outfit.signature,
        itemIds: outfit.pieces.map((p) => p.item.id),
        type,
        context: { occasion: context.occasion, season: context.season },
      }),
    onSuccess: invalidate,
  });
}

export function useSaveOutfit() {
  const userId = useUserId();
  const invalidate = useInvalidateOutfits();
  return useMutation({
    mutationFn: async ({
      outfit,
      context,
      extras,
    }: {
      outfit: Recommendation;
      context: RecommendationContext;
      /** Pieces that are not closet items (shop products, ideas). */
      extras?: SaveOutfitInput['extras'];
    }) => {
      const repo = await repository();
      const user = requireUser(userId);
      const id = await repo.saveOutfit(user, {
        id: Crypto.randomUUID(),
        recommendation: outfit,
        occasion: context.occasion,
        season: context.season,
        pieceIds: outfit.pieces.map(() => Crypto.randomUUID()),
        extras,
      });
      await repo.addFeedback(user, {
        id: Crypto.randomUUID(),
        signature: outfit.signature,
        itemIds: outfit.pieces.map((p) => p.item.id),
        type: 'save',
        context: { occasion: context.occasion, season: context.season },
      });
      return id;
    },
    onSuccess: invalidate,
  });
}

export function useDeleteOutfit() {
  const userId = useUserId();
  const invalidate = useInvalidateOutfits();
  return useMutation({
    mutationFn: async (id: string) => (await repository()).deleteOutfit(requireUser(userId), id),
    onSuccess: invalidate,
  });
}

export function useFavoriteOutfit() {
  const userId = useUserId();
  const invalidate = useInvalidateOutfits();
  return useMutation({
    mutationFn: async ({ id, favorite }: { id: string; favorite: boolean }) =>
      (await repository()).setFavorite(requireUser(userId), id, favorite),
    onSuccess: invalidate,
  });
}

export { signatureOf };
