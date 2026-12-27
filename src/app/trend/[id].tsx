import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { FormMessage } from '@/components/FormMessage';
import { Screen } from '@/components/Screen';
import { PhotoCrop } from '@/features/copylook/components/PhotoCrop';
import { matchLook, ownedCount, type MatchLevel, type PieceMatch } from '@/features/copylook/match';
import { lensUrl, shopQuery, type TrendLook, type TrendPiece, type TrendProduct } from '@/features/copylook/trends';
import { outfitOf, useShopListings, useTrends } from '@/features/copylook/useCopyLook';
import { extrasOf, useEngines } from '@/features/discover/useDiscover';
import { openProduct, ProductCard } from '@/features/shopping/components/ProductCard';
import { SHOPS } from '@/features/shopping/shops';
import { useRecommendationContext, useSavedOutfits, useSaveOutfit } from '@/features/stylist/useStylist';
import { ClothingImage } from '@/features/wardrobe/components/ClothingImage';
import type { ClothingItem } from '@/features/wardrobe/model';
import { useWardrobeItems } from '@/features/wardrobe/useWardrobe';
import { colors, radius, shadow, spacing } from '@/theme/tokens';

type Mode = 'closet' | 'buy';
const MODES: { id: Mode; label: string }[] = [
  { id: 'closet', label: 'Use my clothes' },
  { id: 'buy', label: 'Buy the look' },
];
const TILE = 88;
const LEVEL: Record<MatchLevel, string> = {
  match: 'Yours · great match',
  close: 'Yours · close to it',
  swap: 'Yours · different, but goes with this look',
};

const photoOf = (i: ClothingItem) => i.thumbnailPath ?? i.previewImagePath ?? i.originalImagePath;

/** Buying order: missing pieces, then stand-ins, then pieces the user has. */
const rank = ({ best }: PieceMatch) => (!best ? 0 : best.level === 'swap' ? 1 : 2);

/** The garment as worn in the look's photo. */
function PieceTile({ look, piece }: { look: TrendLook; piece: TrendPiece }) {
  return <PhotoCrop photo={look.photo} box={piece.box} size={TILE} label={piece.label} />;
}

function ClosetPiece({
  look,
  match,
  onChoose,
  onBuy,
}: {
  look: TrendLook;
  match: PieceMatch<ClothingItem>;
  onChoose: (itemId: string) => void;
  onBuy: () => void;
}) {
  const { piece, best, options } = match;
  const others = options.filter((o) => o.item.id !== best?.item.id).slice(0, 6);
  return (
    <View style={styles.piece}>
      <View style={styles.pair}>
        <PieceTile look={look} piece={piece} />
        <View style={styles.flex}>
          <AppText variant="caption" color="textMuted">
            In the look
          </AppText>
          <AppText variant="bodyStrong">{piece.label}</AppText>
        </View>
      </View>
      {best ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Yours: ${best.item.name}. Open in closet`}
          onPress={() => router.push({ pathname: '/clothing/[id]', params: { id: best.item.id } })}
          style={styles.pair}>
          <ClothingImage path={photoOf(best.item)} fit="contain" style={styles.tile} />
          <View style={styles.flex}>
            <AppText variant="caption" color={best.level === 'match' ? 'success' : 'accent'}>
              {LEVEL[best.level]}
            </AppText>
            <AppText variant="bodyStrong" numberOfLines={2}>
              {best.item.name}
            </AppText>
          </View>
        </Pressable>
      ) : (
        <View style={styles.missing}>
          <AppText variant="body" color="textMuted" style={styles.flex}>
            Nothing like this in your closet yet.
          </AppText>
          <Button label="Find it" variant="secondary" fullWidth={false} onPress={onBuy} />
        </View>
      )}
      {others.length ? (
        <View style={styles.others}>
          <AppText variant="caption" color="textMuted">
            Or use
          </AppText>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {others.map(({ item }) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={`Use ${item.name} instead`}
                onPress={() => onChoose(item.id)}>
                <ClothingImage path={photoOf(item)} fit="contain" style={styles.small} />
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

function BuyPiece({ look, match }: { look: TrendLook; match: PieceMatch<ClothingItem> }) {
  const { piece, best } = match;
  const listings = useShopListings(look, piece);
  const query = shopQuery(look, piece);
  return (
    <View style={styles.piece}>
      <View style={styles.pair}>
        <PieceTile look={look} piece={piece} />
        <View style={styles.flex}>
          <AppText variant="caption" color={best ? 'success' : 'textMuted'}>
            {best ? `${best.level === 'swap' ? 'Or wear' : 'Similar to'} your ${best.item.name}` : 'In the look'}
          </AppText>
          <AppText variant="bodyStrong">{piece.label}</AppText>
        </View>
      </View>
      {listings.data?.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
      <View style={styles.others}>
        <AppText variant="caption" color="textMuted">
          Similar pieces in shops
        </AppText>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
          {SHOPS.map((shop) => (
            <Pressable
              key={shop.id}
              accessibilityRole="link"
              accessibilityLabel={`Search ${shop.name} for ${piece.label}`}
              onPress={() => openProduct(shop.url({ query, maxPrice: null }))}
              style={({ pressed }) => [styles.shop, pressed && styles.pressed]}>
              <AppText variant="caption">{shop.name}</AppText>
            </Pressable>
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

/** A product the magazine lists with the photo, opened in the shop it links to. */
function MagazinePick({ product }: { product: TrendProduct }) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${[product.brand, product.title].filter(Boolean).join(' ')}. Open in the shop`}
      onPress={() => openProduct(product.url)}
      style={({ pressed }) => [styles.pick, pressed && styles.pressed]}>
      <Image source={product.image ? { uri: product.image } : null} contentFit="contain" style={styles.pickImage} />
      {product.brand ? (
        <AppText variant="caption" color="textMuted" numberOfLines={1}>
          {product.brand}
        </AppText>
      ) : null}
      <AppText variant="caption" numberOfLines={2}>
        {product.title}
      </AppText>
    </Pressable>
  );
}

