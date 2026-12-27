import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { useShopStatus } from '@/features/discover/useDiscover';
import { colors, radius, spacing } from '@/theme/tokens';

function Step({ n, children }: { n: number; children: string }) {
  return (
    <View style={styles.step}>
      <AppText variant="bodyStrong" style={styles.num}>
        {n}
      </AppText>
      <AppText variant="body" style={styles.flex}>
        {children}
      </AppText>
    </View>
  );
}

/** How real product listings get into the stylist, and what each connection needs. Nothing here costs money. */
export default function ShopSetup() {
  const { config, status } = useShopStatus();
  const client = useQueryClient();
  const providers = status.data?.providers ?? [];

  return (
    <Screen>
      <AppText variant="title">Real products in your looks</AppText>
      <AppText variant="body" color="textMuted" style={styles.lead}>
        StyleMe never makes up products or prices. New pieces with a price come from a shop&apos;s official product
        data, fetched by the StyleMe server on your PC; its keys stay on the PC. Until one is connected, Explore shows a
        clearly labelled sample catalogue with example prices.
      </AppText>

      <View style={styles.card}>
        <AppText variant="overline" color="textMuted">
          Status
        </AppText>
        {!config ? (
          <AppText variant="body">Your PC is not paired yet.</AppText>
        ) : status.isError ? (
          <AppText variant="body">Your PC is not answering. Start it with npm run server.</AppText>
        ) : (
          providers.map((p) => (
            <View key={p.id} style={styles.statusRow}>
              <AppText variant="body">{p.name}</AppText>
              <AppText variant="bodyStrong" color={p.configured ? 'success' : 'textMuted'}>
                {p.configured ? 'Connected' : 'Not set up'}
              </AppText>
            </View>
          ))
        )}
        {config ? (
          <Button
            label="Check again"
            variant="secondary"
            onPress={() => client.invalidateQueries({ queryKey: ['shop-status'] })}
          />
        ) : (
          <Button label="Pair your PC" variant="secondary" onPress={() => router.push('/processing')} />
        )}
      </View>

      <View style={styles.section}>
        <AppText variant="heading">Product feeds (Awin, Adtraction, CJ, Impact …)</AppText>
        <AppText variant="caption" color="textMuted">
          Affiliate networks give approved partners free product feeds of fashion shops: real photos, prices, shipping
          and links, refreshed daily. StyleMe reads any feed in Google Merchant or network CSV/XML format.
        </AppText>
        <Step n={1}>Sign up as a publisher (free) at a network, e.g. awin.com, and add your website or app.</Step>
        <Step n={2}>Apply to fashion shops that deliver to Germany; feeds appear once a shop approves you.</Step>
        <Step n={3}>Copy the feed download link (Awin: Toolbox → Create-a-Feed → CSV → copy link).</Step>
        <Step n={4}>
          Paste it into server/.env as PRODUCT_FEED_URLS (several links separated by spaces) and restart npm run server.
        </Step>
      </View>

      <View style={styles.section}>
        <AppText variant="heading">eBay (free)</AppText>
        <AppText variant="caption" color="textMuted">
          New and used fashion on eBay.de, buy-it-now listings that ship to Germany, with shipping costs.
        </AppText>
        <Step n={1}>Create a free account at developer.ebay.com.</Step>
        <Step n={2}>Create a Production keyset and copy its App ID and Cert ID.</Step>
        <Step n={3}>
          On the PC, copy server/.env.example to server/.env and paste them as EBAY_CLIENT_ID and EBAY_CLIENT_SECRET.
        </Step>
        <Step n={4}>Restart npm run server, then tap Check again.</Step>
      </View>

      <View style={styles.section}>
        <AppText variant="heading">Tradedoubler (optional)</AppText>
        <AppText variant="caption" color="textMuted">
          Product feeds of fashion shops in the Tradedoubler affiliate network. Free, but it needs a publisher account
          with a website, and each shop has to approve you before its feed can be used.
        </AppText>
        <Step n={1}>Sign up as a publisher at tradedoubler.com and add your site.</Step>
        <Step n={2}>Apply to the fashion programmes you want; note the feed ids of approved ones.</Step>
        <Step n={3}>Account → Manage tokens → copy the PRODUCTS token.</Step>
        <Step n={4}>Add TRADEDOUBLER_TOKEN and TRADEDOUBLER_FEED_IDS to server/.env and restart the server.</Step>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  lead: { marginTop: spacing.sm, marginBottom: spacing.xl },
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    marginBottom: spacing.xl,
  },
  statusRow: { flexDirection: 'row', justifyContent: 'space-between' },
  section: { gap: spacing.sm, marginBottom: spacing.xl },
  step: { flexDirection: 'row', gap: spacing.md },
  num: { width: 18, color: colors.accent },
  flex: { flex: 1 },
});
