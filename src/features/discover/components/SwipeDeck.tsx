import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { usePanGesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { AppText } from '@/components/AppText';
import { Icon, type IconName } from '@/components/Icon';
import { Metrics } from '@/features/discover/components/LookCard';
import { LookPreview, pieceName } from '@/features/discover/components/LookPieces';
import type { Look } from '@/features/discover/generate';
import { ScoreBadge } from '@/features/stylist/components/ScoreBadge';
import { colors, fonts, radius, shadow, spacing } from '@/theme/tokens';

export type SwipeDirection = 'like' | 'nope';

type Props = {
  looks: Look[];
  /** Index of the look on top (owned by the parent, so it survives re-renders). */
  index: number;
  savedIds: ReadonlySet<string>;
  onSwipe: (look: Look, direction: SwipeDirection) => void;
  onSave: (look: Look) => void;
  onOpen: (look: Look) => void;
};

/** Distance (share of the card width) or speed that counts as a decided swipe. */
const DECIDE = 0.28;
const FLING_SPEED = 900;

function Card({ look, topPick }: { look: Look; topPick: boolean }) {
  return (
    <View style={styles.card}>
      <View>
        <LookPreview look={look} aspectRatio={1.18} />
        <View style={styles.badge}>
          <ScoreBadge score={look.recommendation.scores.overall} />
        </View>
      </View>
      <View style={styles.body}>
        {topPick ? (
          <AppText variant="overline" color="accent">
            Top pick for today
          </AppText>
        ) : null}
        <AppText variant="heading" style={styles.title} numberOfLines={2}>
          {look.recommendation.title}
        </AppText>
        <AppText variant="caption" color="textMuted" numberOfLines={1}>
          {look.pieces.map(pieceName).join('  ·  ')}
        </AppText>
        <Metrics look={look} />
      </View>
    </View>
  );
}

function RoundButton({
  icon,
  label,
  onPress,
  tone = 'plain',
  size = 56,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  tone?: 'plain' | 'like' | 'nope';
  size?: number;
}) {
  const color = tone === 'like' ? colors.accent : tone === 'nope' ? colors.textMuted : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.round,
        { width: size, height: size, borderRadius: size / 2 },
        pressed && styles.pressed,
      ]}>
      <Icon name={icon} size={size * 0.42} color={color} />
    </Pressable>
  );
}

/**
 * One look at a time, like a dating app: drag right (or tap the heart) to like it, left (or ✕) for "not for me",
 * tap the card for details, bookmark to save. Likes and dislikes feed the personal model.
 */
