import { router } from 'expo-router';
import { useEffect, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { Icon } from '@/components/Icon';
import { GarmentGlyph } from '@/components/illustrations/GarmentGlyph';
import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ScreenHeader';
import { LookCard } from '@/features/discover/components/LookCard';
import { activeFilterCount, useDiscoverFilters, type DiscoverFilters } from '@/features/discover/filters';
import type { EmptyReason, Look } from '@/features/discover/generate';
import { extrasOf, useDiscover, useLookStore, type WebState } from '@/features/discover/useDiscover';
import { AESTHETICS, OCCASIONS, SEASONS } from '@/features/profile/preferences';
import { euro } from '@/features/shopping/components/ProductCard';
import {
  useOutfitFeedback,
  useOutfitFeedbackMutation,
  useSaveOutfit,
  useSavedOutfits,
} from '@/features/stylist/useStylist';
import { colors, radius, spacing } from '@/theme/tokens';

const labelOf = (list: readonly { id: string; label: string }[], id: string | null) =>
  list.find((o) => o.id === id)?.label ?? null;

function summary(f: DiscoverFilters, anchorName: string | null): string[] {
  return [
    f.useWardrobe && f.useWeb ? 'Closet + web' : f.useWeb ? 'Web only' : f.useWardrobe ? 'Closet only' : 'Nothing',
    f.budget === null ? 'No budget limit' : `Up to ${euro(f.budget)}`,
    labelOf(OCCASIONS, f.occasion),
    labelOf(AESTHETICS, f.style),
    labelOf(SEASONS, f.season),
    f.colors.length ? `${f.colors.length} colour${f.colors.length > 1 ? 's' : ''}` : null,
    anchorName ? `With: ${anchorName}` : null,
  ].filter((x): x is string => !!x);
}

function WebNotice({ web }: { web: WebState }) {
  if (web.kind === 'off' || web.kind === 'loading') return null;
  if (web.kind === 'live') {
    return (
      <AppText variant="caption" color="textMuted">
        New pieces are real listings from {web.providers.join(' and ')}, with prices checked just now.
      </AppText>
    );
  }
  const text = {
    'not-paired':
      'Live shop prices come through the StyleMe server on your PC. Until it is paired, new pieces are shown as ideas to find, with shop searches inside your budget.',
    'no-provider':
      'No shop is connected on your PC yet, so new pieces are shown as ideas to find. Add free eBay keys to see real products with prices.',
    'pc-offline': 'Your PC is not answering, so new pieces are shown as ideas to find.',
    'search-failed': `The shop search failed${web.message ? ` (${web.message})` : ''}, so new pieces are shown as ideas to find.`,
  }[web.why];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(web.why === 'not-paired' ? '/processing' : '/shop-setup')}
      style={styles.notice}>
      <AppText variant="caption" style={styles.flex}>
        {text}
      </AppText>
      <AppText variant="caption" color="accent" style={styles.noticeLink}>
        {web.why === 'not-paired' ? 'Pair PC' : 'Set up'}
      </AppText>
    </Pressable>
  );
}

const EMPTY: Record<EmptyReason, { title: string; description: string }> = {
  'nothing-selected': {
    title: 'Choose where pieces come from',
    description: 'Turn on your closet, new clothes from the web, or both.',
  },
  'no-pieces': {
    title: 'Nothing to combine yet',
    description:
      'Add clothes to your closet, or include new clothes from the web, and choose tops and bottoms (or dresses).',
  },
  'no-products-in-budget': {
    title: 'Nothing within your budget',
    description: 'No product found fits this budget. Raise the budget or include your own clothes.',
  },
  'no-match': {
    title: 'No outfit fits these filters',
    description:
      'Nothing makes a good outfit within this budget, colour and category choice. Loosen a filter and try again.',
  },
};

