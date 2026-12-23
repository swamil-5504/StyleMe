import { Image } from 'expo-image';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { artFor, GarmentArt } from '@/components/illustrations/GarmentArt';
import type { Look, LookPiece } from '@/features/discover/generate';
import { euro } from '@/features/shopping/components/ProductCard';
import { isSample } from '@/features/discover/sampleCatalog';
import { imagePathOf, OutfitComposition } from '@/features/stylist/components/OutfitComposition';
import { ClothingImage } from '@/features/wardrobe/components/ClothingImage';
import { CATEGORIES, WARDROBE_COLORS } from '@/features/wardrobe/catalog';
import type { ClothingItem } from '@/features/wardrobe/model';
import type { OutfitPiece } from '@/ml/recommendations/types';
import { colors, radius, spacing } from '@/theme/tokens';

export const swatchOf = (color: string | null) => WARDROBE_COLORS.find((c) => c.id === color)?.hex ?? colors.textSubtle;

const sampleOf = (piece: LookPiece) => piece.source.kind === 'product' && isSample(piece.source.product);

/** "Yours", "New", "Sample", "To find": who a piece belongs to, always shown next to it. */
export function SourceTag({ piece, compact }: { piece: LookPiece; compact?: boolean }) {
  const kind = piece.source.kind;
  const sample = sampleOf(piece);
  const style =
    kind === 'owned'
      ? styles.tagOwned
      : sample
        ? styles.tagSample
        : kind === 'product'
          ? styles.tagNew
          : styles.tagIdea;
  const label = kind === 'owned' ? 'Yours' : sample ? 'Sample' : kind === 'product' ? 'New' : 'To find';
  return (
    <View style={[styles.tag, style, compact && styles.tagCompact]}>
      <AppText variant="caption" color={kind === 'product' && !sample ? 'onAccent' : 'text'} style={styles.tagText}>
        {label}
      </AppText>
    </View>
  );
}

/** Price line for a piece: owned 0 €, product its real (or sample) price, idea "up to" its share of the budget. */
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

/** Name to show for a piece: the product's own title, or the owned item's name, or "Black jeans" for an idea. */
export function pieceName(piece: LookPiece): string {
  if (piece.source.kind === 'product') return piece.source.product.title;
  if (piece.source.kind === 'idea') return ideaLabel(piece);
  return piece.item.name;
}

/** The picture of a piece, filling its parent: photo, cut-out, or an illustration for samples and ideas. */
export function PieceVisual({ piece, size }: { piece: LookPiece; size: number }) {
  const { source, item } = piece;
  if (source.kind === 'product' && source.product.image) {
    return <Image source={{ uri: source.product.image }} contentFit="contain" style={styles.inset} transition={150} />;
  }
  if (source.kind === 'owned') {
    return <ClothingImage path={imagePathOf(item as Partial<ClothingItem>)} fit="contain" style={styles.inset} />;
  }
  return (
    <View style={[styles.art, source.kind === 'idea' && styles.ideaArt]}>
      <GarmentArt kind={artFor(item.category)} color={swatchOf(item.primaryColor)} size={size} id={item.id} />
    </View>
  );
}

/** Lookbook board of the look: every piece in its own tile with who it belongs to and, if bought, its price. */
export function LookPreview({ look, aspectRatio = 1 }: { look: Look; aspectRatio?: number }) {
  const byId = new Map(look.pieces.map((p) => [p.item.id, p]));
  const allOwned = look.pieces.every((p) => p.source.kind === 'owned');
  return (
    <OutfitComposition
      pieces={look.pieces}
      aspectRatio={aspectRatio}
      renderPiece={(p: OutfitPiece) => {
        const piece = byId.get(p.item.id);
        if (!piece) return undefined;
        return (
          <>
            <PieceVisual piece={piece} size={p.role === 'shoes' || p.role === 'accessory' ? 90 : 150} />
            {allOwned ? null : (
              <View style={styles.cornerTag}>
                <SourceTag piece={piece} compact />
              </View>
            )}
            {piece.source.kind === 'product' ? (
              <View style={styles.pricePill}>
                <AppText variant="caption" style={styles.priceText}>
                  {euro(piece.source.product.price)}
                </AppText>
              </View>
            ) : null}
          </>
        );
      }}
    />
  );
}

/** Small square tile of one piece for lists. */
export function PieceThumb({ piece, size = 64 }: { piece: LookPiece; size?: number }) {
  return (
    <View style={[styles.thumb, { width: size, height: size }]}>
      <PieceVisual piece={piece} size={size * 0.8} />
    </View>
  );
}

/** One row per piece under a look: picture, name, shop or "in your closet", price. */
export function PieceList({ look }: { look: Look }) {
  const allOwned = look.pieces.every((p) => p.source.kind === 'owned');
  return (
    <View style={styles.list}>
      {look.pieces.map((p) => {
        const product = p.source.kind === 'product' ? p.source.product : null;
        const meta =
          p.source.kind === 'owned'
            ? allOwned
              ? ideaLabel(p)
              : 'In your closet'
            : product
              ? isSample(product)
                ? 'Sample piece · example price'
                : [
                    product.source,
                    product.shipping === null
                      ? 'shipping not stated'
                      : product.shipping === 0
                        ? 'free shipping'
                        : `+ ${euro(product.shipping)} shipping`,
                  ].join(' · ')
              : 'Piece to find';
        return (
          <View key={p.item.id} style={styles.row}>
            <PieceThumb piece={p} size={52} />
            <View style={styles.rowText}>
              <AppText variant="bodyStrong" numberOfLines={1}>
                {pieceName(p)}
              </AppText>
              <AppText variant="caption" color="textMuted" numberOfLines={1}>
                {meta}
              </AppText>
            </View>
            {allOwned ? null : (
              <View style={styles.rowEnd}>
                <SourceTag piece={p} compact />
                <AppText variant="caption" color={p.source.kind === 'owned' ? 'textMuted' : 'text'}>
                  {pieceCost(p)}
                </AppText>
              </View>
            )}
          </View>
        );
      })}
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
  if (look.pieces.some(sampleOf)) parts.push('example prices from the sample catalogue');
  if (c.ideas) {
    const each = look.pieces.find((p) => p.source.kind === 'idea')?.maxPrice;
    parts.push(
      `+ ${c.ideas} piece${c.ideas > 1 ? 's' : ''} to find${each != null ? ` (up to ${euro(each)}${c.ideas > 1 ? ' each' : ''})` : ''}`,
    );
  }
  return { headline: euro(c.total), detail: parts.join(' · ') };
}

const styles = StyleSheet.create({
  inset: { position: 'absolute', top: '7%', left: '7%', right: '7%', bottom: '7%', backgroundColor: 'transparent' },
  art: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    padding: '8%',
  },
  ideaArt: { opacity: 0.55 },
  cornerTag: { position: 'absolute', bottom: 6, left: 6 },
  pricePill: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(34,34,34,0.82)',
  },
  priceText: { color: colors.onInk, fontSize: 11, lineHeight: 15, fontWeight: '600' },
  tag: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.pill, alignSelf: 'flex-start' },
  tagCompact: { paddingHorizontal: 6, paddingVertical: 1 },
  tagText: { fontSize: 11, lineHeight: 15, fontWeight: '600' },
  tagOwned: { backgroundColor: colors.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  tagNew: { backgroundColor: colors.accent },
  tagSample: { backgroundColor: '#E6E1F0' },
  tagIdea: { backgroundColor: colors.accentSoft },
  thumb: {
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  list: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  rowText: { flex: 1, gap: 1 },
  rowEnd: { alignItems: 'flex-end', gap: 3 },
});
