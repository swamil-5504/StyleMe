import { CameraView, useCameraPermissions, type CameraType } from 'expo-camera';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
import { useAddQueue } from '@/features/wardrobe/stores';
import { useReplaceClothingImage } from '@/features/wardrobe/useWardrobe';
import { colors, radius, spacing } from '@/theme/tokens';

/** Full-screen camera with a framing guide. Adds a new item, or replaces an item's photo in replace mode. */
export default function Camera() {
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [facing, setFacing] = useState<CameraType>('back');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { start, replaceItemId, setReplaceTarget } = useAddQueue();
  const replace = useReplaceClothingImage();

  const close = () => {
    setReplaceTarget(null);
    router.back();
  };

  if (!permission) return <View style={styles.black} />;

  if (!permission.granted) {
    return (
      <SafeAreaView style={styles.permission}>
        <AppText variant="title">Camera access</AppText>
        <AppText variant="body" color="textMuted">
          StyleMe uses the camera only to photograph your clothes. Photos stay on this device.
        </AppText>
        {permission.canAskAgain ? (
          <Button label="Allow camera" onPress={requestPermission} />
        ) : (
          <Button label="Open Settings" onPress={() => void Linking.openSettings()} />
        )}
        <Button label="Not now" variant="ghost" onPress={close} />
      </SafeAreaView>
    );
  }

  async function capture() {
    if (!camera.current || busy) return;
    setBusy(true);
    setError(null);
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.9, exif: false });
      if (!photo?.uri) throw new Error('No photo returned');
      const picked = { uri: photo.uri, width: photo.width, height: photo.height, mimeType: 'image/jpeg' };
      if (replaceItemId) {
        await replace.mutateAsync({ id: replaceItemId, photo: picked });
        close();
      } else {
        start([picked]);
        router.replace('/clothing/new');
      }
    } catch (e) {
      console.warn('[camera] capture failed', e);
      setError('Could not take the photo. Try again.');
      setBusy(false);
    }
  }

  return (
    <View style={styles.black}>
      <CameraView ref={camera} style={StyleSheet.absoluteFill} facing={facing} onCameraReady={() => setReady(true)} />
      <SafeAreaView style={styles.overlay} pointerEvents="box-none">
        <View style={styles.top}>
          <IconButton icon="close" label="Close camera" variant="raised" onPress={close} />
          <AppText variant="caption" color="onInk" style={styles.hint}>
            {replaceItemId ? 'New photo for this item' : 'Fit the whole garment inside the frame'}
          </AppText>
          <IconButton
            icon="flip"
            label="Switch camera"
            variant="raised"
            onPress={() => setFacing((f) => (f === 'back' ? 'front' : 'back'))}
          />
        </View>
        <View pointerEvents="none" style={styles.frame} />
        {error ? (
          <AppText variant="caption" color="onInk" align="center" style={styles.error}>
            {error}
          </AppText>
        ) : null}
        <View style={styles.bottom}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Take photo"
            disabled={!ready || busy}
            onPress={capture}
            style={({ pressed }) => [styles.shutter, pressed && styles.shutterPressed, (!ready || busy) && styles.dim]}>
            {busy ? <ActivityIndicator color={colors.ink} /> : <View style={styles.shutterInner} />}
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  black: { flex: 1, backgroundColor: '#000' },
  overlay: { flex: 1, justifyContent: 'space-between' },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: spacing.lg },
  hint: { flex: 1, textAlign: 'center', textShadowColor: 'rgba(0,0,0,0.6)', textShadowRadius: 4 },
  frame: {
    flex: 1,
    marginHorizontal: spacing.xxl,
    marginVertical: spacing.xl,
    borderRadius: radius.xl,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.75)',
    borderStyle: 'dashed',
  },
  error: { marginBottom: spacing.sm },
  bottom: { alignItems: 'center', paddingBottom: spacing.xl },
  shutter: {
    width: 78,
    height: 78,
    borderRadius: 39,
    borderWidth: 4,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: { width: 62, height: 62, borderRadius: 31, backgroundColor: '#fff' },
  shutterPressed: { transform: [{ scale: 0.94 }] },
  dim: { opacity: 0.5 },
  permission: {
    flex: 1,
    backgroundColor: colors.background,
    padding: spacing.xl,
    gap: spacing.md,
    justifyContent: 'center',
  },
});
