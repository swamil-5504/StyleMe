import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { GarmentGlyph, type GarmentKind } from '@/components/illustrations/GarmentGlyph';
import type { Look, LookPiece } from '@/features/discover/generate';
import { euro } from '@/features/shopping/components/ProductCard';
import { OutfitComposition } from '@/features/stylist/components/OutfitComposition';
import { ClothingImage } from '@/features/wardrobe/components/ClothingImage';
import { CATEGORIES, WARDROBE_COLORS } from '@/features/wardrobe/catalog';
import type { OutfitPiece, OutfitRole } from '@/ml/recommendations/types';
import { colors, radius, spacing } from '@/theme/tokens';

const GLYPH: Record<OutfitRole, GarmentKind> = {
  top: 'tee',
  dress: 'tee',
  bottom: 'trousers',
  shoes: 'shoe',
  outerwear: 'jacket',
  accessory: 'tee',
};

export const swatchOf = (color: string | null) => WARDROBE_COLORS.find((c) => c.id === color)?.hex ?? colors.textSubtle;

/** "Yours", "New", "Idea": who a piece belongs to, always shown next to it. */
export function SourceTag({ piece, compact }: { piece: LookPiece; compact?: boolean }) {
  const kind = piece.source.kind;
  const style = kind === 'owned' ? styles.tagOwned : kind === 'product' ? styles.tagNew : styles.tagIdea;
  const label = kind === 'owned' ? 'Yours' : kind === 'product' ? 'New' : 'To find';
  return (
    <View style={[styles.tag, style, compact && styles.tagCompact]}>
      <AppText variant="caption" color={kind === 'product' ? 'onAccent' : 'text'} style={styles.tagText}>
        {label}
      </AppText>
    </View>
  );
}

/** Price line for a piece: owned 0 €, product its real price, idea "up to" its share of the budget. */
export function pieceCost(piece: LookPiece): string {
  if (piece.source.kind === 'owned') return '0 €';
  if (piece.source.kind === 'idea') return piece.maxPrice != null ? `up to ${euro(piece.maxPrice)}` : 'any price';
  return euro(piece.source.product.price);
}

export function ideaLabel(piece: LookPiece): string {
  const color = WARDROBE_COLORS.find((c) => c.id === piece.item.primaryColor)?.label;
  const category = CATEGORIES.find((c) => c.id === piece.item.category)?.label ?? piece.item.category;
  return [color, color ? category.toLowerCase() : category].filter(Boolean).join(' ');
}

function ColorDot({ color }: { color: string | null }) {
  return <View style={[styles.dot, { backgroundColor: swatchOf(color) }]} />;
}

function IdeaTile({ piece }: { piece: LookPiece }) {
  return (
    <View style={styles.idea}>
      <GarmentGlyph kind={GLYPH[piece.role]} size={56} color={colors.textMuted} />
      <View style={styles.ideaLabel}>
        <ColorDot color={piece.item.primaryColor} />
        <AppText variant="caption" numberOfLines={1}>
          {ideaLabel(piece)}
        </AppText>
      </View>
    </View>
  );
}

function ProductTile({ uri }: { uri: string | null }) {
  return (
    <View style={styles.product}>
      {uri ? (
        <Image source={{ uri }} contentFit="contain" style={StyleSheet.absoluteFill} transition={120} />
      ) : (
        <AppText variant="caption" color="textSubtle">
          No image
        </AppText>
      )}
    </View>
  );
}

/** Large flat-lay of the look. Owned pieces are cut-outs; shop products sit on a white card; ideas are outlines. */
export function LookPreview({ look, aspectRatio = 1 }: { look: Look; aspectRatio?: number }) {
  const byId = new Map(look.pieces.map((p) => [p.item.id, p]));
  return (
    <OutfitComposition
      pieces={look.pieces}
      aspectRatio={aspectRatio}
      renderPiece={(p: OutfitPiece) => {
        const piece = byId.get(p.item.id);
        if (!piece || piece.source.kind === 'owned') return undefined;
        return (
          <View style={styles.fill}>
            {piece.source.kind === 'product' ? (
              <ProductTile uri={piece.source.product.image} />
            ) : (
              <IdeaTile piece={piece} />
            )}
            <View style={styles.cornerTag}>
              <SourceTag piece={piece} compact />
            </View>
          </View>
        );
      }}
    />
  );
}

