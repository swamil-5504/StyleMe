# Releases

| Version | Phase | Status | Install |
|---|---|---|---|
| 0.1.0 | Foundation | Completed (Expo Go) | `npm start`, then scan with Expo Go; no signed iOS binary (no paid Apple account) |
| 0.2.0 | Authentication | Pending | — |
| 0.3.0 | Digital Closet | Pending | — |
| 0.4.0 | Image Processing | Pending | — |
| 0.5.0 | Clothing Intelligence | Pending | — |
| 0.6.0 | AI Stylist | Pending | — |
| 0.7.0 | Complete MVP | Pending | — |

## 0.1.0 — Foundation (2026-12-22)

- Build number: none (no EAS iOS build; requires an Apple Developer Program membership).
- Features: design tokens and components, splash screen and app icon, welcome screen, persisted guest session,
  five-tab native navigation (Home, My Closet, AI Stylist, Saved, Profile), honest empty states, EAS profiles,
  npm scripts, docs.
- Tests: `npm run check`: typecheck, lint, 9 Jest tests passing; `expo-doctor` 20/20; iOS bundle export succeeds.
- Known issues: on web only, the tab bar renders at the top and overlaps page headers (native iOS/Android use a
  bottom bar).
- Download URL: none. Install path: Expo Go (see docs/ios-setup.md).
