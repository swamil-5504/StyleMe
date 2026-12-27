import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { GarmentArt, type ArtKind } from '@/components/illustrations/GarmentArt';
import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ScreenHeader';
import { SwipeDeck } from '@/features/discover/components/SwipeDeck';
import { useDiscoverFilters, type StylistTab } from '@/features/discover/filters';
import type { EmptyReason, Look } from '@/features/discover/generate';
import { extrasOf, useDiscover, useLookStore } from '@/features/discover/useDiscover';
import { OCCASIONS, SEASONS } from '@/features/profile/preferences';
import { useOutfitFeedbackMutation, useSaveOutfit, useSavedOutfits } from '@/features/stylist/useStylist';
import { colors, radius, shadow, spacing } from '@/theme/tokens';

const TABS: { id: StylistTab; label: string }[] = [
  { id: 'wardrobe', label: 'My wardrobe' },
  { id: 'explore', label: 'Explore fashion' },
];

function TabSwitch() {
  const tab = useDiscoverFilters((s) => s.tab);
  const setTab = useDiscoverFilters((s) => s.setTab);
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {TABS.map((t) => {
        const on = t.id === tab;
        return (
          <Pressable
            key={t.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => setTab(t.id)}
            style={[styles.tab, on && styles.tabOn]}>
            <AppText variant="bodyStrong" color={on ? 'text' : 'textMuted'}>
              {t.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const EMPTY: Record<EmptyReason, { title: string; description: string }> = {
  'nothing-selected': {
    title: 'Choose where pieces come from',
    description: 'Include your wardrobe items, new online products, or both.',
  },
  'no-pieces': {
    title: 'Nothing to combine yet',
    description: 'Add a few clothes to your closet (a top and bottoms, or a dress) and your looks appear here.',
  },
  'no-products-in-budget': {
    title: 'Nothing within your budget',
    description: 'No product fits this budget. Raise the budget or include your own clothes.',
  },
  'no-match': {
    title: 'No outfit fits these filters',
    description:
      'Nothing makes a good outfit with this budget, colour and piece choice. Loosen a filter and try again.',
  },
};

/** Generates a tab's looks and publishes them so the detail screen can open and edit them. */
function usePublish(mode: StylistTab) {
  const discover = useDiscover(mode, 8);
  const publish = useLookStore((s) => s.publish);
  const { result, filters, context } = discover;
  useEffect(() => {
    if (result && filters) publish(result, filters, context);
  }, [result, filters, context, publish]);
  return discover;
}

function WardrobeTab() {
  const { result, closet, loading, filters } = usePublish('wardrobe');
  const w = useDiscoverFilters((s) => s.wardrobe);
  const setWardrobe = useDiscoverFilters((s) => s.setWardrobe);
  const regenerate = useDiscoverFilters((s) => s.regenerateWardrobe);
  const shown = useDiscoverFilters((s) => s.wardrobeShown);
  const { data: saved = [] } = useSavedOutfits();
  const save = useSaveOutfit();
  const sendFeedback = useOutfitFeedbackMutation();
  const anchor = w.anchorItemId ? closet.find((i) => i.id === w.anchorItemId) : null;

  // The deck is a snapshot: feedback retrains the model, which must not reshuffle cards while swiping.
  // A new snapshot is taken when the filters, the closet or "Regenerate" change.
  const deckKey = JSON.stringify([w, shown, closet.length]);
  const [deck, setDeck] = useState<{ key: string; looks: Look[]; index: number } | null>(null);
  if (result && deck?.key !== deckKey) setDeck({ key: deckKey, looks: result.looks, index: 0 });
  const looks = deck?.key === deckKey ? deck.looks : [];
  const index = deck?.key === deckKey ? deck.index : 0;

  const savedIds = useMemo(() => new Set(saved.map((o) => o.signature)), [saved]);
  const ctx = { occasion: filters?.occasion ?? null, season: filters?.season ?? null };

  return (
    <View style={styles.tabBody}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {anchor ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Styling around ${anchor.name}. Remove`}
            onPress={() => setWardrobe({ anchorItemId: null })}
            style={styles.anchorChip}>
            <AppText variant="caption" color="onInk">
              With: {anchor.name}
            </AppText>
            <Icon name="close" size={12} color={colors.onInk} />
          </Pressable>
        ) : null}
        {SEASONS.map((s) => (
          <Chip
            key={s.id}
            label={s.label}
            selected={w.season === s.id}
            onPress={() => setWardrobe({ season: w.season === s.id ? null : s.id })}
          />
        ))}
        <View style={styles.chipDivider} />
        {OCCASIONS.map((o) => (
          <Chip
            key={o.id}
            label={o.label}
            selected={w.occasion === o.id}
            onPress={() => setWardrobe({ occasion: w.occasion === o.id ? null : o.id })}
          />
        ))}
      </ScrollView>

      {loading || !result ? (
        <AppText variant="body" color="textMuted" align="center" style={styles.loading}>
          Putting looks together…
        </AppText>
      ) : !looks.length ? (
        <EmptyState
          illustration={<GarmentArt kind="tee" color="#D9D4CC" size={96} id="empty-wardrobe" />}
          title={EMPTY[result.reason ?? 'no-match'].title}
          description={EMPTY[result.reason ?? 'no-match'].description}
          action={
            !closet.length ? (
              <Button label="Add clothing" variant="secondary" onPress={() => router.push('/clothing/add')} />
            ) : undefined
          }
        />
      ) : index >= looks.length ? (
        <View style={styles.done}>
          <AppText variant="title" align="center">
            That&apos;s all for now
          </AppText>
          <AppText variant="body" color="textMuted" align="center">
            Your likes and skips teach the stylist your taste. Get a fresh round of looks.
          </AppText>
          <Button label="New looks" onPress={() => regenerate(looks.map((l) => l.id))} />
          {shown.length ? (
            <Button
              label="Start over"
              variant="ghost"
              onPress={() => useDiscoverFilters.setState({ wardrobeShown: [] })}
            />
          ) : null}
        </View>
      ) : (
        <SwipeDeck
          looks={looks}
          index={index}
          savedIds={savedIds}
          onSwipe={(l, direction) => {
            sendFeedback.mutate({
              outfit: l.recommendation,
              type: direction === 'like' ? 'like' : 'dislike',
              context: ctx,
            });
            setDeck((d) => (d ? { ...d, index: d.index + 1 } : d));
          }}
          onSave={(l) => {
            if (!savedIds.has(l.id)) save.mutate({ outfit: l.recommendation, context: ctx, extras: extrasOf(l) });
          }}
          onOpen={(l) => router.push({ pathname: '/look/[id]', params: { id: l.id } })}
        />
      )}
    </View>
  );
}

const SOON: { kind: ArtKind; color: string }[] = [
  { kind: 'shirt', color: '#F4F1EA' },
  { kind: 'jacket', color: '#2B3A55' },
  { kind: 'trousers', color: '#C8B596' },
  { kind: 'sneakers', color: '#FFFFFF' },
];

/** Explore fashion is parked until real shop data is connected. No controls, so nothing pretends to work. */
function ComingSoon() {
  return (
    <View style={styles.soon}>
      <View style={styles.heroBoard}>
        {SOON.map((h, i) => (
          <View key={h.kind} style={styles.heroTile}>
            <GarmentArt kind={h.kind} color={h.color} size={72} id={`soon-${i}`} />
          </View>
        ))}
      </View>
      <AppText variant="overline" color="accent">
        Coming soon
      </AppText>
      <AppText variant="title" align="center">
        Explore fashion
      </AppText>
      <AppText variant="body" color="textMuted" align="center">
        New pieces from shops that deliver to Germany, matched with the clothes you own and kept within your budget.
      </AppText>
    </View>
  );
}

export default function Stylist() {
  const tab = useDiscoverFilters((s) => s.tab);
  return (
    <Screen>
      <ScreenHeader overline="AI Stylist" title={tab === 'wardrobe' ? 'Your looks' : 'Explore'} />
      <TabSwitch />
      {tab === 'wardrobe' ? <WardrobeTab /> : <ComingSoon />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    marginBottom: spacing.md,
  },
  tab: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  tabOn: { backgroundColor: colors.surfaceRaised, ...shadow.card },
  tabBody: { gap: spacing.md },
  chipRow: { gap: spacing.xs, paddingRight: spacing.xl, alignItems: 'center' },
  anchorChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingHorizontal: spacing.md,
    minHeight: 36,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
  },
  heroBoard: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    width: 208,
    padding: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    marginBottom: spacing.sm,
  },
  heroTile: {
    width: 92,
    height: 92,
    borderRadius: radius.md,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loading: { paddingVertical: spacing.xxxl },
  chipDivider: {
    width: StyleSheet.hairlineWidth,
    height: 24,
    backgroundColor: colors.border,
    marginHorizontal: spacing.xs,
  },
  soon: { gap: spacing.md, alignItems: 'center', paddingVertical: spacing.xxl, paddingHorizontal: spacing.lg },
  done: { gap: spacing.md, paddingVertical: spacing.xxl },
});
