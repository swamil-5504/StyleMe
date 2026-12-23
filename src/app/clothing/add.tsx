import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/AppText';
import { FormMessage } from '@/components/FormMessage';
import { Icon, type IconName } from '@/components/Icon';
import { MAX_PHOTOS_PER_UPLOAD, pickFromLibrary } from '@/features/wardrobe/photoSources';
import { useAddQueue } from '@/features/wardrobe/stores';
import { useProcessingSettings } from '@/services/processing/settingsStore';
import { colors, radius, spacing } from '@/theme/tokens';

function Option({
  icon,
  title,
  caption,
  onPress,
}: {
  icon: IconName;
  title: string;
  caption: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={({ pressed }) => [styles.option, pressed && styles.pressed]}>
      <View style={styles.optionIcon}>
        <Icon name={icon} size={26} />
      </View>
      <View style={styles.optionText}>
        <AppText variant="bodyStrong">{title}</AppText>
        <AppText variant="caption" color="textMuted">
          {caption}
        </AppText>
      </View>
    </Pressable>
  );
}

/** Choose where new clothing photos come from. */
export default function AddClothing() {
  const { start, mode, setMode } = useAddQueue();
  const paired = useProcessingSettings((s) => !!s.url);
  const [error, setError] = useState<string | null>(null);

  async function fromLibrary() {
    setError(null);
    try {
      const photos = await pickFromLibrary(true);
      if (!photos) return;
      start(photos);
      router.replace('/clothing/new');
    } catch (e) {
      console.warn('[add] library failed', e);
      setError('Could not open your photo library.');
    }
  }

  return (
    <SafeAreaView edges={['bottom']} style={styles.root}>
      <AppText variant="title">Add clothing</AppText>
      <AppText variant="body" color="textMuted">
        Lay the garment flat or hang it up, fill the frame, and use soft, even light.
      </AppText>
      <View style={styles.modes} accessibilityRole="radiogroup">
        {(
          [
            ['single', 'One garment', 'A piece laid flat or on a hanger'],
            ['outfit', 'Outfit or several', 'A photo of you, or several pieces'],
          ] as const
        ).map(([id, title, caption]) => {
          const on = mode === id;
          return (
            <Pressable
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => setMode(id)}
              style={[styles.mode, on && styles.modeOn]}>
              <AppText variant="bodyStrong" color={on ? 'onInk' : 'text'}>
                {title}
              </AppText>
              <AppText variant="caption" color={on ? 'onInk' : 'textMuted'}>
                {caption}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <AppText variant="caption" color="textMuted">
        {paired
          ? 'Backgrounds are removed and garments are cut out on your paired PC.'
          : 'Tip: pair the StyleMe server on your PC (Settings) to remove backgrounds and cut garments out of outfit photos.'}
      </AppText>
      <FormMessage tone="error" message={error} />
      <View style={styles.options}>
        {Platform.OS !== 'web' ? (
          <Option
            icon="camera"
            title="Take a photo"
            caption="Use the camera with a framing guide"
            onPress={() => router.replace('/clothing/camera')}
          />
        ) : null}
        <Option
          icon="images"
          title="Choose from library"
          caption={`Select up to ${MAX_PHOTOS_PER_UPLOAD} photos at once`}
          onPress={fromLibrary}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, padding: spacing.xl, gap: spacing.sm },
  options: { gap: spacing.md, marginTop: spacing.sm },
  modes: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  mode: {
    flex: 1,
    gap: 2,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
  },
  modeOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  pressed: { backgroundColor: colors.surface },
  optionIcon: {
    width: 52,
    height: 52,
    borderRadius: radius.md,
    backgroundColor: colors.garmentBackdrop,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionText: { flex: 1, gap: 2 },
});
