import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ClothingImage } from '@/features/wardrobe/components/ClothingImage';
import type { ClothingItem } from '@/features/wardrobe/model';
import type { OutfitPiece, OutfitRole } from '@/ml/recommendations/types';
import { colors, radius } from '@/theme/tokens';

type Slot = { left: `${number}%`; top: `${number}%`; width: `${number}%`; height: `${number}%`; z: number };

/**
 * Flat-lay layouts on the shared #E9E9E9 backdrop: garments are placed the way a stylist lays out an outfit, top
 * piece upper left, bottoms below, shoes at the foot, outer layer to the side. Positions are percentages, so the
 * same layout works at every card size.
 */
const LAYOUT: Record<'separates' | 'dress', Partial<Record<OutfitRole, Slot>>> = {
  separates: {
    outerwear: { left: '50%', top: '3%', width: '47%', height: '50%', z: 1 },
    top: { left: '6%', top: '3%', width: '50%', height: '46%', z: 2 },
    bottom: { left: '18%', top: '42%', width: '42%', height: '56%', z: 3 },
    shoes: { left: '62%', top: '68%', width: '34%', height: '30%', z: 4 },
    accessory: { left: '64%', top: '50%', width: '26%', height: '20%', z: 5 },
  },
  dress: {
    outerwear: { left: '52%', top: '4%', width: '45%', height: '52%', z: 1 },
    dress: { left: '8%', top: '3%', width: '50%', height: '76%', z: 2 },
    shoes: { left: '60%', top: '66%', width: '36%', height: '32%', z: 4 },
    accessory: { left: '62%', top: '50%', width: '28%', height: '20%', z: 5 },
  },
};

/**
 * Prefer the transparent cut-out, so overlapping garments in the flat lay do not cover each other with their
 * backdrop; then the grey-backdrop thumbnail; then the original photo for items saved without processing.
 */
export function imagePathOf(
  item: Partial<
    Pick<ClothingItem, 'transparentImagePath' | 'thumbnailPath' | 'previewImagePath' | 'originalImagePath'>
  >,
) {
  return item.transparentImagePath ?? item.thumbnailPath ?? item.previewImagePath ?? item.originalImagePath ?? null;
}

type Props = {
  pieces: readonly OutfitPiece[];
  style?: StyleProp<ViewStyle>;
  aspectRatio?: number;
  /** Draws a piece differently (e.g. a shop product or an idea); return undefined for the default cut-out. */
  renderPiece?: (piece: OutfitPiece, slot: StyleProp<ViewStyle>) => ReactNode | undefined;
};

export function OutfitComposition({ pieces, style, aspectRatio = 1, renderPiece }: Props) {
  const layout = LAYOUT[pieces.some((p) => p.role === 'dress') ? 'dress' : 'separates'];
  return (
    <View
      style={[styles.canvas, { aspectRatio }, style]}
      accessibilityRole="image"
      accessibilityLabel={pieces.map((p) => p.item.name).join(', ')}>
      {pieces.map((p) => {
        const slot = layout[p.role];
        if (!slot) return null;
        const place: StyleProp<ViewStyle> = [
          styles.piece,
          { left: slot.left, top: slot.top, width: slot.width, height: slot.height, zIndex: slot.z },
        ];
        const custom = renderPiece?.(p, place);
        if (custom !== undefined)
          return (
            <View key={p.item.id} style={place}>
              {custom}
            </View>
          );
        return (
          <ClothingImage
            key={p.item.id}
            path={imagePathOf(p.item as Partial<ClothingItem>)}
            fit="contain"
            style={place}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: { backgroundColor: colors.garmentBackdrop, borderRadius: radius.lg, overflow: 'hidden', width: '100%' },
  piece: { position: 'absolute', backgroundColor: 'transparent' },
});
