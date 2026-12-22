import { Pressable } from 'react-native';

import { AppText } from '@/components/AppText';
import { minTouchTarget } from '@/theme/tokens';

type Props = { label: string; onPress: () => void; align?: 'left' | 'center' | 'right' };

export function TextLink({ label, onPress, align = 'center' }: Props) {
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [{ minHeight: minTouchTarget, justifyContent: 'center', opacity: pressed ? 0.6 : 1 }]}>
      <AppText variant="bodyStrong" align={align} style={{ textDecorationLine: 'underline' }}>
        {label}
      </AppText>
    </Pressable>
  );
}
