import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { FormMessage } from '@/components/FormMessage';
import { GarmentArt } from '@/components/illustrations/GarmentArt';
import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ScreenHeader';
import { matchLook, ownedCount } from '@/features/copylook/match';
import type { TrendLook } from '@/features/copylook/trends';
import { useTrends } from '@/features/copylook/useCopyLook';
import { useProfile } from '@/features/profile/useProfile';
import { genderFrom } from '@/features/shopping/query';
import { useWardrobeItems } from '@/features/wardrobe/useWardrobe';
import { colors, radius, shadow, spacing } from '@/theme/tokens';

const AUDIENCE = { women: 'womenswear', men: 'menswear' } as const;

function LookTile({ look, owned }: { look: TrendLook; owned: number }) {
  const status = owned ? `You have ${owned} of ${look.pieces.length} pieces` : `${look.pieces.length} pieces`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${look.title}. ${status}`}
      onPress={() => router.push({ pathname: '/trend/[id]', params: { id: look.id } })}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <Image
        source={{ uri: look.photo.url }}
        contentFit="cover"
        contentPosition="top center"
        style={styles.photo}
        transition={150}
      />
      <View style={styles.body}>
        <AppText variant="bodyStrong" numberOfLines={2}>
          {look.title}
        </AppText>
        <AppText variant="caption" color="textMuted" numberOfLines={1}>
          {look.source}
        </AppText>
        <AppText variant="caption" color={owned ? 'success' : 'textMuted'}>
          {status}
        </AppText>
      </View>
    </Pressable>
  );
}

export default function CopyLook() {
  const { data: profile } = useProfile();
  const { data: closet } = useWardrobeItems();
  const { looks: trends, paired, searching, error, refetch } = useTrends();
  // The profile decides which looks to show; "unisex" or both means all of them.
  const preferences = profile?.preferences.clothingPreferences ?? [];
  const gender = genderFrom(preferences);
  const looks = useMemo(
    () =>
      trends
        .filter((l) => !gender || l.gender === gender)
        .map((look) => ({
          look,
          owned: ownedCount(matchLook(look.pieces, closet ?? [], {}, { swaps: false })),
        })),
    [trends, gender, closet],
  );

  return (
    <Screen>
      <ScreenHeader
        overline={gender ? `Trending in ${AUDIENCE[gender]}` : 'Trending now'}
        title="Copy the look"
        subtitle="Pick a look. Wear it with clothes you own, or find the pieces to buy."
      />
      {trends.length ? (
        <>
          {profile && !preferences.length ? (
            <View style={styles.ask}>
              <AppText variant="body" style={styles.flex}>
                Tell us if you wear menswear or womenswear to get the right looks.
              </AppText>
              <Button
                label="Choose"
                variant="secondary"
                fullWidth={false}
                onPress={() => router.push('/preferences')}
              />
            </View>
          ) : null}
          {error ? (
            <View style={styles.notice}>
              <FormMessage tone="info" message={`Showing the last looks found. ${error}`} />
            </View>
          ) : null}
          <View style={styles.grid}>
            {looks.map(({ look, owned }) => (
              <LookTile key={look.id} look={look} owned={owned} />
            ))}
          </View>
          {searching || !looks.length ? (
            <AppText variant="caption" color="textMuted" align="center" style={styles.more}>
              {searching
                ? 'Finding more looks…'
                : `No ${gender ? AUDIENCE[gender] : 'new'} looks yet. Check back later.`}
            </AppText>
          ) : null}
        </>
      ) : (
        <NoLooks paired={paired} searching={searching} error={error} onRetry={() => void refetch()} />
      )}
    </Screen>
  );
}

function NoLooks({
  paired,
  searching,
  error,
  onRetry,
}: {
  paired: boolean;
  searching: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  const art = <GarmentArt kind="jacket" color="#2B3A55" size={96} id="copy-look-empty" />;
  if (!paired) {
    return (
      <EmptyState
        illustration={art}
        title="Connect your PC"
        description="Your StyleMe PC server finds new looks in fashion magazines and works out what is worn in them."
        action={<Button label="Connect" onPress={() => router.push('/processing')} />}
      />
    );
  }
  if (searching) {
    return (
      <EmptyState
        illustration={art}
        title="Finding looks"
        description="Your PC is reading today's fashion magazines. The first looks appear here in about a minute."
      />
    );
  }
  return (
    <EmptyState
      illustration={art}
      title="No looks yet"
      description={error ?? 'The magazines have no new outfit photos right now.'}
      action={<Button label="Try again" variant="secondary" onPress={onRetry} />}
    />
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: spacing.lg,
    marginTop: spacing.lg,
  },
  card: { width: '48%', backgroundColor: colors.surfaceRaised, borderRadius: radius.lg, ...shadow.card },
  pressed: { opacity: 0.85 },
  photo: {
    width: '100%',
    aspectRatio: 0.72,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    backgroundColor: colors.garmentBackdrop,
  },
  flex: { flex: 1 },
  ask: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
  },
  notice: { marginTop: spacing.lg },
  more: { marginTop: spacing.xl },
  body: { padding: spacing.md, gap: spacing.xxs },
});
