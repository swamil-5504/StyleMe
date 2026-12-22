import { Image, type ImageContentFit } from 'expo-image';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { GarmentGlyph } from '@/components/illustrations/GarmentGlyph';
import { resolveImageUri } from '@/services/images/imageStore';
import { colors } from '@/theme/tokens';

type Props = {
  path: string | null | undefined;
  style?: StyleProp<ViewStyle>;
  fit?: ImageContentFit;
  accessibilityLabel?: string;
};

/** A garment photo on the standard light-grey closet backdrop (#E9E9E9). */
export function ClothingImage({ path, style, fit = 'cover', accessibilityLabel }: Props) {
  const uri = resolveImageUri(path);
  return (
    <View style={[styles.backdrop, style]}>
      {uri ? (
        <Image
          source={{ uri }}
          contentFit={fit}
          transition={150}
          style={StyleSheet.absoluteFill}
          accessibilityLabel={accessibilityLabel}
          recyclingKey={uri}
        />
      ) : (
        <GarmentGlyph kind="tee" size={48} color={colors.textSubtle} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    backgroundColor: colors.garmentBackdrop,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
