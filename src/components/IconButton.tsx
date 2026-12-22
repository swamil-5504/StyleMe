import { Pressable, StyleSheet } from 'react-native';

import { Icon, type IconName } from '@/components/Icon';
import { colors, minTouchTarget, radius } from '@/theme/tokens';

type Props = {
  icon: IconName;
  label: string;
  onPress: () => void;
  variant?: 'plain' | 'filled' | 'raised';
  color?: string;
  size?: number;
  disabled?: boolean;
};

export function IconButton({ icon, label, onPress, variant = 'plain', color, size = 22, disabled }: Props) {
  const fg = color ?? (variant === 'filled' ? colors.onInk : colors.text);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        variant === 'filled' && styles.filled,
        variant === 'raised' && styles.raised,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}>
      <Icon name={icon} size={size} color={fg} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    width: minTouchTarget,
    height: minTouchTarget,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filled: { backgroundColor: colors.ink },
  raised: { backgroundColor: 'rgba(250,249,246,0.92)' },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.4 },
});
