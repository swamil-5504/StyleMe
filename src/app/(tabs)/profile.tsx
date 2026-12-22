import Constants from 'expo-constants';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { ScreenHeader } from '@/components/ScreenHeader';
import { useSessionStore } from '@/store/sessionStore';
import { colors, radius, spacing } from '@/theme/tokens';

export default function Profile() {
  const signOut = useSessionStore((s) => s.signOut);
  const version = Constants.expoConfig?.version ?? 'unknown';

  return (
    <Screen>
      <ScreenHeader overline="Account" title="Profile" />

      <View style={styles.card}>
        <View style={styles.avatar}>
          <AppText variant="title">G</AppText>
        </View>
        <View style={styles.cardText}>
          <AppText variant="bodyStrong">Guest</AppText>
          <AppText variant="caption" color="textMuted">
            Everything is stored on this device only.
          </AppText>
        </View>
      </View>

      <View style={styles.section}>
        <Row label="App version" value={version} />
        <Row label="Storage" value="On device" last />
      </View>

      <Button
        label="Leave guest mode"
        variant="secondary"
        onPress={() => {
          signOut();
          router.replace('/welcome');
        }}
      />
    </Screen>
  );
}

function Row({ label, value, last }: { label: string; value: string; last?: boolean }) {
  return (
    <View style={[styles.row, last && styles.lastRow]}>
      <AppText variant="body">{label}</AppText>
      <AppText variant="body" color="textMuted">
        {value}
      </AppText>
    </View>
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
  section: {
    marginVertical: spacing.xl,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  lastRow: { borderBottomWidth: 0 },
});
