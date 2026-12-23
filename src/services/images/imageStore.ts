import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as jpeg from 'jpeg-js';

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
import { base64ToBytes } from '@/utils/base64';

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
 * Validates the photo and re-encodes it as a JPEG capped at 2048 px. Re-encoding applies EXIF orientation and
 * converts HEIC. The result stays in the cache folder until an item is saved; base64 is kept for the upload.
 */
export async function preparePhoto(photo: PickedPhoto): Promise<PreparedPhoto> {
  const invalid = validatePickedPhoto(photo);
  if (invalid) throw new ImageIngestError(invalid);
  try {
    const saved = await (
      await render(photo.uri, MAX_IMAGE_DIMENSION, photo.width, photo.height)
    ).saveAsync({ format: SaveFormat.JPEG, compress: 0.9, base64: true });
    if (!saved.base64) throw new Error('No image data');
    return { uri: saved.uri, width: saved.width, height: saved.height, base64: saved.base64 };
  } catch (error) {
    throw new ImageIngestError('This photo could not be read. Try another one.', error);
  }
}

/** A small decoded copy of a photo for on-device colour analysis (no background removal). */
export async function photoColorSample(uri: string): Promise<PixelSample> {
  const small = await (await render(uri, 64)).saveAsync({ format: SaveFormat.JPEG, compress: 0.9, base64: true });
  const decoded = jpeg.decode(base64ToBytes(small.base64 ?? ''), { useTArray: true, formatAsRGBA: true });
  return { width: decoded.width, height: decoded.height, data: decoded.data, hasAlpha: false };
}

/**
 * Writes an item's files: the original photo (always kept, for reprocessing) plus either the processed
 * transparent master, grey preview and thumbnail from the server, or a locally made thumbnail.
 */
export async function storeItemImages(
  itemId: string,
  photo: PreparedPhoto,
  processed: ProcessedImages | null,
): Promise<ItemImages> {
  const dir = new Directory(Paths.document, ROOT, itemId);
  dir.create({ intermediates: true, idempotent: true });
  const stamp = Date.now().toString(36); // new names on replace, so cached images never go stale
  const rel = (name: string) => `${ROOT}/${itemId}/${name}`;
  const written: File[] = [];
  try {
    const originalName = `original-${stamp}.jpg`;
    const original = new File(dir, originalName);
    await new File(photo.uri).copy(original);
    written.push(original);

    if (processed) {
      const files = {
        master: `master-${stamp}.png`,
        preview: `preview-${stamp}.jpg`,
        thumb: `thumb-${stamp}.jpg`,
      };
      for (const [key, b64] of [
        ['master', processed.masterPng],
        ['preview', processed.previewJpeg],
        ['thumb', processed.thumbnailJpeg],
      ] as const) {
        const file = new File(dir, files[key]);
        await file.write(b64, { encoding: 'base64' });
        written.push(file);
      }
      return {
        originalPath: rel(originalName),
        transparentPath: rel(files.master),
        previewPath: rel(files.preview),
        thumbnailPath: rel(files.thumb),
        width: processed.width,
        height: processed.height,
      };
    }

    const thumb = await (
      await render(photo.uri, THUMBNAIL_DIMENSION, photo.width, photo.height)
    ).saveAsync({
      format: SaveFormat.JPEG,
      compress: 0.8,
    });
    const thumbName = `thumb-${stamp}.jpg`;
    const thumbFile = new File(dir, thumbName);
    await new File(thumb.uri).move(thumbFile);
    written.push(thumbFile);
    return { originalPath: rel(originalName), thumbnailPath: rel(thumbName), width: photo.width, height: photo.height };
  } catch (error) {
    for (const f of written) {
      try {
        if (f.exists) f.delete();
      } catch {
        // best effort cleanup
      }
    }
    throw new ImageIngestError('The photo could not be saved on this device.', error);
  }
}

/** Reloads a stored original as a PreparedPhoto, so it can be processed again. */
export async function loadStoredPhoto(
  path: string,
  width: number | null,
  height: number | null,
): Promise<PreparedPhoto> {
  const uri = resolveImageUri(path);
  if (!uri) throw new ImageIngestError('The original photo is missing.');
  const file = new File(uri);
  if (!file.exists) throw new ImageIngestError('The original photo is missing.');
  return { uri, width: width ?? 0, height: height ?? 0, base64: await file.base64() };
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
