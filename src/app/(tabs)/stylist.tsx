import { router } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { GarmentArt, type ArtKind } from '@/components/illustrations/GarmentArt';
import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ScreenHeader';
import { BudgetPicker, GenderPicker, SourceSwitches } from '@/features/discover/components/FilterControls';
import { LookCard } from '@/features/discover/components/LookCard';
import { activeFilterCount, useDiscoverFilters, type StylistTab } from '@/features/discover/filters';
import type { EmptyReason, Look } from '@/features/discover/generate';
import { extrasOf, useDiscover, useLookStore, type WebState } from '@/features/discover/useDiscover';
import { AESTHETICS, OCCASIONS, SEASONS } from '@/features/profile/preferences';
import {
  useOutfitFeedback,
  useOutfitFeedbackMutation,
  useSaveOutfit,
  useSavedOutfits,
} from '@/features/stylist/useStylist';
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

/** Cards for generated looks, with save / like / feedback, and Regenerate below. */
function Looks({
  looks,
  occasion,
  season,
  onRegenerate,
  onStartOver,
}: {
  looks: Look[];
  occasion: string | null;
  season: string | null;
  onRegenerate: () => void;
  onStartOver?: () => void;
}) {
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
  const ctx = { occasion, season };
  return (
    <View style={styles.list}>
      {looks.map((l) => (
        <LookCard
          key={l.id}
          look={l}
          saved={savedSignatures.has(l.id)}
          liked={liked.has(l.id)}
          onOpen={() => router.push({ pathname: '/look/[id]', params: { id: l.id } })}
          onSave={() => {
            if (!savedSignatures.has(l.id))
              save.mutate({ outfit: l.recommendation, context: ctx, extras: extrasOf(l) });
          }}
          onLike={() => sendFeedback.mutate({ outfit: l.recommendation, type: 'like', context: ctx })}
          onDislike={() => sendFeedback.mutate({ outfit: l.recommendation, type: 'dislike', context: ctx })}
        />
      ))}
      <Button label="Regenerate" onPress={onRegenerate} />
      {onStartOver ? <Button label="Start over" variant="ghost" onPress={onStartOver} /> : null}
    </View>
  );
}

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
  const { result, closet, loading } = usePublish('wardrobe');
  const w = useDiscoverFilters((s) => s.wardrobe);
  const setWardrobe = useDiscoverFilters((s) => s.setWardrobe);
  const regenerate = useDiscoverFilters((s) => s.regenerateWardrobe);
  const shown = useDiscoverFilters((s) => s.wardrobeShown);
  const anchor = w.anchorItemId ? closet.find((i) => i.id === w.anchorItemId) : null;
  const looks = result?.looks ?? [];

  return (
    <View style={styles.tabBody}>
      <AppText variant="body" color="textMuted">
        Outfits made only from clothes you own.
      </AppText>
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
        {OCCASIONS.map((o) => (
          <Chip
            key={o.id}
            label={o.label}
            selected={w.occasion === o.id}
            onPress={() => setWardrobe({ occasion: w.occasion === o.id ? null : o.id })}
          />
        ))}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {SEASONS.map((s) => (
          <Chip
            key={s.id}
            label={s.label}
            selected={w.season === s.id}
            onPress={() => setWardrobe({ season: w.season === s.id ? null : s.id })}
          />
        ))}
        {AESTHETICS.map((a) => (
          <Chip
            key={a.id}
            label={a.label}
            selected={w.style === a.id}
            onPress={() => setWardrobe({ style: w.style === a.id ? null : a.id })}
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
      ) : (
        <Looks
          looks={looks}
          occasion={w.occasion}
          season={w.season}
          onRegenerate={() => regenerate(looks.map((l) => l.id))}
          onStartOver={shown.length ? () => useDiscoverFilters.setState({ wardrobeShown: [] }) : undefined}
        />
      )}
    </View>
  );
}

function SourceNotice({ web }: { web: WebState }) {
  if (web.kind === 'off' || web.kind === 'loading') return null;
  if (web.kind === 'live') {
    return (
      <AppText variant="caption" color="textMuted">
        New pieces are real products from {web.providers.join(', ')}, with the shop&apos;s price, photo and link.
      </AppText>
    );
  }
  const reason = {
    'not-paired': 'Pair your PC to load real products.',
    'no-provider': 'Connect a product feed or eBay on your PC for real products.',
    'pc-offline': 'Your PC is not answering.',
    'search-failed': `The shop search failed${web.message ? ` (${web.message})` : ''}.`,
  }[web.why];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(web.why === 'not-paired' ? '/processing' : '/shop-setup')}
      style={styles.notice}>
      <View style={styles.sampleBadge}>
        <AppText variant="caption" style={styles.bold}>
          Sample
        </AppText>
      </View>
      <AppText variant="caption" style={styles.flex}>
        Showing the sample catalogue: illustrated pieces with example prices, not real products. {reason}
      </AppText>
      <AppText variant="caption" color="accent" style={styles.bold}>
        {web.why === 'not-paired' ? 'Pair' : 'Set up'}
      </AppText>
    </Pressable>
  );
}

