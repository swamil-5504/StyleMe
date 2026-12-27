import { CameraView, useCameraPermissions } from 'expo-camera';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { Linking, Platform, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Chip, ChipGroup } from '@/components/Chip';
import { FormMessage } from '@/components/FormMessage';
import { ListRow, ListSection } from '@/components/ListRow';
import { TextField } from '@/components/TextField';
import { checkServer } from '@/services/processing/client';
import { connectToServer } from '@/services/processing/connect';
import { processingConfig, useProcessingSettings } from '@/services/processing/settingsStore';
import { ProcessingError, normaliseServerUrl, parsePairingCode } from '@/services/processing/types';
import { colors, radius, spacing } from '@/theme/tokens';
import { confirmAsync } from '@/utils/dialogs';

function allowTunnel(): Promise<boolean> {
  return confirmAsync(
    'Send photos through the tunnel?',
    'Your phone cannot reach your PC over Wi-Fi, but it can through the tunnel that is serving the app. Photos would ' +
      'then pass through the tunnel service (ngrok) on the way to your PC. For a Wi-Fi-only connection, cancel and ' +
      'start the app with "npm start" with the phone on the same Wi-Fi as the PC.',
    'Use tunnel',
  );
}

/** Pair the app with the StyleMe processing server running on the user's own PC. */
export default function ProcessingSettings() {
  const settings = useProcessingSettings();
  const paired = !!settings.url && !!settings.token;
  const [scanning, setScanning] = useState(false);
  const [permission, requestPermission] = useCameraPermissions();
  const [address, setAddress] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Pairing: find a route that works, then remember it.
  const link = useMutation({
    mutationFn: (cfg: { url: string; token: string }) => connectToServer(cfg.url, cfg.token, { allowTunnel }),
  });
  // "Test connection" on an existing pairing, through the route it uses.
  const test = useMutation({
    mutationFn: () => {
      const cfg = processingConfig(settings);
      if (!cfg) throw new ProcessingError('unreachable', 'Not paired.');
      return checkServer(cfg, 15000);
    },
  });
  const busy = link.isPending || test.isPending;
  const health = test.data ?? link.data?.health;

  function connect(url: string, token: string) {
    setError(null);
    test.reset();
    link.mutate(
      { url, token },
      {
        onSuccess: ({ route }) => settings.pair(url, token, route),
        onError: (e) => setError(e instanceof ProcessingError ? e.message : 'Could not connect.'),
      },
    );
  }

  function retest() {
    setError(null);
    link.reset();
    test.mutate(undefined, {
      onError: (e) => setError(e instanceof ProcessingError ? e.message : 'Could not connect.'),
    });
  }

  function submitManual() {
    const url = normaliseServerUrl(address);
    if (!url) return setError('Enter the address shown by the server, e.g. 192.168.1.20:8765.');
    if (code.trim().length < 16) return setError('Enter the pairing code shown by the server.');
    connect(url, code.trim());
  }

  async function startScan() {
    setError(null);
    if (!permission?.granted) {
      const result = await requestPermission();
      if (!result.granted) {
        if (!result.canAskAgain) void Linking.openSettings();
        return;
      }
    }
    setScanning(true);
  }

  if (scanning) {
    return (
      <View style={styles.scanner}>
        <CameraView
          style={StyleSheet.absoluteFill}
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={({ data }) => {
            const pairing = parsePairingCode(data);
            if (!pairing) return;
            setScanning(false);
            connect(pairing.url, pairing.token);
          }}
        />
        <View style={styles.scanFrame} pointerEvents="none" />
        <View style={styles.scanFooter}>
          <AppText variant="body" color="onInk" align="center">
            Point the camera at the QR code in the server window on your PC.
          </AppText>
          <Button label="Cancel" variant="secondary" onPress={() => setScanning(false)} />
        </View>
      </View>
    );
  }

  return (
    <ScrollView style={styles.root} contentContainerStyle={styles.content} contentInsetAdjustmentBehavior="automatic">
      <AppText variant="body" color="textMuted">
        Background removal, cutting garments out of outfit photos and automatic tagging run on a free StyleMe server on
        your own PC. Photos go only to that PC over your Wi-Fi, are processed in memory and are not kept there or sent
        anywhere else. Without it, StyleMe still works and detects colours on the phone.
      </AppText>

      {paired ? (
        <ListSection title="Connected">
          <ListRow label="Server" value={settings.url ?? ''} />
          <ListRow label="Route" value={settings.route === 'dev-server' ? 'Via the app connection' : 'Wi-Fi'} />
          <ListRow
            label="Status"
            value={busy ? 'Checking…' : health ? 'Online' : test.isError ? 'Not reachable' : 'Tap Test'}
            last
          />
        </ListSection>
      ) : null}

      <FormMessage tone="error" message={error} />
      {health && !error ? (
        <FormMessage
          tone="success"
          message={health.ready ? 'Connected. Models are ready.' : 'Connected. Models are still loading on the PC.'}
        />
      ) : null}

      {paired ? (
        <View style={styles.buttons}>
          <Button label="Test connection" loading={busy} onPress={retest} />
          <Button
            label="Disconnect"
            variant="ghost"
            onPress={() => {
              settings.unpair();
              test.reset();
              link.reset();
            }}
          />
        </View>
      ) : (
        <>
          <ListSection title="1. Start the server on your PC">
            <View style={styles.steps}>
              <AppText variant="body">In the StyleMe folder on your PC run:</AppText>
              <AppText variant="caption" style={styles.code}>
                npm run server
              </AppText>
              <AppText variant="caption" color="textMuted">
                Wait until it says Models ready. The first start downloads the free models (about 1 GB). If the phone
                cannot reach the PC over Wi-Fi, StyleMe connects through the same link that loads the app.
              </AppText>
            </View>
          </ListSection>
          <ListSection title="2. Pair this phone">
            <View style={styles.steps}>
              {Platform.OS !== 'web' ? <Button label="Scan pairing code" onPress={startScan} /> : null}
              <AppText variant="caption" color="textMuted">
                Or type the address and pairing code shown by the server:
              </AppText>
              <TextField
                label="Address"
                value={address}
                onChangeText={setAddress}
                placeholder="192.168.1.20:8765"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
              />
              <TextField
                label="Pairing code"
                value={code}
                onChangeText={setCode}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <Button label="Connect" variant="secondary" loading={busy} onPress={submitManual} />
            </View>
          </ListSection>
        </>
      )}

      <ListSection title="Processing">
        <View style={styles.steps}>
          <AppText variant="bodyStrong">Background model</AppText>
          <ChipGroup>
            <Chip
              label="Fast (~1 s)"
              selected={settings.quality === 'fast'}
              onPress={() => settings.update({ quality: 'fast' })}
            />
            <Chip
              label="Best edges (~10 s)"
              selected={settings.quality === 'quality'}
              onPress={() => settings.update({ quality: 'quality' })}
            />
          </ChipGroup>
          <AppText variant="caption" color="textMuted">
            Fast uses IS-Net; Best edges uses BiRefNet, which keeps fine edges such as sleeves and laces cleaner.
          </AppText>
        </View>
        <View style={styles.switchRow}>
          <View style={styles.flex}>
            <AppText variant="body">Straighten garments</AppText>
            <AppText variant="caption" color="textMuted">
              Rotates slightly tilted flat-lay photos upright. Never distorts the garment.
            </AppText>
          </View>
          <Switch value={settings.straighten} onValueChange={(straighten) => settings.update({ straighten })} />
        </View>
        <View style={styles.switchRow}>
          <View style={styles.flex}>
            <AppText variant="body">Clean up image</AppText>
            <AppText variant="caption" color="textMuted">
              Gives single garments a shop look: clean outline, softer creases, no lint, fresher colour. Hue, prints and
              shape are kept.
            </AppText>
          </View>
          <Switch value={settings.enhance} onValueChange={(enhance) => settings.update({ enhance })} />
        </View>
        {settings.enhance ? (
          <View style={styles.steps}>
            <AppText variant="bodyStrong">Clean-up strength</AppText>
            <ChipGroup>
              <Chip
                label="Standard"
                selected={settings.finish === 'standard'}
                onPress={() => settings.update({ finish: 'standard' })}
              />
              <Chip
                label="Strong"
                selected={settings.finish === 'strong'}
                onPress={() => settings.update({ finish: 'strong' })}
              />
            </ChipGroup>
            <AppText variant="caption" color="textMuted">
              Strong irons out wrinkles and frizzy edges much more, for very creased clothes. Fabric texture becomes
              smoother; very fine details next to prints can soften.
            </AppText>
          </View>
        ) : null}
      </ListSection>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.xl, gap: spacing.xl, paddingBottom: spacing.xxxl },
  buttons: { gap: spacing.sm },
  steps: { gap: spacing.md, padding: spacing.lg },
  code: {
    fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }),
    backgroundColor: colors.surface,
    padding: spacing.sm,
    borderRadius: radius.sm,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  flex: { flex: 1, gap: 2 },
  scanner: { flex: 1, backgroundColor: '#000', justifyContent: 'flex-end' },
  scanFrame: {
    position: 'absolute',
    alignSelf: 'center',
    top: '25%',
    width: 240,
    height: 240,
    borderRadius: radius.xl,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.85)',
  },
  scanFooter: { padding: spacing.xl, gap: spacing.md, paddingBottom: spacing.xxxl },
});
