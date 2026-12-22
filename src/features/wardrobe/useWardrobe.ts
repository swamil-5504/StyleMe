import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Crypto from 'expo-crypto';

import { getDatabase } from '@/database/database';
import { createWardrobeRepository, imagePathsOf } from '@/database/repositories/wardrobeRepository';
import type { ClothingItem, ValidDraft } from '@/features/wardrobe/model';
import { deleteImageFiles, ingestPhoto } from '@/services/images/imageStore';
import type { PickedPhoto } from '@/services/images/types';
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

/** Stores the photo, then saves the item. If saving fails, the stored files are removed again. */
export function useAddClothing() {
  const userId = useUserId();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ photo, draft }: { photo: PickedPhoto; draft: ValidDraft }): Promise<ClothingItem> => {
      const owner = requireUser(userId);
      const id = Crypto.randomUUID();
      const images = await ingestPhoto(photo, id);
      try {
        return await (await repository()).createItem(owner, id, draft, images, Crypto.randomUUID());
      } catch (error) {
        deleteImageFiles(
          imagePathsOf({
            originalImagePath: images.originalPath,
            thumbnailPath: images.thumbnailPath,
            transparentImagePath: null,
            previewImagePath: null,
          }),
        );
        throw error;
      }
    },
    onSuccess: invalidate,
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

export function useReplaceClothingImage() {
  const userId = useUserId();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, photo }: { id: string; photo: PickedPhoto }) => {
      const owner = requireUser(userId);
      const images = await ingestPhoto(photo, id);
      try {
        const oldPaths = await (await repository()).replaceImages(owner, id, images, Crypto.randomUUID());
        deleteImageFiles(oldPaths);
      } catch (error) {
        deleteImageFiles([images.originalPath, images.thumbnailPath].filter((p): p is string => !!p));
        throw error;
      }
    },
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