/** Small tile of one piece for strips and lists. */
export function PieceThumb({ piece, size = 64 }: { piece: LookPiece; size?: number }) {
  const box = { width: size, height: size };
  if (piece.source.kind === 'product') {
    return (
      <View style={[styles.thumb, styles.productThumb, box]}>
        <ProductTile uri={piece.source.product.image} />
      </View>
    );
  }
  if (piece.source.kind === 'idea') {
    return (
      <View style={[styles.thumb, styles.idea, box]}>
        <GarmentGlyph kind={GLYPH[piece.role]} size={size * 0.55} color={colors.textMuted} />
        <View style={styles.thumbDot}>
          <ColorDot color={piece.item.primaryColor} />
        </View>
      </View>
    );
  }
  const item = piece.item as {
    transparentImagePath?: string | null;
    thumbnailPath?: string | null;
    originalImagePath?: string | null;
  };
  return (
    <ClothingImage
      path={item.transparentImagePath ?? item.thumbnailPath ?? item.originalImagePath ?? null}
      fit="contain"
      style={[styles.thumb, styles.ownedThumb, box]}
    />
  );
}

/** One row per piece under a look card: image, who it belongs to, price. */
export function PieceStrip({ look }: { look: Look }) {
  return (
    <View style={styles.strip}>
      {look.pieces.map((p) => (
        <View key={p.item.id} style={styles.stripItem}>
          <PieceThumb piece={p} size={56} />
          <SourceTag piece={p} compact />
          <AppText variant="caption" color={p.source.kind === 'owned' ? 'textMuted' : 'text'} numberOfLines={1}>
            {pieceCost(p)}
          </AppText>
        </View>
      ))}
    </View>
  );
}

/** Headline is always the real extra money ("0 €" when nothing is bought); the detail says what it includes. */
export function costLine(look: Look): { headline: string; detail: string | null } {
  const c = look.cost;
  const buys = look.pieces.filter((p) => p.source.kind === 'product').length;
  if (!buys && !c.ideas) return { headline: '0 €', detail: 'Everything is in your closet' };
  const parts: string[] = [];
  if (buys) {
    if (c.shipping > 0) parts.push(`incl. ${euro(c.shipping)} shipping`);
    else if (!c.shippingUnknown) parts.push('free shipping');
    if (c.shippingUnknown) {
      parts.push(`+ shipping not stated for ${c.shippingUnknown} item${c.shippingUnknown > 1 ? 's' : ''}`);
    }
  }
  if (c.ideas) {
    const each = look.pieces.find((p) => p.source.kind === 'idea')?.maxPrice;
    parts.push(
      `+ ${c.ideas} piece${c.ideas > 1 ? 's' : ''} to find${each != null ? ` (up to ${euro(each)}${c.ideas > 1 ? ' each' : ''})` : ''}`,
    );
  }
  return { headline: euro(c.total), detail: parts.join(' · ') };
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  product: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: radius.md,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  idea: {
    flex: 1,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: colors.textSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  cornerTag: { position: 'absolute', top: 4, left: 4 },
  ideaLabel: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.textMuted },
  thumbDot: { position: 'absolute', bottom: 5, right: 5 },
  tag: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.pill, alignSelf: 'flex-start' },
  tagCompact: { paddingHorizontal: 6, paddingVertical: 1 },
  tagText: { fontSize: 11, lineHeight: 15, fontWeight: '600' },
  tagOwned: { backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  tagNew: { backgroundColor: colors.accent },
  tagIdea: { backgroundColor: colors.accentSoft },
  thumb: { borderRadius: radius.md, overflow: 'hidden' },
  ownedThumb: { backgroundColor: colors.garmentBackdrop },
  productThumb: { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  strip: { flexDirection: 'row', gap: spacing.md, flexWrap: 'wrap' },
  stripItem: { alignItems: 'center', gap: 4, width: 64 },
});