const HERO: { kind: ArtKind; color: string }[] = [
  { kind: 'shirt', color: '#F4F1EA' },
  { kind: 'jacket', color: '#2B3A55' },
  { kind: 'trousers', color: '#C8B596' },
  { kind: 'sneakers', color: '#FFFFFF' },
];

function ExploreTab() {
  const { result, web, loading, filters: applied } = usePublish('explore');
  const draft = useDiscoverFilters((s) => s.filters);
  const generate = useDiscoverFilters((s) => s.generate);
  const regenerate = useDiscoverFilters((s) => s.regenerate);
  const startOver = useDiscoverFilters((s) => s.startOver);
  const shown = useDiscoverFilters((s) => s.shown);
  // Count only the filters that live in the sheet (the panel shows the rest itself).
  const more = activeFilterCount({ ...draft, budget: 50, gender: null, useWardrobe: true, useWeb: true });
  const changed = !!applied && JSON.stringify(applied) !== JSON.stringify(draft);
  const looks = result?.looks ?? [];

  return (
    <View style={styles.tabBody}>
      <View style={styles.panel}>
        <View style={styles.panelRow}>
          <AppText variant="overline" color="textMuted">
            Clothing
          </AppText>
          <GenderPicker />
        </View>
        <View style={styles.panelSection}>
          <AppText variant="overline" color="textMuted">
            Maximum to spend
          </AppText>
          <BudgetPicker />
        </View>
        <SourceSwitches />
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/stylist-filters')}
          style={({ pressed }) => [styles.moreRow, pressed && styles.pressed]}>
          <Icon name="sliders" size={18} color={colors.text} />
          <AppText variant="bodyStrong" style={styles.flex}>
            Occasion, style, pieces, colours, season
          </AppText>
          {more ? (
            <View style={styles.countBadge}>
              <AppText variant="caption" color="onInk" style={styles.bold}>
                {more}
              </AppText>
            </View>
          ) : null}
          <Icon name="forward" size={16} color={colors.textMuted} />
        </Pressable>
        <Button label={applied ? 'Generate new outfits' : 'Generate outfits'} onPress={generate} />
        {changed ? (
          <AppText variant="caption" color="textMuted" align="center">
            Filters changed: generate to update the looks.
          </AppText>
        ) : null}
      </View>

      {!applied ? (
        <View style={styles.hero}>
          <View style={styles.heroBoard}>
            {HERO.map((h, i) => (
              <View key={h.kind} style={styles.heroTile}>
                <GarmentArt kind={h.kind} color={h.color} size={72} id={`hero-${i}`} />
              </View>
            ))}
          </View>
          <AppText variant="title" align="center">
            New looks, on your budget
          </AppText>
          <AppText variant="body" color="textMuted" align="center">
            Set your filters and generate. Looks can mix clothes you own (0 €) with new pieces, and never cost more than
            your budget.
          </AppText>
        </View>
      ) : (
        <>
          <SourceNotice web={web} />
          {loading || !result ? (
            <AppText variant="body" color="textMuted" align="center" style={styles.loading}>
              {web.kind === 'loading' ? 'Checking shops for pieces within your budget…' : 'Putting looks together…'}
            </AppText>
          ) : !looks.length ? (
            <EmptyState
              illustration={<GarmentArt kind="jeans" color="#D9D4CC" size={96} id="empty-explore" />}
              title={EMPTY[result.reason ?? 'no-match'].title}
              description={EMPTY[result.reason ?? 'no-match'].description}
              action={
                <Button label="Change filters" variant="secondary" onPress={() => router.push('/stylist-filters')} />
              }
            />
          ) : (
            <Looks
              looks={looks}
              occasion={applied.occasion}
              season={applied.season}
              onRegenerate={() => regenerate(looks.map((l) => l.id))}
              onStartOver={shown.length ? startOver : undefined}
            />
          )}
          <AppText variant="caption" color="textSubtle" align="center">
            New pieces are never added to your closet unless you add them yourself.
          </AppText>
        </>
      )}
    </View>
  );
}

export default function Stylist() {
  const tab = useDiscoverFilters((s) => s.tab);
  return (
    <Screen>
      <ScreenHeader overline="AI Stylist" title={tab === 'wardrobe' ? 'Your looks' : 'Explore'} />
      <TabSwitch />
      {tab === 'wardrobe' ? <WardrobeTab /> : <ExploreTab />}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    marginBottom: spacing.lg,
  },
  tab: { flex: 1, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
  tabOn: { backgroundColor: colors.surfaceRaised, ...shadow.card },
  tabBody: { gap: spacing.lg },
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
  panel: {
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.xl,
    backgroundColor: colors.surfaceRaised,
    ...shadow.card,
  },
  panelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
  panelSection: { gap: spacing.sm },
  moreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  countBadge: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
  },
  pressed: { opacity: 0.7 },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.accentSoft,
  },
  sampleBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: radius.pill, backgroundColor: '#E6E1F0' },
  bold: { fontWeight: '600' },
  flex: { flex: 1 },
  hero: { gap: spacing.md, alignItems: 'center', paddingVertical: spacing.lg },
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
  list: { gap: spacing.xl, paddingBottom: spacing.lg },
});
