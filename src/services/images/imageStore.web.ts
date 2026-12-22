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
 * Browser-preview implementation: there is no app document directory on the web, so images are stored as
 * data URLs in the database. Only used for development previews; iOS/Android use imageStore.ts.
 */
export function resolveImageUri(path: string | null | undefined): string | null {
  return path ?? null;
}

async function encode(uri: string, max: number, width?: number | null, height?: number | null) {
  let context = ImageManipulator.manipulate(uri);
  if (!width || !height) {
    const probe = await context.renderAsync();
    width = probe.width;
    height = probe.height;
    context = ImageManipulator.manipulate(uri);
  }
  const target = fitWithin(width, height, max);
  if (target) context = context.resize(target);
  const saved = await (
    await context.renderAsync()
  ).saveAsync({ format: SaveFormat.JPEG, compress: 0.85, base64: true });
  return { uri: `data:image/jpeg;base64,${saved.base64}`, width: saved.width, height: saved.height };
}

export async function ingestPhoto(photo: PickedPhoto, _itemId: string): Promise<ItemImages> {
  const invalid = validatePickedPhoto(photo);
  if (invalid) throw new ImageIngestError(invalid);
  try {
    const original = await encode(photo.uri, MAX_IMAGE_DIMENSION, photo.width, photo.height);
    const thumb = await encode(original.uri, THUMBNAIL_DIMENSION, original.width, original.height);
    return { originalPath: original.uri, thumbnailPath: thumb.uri, width: original.width, height: original.height };
  } catch (error) {
    console.warn('[images] web ingest failed', error);
    throw new ImageIngestError('This photo could not be processed. Try another one.', error);
  }
}

export function deleteImageFiles(_paths: readonly string[]): void {}
