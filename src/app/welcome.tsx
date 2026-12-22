import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { GarmentGlyph, type GarmentKind } from '@/components/illustrations/GarmentGlyph';
import { useSessionStore } from '@/store/sessionStore';
import { colors, radius, spacing } from '@/theme/tokens';

const tiles: { kind: GarmentKind; tall?: boolean }[] = [
  { kind: 'jacket', tall: true },
  { kind: 'tee' },
  { kind: 'trousers' },
  { kind: 'shoe', tall: true },
];

export default function Welcome() {
  const continueAsGuest = useSessionStore((s) => s.continueAsGuest);

  return (
    <SafeAreaView style={styles.root}>
      <Animated.View entering={FadeInDown.duration(600)} style={styles.mosaic}>
        {[0, 1].map((col) => (
          <View key={col} style={[styles.column, col === 1 && styles.offsetColumn]}>
            {tiles
              .filter((_, i) => i % 2 === col)
              .map((t) => (
                <View key={t.kind} style={[styles.tile, t.tall ? styles.tall : styles.short]}>
                  <GarmentGlyph kind={t.kind} size={t.tall ? 96 : 76} />
                </View>
              ))}
          </View>
        ))}
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(150).duration(600)} style={styles.copy}>
        <AppText variant="overline" color="accent">
          Your personal stylist
        </AppText>
        <AppText variant="display">StyleMe</AppText>
        <AppText variant="body" color="textMuted">
          Photograph the clothes you own. StyleMe builds a clean digital closet and suggests outfits from it — never
          from a shop.
        </AppText>
      </Animated.View>

      <Animated.View entering={FadeInDown.delay(300).duration(600)} style={styles.actions}>
        <Button
          label="Start as guest"
          onPress={() => {
            continueAsGuest();
            router.replace('/home');
          }}
        />
        <AppText variant="caption" color="textMuted" align="center">
          Guest mode keeps everything on this device. Accounts arrive in v0.2.
        </AppText>
      </Animated.View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, paddingHorizontal: spacing.xl },
  mosaic: { flex: 1, flexDirection: 'row', gap: spacing.md, paddingTop: spacing.lg },
  column: { flex: 1, gap: spacing.md },
  offsetColumn: { marginTop: spacing.xxxl },
  tile: {
    backgroundColor: colors.garmentBackdrop,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tall: { flex: 3, minHeight: 150 },
  short: { flex: 2, minHeight: 110 },
  copy: { gap: spacing.sm, paddingTop: spacing.xl },
  actions: { gap: spacing.md, paddingVertical: spacing.xl },
});
