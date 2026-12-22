# Releases

| Version | Phase | Status | Install |
|---|---|---|---|
| 0.1.0 | Foundation | Completed (Expo Go) | `npm start`, then scan with Expo Go; no signed iOS binary (no paid Apple account) |
| 0.2.0 | Authentication | Completed (Expo Go) | `npx expo start --tunnel`, scan with Expo Go; no signed iOS binary (no paid Apple account) |
| 0.3.0 | Digital Closet | Completed (Expo Go) | `npx expo start --tunnel`, scan with Expo Go; no signed iOS binary (no paid Apple account) |
| 0.4.0 | Image Processing | Pending | — |
| 0.5.0 | Clothing Intelligence | Pending | — |
| 0.6.0 | AI Stylist | Pending | — |
| 0.7.0 | Complete MVP | Pending | — |

## 0.3.0 — Digital closet (2026-12-23)

- Build number: none (Expo Go; EAS iOS device builds need an Apple Developer Program membership).
- Features: add clothing from the camera (framing guide, front/back switch, permission handling) or the photo
  library (up to 10 photos at once, one details step per photo, skip); photos are orientation-corrected,
  re-encoded as JPEG capped at 2048 px, with a 512 px thumbnail, stored in the app's documents folder;
  SQLite schema v2 (`clothing_items`, `processing_jobs`); 2-column closet grid with search, category tabs,
  filters (colour, season, style, formality, pattern, favourites) and sort (recent, category, colour);
  item detail with edit, favourite, replace photo and delete; multi-select bulk favourite and delete;
  home dashboard with recently added items and wardrobe statistics.
- Tests: typecheck, lint, 62 Jest tests passing (including wardrobe repository, migration v1→v2, draft
  validation, search/filter/sort and image sizing); `expo-doctor` 20/20; iOS bundle export succeeds; Expo Go
  compatible; closet flow driven end to end in an iPhone-sized (390x844) browser preview with three photos:
  multi-upload → details → grid → search → category tab → filter → detail → edit → favourite → bulk delete → home.
- Not verified yet: camera and photo library on a physical iPhone (the browser preview uses a file input);
  HEIC photos (converted by the native image manipulator; not exercised off-device).
- Known issues: the photo is stored as taken: background removal is v0.4, automatic tagging is v0.5.
- Download URL: none. Install path: Expo Go (docs/ios-setup.md).

## 0.2.0 — Authentication & onboarding (2026-12-23)

- Build number: none (Expo Go; EAS iOS device builds need an Apple Developer Program membership).
- Features: SQLite with migrations; guest mode with a resumable on-device profile; optional Supabase email accounts
  (sign up, sign in, sign out, code-based password reset); 6-step skippable onboarding; style preferences editor;
  settings with sign out / leave guest mode / delete on-device data; personalised home greeting.
- Tests: typecheck, lint, 37 Jest tests (including real-SQL repository and migration tests) passing;
  `expo-doctor` 20/20; iOS bundle export succeeds; guest flow driven end to end in an iPhone-sized (390x844)
  browser preview: onboarding → home → profile → preferences → leave and resume guest → delete data.
- Not verified yet: email accounts against a real Supabase project (needs your project keys; see
  docs/supabase-setup.md); physical iPhone run of 0.2.
- Known issues: existing 0.1 guest sessions return to Welcome once (they had no user id).
- Download URL: none. Install path: Expo Go (docs/ios-setup.md).

## 0.1.0 — Foundation (2026-12-22)

- Build number: none (no EAS iOS build; requires an Apple Developer Program membership).
- Features: design tokens and components, splash screen and app icon, welcome screen, persisted guest session,
  five-tab native navigation (Home, My Closet, AI Stylist, Saved, Profile), honest empty states, EAS profiles,
  npm scripts, docs.
- Tests: `npm run check`: typecheck, lint, 9 Jest tests passing; `expo-doctor` 20/20; iOS bundle export succeeds.
- Known issues: none open (web tab-bar overlap fixed after release; see CHANGELOG Unreleased).
- Download URL: none. Install path: Expo Go (see docs/ios-setup.md).
