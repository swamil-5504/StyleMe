import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import type { Box, TrendLook } from '@/features/copylook/trends';
import { colors, radius } from '@/theme/tokens';

const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi);

/** Position and size of the whole photo behind a square tile so that the tile shows `box` (exported for tests). */
export function cropFrame(box: Box, aspect: number, size: number) {
  const [x, y, w, h] = box;
  // Work with a photo of height 1 and width `aspect`; zoom until the box fits, but always cover the tile.
  const scale = Math.max(size / Math.max(w * aspect, h), size / aspect, size);
  const width = aspect * scale;
  const height = scale;
  return {
    width,
    height,
    left: clamp(size / 2 - (x + w / 2) * width, size - width, 0),
    top: clamp(size / 2 - (y + h / 2) * height, size - height, 0),
  };
}

/** Square tile with one garment cut from the look's photo. */
export function PhotoCrop({
  photo,
  box,
  size,
  label,
}: {
  photo: TrendLook['photo'];
  box: Box;
  size: number;
  label: string;
}) {
  return (
    <View style={[styles.tile, { width: size, height: size }]}>
      <Image
        source={{ uri: photo.url }}
        contentFit="fill"
        accessibilityLabel={label}
        style={[styles.photo, cropFrame(box, photo.aspect, size)]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  tile: { borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.garmentBackdrop },
  photo: { position: 'absolute' },
});
