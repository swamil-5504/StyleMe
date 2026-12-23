import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { IconButton } from '@/components/IconButton';
import { GarmentGlyph } from '@/components/illustrations/GarmentGlyph';
import { Screen } from '@/components/Screen';
import {
  costLine,
  LookPreview,
  pieceCost,
  pieceName,
  PieceThumb,
  SourceTag,
} from '@/features/discover/components/LookPieces';
import { isSample } from '@/features/discover/sampleCatalog';
import { useDiscoverFilters } from '@/features/discover/filters';
import { replaceOptions, type Look, type LookPiece, type Pool } from '@/features/discover/generate';
import { extrasOf, lookFromSaved, useEngines, useLookStore } from '@/features/discover/useDiscover';
import { useProfile } from '@/features/profile/useProfile';
import { euro, openProduct } from '@/features/shopping/components/ProductCard';
import { genderFrom, searchQuery } from '@/features/shopping/query';
import { SHOPS } from '@/features/shopping/shops';
import { ScoreBadge, ScoreBar } from '@/features/stylist/components/ScoreBadge';
import {
  useOutfitFeedback,
  useOutfitFeedbackMutation,
  useSaveOutfit,
  useSavedOutfits,
} from '@/features/stylist/useStylist';
import { useWardrobeItems } from '@/features/wardrobe/useWardrobe';
import { FACTOR_LABELS } from '@/ml/recommendations/score';
import type { FactorKey, OutfitRole } from '@/ml/recommendations/types';
import { colors, radius, spacing } from '@/theme/tokens';

const ROLE_LABEL: Record<OutfitRole, string> = {
  top: 'Top',
  bottom: 'Bottoms',
  dress: 'Dress',
  outerwear: 'Outer layer',
  shoes: 'Shoes',
  accessory: 'Accessory',
};
const NEUTRAL = { occasion: null, season: null };
const FACTORS: FactorKey[] = ['color', 'compatibility', 'style', 'formality', 'season'];
/** Shops whose search links apply a maximum price, used for "to find" pieces. */
const PRICED_SHOPS = SHOPS.filter((s) => s.priceInLink);

