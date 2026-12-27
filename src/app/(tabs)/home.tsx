import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Swatch } from '@/components/Chip';
import { EmptyState } from '@/components/EmptyState';
import { GarmentGlyph } from '@/components/illustrations/GarmentGlyph';
import { Screen } from '@/components/Screen';
import { ShortcutCard } from '@/components/ShortcutCard';
import { useProfile } from '@/features/profile/useProfile';
import { colorFor } from '@/features/wardrobe/catalog';
import { ClothingImage } from '@/features/wardrobe/components/ClothingImage';
import { wardrobeStats } from '@/features/wardrobe/query';
import { useWardrobeItems } from '@/features/wardrobe/useWardrobe';
import { seasonFor } from '@/features/stylist/context';
import { OutfitCard } from '@/features/stylist/components/OutfitCard';
import {
  useOutfitFeedbackMutation,
  useRecommendations,
  useSaveOutfit,
  useSavedOutfits,
} from '@/features/stylist/useStylist';
import type { RecommendationContext } from '@/ml/recommendations/types';
import { colors, radius, spacing } from '@/theme/tokens';
import { greetingFor } from '@/utils/greeting';

function Stat({ value, label }: { value: number; label: string }) {
  return (
    <View style={styles.stat}>
      <AppText variant="title">{value}</AppText>
      <AppText variant="caption" color="textMuted">
        {label}
      </AppText>
    </View>
  );
}

export default function Home() {
  const { data: profile } = useProfile();
  const { data: items = [] } = useWardrobeItems();
  const name = profile?.user.displayName;
  const greeting = greetingFor(new Date());
  const stats = wardrobeStats(items);
  const recent = items.slice(0, 8);
  // Today's outfit: the top recommendation for the user's first preferred occasion and the current season.
  const todayContext = useMemo<RecommendationContext>(
    () => ({
      occasion: profile?.preferences.preferredOccasions[0] ?? 'everyday',
      season: seasonFor(new Date()),
      preferredStyles: profile?.preferences.preferredStyles ?? [],
      dislikedStyles: profile?.preferences.dislikedStyles ?? [],
    }),
    [profile],
  );
  const { data: todays } = useRecommendations(todayContext, 1);
  const today = todays?.[0];
  const { data: saved = [] } = useSavedOutfits();
  const save = useSaveOutfit();
  const feedback = useOutfitFeedbackMutation();

  return (
    <Screen>
      <View style={styles.header}>
        <AppText variant="overline" color="textMuted">
          {new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}
        </AppText>
        <AppText variant="display">{name ? `${greeting},\n${name}` : greeting}</AppText>
      </View>

      <View style={styles.todayCard}>
        <AppText variant="overline" color="textMuted">
          Today&apos;s outfit
        </AppText>
        {today ? (
          <OutfitCard
            outfit={today}
            meta={`${todayContext.occasion ? `${todayContext.occasion} · ` : ''}${todayContext.season}`}
            saved={saved.some((o) => o.signature === today.signature)}
            liked={false}
            onOpen={() => router.push({ pathname: '/outfit/[signature]', params: { signature: today.signature } })}
            onSave={() => save.mutate({ outfit: today, context: todayContext })}
            onLike={() => feedback.mutate({ outfit: today, type: 'like', context: todayContext })}
            onDislike={() => feedback.mutate({ outfit: today, type: 'dislike', context: todayContext })}
          />
        ) : (
          <EmptyState
            illustration={<GarmentGlyph kind="tee" size={96} />}
            title="Nothing to style yet"
            description="Add a top, a bottom and a pair of shoes and StyleMe will put together today's outfit from them."
            action={<Button label="Add clothing" variant="secondary" onPress={() => router.push('/clothing/add')} />}
          />
        )}
      </View>

      {recent.length > 0 ? (
        <>
          <View style={styles.sectionRow}>
            <AppText variant="heading">Recently added</AppText>
            <Pressable accessibilityRole="link" hitSlop={8} onPress={() => router.navigate('/closet')}>
              <AppText variant="bodyStrong" color="textMuted">
                See all
              </AppText>
            </Pressable>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.recent}>
            {recent.map((item) => (
              <Pressable
                key={item.id}
                accessibilityRole="button"
                accessibilityLabel={item.name}
                onPress={() => router.push({ pathname: '/clothing/[id]', params: { id: item.id } })}
                style={styles.recentItem}>
                <ClothingImage path={item.thumbnailPath ?? item.originalImagePath} style={styles.recentImage} />
                <AppText variant="caption" numberOfLines={1}>
                  {item.name}
                </AppText>
              </Pressable>
            ))}
          </ScrollView>

          <AppText variant="heading" style={styles.sectionTitle}>
            Your wardrobe
          </AppText>
          <View style={styles.stats}>
            <Stat value={stats.total} label="Pieces" />
            <Stat value={stats.byGroup.tops} label="Tops" />
            <Stat value={stats.byGroup.bottoms} label="Bottoms" />
            <Stat value={stats.byGroup.shoes} label="Shoes" />
          </View>
          {stats.topColors.length > 0 ? (
            <View style={styles.colors}>
              <AppText variant="caption" color="textMuted">
                Most worn colours
              </AppText>
              <View style={styles.colorList}>
                {stats.topColors.map((c) => {
                  const color = colorFor(c.id);
                  return color ? (
                    <View key={c.id} style={styles.colorItem}>
                      <Swatch color={color.hex} size={14} />
                      <AppText variant="caption">
                        {color.label} · {c.count}
                      </AppText>
                    </View>
                  ) : null;
                })}
              </View>
            </View>
          ) : null}
        </>
      ) : null}

      <AppText variant="heading" style={styles.sectionTitle}>
        Shortcuts
      </AppText>
      <View style={styles.row}>
        <ShortcutCard
          title="My Closet"
          caption="Your wardrobe"
          glyph="jacket"
          onPress={() => router.navigate('/closet')}
        />
        <ShortcutCard
          title="Add clothing"
          caption="Camera or library"
          glyph="tee"
          onPress={() => router.push('/clothing/add')}
        />
      </View>
      <View style={[styles.row, styles.rowGap]}>
        <ShortcutCard
          title="AI Stylist"
          caption="Outfit ideas"
          glyph="shoe"
          onPress={() => router.navigate('/stylist')}
        />
        <ShortcutCard title="Saved" caption="Your outfits" glyph="trousers" onPress={() => router.navigate('/saved')} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.xs, marginBottom: spacing.xl },
  todayCard: { backgroundColor: colors.surface, borderRadius: radius.xl, padding: spacing.lg },
  sectionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.xxl,
    marginBottom: spacing.md,
  },
  sectionTitle: { marginTop: spacing.xxl, marginBottom: spacing.md },
  recent: { gap: spacing.md, paddingRight: spacing.xl },
  recentItem: { width: 112, gap: spacing.xs },
  recentImage: { width: 112, height: 140, borderRadius: radius.md },
  stats: {
    flexDirection: 'row',
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingVertical: spacing.lg,
  },
  stat: { flex: 1, alignItems: 'center', gap: 2 },
  colors: { marginTop: spacing.md, gap: spacing.sm },
  colorList: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg },
  colorItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
  row: { flexDirection: 'row', gap: spacing.md },
  rowGap: { marginTop: spacing.md },
});
