import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { GarmentGlyph } from '@/components/illustrations/GarmentGlyph';
import { categoryFor } from '@/features/wardrobe/catalog';
import { ClothingImage } from '@/features/wardrobe/components/ClothingImage';
import type { ClothingItem } from '@/features/wardrobe/model';
import { OutfitComposition, imagePathOf } from '@/features/stylist/components/OutfitComposition';
import { ScoreBadge, ScoreBar } from '@/features/stylist/components/ScoreBadge';
import {
  useDeleteOutfit,
  useFavoriteOutfit,
  useOutfit,
  useOutfitFeedbackMutation,
  useRecommendationContext,
  useSaveOutfit,
  useSavedOutfits,
} from '@/features/stylist/useStylist';
import { FACTOR_LABELS } from '@/ml/recommendations/score';
import type { FactorKey, OutfitRole } from '@/ml/recommendations/types';
import { colors, radius, spacing } from '@/theme/tokens';
import { confirmDestructive } from '@/utils/dialogs';

const ROLE_LABEL: Record<OutfitRole, string> = {
  top: 'Top',
  bottom: 'Bottoms',
  dress: 'Dress',
  outerwear: 'Outer layer',
  shoes: 'Shoes',
  accessory: 'Accessory',
};
const FACTORS: FactorKey[] = ['color', 'compatibility', 'style', 'formality', 'season'];

