import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Chip, ChipGroup } from '@/components/Chip';
import { ListRow, ListSection } from '@/components/ListRow';
import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ScreenHeader';
import { AESTHETICS, COLORS, labelFor } from '@/features/profile/preferences';
import { useProfile } from '@/features/profile/useProfile';
import { useSessionStore } from '@/store/sessionStore';
import { colors, radius, spacing } from '@/theme/tokens';

export default function Profile() {
  const { data: profile } = useProfile();
  const { mode, email } = useSessionStore();
  const name = profile?.user.displayName;
  const prefs = profile?.preferences;
  const subtitle = mode === 'guest' ? 'Guest · stored on this device' : (email ?? '');
  const styleChips = prefs?.preferredStyles ?? [];
  const colorChips = prefs?.preferredColors ?? [];

  return (
    <Screen>
      <ScreenHeader overline="Account" title="Profile" />

      <View style={styles.card}>
        <View style={styles.avatar}>
          <AppText variant="title">
            {(name ?? (mode === 'guest' ? 'G' : (email ?? '?'))).charAt(0).toUpperCase()}
          </AppText>
        </View>
        <View style={styles.cardText}>
          <AppText variant="heading">{name ?? (mode === 'guest' ? 'Guest' : 'Your profile')}</AppText>
          <AppText variant="caption" color="textMuted" numberOfLines={1}>
            {subtitle}
          </AppText>
        </View>
      </View>

      <View style={styles.block}>
        <AppText variant="overline" color="textMuted">
          Your style
        </AppText>
        {styleChips.length + colorChips.length === 0 ? (
          <AppText variant="body" color="textMuted">
            No preferences yet. Add some so the stylist knows what you like.
          </AppText>
        ) : (
          <ChipGroup>
            {styleChips.map((id) => (
              <Chip key={id} label={labelFor(AESTHETICS, id)} selected onPress={() => router.push('/preferences')} />
            ))}
            {colorChips.map((id) => (
              <Chip
                key={id}
                label={labelFor(COLORS, id)}
                swatch={COLORS.find((c) => c.id === id)?.hex}
                selected={false}
                onPress={() => router.push('/preferences')}
              />
            ))}
          </ChipGroup>
        )}
      </View>

      <ListSection>
        <ListRow label="Style preferences" onPress={() => router.push('/preferences')} />
        <ListRow label="Settings" onPress={() => router.push('/settings')} last />
      </ListSection>
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.lg,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: radius.pill,
    backgroundColor: colors.garmentBackdrop,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardText: { flex: 1, gap: spacing.xxs },
  block: { gap: spacing.md, marginVertical: spacing.xl },
});
