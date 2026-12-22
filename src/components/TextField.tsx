import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { AppText } from '@/components/AppText';
import { colors, fonts, minTouchTarget, radius, spacing } from '@/theme/tokens';

type Props = Omit<TextInputProps, 'style'> & {
  label: string;
  error?: string | null;
  hint?: string;
  /** Adds a Show/Hide toggle for password fields. */
  secure?: boolean;
};

export function TextField({ label, error, hint, secure, ...input }: Props) {
  const [hidden, setHidden] = useState(true);
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.root}>
      <AppText variant="caption" color="textMuted">
        {label}
      </AppText>
      <View style={[styles.box, focused && styles.focused, !!error && styles.errored]}>
        <TextInput
          {...input}
          accessibilityLabel={label}
          secureTextEntry={secure ? hidden : input.secureTextEntry}
          placeholderTextColor={colors.textSubtle}
          onFocus={(e) => {
            setFocused(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            input.onBlur?.(e);
          }}
          style={styles.input}
        />
        {secure ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? 'Show password' : 'Hide password'}
            hitSlop={8}
            onPress={() => setHidden((h) => !h)}
            style={styles.toggle}>
            <AppText variant="caption" color="textMuted">
              {hidden ? 'Show' : 'Hide'}
            </AppText>
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <AppText variant="caption" color="danger" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" color="textSubtle">
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.xs + 2 },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: minTouchTarget + 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
    paddingHorizontal: spacing.lg,
  },
  focused: { borderColor: colors.text },
  errored: { borderColor: colors.danger },
  input: { flex: 1, fontFamily: fonts.sans, fontSize: 16, color: colors.text, paddingVertical: spacing.md },
  toggle: { paddingLeft: spacing.md, minHeight: minTouchTarget, justifyContent: 'center' },
});
