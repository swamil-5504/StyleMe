import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Chip, ChipGroup } from '@/components/Chip';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { GarmentGlyph } from '@/components/illustrations/GarmentGlyph';
import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ScreenHeader';
import { LookPreview } from '@/features/discover/components/LookPieces';
import { lookFromSaved, useEngines } from '@/features/discover/useDiscover';
import { OCCASIONS } from '@/features/profile/preferences';
import { euro } from '@/features/shopping/components/ProductCard';
import { OutfitComposition } from '@/features/stylist/components/OutfitComposition';
import { outfitFromSignature, useSavedOutfits } from '@/features/stylist/useStylist';
import { useWardrobeItems } from '@/features/wardrobe/useWardrobe';
import { colors, radius, shadow, spacing } from '@/theme/tokens';

const occasionLabel = (id: string | null) => OCCASIONS.find((o) => o.id === id)?.label;

export default function Saved() {
  const { data: outfits = [], isLoading } = useSavedOutfits();
  const { data: items = [] } = useWardrobeItems();
  const [favouritesOnly, setFavouritesOnly] = useState(false);
  const { engine } = useEngines();

  const cards = useMemo(
    () =>
      outfits
        .filter((o) => !favouritesOnly || o.isFavorite)
        .map((o) => {
          // Looks with new pieces (shop products, ideas) are rebuilt from their saved snapshot.
          const look = o.extras.length ? lookFromSaved(o, items, engine) : null;
          return { outfit: o, look, pieces: look ? look.pieces : outfitFromSignature(o.signature, items) };
        })
        .filter((c) => c.pieces !== null),
    [outfits, items, favouritesOnly, engine],
  );

  return (
    <Screen edges={[]}>
      <ScreenHeader overline="Collection" title="Saved outfits" />
      {isLoading ? null : outfits.length === 0 ? (
        <EmptyState
          illustration={<GarmentGlyph kind="shoe" size={104} />}
          title="Nothing saved"
          description="Save looks from the AI Stylist and they will be kept here, with the prices and links of any new pieces."
          action={<Button label="Open AI Stylist" variant="secondary" onPress={() => router.navigate('/stylist')} />}
        />
      ) : (
        <>
          <ChipGroup>
            <Chip
              label={`All · ${outfits.length}`}
              selected={!favouritesOnly}
              onPress={() => setFavouritesOnly(false)}
            />
            <Chip
              label={`Favourites · ${outfits.filter((o) => o.isFavorite).length}`}
              selected={favouritesOnly}
              onPress={() => setFavouritesOnly(true)}
            />
          </ChipGroup>
          <View style={styles.grid}>
            {cards.map(({ outfit, pieces, look }) => (
              <Pressable
                key={outfit.id}
                accessibilityRole="button"
                accessibilityLabel={`${outfit.name}${outfit.isFavorite ? ', favourite' : ''}`}
                onPress={() =>
                  look
                    ? router.push({ pathname: '/look/[id]', params: { id: outfit.signature } })
                    : router.push({ pathname: '/outfit/[signature]', params: { signature: outfit.signature } })
                }
                style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
                {look ? (
                  <LookPreview look={look} aspectRatio={0.9} />
                ) : (
                  <OutfitComposition pieces={pieces!} aspectRatio={0.9} />
                )}
                <View style={styles.body}>
                  <View style={styles.titleRow}>
                    <AppText variant="bodyStrong" numberOfLines={1} style={styles.flex}>
                      {outfit.name}
                    </AppText>
                    {outfit.isFavorite ? <Icon name="heart-fill" size={16} color={colors.accent} /> : null}
                  </View>
                  <AppText variant="caption" color="textMuted" numberOfLines={1}>
                    {[
                      outfit.overallScore !== null ? `${Math.round(outfit.overallScore)} match` : null,
                      occasionLabel(outfit.occasion),
                      `${pieces!.length} pieces`,
                      look && look.cost.total > 0 ? euro(look.cost.total) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </AppText>
                </View>
              </Pressable>
            ))}
          </View>
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, marginTop: spacing.lg, paddingBottom: spacing.xxl },
  card: {
    width: '48%',
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.lg,
    padding: spacing.sm,
    ...shadow.card,
  },
  pressed: { opacity: 0.85 },
  body: { gap: 2, paddingHorizontal: spacing.xs, paddingTop: spacing.sm },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  flex: { flex: 1 },
});