export default function TrendDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { looks, searching } = useTrends();
  const look = looks.find((l) => l.id === id);
  if (!look && searching) return <Screen edges={[]}>{null}</Screen>;
  if (!look) {
    return (
      <Screen edges={[]}>
        <EmptyState
          title="Look not found"
          description="This look is no longer in the trends."
          action={<Button label="See all looks" variant="secondary" onPress={() => router.navigate('/copy-look')} />}
        />
      </Screen>
    );
  }
  return <TrendView key={look.id} look={look} />;
}

function TrendView({ look }: { look: TrendLook }) {
  const { data: closet = [] } = useWardrobeItems();
  const { data: saved = [] } = useSavedOutfits();
  const context = useRecommendationContext();
  const { engine } = useEngines();
  const save = useSaveOutfit();
  const [mode, setMode] = useState<Mode>('closet');
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const matches = useMemo(() => matchLook(look.pieces, closet, chosen), [look, closet, chosen]);
  const outfit = useMemo(() => outfitOf(look, matches, engine, context), [look, matches, engine, context]);
  const owned = ownedCount(matches);
  const total = look.pieces.length;
  const covered = matches.filter((m) => m.best).length;
  const isSaved = !!outfit && saved.some((o) => o.signature === outfit.id);
  // The pieces the user still needs come first when buying.
  const toBuy = [...matches].sort((a, b) => rank(a) - rank(b));

  return (
    <Screen edges={[]}>
      <Image
        source={{ uri: look.photo.url }}
        contentFit="cover"
        accessibilityLabel={`Model wearing: ${look.pieces.map((p) => p.label).join(', ')}`}
        style={[styles.hero, { aspectRatio: Math.max(look.photo.aspect, 0.66) }]}
      />
      <View style={styles.intro}>
        <AppText variant="title" accessibilityRole="header">
          {look.title}
        </AppText>
        <AppText variant="body" color="textMuted">
          {look.summary}
        </AppText>
        <Pressable accessibilityRole="link" hitSlop={8} onPress={() => openProduct(look.articleUrl)}>
          <AppText variant="caption" color="accent">
            Photo and article: {look.source},{' '}
            {new Date(look.published).toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}
          </AppText>
        </Pressable>
      </View>

      <View style={styles.tabs} accessibilityRole="tablist">
        {MODES.map((m) => (
          <Pressable
            key={m.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === m.id }}
            onPress={() => setMode(m.id)}
            style={[styles.tab, mode === m.id && styles.tabOn]}>
            <AppText variant="bodyStrong" color={mode === m.id ? 'text' : 'textMuted'}>
              {m.label}
            </AppText>
          </Pressable>
        ))}
      </View>

      {mode === 'closet' ? (
        <View style={styles.list}>
          <AppText variant="heading">
            {owned === total
              ? 'You can wear this look today'
              : covered === total
                ? 'You can wear your version today'
                : `You have ${owned} of ${total} pieces`}
          </AppText>
          {matches.map((m) => (
            <ClosetPiece
              key={m.piece.id}
              look={look}
              match={m}
              onChoose={(itemId) => setChosen((c) => ({ ...c, [m.piece.id]: itemId }))}
              onBuy={() => setMode('buy')}
            />
          ))}
          {save.isError ? <FormMessage tone="error" message="Could not save the outfit. Please try again." /> : null}
          {covered > 0 && outfit ? (
            <Button
              label={isSaved ? 'Saved' : 'Save this outfit'}
              disabled={isSaved}
              loading={save.isPending}
              onPress={() => save.mutate({ outfit: outfit.recommendation, context, extras: extrasOf(outfit) })}
            />
          ) : null}
        </View>
      ) : (
        <View style={styles.list}>
          {look.products.length ? (
            <View style={styles.others}>
              <AppText variant="heading">Picked by {look.source}</AppText>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
                {look.products.map((p) => (
                  <MagazinePick key={p.url} product={p} />
                ))}
              </ScrollView>
            </View>
          ) : null}
          <Button
            label="Find these exact clothes"
            accessibilityHint="Opens Google Lens with this photo"
            onPress={() => openProduct(lensUrl(look.photo.url))}
          />
          <AppText variant="caption" color="textMuted">
            Google Lens looks for the clothes in the photo and shows the closest ones when the original is not on sale.
          </AppText>
          {toBuy.map((m) => (
            <BuyPiece key={m.piece.id} look={look} match={m} />
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: { width: '100%', borderRadius: radius.xl, backgroundColor: colors.garmentBackdrop },
  intro: { gap: spacing.sm, marginVertical: spacing.lg },
  pick: { width: 132, gap: spacing.xxs },
  pickImage: { width: 132, height: 164, borderRadius: radius.md, backgroundColor: '#FFFFFF', marginBottom: spacing.xs },
  tabs: {
    flexDirection: 'row',
    padding: spacing.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    marginBottom: spacing.lg,
  },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  tabOn: { backgroundColor: colors.surfaceRaised, ...shadow.card },
  list: { gap: spacing.md },
  piece: { gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, backgroundColor: colors.surfaceRaised },
  pair: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  tile: { width: TILE, height: TILE, borderRadius: radius.md },
  small: { width: 56, height: 56, borderRadius: radius.sm },
  missing: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  others: { gap: spacing.sm },
  row: { gap: spacing.sm },
  shop: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
  },
  pressed: { opacity: 0.7 },
});
