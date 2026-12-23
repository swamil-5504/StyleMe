import { router } from 'expo-router';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { EmptyState } from '@/components/EmptyState';
import { GarmentGlyph } from '@/components/illustrations/GarmentGlyph';
import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ScreenHeader';
import { Segmented } from '@/components/Segmented';
import { OCCASIONS, SEASONS } from '@/features/profile/preferences';
import { WebPanel } from '@/features/shopping/components/WebPanel';
import { useWebSearch } from '@/features/shopping/store';
import { useStylistContext } from '@/features/stylist/context';
import { OutfitCard } from '@/features/stylist/components/OutfitCard';
import {
  useOutfitFeedback,
  useOutfitFeedbackMutation,
  useRecommendationContext,
  useRecommendations,
  useSaveOutfit,
  useSavedOutfits,
} from '@/features/stylist/useStylist';
import { wardrobeStats } from '@/features/wardrobe/query';
import type { Recommendation } from '@/ml/recommendations/types';
import { spacing } from '@/theme/tokens';

function ChipRow({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {children}
    </ScrollView>
  );
}

export default function Stylist() {
  const mode = useWebSearch((s) => s.mode);
  const setMode = useWebSearch((s) => s.setMode);
  return (
    <Screen>
      <ScreenHeader
        overline="AI Stylist"
        title={mode === 'wardrobe' ? 'Outfits from your closet' : 'Check on web'}
        subtitle={
          mode === 'wardrobe'
            ? 'Every outfit uses only clothes you own, scored on colour, fit, style, formality and season.'
            : 'Real products from shops that deliver to Germany, within your price limit. Nothing is added to your closet unless you add it.'
        }
      />
      <View style={styles.mode}>
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: 'wardrobe', label: 'My wardrobe' },
            { value: 'web', label: 'Check on web' },
          ]}
        />
      </View>
      {mode === 'wardrobe' ? <WardrobeStylist /> : <WebPanel />}
    </Screen>
  );
}

function WardrobeStylist() {
  const { occasion, season, shown, setOccasion, setSeason, setShown } = useStylistContext();
  const context = useRecommendationContext();
  const { data: outfits, isLoading, items } = useRecommendations(context, 8, shown);
  const { data: saved = [] } = useSavedOutfits();
  const { data: feedback = [] } = useOutfitFeedback();
  const save = useSaveOutfit();
  const sendFeedback = useOutfitFeedbackMutation();

  const savedSignatures = useMemo(() => new Set(saved.map((o) => o.signature)), [saved]);
  const liked = useMemo(() => {
    const latest = new Map<string, string>();
    for (const f of feedback) latest.set(f.signature, f.type);
    return new Set([...latest].filter(([, t]) => t === 'like').map(([s]) => s));
  }, [feedback]);

  const stats = wardrobeStats(items);
  const hasTops = stats.byGroup.tops > 0 && stats.byGroup.bottoms > 0;
  const canStyle = hasTops || stats.byGroup.dresses > 0;

  const open = (o: Recommendation) =>
    router.push({ pathname: '/outfit/[signature]', params: { signature: o.signature } });

  return (
    <>
      <View style={styles.filters}>
        <AppText variant="overline" color="textMuted">
          Occasion
        </AppText>
        <ChipRow>
          <Chip label="Any" selected={occasion === null} onPress={() => setOccasion(null)} />
          {OCCASIONS.map((o) => (
            <Chip key={o.id} label={o.label} selected={occasion === o.id} onPress={() => setOccasion(o.id)} />
          ))}
        </ChipRow>
        <AppText variant="overline" color="textMuted">
          Season
        </AppText>
        <ChipRow>
          <Chip label="Any" selected={season === null} onPress={() => setSeason(null)} />
          {SEASONS.map((s) => (
            <Chip key={s.id} label={s.label} selected={season === s.id} onPress={() => setSeason(s.id)} />
          ))}
        </ChipRow>
      </View>

      {isLoading ? null : !canStyle ? (
        <EmptyState
          illustration={<GarmentGlyph kind="trousers" size={104} />}
          title="A few more pieces needed"
          description="The stylist needs at least one top and one bottom, or a dress. Add shoes too for complete outfits."
          action={<Button label="Add clothing" variant="secondary" onPress={() => router.push('/clothing/add')} />}
        />
      ) : !outfits?.length ? (
        <EmptyState
          illustration={<GarmentGlyph kind="trousers" size={104} />}
          title="No outfits for this filter"
          description="Nothing in your closet fits this combination of occasion and season. Try another filter."
        />
      ) : (
        <View style={styles.list}>
          {outfits.map((o) => (
            <OutfitCard
              key={o.signature}
              outfit={o}
              saved={savedSignatures.has(o.signature)}
              liked={liked.has(o.signature)}
              onOpen={() => open(o)}
              onSave={() => {
                if (!savedSignatures.has(o.signature)) save.mutate({ outfit: o, context });
              }}
              onLike={() => sendFeedback.mutate({ outfit: o, type: 'like', context })}
              onDislike={() => sendFeedback.mutate({ outfit: o, type: 'dislike', context })}
            />
          ))}
          <Button
            label="Show different outfits"
            variant="secondary"
            onPress={() => setShown([...new Set([...shown, ...outfits.map((o) => o.signature)])])}
          />
          {shown.length ? <Button label="Start over" variant="ghost" onPress={() => setShown([])} /> : null}
          {stats.byGroup.shoes === 0 ? (
            <AppText variant="caption" color="textMuted" align="center">
              Add shoes to your closet to get complete outfits.
            </AppText>
          ) : null}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  mode: { marginBottom: spacing.xl },
  filters: { gap: spacing.sm, marginBottom: spacing.xl },
  chips: { gap: spacing.sm, paddingRight: spacing.xl },
  list: { gap: spacing.xl, paddingBottom: spacing.xxl },
});