export default function Stylist() {
  const { result, filters, web, closet, context, loading } = useDiscover(8);
  const shown = useDiscoverFilters((s) => s.shown);
  const regenerate = useDiscoverFilters((s) => s.regenerate);
  const startOver = useDiscoverFilters((s) => s.startOver);
  const setFilters = useDiscoverFilters((s) => s.setFilters);
  const publish = useLookStore((s) => s.publish);
  const { data: saved = [] } = useSavedOutfits();
  const { data: feedback = [] } = useOutfitFeedback();
  const save = useSaveOutfit();
  const sendFeedback = useOutfitFeedbackMutation();

  useEffect(() => {
    if (result) publish(result, filters, context);
  }, [result, filters, context, publish]);

  const savedSignatures = useMemo(() => new Set(saved.map((o) => o.signature)), [saved]);
  const liked = useMemo(() => {
    const latest = new Map<string, string>();
    for (const f of feedback) latest.set(f.signature, f.type);
    return new Set([...latest].filter(([, t]) => t === 'like').map(([s]) => s));
  }, [feedback]);

  const anchorName = filters.anchorItemId ? (closet.find((i) => i.id === filters.anchorItemId)?.name ?? null) : null;
  const count = activeFilterCount(filters);
  const looks = result?.looks ?? [];
  const ctx = { ...context, occasion: filters.occasion, season: filters.season };
  const open = (l: Look) => router.push({ pathname: '/look/[id]', params: { id: l.id } });

  return (
    <Screen>
      <ScreenHeader overline="AI Stylist" title="Your looks" />

      <View style={styles.filterBar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Filters${count ? `, ${count} changed` : ''}`}
          onPress={() => router.push('/stylist-filters')}
          style={({ pressed }) => [styles.filterButton, pressed && styles.pressed]}>
          <Icon name="sliders" size={18} color={colors.onInk} />
          <AppText variant="bodyStrong" color="onInk">
            Filters{count ? ` · ${count}` : ''}
          </AppText>
        </Pressable>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.summary}>
          {summary(filters, anchorName).map((s) => (
            <Pressable key={s} onPress={() => router.push('/stylist-filters')} style={styles.summaryChip}>
              <AppText variant="caption">{s}</AppText>
            </Pressable>
          ))}
          {filters.anchorItemId ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Stop styling around this item"
              onPress={() => setFilters({ anchorItemId: null })}
              style={styles.summaryChip}>
              <Icon name="close" size={12} color={colors.text} />
            </Pressable>
          ) : null}
        </ScrollView>
      </View>

      <View style={styles.notices}>
        <WebNotice web={web} />
      </View>

      {loading || !result ? (
        <AppText variant="body" color="textMuted" align="center" style={styles.loading}>
          {web.kind === 'loading' ? 'Checking shops for pieces within your budget…' : 'Putting looks together…'}
        </AppText>
      ) : !looks.length ? (
        <EmptyState
          illustration={<GarmentGlyph kind="trousers" size={104} />}
          title={EMPTY[result.reason ?? 'no-match'].title}
          description={EMPTY[result.reason ?? 'no-match'].description}
          action={
            result.reason === 'no-pieces' && !closet.length ? (
              <Button label="Add clothing" variant="secondary" onPress={() => router.push('/clothing/add')} />
            ) : (
              <Button label="Change filters" variant="secondary" onPress={() => router.push('/stylist-filters')} />
            )
          }
        />
      ) : (
        <View style={styles.list}>
          {looks.map((l) => (
            <LookCard
              key={l.id}
              look={l}
              saved={savedSignatures.has(l.id)}
              liked={liked.has(l.id)}
              onOpen={() => open(l)}
              onSave={() => {
                if (!savedSignatures.has(l.id)) {
                  save.mutate({ outfit: l.recommendation, context: ctx, extras: extrasOf(l) });
                }
              }}
              onLike={() => sendFeedback.mutate({ outfit: l.recommendation, type: 'like', context: ctx })}
              onDislike={() => sendFeedback.mutate({ outfit: l.recommendation, type: 'dislike', context: ctx })}
            />
          ))}
          <Button label="Regenerate" onPress={() => regenerate(looks.map((l) => l.id))} />
          {shown.length ? <Button label="Start over" variant="ghost" onPress={startOver} /> : null}
          <AppText variant="caption" color="textSubtle" align="center">
            Same filters, new combinations. New pieces are never added to your closet unless you add them.
          </AppText>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  filterBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.md },
  filterButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    minHeight: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.ink,
  },
  pressed: { opacity: 0.8 },
  summary: { gap: spacing.xs, paddingRight: spacing.xl, alignItems: 'center' },
  summaryChip: {
    paddingHorizontal: spacing.md,
    minHeight: 32,
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
  },
  notices: { marginBottom: spacing.lg },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.accentSoft,
  },
  noticeLink: { fontWeight: '600' },
  flex: { flex: 1 },
  loading: { paddingVertical: spacing.xxxl },
  list: { gap: spacing.xl, paddingBottom: spacing.xxl },
});
