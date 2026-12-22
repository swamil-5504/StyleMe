import * as ImagePicker from 'expo-image-picker';

import type { PickedPhoto } from '@/services/images/types';

export const MAX_PHOTOS_PER_UPLOAD = 10;

/**
 * Opens the system photo library (PHPicker on iOS, Photo Picker on Android). These pickers run outside the app,
 * so no photo-library permission prompt is needed. Returns null when the user cancels.
 */
export async function pickFromLibrary(multiple: boolean): Promise<PickedPhoto[] | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: multiple,
    selectionLimit: multiple ? MAX_PHOTOS_PER_UPLOAD : 1,
    quality: 1,
    exif: false,
  });
  if (result.canceled || !result.assets?.length) return null;
  return result.assets.map((a) => ({
    uri: a.uri,
    width: a.width,
    height: a.height,
    mimeType: a.mimeType ?? null,
    fileName: a.fileName ?? null,
  }));
}
