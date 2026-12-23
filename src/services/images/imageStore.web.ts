import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

import type { ItemImages } from '@/database/repositories/wardrobeRepository';
import type { PixelSample } from '@/ml/color/extractColors';
import {
  ImageIngestError,
  MAX_IMAGE_DIMENSION,
  THUMBNAIL_DIMENSION,
  fitWithin,
  validatePickedPhoto,
  type PickedPhoto,
  type PreparedPhoto,
  type ProcessedImages,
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
  return {
    uri: `data:image/jpeg;base64,${saved.base64}`,
    width: saved.width,
    height: saved.height,
    base64: saved.base64 ?? '',
  };
}

export async function preparePhoto(photo: PickedPhoto): Promise<PreparedPhoto> {
  const invalid = validatePickedPhoto(photo);
  if (invalid) throw new ImageIngestError(invalid);
  try {
    return await encode(photo.uri, MAX_IMAGE_DIMENSION, photo.width, photo.height);
  } catch (error) {
    console.warn('[images] web prepare failed', error);
    throw new ImageIngestError('This photo could not be read. Try another one.', error);
  }
}

export async function photoColorSample(uri: string): Promise<PixelSample> {
  const img = new Image();
  img.src = uri;
  await img.decode();
  const scale = 64 / Math.max(img.width, img.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('No canvas');
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
  return { width: canvas.width, height: canvas.height, data: new Uint8Array(data.buffer), hasAlpha: false };
}

export async function storeItemImages(
  _itemId: string,
  photo: PreparedPhoto,
  processed: ProcessedImages | null,
): Promise<ItemImages> {
  if (processed) {
    return {
      originalPath: photo.uri,
      transparentPath: `data:image/png;base64,${processed.masterPng}`,
      previewPath: `data:image/jpeg;base64,${processed.previewJpeg}`,
      thumbnailPath: `data:image/jpeg;base64,${processed.thumbnailJpeg}`,
      width: processed.width,
      height: processed.height,
    };
  }
  const thumb = await encode(photo.uri, THUMBNAIL_DIMENSION, photo.width, photo.height);
  return { originalPath: photo.uri, thumbnailPath: thumb.uri, width: photo.width, height: photo.height };
}

export async function loadStoredPhoto(
  path: string,
  width: number | null,
  height: number | null,
): Promise<PreparedPhoto> {
  const base64 = path.split(',')[1];
  if (!base64) throw new ImageIngestError('The original photo is missing.');
  return { uri: path, width: width ?? 0, height: height ?? 0, base64 };
}

export function deleteImageFiles(_paths: readonly string[]): void {}
