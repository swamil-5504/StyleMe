import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import type { ItemImages } from '@/database/repositories/wardrobeRepository';
import {
  ImageIngestError,
  MAX_IMAGE_DIMENSION,
  THUMBNAIL_DIMENSION,
  fitWithin,
  validatePickedPhoto,
  type PickedPhoto,
} from '@/services/images/types';

/**
 * On-device image storage. Files live in the app's document directory under wardrobe/<itemId>/ and the database
 * stores paths relative to that directory, because the absolute container path can change between app updates.
 */
const ROOT = 'wardrobe';

export function resolveImageUri(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^(file|data|blob|https?):/.test(path)) return path;
  return new File(Paths.document, path).uri;
}

async function render(uri: string, max: number, knownWidth?: number | null, knownHeight?: number | null) {
  let context = ImageManipulator.manipulate(uri);
  let width = knownWidth ?? 0;
  let height = knownHeight ?? 0;
  if (!width || !height) {
    const probe = await context.renderAsync();
    width = probe.width;
    height = probe.height;
    context = ImageManipulator.manipulate(uri);
  }
  const target = fitWithin(width, height, max);
  if (target) context = context.resize(target);
  return context.renderAsync();
}

/**
 * Validates the photo, re-encodes it as a JPEG (this applies EXIF orientation and converts HEIC), caps it at
 * 2048px, writes a 512px thumbnail and stores both under the item's folder.
 */
export async function ingestPhoto(photo: PickedPhoto, itemId: string): Promise<ItemImages> {
  const invalid = validatePickedPhoto(photo);
  if (invalid) throw new ImageIngestError(invalid);
  try {
    const original = await (
      await render(photo.uri, MAX_IMAGE_DIMENSION, photo.width, photo.height)
    ).saveAsync({
      format: SaveFormat.JPEG,
      compress: 0.9,
    });
    const thumb = await (
      await render(original.uri, THUMBNAIL_DIMENSION, original.width, original.height)
    ).saveAsync({
      format: SaveFormat.JPEG,
      compress: 0.8,
    });

    const dir = new Directory(Paths.document, ROOT, itemId);
    dir.create({ intermediates: true, idempotent: true });
    const stamp = Date.now().toString(36); // new names on replace, so cached images never go stale
    const originalName = `original-${stamp}.jpg`;
    const thumbName = `thumb-${stamp}.jpg`;
    await new File(original.uri).move(new File(dir, originalName));
    await new File(thumb.uri).move(new File(dir, thumbName));

    return {
      originalPath: `${ROOT}/${itemId}/${originalName}`,
      thumbnailPath: `${ROOT}/${itemId}/${thumbName}`,
      width: original.width,
      height: original.height,
    };
  } catch (error) {
    throw new ImageIngestError('This photo could not be processed. Try another one.', error);
  }
}

/** Deletes image files (relative paths) and removes item folders left empty. Never throws. */
export function deleteImageFiles(paths: readonly string[]): void {
  const folders = new Set<string>();
  for (const path of paths) {
    if (!path.startsWith(`${ROOT}/`)) continue;
    try {
      const file = new File(Paths.document, path);
      if (file.exists) file.delete();
      folders.add(path.split('/').slice(0, 2).join('/'));
    } catch (error) {
      console.warn('[images] could not delete', path, error);
    }
  }
  for (const folder of folders) {
    try {
      const dir = new Directory(Paths.document, folder);
      if (dir.exists && dir.list().length === 0) dir.delete();
    } catch (error) {
      console.warn('[images] could not remove folder', folder, error);
    }
  }
}
