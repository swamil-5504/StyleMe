import type { ReactNode } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { ClothingImage } from '@/features/wardrobe/components/ClothingImage';
import type { ClothingItem } from '@/features/wardrobe/model';
import type { OutfitPiece, OutfitRole } from '@/ml/recommendations/types';
import { colors, radius } from '@/theme/tokens';

/**
 * Prefer the transparent cut-out (it sits cleanly on the white tile), then the grey-backdrop thumbnail, then the
 * original photo for items saved without processing.
 */
export function imagePathOf(
  item: Partial<
    Pick<ClothingItem, 'transparentImagePath' | 'thumbnailPath' | 'previewImagePath' | 'originalImagePath'>
  >,
) {
  return item.transparentImagePath ?? item.thumbnailPath ?? item.previewImagePath ?? item.originalImagePath ?? null;
}

export type Tile = { piece: OutfitPiece; left: number; top: number; width: number; height: number };

/** Main column (worn on the body) and side column (layer, shoes, accessory), each head to toe. */
const MAIN: OutfitRole[] = ['top', 'dress', 'bottom'];
const SIDE: OutfitRole[] = ['outerwear', 'accessory', 'shoes'];
/** How much height a piece gets relative to the others in its column (long garments get more). */
const WEIGHT: Record<OutfitRole, number> = {
  top: 1,
  dress: 1.8,
  bottom: 1.25,
  outerwear: 1.2,
  accessory: 0.7,
  shoes: 0.75,
};

const PAD = 3;
const GAP = 2.5;

function stack(pieces: OutfitPiece[], left: number, width: number): Tile[] {
  const total = pieces.reduce((s, p) => s + WEIGHT[p.role], 0);
  const free = 100 - 2 * PAD - GAP * (pieces.length - 1);
  let top = PAD;
  return pieces.map((piece) => {
    const height = (free * WEIGHT[piece.role]) / total;
    const tile = { piece, left, top, width, height };
    top += height + GAP;
    return tile;
  });
}

/**
 * Editorial lookbook board in percentages of the canvas: the body pieces in a wide column, the layer, accessory and
 * shoes in a narrower one, every piece in its own tile of the same style, so owned cut-outs and shop photos look
 * like one set. Without a side piece (or without body pieces) the pieces sit side by side.
 */
export function boardLayout(pieces: readonly OutfitPiece[]): Tile[] {
  const order = [...MAIN, ...SIDE];
  const sorted = [...pieces].sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role));
  const main = sorted.filter((p) => MAIN.includes(p.role));
  const side = sorted.filter((p) => SIDE.includes(p.role));
  if (main.length && side.length) {
    const mainWidth = 56;
    return [...stack(main, PAD, mainWidth), ...stack(side, PAD + mainWidth + GAP, 100 - 2 * PAD - mainWidth - GAP)];
  }
  if (sorted.length === 4) {
    const w = (100 - 2 * PAD - GAP) / 2;
    return sorted.map((piece, i) => ({
      piece,
      left: PAD + (i % 2) * (w + GAP),
      top: PAD + Math.floor(i / 2) * (w + GAP),
      width: w,
      height: w,
    }));
  }
  const w = (100 - 2 * PAD - GAP * (sorted.length - 1)) / Math.max(1, sorted.length);
  return sorted.map((piece, i) => ({ piece, left: PAD + i * (w + GAP), top: PAD, width: w, height: 100 - 2 * PAD }));
}

type Props = {
  pieces: readonly OutfitPiece[];
  style?: StyleProp<ViewStyle>;
  aspectRatio?: number;
  /** Draws a piece's tile content (e.g. a shop photo, an illustration, tags); undefined = the owned cut-out. */
  renderPiece?: (piece: OutfitPiece) => ReactNode | undefined;
};

const pct = (n: number) => `${n}%` as const;

export function OutfitComposition({ pieces, style, aspectRatio = 1, renderPiece }: Props) {
  return (
    <View
      style={[styles.canvas, { aspectRatio }, style]}
      accessibilityRole="image"
      accessibilityLabel={pieces.map((p) => p.item.name).join(', ')}>
      {boardLayout(pieces).map(({ piece, left, top, width, height }) => (
        <View
          key={piece.item.id}
          style={[styles.tile, { left: pct(left), top: pct(top), width: pct(width), height: pct(height) }]}>
          {renderPiece?.(piece) ?? (
            <ClothingImage path={imagePathOf(piece.item as Partial<ClothingItem>)} fit="contain" style={styles.image} />
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  canvas: { backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden', width: '100%' },
  tile: { position: 'absolute', backgroundColor: '#FFFFFF', borderRadius: radius.md, overflow: 'hidden' },
  image: { position: 'absolute', top: '6%', left: '6%', right: '6%', bottom: '6%', backgroundColor: 'transparent' },
});
