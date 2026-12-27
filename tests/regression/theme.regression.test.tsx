/**
 * Design-consistency regression guard. StyleMe's look comes from src/theme/tokens.ts; a feature PR must not
 * silently restyle the app. Changing a token on purpose is a design decision: update this file in the same PR
 * and say why in the PR description, so the reviewer sees it.
 */
import { render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { AppText } from '@/components/AppText';
import { Button } from '@/components/Button';
import { EmptyState } from '@/components/EmptyState';
import { colors, minTouchTarget, radius, spacing, typography } from '@/theme/tokens';

import appJson from '../../app.json';

describe('regression: design tokens', () => {
  it('keeps the StyleMe palette', () => {
    expect(colors).toEqual({
      background: '#FAF9F6',
      surface: '#F1F0ED',
      surfaceRaised: '#FFFFFF',
      garmentBackdrop: '#E9E9E9',
      text: '#222222',
      textMuted: '#777777',
      textSubtle: '#A3A19C',
      border: '#E3E1DC',
      accent: '#8A5A44',
      accentSoft: '#EFE5DE',
      onAccent: '#FAF9F6',
      ink: '#222222',
      onInk: '#FAF9F6',
      danger: '#B3261E',
      success: '#3B6E4F',
    });
  });

  it('keeps spacing, radii and touch targets', () => {
    expect(spacing).toEqual({ xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 });
    expect(radius).toEqual({ sm: 8, md: 14, lg: 20, xl: 28, pill: 999 });
    expect(minTouchTarget).toBeGreaterThanOrEqual(44); // Apple HIG / Material minimum
  });

  it('keeps the type scale', () => {
    const scale = Object.fromEntries(
      Object.entries(typography).map(([k, v]) => [k, { size: v.fontSize, line: v.lineHeight, weight: v.fontWeight }]),
    );
    expect(scale).toEqual({
      display: { size: 40, line: 46, weight: '400' },
      title: { size: 28, line: 34, weight: '400' },
      heading: { size: 18, line: 24, weight: '600' },
      body: { size: 16, line: 23, weight: '400' },
      bodyStrong: { size: 16, line: 23, weight: '600' },
      caption: { size: 13, line: 18, weight: '400' },
      overline: { size: 11, line: 14, weight: '600' },
    });
  });

  it('app.json splash and background match the theme', () => {
    const expo = appJson.expo;
    expect(expo.backgroundColor).toBe(colors.background);
    expect(expo.userInterfaceStyle).toBe('light');
    const splash = expo.plugins.find((p) => Array.isArray(p) && p[0] === 'expo-splash-screen') as [
      string,
      { backgroundColor: string },
    ];
    expect(splash[1].backgroundColor).toBe(colors.background);
  });
});

describe('regression: core components use the tokens', () => {
  it('AppText applies the variant and colour tokens', async () => {
    await render(
      <AppText variant="title" color="accent">
        Hello
      </AppText>,
    );
    const style = StyleSheet.flatten(screen.getByText('Hello').props.style);
    expect(style).toMatchObject({ fontSize: typography.title.fontSize, color: colors.accent });
  });

  it('primary Button is ink-on-pill and large enough to tap', async () => {
    await render(<Button label="Continue" onPress={() => {}} />);
    const button = screen.getByRole('button');
    const style = StyleSheet.flatten(button.props.style);
    expect(style.backgroundColor).toBe(colors.ink);
    expect(style.borderRadius).toBe(radius.pill);
    expect(style.minHeight).toBeGreaterThanOrEqual(minTouchTarget);
  });

  it('EmptyState renders its copy with theme text colours', async () => {
    await render(<EmptyState title="Nothing here" description="Add something" />);
    expect(StyleSheet.flatten(screen.getByText('Nothing here').props.style).color).toBe(colors.text);
    expect(StyleSheet.flatten(screen.getByText('Add something').props.style).color).toBe(colors.textMuted);
  });
});
