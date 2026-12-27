import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/AppText';
import { costOf } from '@/features/shopping/budget';
import type { ShopProduct } from '@/services/processing/client';
import { colors, radius, spacing } from '@/theme/tokens';

/** German price format: "7,99 €"; whole amounts such as budgets as "20 €". */
export const euro = (n: number) => {
  const rounded = Math.round(n * 100) / 100;
  return new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: Number.isInteger(rounded) ? 0 : 2,
  }).format(rounded);
};

export function openProduct(url: string) {
  void WebBrowser.openBrowserAsync(url);
}

/** A real product exactly as the shop returned it: image, price, shipping (or "unknown"), total and link. */
export function ProductCard({ product, cheapest }: { product: ShopProduct; cheapest?: boolean }) {
  const cost = costOf(product);
  const fetched = new Date(product.fetched_at);
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${product.title}, ${euro(cost.amount)}${cost.shippingKnown ? ' including shipping' : ', shipping unknown'}. Open in ${product.source}`}
      onPress={() => openProduct(product.url)}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.imageWrap}>
        {product.image ? (
          <Image
            source={{ uri: product.image }}
            contentFit="contain"
            style={StyleSheet.absoluteFill}
            transition={150}
          />
        ) : (
          <AppText variant="caption" color="textSubtle">
            No image
          </AppText>
        )}
      </View>
      <View style={styles.body}>
        {cheapest ? (
          <AppText variant="overline" color="success">
            Cheapest
          </AppText>
        ) : null}
        <AppText variant="bodyStrong" numberOfLines={2}>
          {product.title}
        </AppText>
        <AppText variant="heading">{euro(cost.amount)}</AppText>
        <AppText variant="caption" color={cost.shippingKnown ? 'textMuted' : 'danger'}>
          {cost.shippingKnown
            ? product.shipping
              ? `${euro(product.price)} + ${euro(product.shipping)} shipping`
              : `${euro(product.price)}, free shipping`
            : `${euro(product.price)} + shipping unknown`}
        </AppText>
        <AppText variant="caption" color="textMuted" numberOfLines={1}>
          {[product.source, product.seller, product.condition].filter(Boolean).join(' · ')}
        </AppText>
        <AppText variant="caption" color="textSubtle">
          Price checked {fetched.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.sm,
    borderRadius: radius.lg,
    backgroundColor: colors.surfaceRaised,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  pressed: { opacity: 0.85 },
  imageWrap: {
    width: 96,
    height: 120,
    borderRadius: radius.md,
    backgroundColor: colors.garmentBackdrop,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: 2 },
});
