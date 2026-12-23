import { useMutation, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { Icon } from '@/components/Icon';
import { SearchField } from '@/components/SearchField';
import { useProfile } from '@/features/profile/useProfile';
import { completeWithCloset, withinBudget } from '@/features/shopping/budget';
import { euro, openProduct, ProductCard } from '@/features/shopping/components/ProductCard';
import { closetGaps } from '@/features/shopping/gaps';
import { genderFrom, searchQuery } from '@/features/shopping/query';
import { BUDGETS, SHOPS } from '@/features/shopping/shops';
import { useWebSearch } from '@/features/shopping/store';
import { OutfitComposition } from '@/features/stylist/components/OutfitComposition';
import { useRecommendationContext } from '@/features/stylist/useStylist';
import { CATEGORIES, WARDROBE_COLORS } from '@/features/wardrobe/catalog';
import { useWardrobeItems } from '@/features/wardrobe/useWardrobe';
import { shopSearch, shopStatus, type ShopProduct } from '@/services/processing/client';
import { useProcessingConfig } from '@/services/processing/settingsStore';
import { colors, radius, shadow, spacing } from '@/theme/tokens';

const label = (list: readonly { id: string; label: string }[], id: string | null) =>
  list.find((o) => o.id === id)?.label ?? id ?? '';

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <AppText variant="overline" color="textMuted">
        {title}
      </AppText>
      {hint ? (
        <AppText variant="caption" color="textMuted">
          {hint}
        </AppText>
      ) : null}
      {children}
    </View>
  );
}

function ChipRow({ children }: { children: React.ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {children}
    </ScrollView>
  );
}

/**
 * "Check on web": search real shops that deliver to Germany with a price limit. Two sources, both real:
 * - Shop links: opens the shop's own search, filtered and sorted cheapest first where the shop supports it.
 * - Live prices (optional): eBay listings fetched through the PC server, with shipping and the budget enforced.
 * Nothing found here is added to the closet.
 */