export default function OutfitDetail() {
  const { signature } = useLocalSearchParams<{ signature: string }>();
  const context = useRecommendationContext();
  const { outfit, items, isLoading, engine } = useOutfit(signature, context);
  const { data: saved = [] } = useSavedOutfits();
  const savedOutfit = saved.find((o) => o.signature === signature);
  const save = useSaveOutfit();
  const remove = useDeleteOutfit();
  const favorite = useFavoriteOutfit();
  const feedback = useOutfitFeedbackMutation();
  const [replacing, setReplacing] = useState<OutfitRole | null>(null);

  const alternatives = useMemo(
    () => (outfit && replacing ? engine.alternatives(outfit, replacing, items, context).slice(0, 12) : []),
    [outfit, replacing, engine, items, context],
  );

  if (isLoading) return null;
  if (!outfit) {
    return (
      <View style={styles.root}>
        <EmptyState
          illustration={<GarmentGlyph kind="tee" size={96} />}
          title="Outfit not available"
          description="One of its pieces is no longer in your closet."
          action={<Button label="Back" variant="secondary" onPress={() => router.back()} />}
        />
      </View>
    );
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
      <Stack.Screen options={{ title: savedOutfit?.name ?? outfit.title }} />
      <OutfitComposition pieces={outfit.pieces} aspectRatio={0.95} />

      <View style={styles.header}>
        <ScoreBadge score={outfit.scores.overall} />
        <AppText variant="title">{savedOutfit?.name ?? outfit.title}</AppText>
        <AppText variant="body">{outfit.explanation}</AppText>
        {outfit.scores.personal !== null ? (
          <AppText variant="caption" color="textMuted">
            Includes what StyleMe learned from your likes ({Math.round(outfit.scores.personal * 100)}% match with your
            taste).
          </AppText>
        ) : null}
      </View>

      <View style={styles.actions}>
        {savedOutfit ? (
          <>
            <Button
              label={savedOutfit.isFavorite ? 'Remove from favourites' : 'Add to favourites'}
              variant="secondary"
              onPress={() => favorite.mutate({ id: savedOutfit.id, favorite: !savedOutfit.isFavorite })}
            />
            <Button
              label="Remove from saved"
              variant="ghost"
              onPress={() =>
                confirmDestructive('Remove this outfit?', 'The clothes stay in your closet.', 'Remove', () =>
                  remove.mutate(savedOutfit.id),
                )
              }
            />
          </>
        ) : (
          <Button label="Save outfit" loading={save.isPending} onPress={() => save.mutate({ outfit, context })} />
        )}
        <View style={styles.feedbackRow}>
          <Button
            label="I like this"
            variant="secondary"
            onPress={() => feedback.mutate({ outfit, type: 'like', context })}
          />
          <Button
            label="Not for me"
            variant="ghost"
            onPress={() => {
              feedback.mutate({ outfit, type: 'dislike', context });
              router.back();
            }}
          />
        </View>
      </View>

      <View style={styles.section}>
        <AppText variant="heading">Why it works</AppText>
        {FACTORS.map((k) => {
          const f = outfit.scores.factors[k];
          return (
            <View key={k} style={styles.factor}>
              <ScoreBar label={FACTOR_LABELS[k]} score={f.score} />
              {f.reasons.map((r) => (
                <AppText key={r} variant="caption" color="textMuted">
                  + {r}
                </AppText>
              ))}
              {f.caveats.map((c) => (
                <AppText key={c} variant="caption" color="danger">
                  − {c}
                </AppText>
              ))}
            </View>
          );
        })}
        <AppText variant="caption" color="textMuted">
          Overall = 30% colour + 25% compatibility + 20% style + 15% formality + 10% season
          {outfit.scores.personal !== null ? ', blended with your personal taste model' : ''}.
        </AppText>
      </View>

      <View style={styles.section}>
        <AppText variant="heading">Pieces</AppText>
        {outfit.pieces.map((p) => (
          <View key={p.item.id} style={styles.piece}>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel={`${p.item.name}, open item`}
              style={styles.pieceMain}
              onPress={() => router.push({ pathname: '/clothing/[id]', params: { id: p.item.id } })}>
              <ClothingImage path={imagePathOf(p.item as Partial<ClothingItem>)} fit="contain" style={styles.thumb} />
              <View style={styles.flex}>
                <AppText variant="overline" color="textMuted">
                  {ROLE_LABEL[p.role]}
                </AppText>
                <AppText variant="bodyStrong">{p.item.name}</AppText>
                <AppText variant="caption" color="textMuted">
                  {categoryFor(p.item.category)?.label}
                </AppText>
              </View>
            </Pressable>
            <Button
              label={replacing === p.role ? 'Close' : 'Replace'}
              variant="ghost"
              onPress={() => setReplacing(replacing === p.role ? null : p.role)}
            />
            {replacing === p.role ? (
              alternatives.length ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.alts}>
                  {alternatives.map((alt) => {
                    const swapped = alt.pieces.find((x) => x.role === p.role)!.item;
                    return (
                      <Pressable
                        key={alt.signature}
                        accessibilityRole="button"
                        accessibilityLabel={`Use ${swapped.name}, score ${Math.round(alt.scores.overall)}`}
                        onPress={() => {
                          setReplacing(null);
                          feedback.mutate({ outfit, type: 'replace', context });
                          router.setParams({ signature: alt.signature });
                        }}
                        style={styles.alt}>
                        <ClothingImage
                          path={imagePathOf(swapped as Partial<ClothingItem>)}
                          fit="contain"
                          style={styles.altImage}
                        />
                        <AppText variant="caption" numberOfLines={1}>
                          {swapped.name}
                        </AppText>
                        <AppText
                          variant="caption"
                          color={alt.scores.overall >= outfit.scores.overall ? 'success' : 'textMuted'}>
                          {Math.round(alt.scores.overall)} ({alt.scores.overall >= outfit.scores.overall ? '+' : ''}
                          {Math.round(alt.scores.overall - outfit.scores.overall)})
                        </AppText>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : (
                <AppText variant="caption" color="textMuted">
                  No other {ROLE_LABEL[p.role].toLowerCase()} in your closet yet.
                </AppText>
              )
            ) : null}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.xl, gap: spacing.xl, paddingBottom: spacing.xxxl },
  header: { gap: spacing.sm },
  actions: { gap: spacing.sm },
  feedbackRow: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'center' },
  section: { gap: spacing.md },
  factor: { gap: spacing.xs },
  piece: {
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
  pieceMain: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  thumb: { width: 72, height: 90, borderRadius: radius.md },
  flex: { flex: 1, gap: 2 },
  alts: { gap: spacing.md, paddingRight: spacing.xl },
  alt: { width: 96, gap: spacing.xs },
  altImage: { width: 96, height: 120, borderRadius: radius.md },
});
