import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';

import { getDatabase } from '@/database/database';
import {
  createWardrobeRepository,
  imagePathsOf,
  type ItemImages,
  type JobInput,
} from '@/database/repositories/wardrobeRepository';
import { groupOf } from '@/features/wardrobe/catalog';
import type { ClothingItem, ValidDraft } from '@/features/wardrobe/model';
import {
  NO_KNOWLEDGE,
  analysePhoto,
  analysePrepared,
  type Candidate,
  type PhotoAnalysis,
  type WardrobeKnowledge,
} from '@/features/wardrobe/photoAnalysis';
import { decodeEmbedding } from '@/ml/embeddings/embedding';
import { deleteImageFiles, loadStoredPhoto, storeItemImages } from '@/services/images/imageStore';
import type { PickedPhoto } from '@/services/images/types';
import { useProcessingConfig } from '@/services/processing/settingsStore';
import { ProcessingError } from '@/services/processing/types';
import { useSessionStore } from '@/store/sessionStore';

const wardrobeKey = (userId: string | null) => ['wardrobe', userId] as const;

async function repository() {
  return createWardrobeRepository(await getDatabase());
}

function useUserId(): string | null {
  return useSessionStore((s) => s.userId);
}

function requireUser(userId: string | null): string {
  if (!userId) throw new Error('No active session');
  return userId;
}

/** All clothing items of the signed-in user, newest first. */
export function useWardrobeItems() {
  const userId = useUserId();
  return useQuery({
    queryKey: wardrobeKey(userId),
    enabled: !!userId,
    queryFn: async () => (userId ? (await repository()).listItems(userId) : []),
  });
}

export function useClothingItem(id: string | undefined) {
  const query = useWardrobeItems();
  return { ...query, data: query.data?.find((i) => i.id === id) ?? null };
}

function useInvalidate() {
  const client = useQueryClient();
  const userId = useUserId();
  return () => client.invalidateQueries({ queryKey: wardrobeKey(userId) });
}

/**
 * The user's saved items as labelled examples (for learning from their corrections) and as owned clothes (for
 * "similar to something you own"). Items saved before embeddings existed, or without the PC server, are skipped.
 */
export async function loadWardrobeKnowledge(userId: string | null): Promise<WardrobeKnowledge> {
  if (!userId) return NO_KNOWLEDGE;
  try {
    const rows = await (await repository()).listEmbedded(userId);
    const knowledge: WardrobeKnowledge = { examples: [], owned: [] };
    for (const r of rows) {
      const embedding = decodeEmbedding(r.embedding);
      if (!embedding) continue;
      knowledge.examples.push({
        embedding,
        values: { category: r.category, pattern: r.pattern, material: r.material },
      });
      knowledge.owned.push({ id: r.id, name: r.name, category: r.category, primaryColor: r.primaryColor, embedding });
    }
    return knowledge;
  } catch (error) {
    console.warn('[wardrobe] could not load embeddings', error); // never block adding clothes
    return NO_KNOWLEDGE;
  }
}

/** Stores a saved candidate's embedding. Failures are logged, never surfaced: the item itself is already saved. */
async function storeEmbedding(owner: string, id: string, candidate: Candidate, replace: boolean) {
  if (!candidate.embedding && !replace) return;
  try {
    await (await repository()).setEmbedding(owner, id, candidate.embedding);
  } catch (error) {
    console.warn('[wardrobe] could not store embedding', error);
  }
}

/** The processing record to store for a saved candidate. */
function jobFor(analysis: PhotoAnalysis, candidate: Candidate): JobInput {
  if (candidate.processed) return { id: Crypto.randomUUID(), stage: 'processed', status: 'completed' };
  if (analysis.error) {
    return { id: Crypto.randomUUID(), stage: 'background-removal', status: 'failed', error: analysis.error.code };
  }
  return { id: Crypto.randomUUID(), stage: 'ingest', status: 'completed' };
}

/** Saves one reviewed candidate as a new item. If the database write fails, its files are removed again. */
export function useAddClothing() {
  const userId = useUserId();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({
      analysis,
      candidate,
      draft,
    }: {
      analysis: PhotoAnalysis;
      candidate: Candidate;
      draft: ValidDraft;
    }): Promise<ClothingItem> => {
      const owner = requireUser(userId);
      const id = Crypto.randomUUID();
      const images = await storeItemImages(id, analysis.photo, candidate.processed);
      let created: ClothingItem;
      try {
        const confidence = candidate.classification.category ? candidate.classification.categoryConfidence : null;
        created = await (await repository()).createItem(owner, id, draft, images, jobFor(analysis, candidate), confidence);
      } catch (error) {
        deleteImageFiles(pathsOf(images));
        throw error;
      }
      await storeEmbedding(owner, id, candidate, false);
      return created;
    },
    onSuccess: invalidate,
  });
}