function PieceRow({
  piece,
  look,
  pool,
  onReplace,
}: {
  piece: LookPiece;
  look: Look;
  pool: Pool | null;
  onReplace: (next: Look) => void;
}) {
  const [open, setOpen] = useState(false);
  const { data: profile } = useProfile();
  const filters = useLookStore((s) => s.filters) ?? useDiscoverFilters.getState().filters;
  const context = useLookStore((s) => s.context) ?? NEUTRAL;
  const { engine } = useEngines();
  const options = useMemo(
    () => (open && pool ? replaceOptions(look, piece.role, pool, filters, context, engine) : []),
    [open, pool, look, piece.role, filters, context, engine],
  );
  const src = piece.source;
  const gender = filters.gender ?? genderFrom(profile?.preferences.clothingPreferences ?? []);
  const sample = src.kind === 'product' && isSample(src.product);
  // Pieces without a real listing (ideas, sample pieces) get shop searches inside their price.
  const findLimit = src.kind === 'idea' ? (piece.maxPrice ?? null) : src.kind === 'product' ? src.product.price : null;

  return (
    <View style={styles.piece}>
      <View style={styles.pieceRow}>
        <PieceThumb piece={piece} size={76} />
        <View style={styles.flex}>
          <View style={styles.tagRow}>
            <AppText variant="overline" color="textMuted">
              {ROLE_LABEL[piece.role]}
            </AppText>
            <SourceTag piece={piece} compact />
          </View>
          <AppText variant="bodyStrong" numberOfLines={2}>
            {pieceName(piece)}
          </AppText>
          <AppText variant="caption" color="textMuted">
            {sample && src.kind === 'product'
              ? `Sample piece, not a real product · example price ${euro(src.product.price)}`
              : src.kind === 'product'
                ? `${euro(src.product.price)} · ${
                    src.product.shipping === null
                      ? 'shipping not stated'
                      : src.product.shipping === 0
                        ? 'free shipping'
                        : `+ ${euro(src.product.shipping)} shipping`
                  } · ${src.product.source}`
                : src.kind === 'idea'
                  ? `To find · ${pieceCost(piece)}`
                  : 'In your closet · 0 €'}
          </AppText>
        </View>
      </View>

      <View style={styles.pieceActions}>
        {src.kind === 'product' && !sample ? (
          <Button
            label={`Open in ${src.product.source}`}
            variant="secondary"
            onPress={() => openProduct(src.product.url)}
          />
        ) : null}
        {src.kind === 'owned' ? (
          <Button
            label="View in closet"
            variant="ghost"
            onPress={() => router.push({ pathname: '/clothing/[id]', params: { id: piece.item.id } })}
          />
        ) : null}
        {pool ? (
          <Button label={open ? 'Hide alternatives' : 'Replace'} variant="ghost" onPress={() => setOpen(!open)} />
        ) : null}
      </View>

      {src.kind === 'idea' || sample ? (
        <AppText variant="caption" color="textMuted">
          Find a real one{findLimit != null ? ` up to ${euro(findLimit)}` : ''}:
        </AppText>
      ) : null}
      {src.kind === 'idea' || sample ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shops}>
          {PRICED_SHOPS.map((shop) => (
            <Pressable
              key={shop.id}
              accessibilityRole="link"
              accessibilityLabel={`Search ${shop.name}`}
              onPress={() =>
                openProduct(
                  shop.url({
                    query: searchQuery({ category: piece.item.category, color: piece.item.primaryColor, gender }),
                    maxPrice: findLimit,
                  }),
                )
              }
              style={styles.shopChip}>
              <AppText variant="caption">
                {shop.name}
                {findLimit != null ? ` ≤ ${euro(findLimit)}` : ''}
              </AppText>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      {open ? (
        options.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.alts}>
            {options.map((alt) => {
              const swapped = alt.pieces.find((p) => p.role === piece.role)!;
              const diff = alt.recommendation.scores.overall - look.recommendation.scores.overall;
              return (
                <Pressable
                  key={alt.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Use ${swapped.item.name}`}
                  onPress={() => {
                    setOpen(false);
                    onReplace(alt);
                  }}
                  style={styles.alt}>
                  <PieceThumb piece={swapped} size={96} />
                  <SourceTag piece={swapped} compact />
                  <AppText variant="caption" numberOfLines={1}>
                    {pieceCost(swapped)}
                  </AppText>
                  <AppText variant="caption" color={diff >= 0 ? 'success' : 'textMuted'}>
                    {Math.round(alt.recommendation.scores.overall)} ({diff >= 0 ? '+' : ''}
                    {Math.round(diff)})
                  </AppText>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : (
          <AppText variant="caption" color="textMuted">
            No other {ROLE_LABEL[piece.role].toLowerCase()} fits this look within your budget.
          </AppText>
        )
      ) : null}
    </View>
  );
}

export default function LookDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const stored = useLookStore((s) => s.looks[id]);
  const storePool = useLookStore((s) => s.pool);
  const put = useLookStore((s) => s.put);
  const filters = useLookStore((s) => s.filters);
  const context = useLookStore((s) => s.context);
  const { data: saved = [] } = useSavedOutfits();
  const { data: closet = [] } = useWardrobeItems();
  const { data: feedback = [] } = useOutfitFeedback();
  const { engine } = useEngines();
  const save = useSaveOutfit();
  const sendFeedback = useOutfitFeedbackMutation();

  const savedOutfit = saved.find((o) => o.signature === id);
  const look = useMemo(
    () => stored ?? (savedOutfit ? lookFromSaved(savedOutfit, closet, engine) : null),
    [stored, savedOutfit, closet, engine],
  );
  const pool = stored ? storePool : null;

  if (!look) {
    return (
      <Screen>
        <EmptyState
          illustration={<GarmentGlyph kind="tee" size={104} />}
          title="This look is no longer available"
          description="Looks are generated fresh each time. Open the AI Stylist to get new ones."
          action={<Button label="Open AI Stylist" variant="secondary" onPress={() => router.navigate('/stylist')} />}
        />
      </Screen>
    );
  }

  const isSaved = !!savedOutfit;
  const latest = [...feedback].reverse().find((f) => f.signature === look.id)?.type;
  const ctx = {
    ...(context ?? { occasion: null, season: null }),
    occasion: filters?.occasion ?? null,
    season: filters?.season ?? null,
  };
  const cost = costLine(look);
  const replace = (next: Look) => {
    sendFeedback.mutate({ outfit: look.recommendation, type: 'replace', context: ctx });
    put(next);
    router.setParams({ id: next.id });
  };

  return (
    <Screen>
      <View>
        <LookPreview look={look} aspectRatio={0.95} />
        <View style={styles.badge}>
          <ScoreBadge score={look.recommendation.scores.overall} />
        </View>
      </View>

      <View style={styles.titleBlock}>
        <AppText variant="title">{look.recommendation.title}</AppText>
        <AppText variant="body" color="textMuted">
          {look.recommendation.explanation}
        </AppText>
      </View>

      <View style={styles.actions}>
        <IconButton
          icon={isSaved ? 'bookmark-fill' : 'bookmark'}
          label={isSaved ? 'Saved' : 'Save look'}
          onPress={() => {
            if (!isSaved) save.mutate({ outfit: look.recommendation, context: ctx, extras: extrasOf(look) });
          }}
        />
        <IconButton
          icon={latest === 'like' ? 'heart-fill' : 'heart'}
          label={latest === 'like' ? 'Liked' : 'Like'}
          color={latest === 'like' ? colors.accent : undefined}
          onPress={() => sendFeedback.mutate({ outfit: look.recommendation, type: 'like', context: ctx })}
        />
        <IconButton
          icon="thumb-down"
          label="Not for me"
          onPress={() => {
            sendFeedback.mutate({ outfit: look.recommendation, type: 'dislike', context: ctx });
            router.back();
          }}
        />
      </View>

      <View style={styles.section}>
        <AppText variant="heading">Pieces</AppText>
        {look.pieces.map((p) => (
          <PieceRow key={p.item.id} piece={p} look={look} pool={pool} onReplace={replace} />
        ))}
      </View>

      {look.kind === 'owned' ? null : (
        <View style={[styles.section, styles.totals]}>
          <AppText variant="heading">Cost</AppText>
          <View style={styles.totalRow}>
            <AppText variant="body">Your clothes</AppText>
            <AppText variant="body">0 €</AppText>
          </View>
          <View style={styles.totalRow}>
            <AppText variant="body">New pieces</AppText>
            <AppText variant="body">{euro(look.cost.items)}</AppText>
          </View>
          <View style={styles.totalRow}>
            <AppText variant="body">Shipping</AppText>
            <AppText variant="body">
              {euro(look.cost.shipping)}
              {look.cost.shippingUnknown ? ' + not stated' : ''}
            </AppText>
          </View>
          <View style={[styles.totalRow, styles.grand]}>
            <AppText variant="bodyStrong">Extra cost</AppText>
            <AppText variant="heading">{cost.headline}</AppText>
          </View>
          {cost.detail ? (
            <AppText variant="caption" color="textMuted">
              {cost.detail}
            </AppText>
          ) : null}
          {look.pieces.some((p) => p.source.kind === 'product') ? (
            <AppText variant="caption" color="textSubtle">
              Prices and availability as listed by the shop when the look was made; the shop page has the current price.
            </AppText>
          ) : null}
        </View>
      )}

      <View style={styles.section}>
        <AppText variant="heading">Why it works</AppText>
        {FACTORS.map((k) => {
          const f = look.recommendation.scores.factors[k];
          return (
            <View key={k} style={styles.factor}>
              <ScoreBar label={FACTOR_LABELS[k]} score={f.score} />
              {f.reasons.slice(0, 2).map((r) => (
                <AppText key={r} variant="caption" color="textMuted">
                  + {r}
                </AppText>
              ))}
            </View>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  badge: { position: 'absolute', top: spacing.md, left: spacing.md },
  titleBlock: { gap: spacing.sm, marginTop: spacing.lg },
  actions: { flexDirection: 'row', gap: spacing.xs, marginVertical: spacing.md },
  section: { gap: spacing.md, marginBottom: spacing.xl },
  piece: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  pieceRow: { flexDirection: 'row', gap: spacing.md, alignItems: 'center' },
  tagRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: 2 },
  pieceActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  shops: { gap: spacing.xs, paddingRight: spacing.lg },
  shopChip: {
    paddingHorizontal: spacing.md,
    minHeight: 34,
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
  },
  alts: { gap: spacing.md, paddingRight: spacing.lg },
  alt: { width: 104, gap: 4, alignItems: 'flex-start' },
  totals: { padding: spacing.lg, borderRadius: radius.lg, backgroundColor: colors.surface },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between' },
  grand: { paddingTop: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  factor: { gap: 2 },
  flex: { flex: 1 },
});