export function WebPanel() {
  const s = useWebSearch();
  const config = useProcessingConfig();
  const { data: profile } = useProfile();
  const { data: closet = [] } = useWardrobeItems();
  const context = useRecommendationContext();
  const [customBudget, setCustomBudget] = useState('');

  const gender = s.gender === 'auto' ? genderFrom(profile?.preferences.clothingPreferences ?? []) : s.gender;
  const query = searchQuery({ category: s.category, color: s.color, gender, extra: s.text });
  const gaps = useMemo(() => closetGaps(closet, context, 6), [closet, context]);

  const status = useQuery({
    queryKey: ['shop-status', config?.url, config?.token],
    enabled: !!config,
    retry: false,
    queryFn: () => shopStatus(config!),
  });
  const live = status.data?.providers.find((p) => p.id === 'ebay')?.configured ?? false;

  const search = useMutation({
    mutationFn: (q: { query: string; maxPrice: number | null }) => shopSearch(config!, q),
  });
  const results: ShopProduct[] = useMemo(
    () => (search.data ? withinBudget(search.data.products, s.maxPrice, s.strictShipping) : []),
    [search.data, s.maxPrice, s.strictShipping],
  );
  const hiddenUnknown = search.data ? withinBudget(search.data.products, s.maxPrice, false).length - results.length : 0;
  const withCloset = useMemo(
    () =>
      s.category && s.maxPrice && results.length
        ? completeWithCloset(
            closet,
            [{ category: s.category, color: s.color, products: results }],
            s.maxPrice,
            context,
            { strict: s.strictShipping, perSlot: 6 },
          ).slice(0, 3)
        : [],
    [closet, context, results, s.category, s.color, s.maxPrice, s.strictShipping],
  );

  const setBudget = (value: number | null) => {
    setCustomBudget('');
    s.update({ maxPrice: value });
  };

  return (
    <View style={styles.root}>
      <SearchField
        value={s.text}
        onChangeText={(text) => s.update({ text })}
        placeholder="Anything extra, e.g. oversized, linen"
      />

      <Section title="What">
        <ChipRow>
          <Chip label="Any" selected={!s.category} onPress={() => s.update({ category: null })} />
          {CATEGORIES.map((c) => (
            <Chip
              key={c.id}
              label={c.label}
              selected={s.category === c.id}
              onPress={() => s.update({ category: c.id })}
            />
          ))}
        </ChipRow>
        <ChipRow>
          <Chip label="Any colour" selected={!s.color} onPress={() => s.update({ color: null })} />
          {WARDROBE_COLORS.map((c) => (
            <Chip
              key={c.id}
              label={c.label}
              swatch={c.hex}
              selected={s.color === c.id}
              onPress={() => s.update({ color: c.id })}
            />
          ))}
        </ChipRow>
        <ChipRow>
          {(
            [
              ['auto', `From profile${gender ? ` (${gender === 'men' ? 'men' : 'women'})` : ''}`],
              ['men', 'Men'],
              ['women', 'Women'],
              [null, 'Unisex'],
            ] as const
          ).map(([value, text]) => (
            <Chip key={text} label={text} selected={s.gender === value} onPress={() => s.update({ gender: value })} />
          ))}
        </ChipRow>
      </Section>

      <Section title="Maximum price" hint="Item price plus shipping. Nothing above it is shown.">
        <ChipRow>
          <Chip label="No limit" selected={s.maxPrice === null} onPress={() => setBudget(null)} />
          {BUDGETS.map((b) => (
            <Chip key={b} label={euro(b)} selected={s.maxPrice === b && !customBudget} onPress={() => setBudget(b)} />
          ))}
          <View style={[styles.customBudget, customBudget ? styles.customActive : null]}>
            <AppText variant="caption">€</AppText>
            <TextInput
              value={customBudget}
              onChangeText={(t) => {
                const clean = t.replace(/[^0-9]/g, '').slice(0, 4);
                setCustomBudget(clean);
                s.update({ maxPrice: clean ? Number(clean) : null });
              }}
              placeholder="Other"
              placeholderTextColor={colors.textSubtle}
              keyboardType="number-pad"
              accessibilityLabel="Other maximum price in euros"
              style={styles.customInput}
            />
          </View>
        </ChipRow>
        <View style={styles.toggleRow}>
          <Chip
            label="Hide items with unknown shipping"
            selected={s.strictShipping}
            onPress={() => s.update({ strictShipping: !s.strictShipping })}
          />
        </View>
      </Section>

      <View style={styles.queryBox}>
        <AppText variant="caption" color="textMuted">
          Searching for
        </AppText>
        <AppText variant="heading">{query || 'Choose what to look for'}</AppText>
        <AppText variant="caption" color="textMuted">
          {s.maxPrice ? `Up to ${euro(s.maxPrice)} · ` : ''}Shops delivering to Germany
        </AppText>
      </View>

      <Section title="Live prices">
        {!config ? (
          <View style={styles.note}>
            <AppText variant="body">
              Pair the StyleMe server on your PC to see real listings with prices, shipping and totals right here.
            </AppText>
            <Button
              label="Open photo processing settings"
              variant="secondary"
              onPress={() => router.push('/processing')}
            />
          </View>
        ) : status.isLoading ? (
          <AppText variant="caption" color="textMuted">
            Checking your PC…
          </AppText>
        ) : status.isError ? (
          <View style={styles.note}>
            <AppText variant="body">Your PC is not answering. Start it with `npm run server` and try again.</AppText>
            <Button label="Try again" variant="secondary" onPress={() => status.refetch()} />
          </View>
        ) : !live ? (
          <View style={styles.note}>
            <AppText variant="body">
              Live prices use eBay&apos;s free product API. Add your free eBay developer keys to server/.env on the PC
              (see server/.env.example), then restart the server. Until then, use the shop links below.
            </AppText>
            <Button label="Check again" variant="secondary" onPress={() => status.refetch()} />
          </View>
        ) : (
          <View style={styles.results}>
            <Button
              label={search.isPending ? 'Searching…' : 'Search eBay'}
              loading={search.isPending}
              disabled={!query || search.isPending}
              onPress={() => search.mutate({ query, maxPrice: s.maxPrice })}
            />
            {search.isError ? (
              <AppText variant="caption" color="danger">
                {(search.error as Error).message}
              </AppText>
            ) : null}
            {search.data && !results.length ? (
              <View style={styles.note}>
                <AppText variant="bodyStrong">
                  {s.maxPrice ? `Nothing found within ${euro(s.maxPrice)}.` : 'Nothing found.'}
                </AppText>
                <AppText variant="caption" color="textMuted">
                  {hiddenUnknown > 0
                    ? `${hiddenUnknown} more have no stated shipping cost; turn off "Hide items with unknown shipping" to see them.`
                    : 'Try a higher limit, another colour or fewer words.'}
                </AppText>
              </View>
            ) : null}
            {withCloset.length ? (
              <View style={styles.section}>
                <AppText variant="overline" color="textMuted">
                  Complete it with your closet
                </AppText>
                {withCloset.map((r) => (
                  <Pressable
                    key={r.outfit.signature}
                    accessibilityRole="link"
                    onPress={() => openProduct(r.products[0].url)}
                    style={styles.combo}>
                    <OutfitComposition pieces={r.outfit.pieces} style={styles.comboImage} />
                    <View style={styles.comboText}>
                      <AppText variant="bodyStrong">{r.outfit.title}</AppText>
                      <AppText variant="caption" color="textMuted">
                        Score {r.outfit.scores.overall} · {euro(r.total)}
                        {r.shippingKnown ? ' incl. shipping' : ' + shipping unknown'}
                      </AppText>
                      <AppText variant="caption" color="textMuted" numberOfLines={3}>
                        Buy: {r.products[0].title}. The rest is already in your closet.
                      </AppText>
                    </View>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {results.map((p, i) => (
              <ProductCard key={p.id} product={p} cheapest={i === 0} />
            ))}
            {search.data ? (
              <AppText variant="caption" color="textSubtle">
                Listings and prices from eBay.de at the time shown; they can change. Tap a product to open it.
              </AppText>
            ) : null}
          </View>
        )}
      </Section>

      <Section
        title="Search in shops"
        hint="Opens the shop's own search. Where marked, your maximum price and cheapest-first are already applied.">
        <View style={styles.shopList}>
          {SHOPS.map((shop, i) => (
            <Pressable
              key={shop.id}
              accessibilityRole="link"
              accessibilityLabel={`Search ${shop.name}`}
              disabled={!query}
              onPress={() => openProduct(shop.url({ query, maxPrice: s.maxPrice }))}
              style={({ pressed }) => [
                styles.shopRow,
                i === SHOPS.length - 1 && styles.shopRowLast,
                pressed && styles.pressed,
                !query && styles.disabled,
              ]}>
              <View style={styles.shopText}>
                <AppText variant="bodyStrong">{shop.name}</AppText>
                <AppText variant="caption" color="textMuted">
                  {shop.note}
                </AppText>
              </View>
              {s.maxPrice && shop.priceInLink ? (
                <View style={styles.badge}>
                  <AppText variant="caption">≤ {euro(s.maxPrice)}</AppText>
                </View>
              ) : null}
              <Icon name="forward" size={16} color={colors.textMuted} />
            </Pressable>
          ))}
        </View>
      </Section>

      {gaps.length ? (
        <Section
          title="Worth adding to your closet"
          hint="Pieces that would make the most new outfits with what you own. Tap to search for one.">
          <ChipRow>
            {gaps.map((g) => (
              <Chip
                key={`${g.category}-${g.color}`}
                label={`${label(WARDROBE_COLORS, g.color)} ${label(CATEGORIES, g.category).toLowerCase()} · +${g.unlocks}`}
                swatch={WARDROBE_COLORS.find((c) => c.id === g.color)?.hex}
                selected={s.category === g.category && s.color === g.color}
                onPress={() => s.update({ category: g.category, color: g.color })}
              />
            ))}
          </ChipRow>
        </Section>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.xl, paddingBottom: spacing.xxl },
  section: { gap: spacing.sm },
  chips: { gap: spacing.sm, paddingRight: spacing.xl },
  toggleRow: { flexDirection: 'row' },
  customBudget: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
    minHeight: 36,
  },
  customActive: { borderColor: colors.ink, borderWidth: 1 },
  customInput: { minWidth: 48, paddingVertical: spacing.xs, color: colors.text, fontSize: 13 },
  queryBox: {
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.accentSoft,
    gap: spacing.xxs,
  },
  note: { gap: spacing.md, padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface },
  results: { gap: spacing.md },
  combo: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceRaised,
    ...shadow.card,
  },
  comboImage: { width: 120, borderRadius: radius.md },
  comboText: { flex: 1, gap: spacing.xxs, justifyContent: 'center' },
  shopList: {
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  shopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    minHeight: 56,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  shopRowLast: { borderBottomWidth: 0 },
  shopText: { flex: 1, gap: 2 },
  badge: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
  },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.4 },
});