const pathsOf = (images: ItemImages) =>
  imagePathsOf({
    originalImagePath: images.originalPath,
    thumbnailPath: images.thumbnailPath,
    transparentImagePath: images.transparentPath ?? null,
    previewImagePath: images.previewPath ?? null,
  });

/** Picks the garment that best matches an existing item when a photo is replaced or reprocessed. */
export function bestCandidateFor(item: Pick<ClothingItem, 'category'>, candidates: Candidate[]): Candidate {
  const group = groupOf(item.category);
  const wanted: Record<string, Candidate['kind'][]> = {
    tops: ['top', 'item'],
    outerwear: ['top', 'item'],
    bottoms: ['bottom', 'item'],
    dresses: ['dress', 'top', 'item'],
    shoes: ['shoes', 'item'],
    accessories: ['hat', 'bag', 'scarf', 'item'],
  };
  for (const kind of (group && wanted[group]) || []) {
    const match = candidates.find((c) => c.kind === kind);
    if (match) return match;
  }
  return candidates[0];
}

async function applyNewImages(owner: string, item: ClothingItem, analysis: PhotoAnalysis) {
  const candidate = bestCandidateFor(item, analysis.candidates);
  const images = await storeItemImages(item.id, analysis.photo, candidate.processed);
  try {
    const oldPaths = await (await repository()).replaceImages(owner, item.id, images, jobFor(analysis, candidate));
    deleteImageFiles(oldPaths);
  } catch (error) {
    deleteImageFiles(pathsOf(images));
    throw error;
  }
  await storeEmbedding(owner, item.id, candidate, true); // new photo: its embedding, or none (never the old one)
  return { processed: !!candidate.processed, error: analysis.error };
}

/** Replaces an item's photo with a new one, processing it on the paired PC when available. */
export function useReplaceClothingImage() {
  const userId = useUserId();
  const config = useProcessingConfig();
  const invalidate = useInvalidate();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, photo }: { id: string; photo: PickedPhoto }) => {
      const owner = requireUser(userId);
      const item = await (await repository()).getItem(owner, id);
      if (!item) throw new Error('Item not found');
      return applyNewImages(owner, item, await analysePhoto(photo, config, 'single'));
    },
    onSuccess: () => {
      void invalidate();
      void client.invalidateQueries({ queryKey: ['processing-job'] });
    },
  });
}

/** Runs the item's original photo through the paired PC again (e.g. after it was saved without processing). */
export function useReprocessClothing() {
  const userId = useUserId();
  const config = useProcessingConfig();
  const invalidate = useInvalidate();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const owner = requireUser(userId);
      if (!config) throw new ProcessingError('not_configured', 'Pair the StyleMe server on your PC first.');
      const item = await (await repository()).getItem(owner, id);
      if (!item) throw new Error('Item not found');
      const photo = await loadStoredPhoto(item.originalImagePath, item.imageWidth, item.imageHeight);
      const analysis = await analysePrepared(photo, config, 'single');
      if (analysis.error) throw analysis.error;
      return applyNewImages(owner, item, analysis);
    },
    onSuccess: () => {
      void invalidate();
      void client.invalidateQueries({ queryKey: ['processing-job'] });
    },
  });
}

/** Whether an item's current photo was processed, and why not if it failed. */
export function useProcessingJob(id: string | undefined) {
  const userId = useUserId();
  return useQuery({
    queryKey: ['processing-job', userId, id],
    enabled: !!userId && !!id,
    queryFn: async () => (userId && id ? (await repository()).latestJob(userId, id) : null),
  });
}

export function useUpdateClothing() {
  const userId = useUserId();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, draft }: { id: string; draft: ValidDraft }) =>
      (await repository()).updateItem(requireUser(userId), id, draft),
    onSuccess: invalidate,
  });
}

export function useSetFavorite() {
  const userId = useUserId();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ ids, favorite }: { ids: string[]; favorite: boolean }) =>
      (await repository()).setFavorite(requireUser(userId), ids, favorite),
    // Optimistic update: the heart responds instantly, and rolls back if the write fails.
    onMutate: async ({ ids, favorite }) => {
      const key = wardrobeKey(userId);
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<ClothingItem[]>(key);
      client.setQueryData<ClothingItem[]>(key, (items) =>
        items?.map((i) => (ids.includes(i.id) ? { ...i, isFavorite: favorite } : i)),
      );
      return { previous };
    },
    onError: (_e, _v, context) => {
      if (context?.previous) client.setQueryData(wardrobeKey(userId), context.previous);
    },
    onSettled: () => client.invalidateQueries({ queryKey: wardrobeKey(userId) }),
  });
}

export function useDeleteClothing() {
  const userId = useUserId();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (ids: string[]) => {
      const paths = await (await repository()).deleteItems(requireUser(userId), ids);
      deleteImageFiles(paths); // rows are gone first, so a file error can never leave a broken item behind
    },
    onSuccess: invalidate,
  });
}
