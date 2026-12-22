# Changelog

## [Unreleased]

### Fixed
- Web preview: bottom tab bar via headless tabs (`(tabs)/_layout.web.tsx`), so headers are no longer covered.
- Profile: last settings row divider no longer overflows the rounded card.
- Welcome: garment mosaic fills tall screens instead of leaving an empty gap.
- Reduced extra bottom padding; iOS native tabs already inset the first ScrollView.

### Added
- `npm run start:tunnel` (ngrok tunnel) and `@expo/ngrok` dev dependency.
- Docs: physical iPhones need Expo CLI and Expo Go signed in to the same free Expo account.

## [0.1.0] - 2026-12-22

### Added
- Expo SDK 58 project (TypeScript strict, Expo Router with routes in `src/app`).
- StyleMe design tokens (`src/theme/tokens.ts`) and components: AppText, Button (with haptics), Screen,
  ScreenHeader, EmptyState, ShortcutCard, GarmentGlyph illustrations.
- Hanger app icon, splash and Android adaptive icons (`scripts/generate-icons.py`).
- Welcome screen with guest mode; session persisted with `expo-sqlite/kv-store`.
- Native tab navigation: Home, My Closet, AI Stylist, Saved, Profile.
- EAS build profiles (development, development-simulator, preview, production) and npm scripts.
- Jest + React Native Testing Library, ESLint + Prettier.
- Documentation: README, architecture, iOS setup, Android setup.
