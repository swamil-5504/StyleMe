import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { EmptyState } from '@/components/EmptyState';
import { GarmentGlyph } from '@/components/illustrations/GarmentGlyph';
import { Screen } from '@/components/Screen';
import { ShortcutCard } from '@/components/ShortcutCard';
import { useProfile } from '@/features/profile/useProfile';
import { colors, radius, spacing } from '@/theme/tokens';
import { greetingFor } from '@/utils/greeting';

export default function Home() {
  const { data: profile } = useProfile();
  const name = profile?.user.displayName;
  const greeting = greetingFor(new Date());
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
        <EmptyState
          illustration={<GarmentGlyph kind="tee" size={96} />}
          title="Nothing to style yet"
          description="Add a top, a bottom and a pair of shoes and StyleMe will put together today's outfit from them."
        />
      </View>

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
          title="AI Stylist"
          caption="Outfit ideas"
          glyph="shoe"
          onPress={() => router.navigate('/stylist')}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.xs, marginBottom: spacing.xl },
  todayCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.xl,
    padding: spacing.lg,
  },
  sectionTitle: { marginTop: spacing.xxl, marginBottom: spacing.md },
  row: { flexDirection: 'row', gap: spacing.md },
});