export function SwipeDeck({ looks, index, savedIds, onSwipe, onSave, onOpen }: Props) {
  const { width } = useWindowDimensions();
  const x = useSharedValue(0);
  const [busy, setBusy] = useState(false);
  const look = looks[index];
  const next = looks[index + 1];
  const throwDistance = width * 1.4;

  const decided = (direction: SwipeDirection) => {
    if (Platform.OS !== 'web') void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const current = looks[index];
    x.value = 0;
    setBusy(false);
    if (current) onSwipe(current, direction);
  };

  const throwCard = (direction: SwipeDirection) => {
    if (busy || !look) return;
    setBusy(true);
    x.value = withTiming(direction === 'like' ? throwDistance : -throwDistance, { duration: 260 }, () =>
      scheduleOnRN(decided, direction),
    );
  };

  const pan = usePanGesture({
    activeOffsetX: [-12, 12],
    failOffsetY: [-18, 18],
    onUpdate: (e) => {
      'worklet';
      x.value = e.translationX;
    },
    onDeactivate: (e) => {
      'worklet';
      const far = Math.abs(e.translationX) > width * DECIDE || Math.abs(e.velocityX) > FLING_SPEED;
      if (!far) {
        x.value = withSpring(0, { damping: 18, stiffness: 180 });
        return;
      }
      const direction: SwipeDirection = e.translationX > 0 ? 'like' : 'nope';
      x.value = withTiming(direction === 'like' ? throwDistance : -throwDistance, { duration: 200 }, () =>
        scheduleOnRN(decided, direction),
      );
    },
  });

  const topStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.value }, { rotate: `${interpolate(x.value, [-width, width], [-12, 12])}deg` }],
  }));
  const nextStyle = useAnimatedStyle(() => {
    const t = Math.min(1, Math.abs(x.value) / (width * DECIDE));
    return { transform: [{ scale: 0.94 + 0.06 * t }], opacity: 0.6 + 0.4 * t };
  });
  const likeStyle = useAnimatedStyle(() => ({ opacity: interpolate(x.value, [20, width * DECIDE], [0, 1], 'clamp') }));
  const nopeStyle = useAnimatedStyle(() => ({
    opacity: interpolate(x.value, [-width * DECIDE, -20], [1, 0], 'clamp'),
  }));

  if (!look) return null;
  const saved = savedIds.has(look.id);

  return (
    <View style={styles.root}>
      <View style={styles.stack}>
        {next ? (
          <Animated.View style={[styles.layer, styles.behind, nextStyle]} pointerEvents="none">
            <Card look={next} topPick={false} />
          </Animated.View>
        ) : null}
        <GestureDetector gesture={pan}>
          <Animated.View key={look.id} style={[styles.layer, topStyle]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${look.recommendation.title}. Open details`}
              accessibilityHint="Swipe right to like, left for not for me"
              onPress={() => onOpen(look)}>
              <Card look={look} topPick={index === 0} />
            </Pressable>
            <Animated.View style={[styles.stamp, styles.stampLike, likeStyle]} pointerEvents="none">
              <AppText variant="heading" color="accent">
                LOVE IT
              </AppText>
            </Animated.View>
            <Animated.View style={[styles.stamp, styles.stampNope, nopeStyle]} pointerEvents="none">
              <AppText variant="heading" color="textMuted">
                NOT FOR ME
              </AppText>
            </Animated.View>
          </Animated.View>
        </GestureDetector>
      </View>

      <View style={styles.controls}>
        <AppText variant="caption" color="textSubtle" style={styles.counter}>
          {index + 1}/{looks.length}
        </AppText>
        <RoundButton icon="close" label="Not for me" tone="nope" onPress={() => throwCard('nope')} />
        <RoundButton
          icon={saved ? 'bookmark-fill' : 'bookmark'}
          label={saved ? 'Saved' : 'Save look'}
          size={44}
          onPress={() => onSave(look)}
        />
        <RoundButton icon="heart" label="Love it" tone="like" onPress={() => throwCard('like')} />
        <View style={styles.counter} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
  stack: { position: 'relative' },
  layer: { width: '100%' },
  behind: { position: 'absolute', top: 0, left: 0, right: 0 },
  card: {
    backgroundColor: colors.surfaceRaised,
    borderRadius: radius.xl,
    padding: spacing.md,
    gap: spacing.md,
    ...shadow.card,
  },
  badge: { position: 'absolute', top: spacing.md, left: spacing.md },
  body: { gap: spacing.xs, paddingHorizontal: spacing.xs },
  title: { fontFamily: fonts.serif, fontSize: 22, lineHeight: 28, fontWeight: '400' },
  stamp: {
    position: 'absolute',
    top: spacing.xxl,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radius.md,
    borderWidth: 2.5,
    backgroundColor: 'rgba(255,255,255,0.9)',
  },
  stampLike: { left: spacing.xl, borderColor: colors.accent, transform: [{ rotate: '-12deg' }] },
  stampNope: { right: spacing.xl, borderColor: colors.textMuted, transform: [{ rotate: '12deg' }] },
  controls: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: spacing.xl },
  counter: { width: 36 },
  round: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceRaised,
    ...shadow.card,
  },
  pressed: { opacity: 0.7, transform: [{ scale: 0.95 }] },
});
