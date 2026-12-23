/** A photo chosen from the library or taken with the camera, before it is stored. */
export type PickedPhoto = {
  uri: string;
  width?: number | null;
  height?: number | null;
  mimeType?: string | null;
  fileName?: string | null;
};

/** A photo re-encoded as JPEG (orientation applied), ready to upload or store. `uri` is a cache file. */
export type PreparedPhoto = { uri: string; width: number; height: number; base64: string };

/** Processed images from the server, base64-encoded. */
export type ProcessedImages = {
  masterPng: string;
  previewJpeg: string;
  thumbnailJpeg: string;
  width: number;
  height: number;
};

export const MAX_IMAGE_DIMENSION = 2048;
export const THUMBNAIL_DIMENSION = 512;

export class ImageIngestError extends Error {
  constructor(
    message: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'ImageIngestError';
  }
}

const ACCEPTED = /^image\/(jpeg|jpg|png|heic|heif|webp|gif|bmp|tiff)$/i;

/** Rejects obviously unusable input before any decoding work. */
export function validatePickedPhoto(photo: PickedPhoto): string | null {
  if (!photo.uri) return 'The photo could not be read.';
  if (photo.mimeType && !ACCEPTED.test(photo.mimeType))
    return 'This file type is not supported. Use a JPEG, PNG or HEIC photo.';
  if ((photo.width ?? 1) <= 0 || (photo.height ?? 1) <= 0) return 'The photo appears to be empty or corrupted.';
  return null;
}

/**
 * Target size that keeps the aspect ratio and caps the longest side; null when no resize is needed.
 * Both dimensions are explicit because the web implementation does not infer a missing one.
 */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } | null {
  if (width <= max && height <= max) return null;
  const scale = max / Math.max(width, height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
