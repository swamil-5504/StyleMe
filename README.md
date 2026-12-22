# StyleMe

AI-powered digital wardrobe and personal stylist. Photograph the clothes you own; StyleMe builds a clean digital
closet and recommends outfits **only from items you actually own**.

Current release: **v0.2.0 — Authentication & onboarding** (see [RELEASES.md](RELEASES.md) and [BUILD_STATUS.md](BUILD_STATUS.md)).

## Stack

Expo SDK 58 · React Native 0.88 · React 19.3 · TypeScript 6 (strict) · Expo Router (native tabs) · Reanimated 4 ·
Zustand · TanStack Query · expo-sqlite · react-native-svg · Jest (jest-expo) + React Native Testing Library ·
ESLint (eslint-config-expo) + Prettier.

## Setup on Windows

1. Install Node.js 22 LTS (see `.nvmrc`; Node 24 also works for development) and Git.
2. Clone and install:
   ```bash
   git clone https://github.com/swamil-5504/StyleMe.git
   cd StyleMe
   npm install
   ```
3. Install **Expo Go** from the App Store on your iPhone.

## Run on your iPhone (no Mac, no paid Apple account)

```bash
npm start            # PC and iPhone on the same Wi-Fi
npm run start:tunnel     # any network (ngrok tunnel)
```

First sign in to the **same free Expo account** on both sides: `npx expo login` on the PC and the account icon in
Expo Go on the iPhone (required for physical iPhones). Then scan the QR code with the iPhone Camera app; it opens in
Expo Go. Code changes reload live.
See [docs/ios-setup.md](docs/ios-setup.md) for what each Apple account tier allows.

## Optional: email accounts

Guest mode needs no setup. To enable sign-up/sign-in, create a free Supabase project and put its URL and
publishable key in `.env.local` (see `.env.example` and [docs/supabase-setup.md](docs/supabase-setup.md)).

## Troubleshooting: project inside OneDrive

If `npx expo start` fails with `EINVAL: invalid argument, readlink …`, OneDrive has turned some folders into cloud
placeholders that Node mistakes for broken links. The reliable fix is to keep the project outside OneDrive, e.g.
`git clone https://github.com/swamil-5504/StyleMe C:\dev\StyleMe`, then `npm install` there. Quick fix in place:
delete the folder named in the error and restore it (`git checkout -- <folder>` for source folders, or delete
`node_modules` and run `npm install`).

Typed routes are generated into `.expo/types` the first time you run `npm start`; run it once after cloning
before `npm run typecheck`.

## Scripts

| Command | What it does | Requirements |
|---|---|---|
| `npm start` | Metro dev server for Expo Go | Expo login on PC + Expo Go (iPhone) |
| `npm run start:tunnel` | Expo Go via ngrok tunnel (`expo start --tunnel ngrok --go`) | Expo login on PC + Expo Go (iPhone) |
| `npm run web` | Browser preview | none |
| `npm run typecheck` | `tsc --noEmit` | none |
| `npm run lint` | ESLint | none |
| `npm test` | Jest unit/component tests | none |
| `npm run check` | typecheck + lint + tests | none |
| `npm run ios:dev` | Dev server for a development build | an installed dev build |
| `npm run ios:build` | EAS development build for a device | Expo account + **paid** Apple Developer Program |
| `npm run ios:build:simulator` | EAS build for the iOS Simulator | Expo account; Simulator needs a Mac |
| `npm run ios:preview` | EAS internal (Ad Hoc) build | Expo account + **paid** Apple account + registered UDID |
| `npm run ios:update` | EAS Update (OTA JS update) | Expo account + `expo-updates` (added in a later phase) |
| `npm run ios:submit` | Submit to TestFlight / App Store | **paid** Apple account |
| `npm run android:preview` | Installable Android APK via EAS | Expo account (free) |

## Project layout

```
src/app/          Expo Router screens (every file is a route)
src/components/   Reusable UI components
src/theme/        Design tokens (colours, type, spacing)
src/store/        Zustand stores
src/features/     Feature logic (auth, profile, onboarding)
src/database/     SQLite connection, migrations, repositories
src/services/     Platform services (storage, later image processing, sync)
src/utils/        Pure helpers
tests/            Jest tests
docs/             Architecture and setup documentation
scripts/          Asset generation scripts
```

## Documentation

- [docs/architecture.md](docs/architecture.md): architecture, layers, roadmap
- [docs/database.md](docs/database.md): SQLite schema, migrations, repositories
- [docs/supabase-setup.md](docs/supabase-setup.md): optional email accounts
- [docs/ios-setup.md](docs/ios-setup.md): installing on iPhone, Apple account options
- [docs/android-setup.md](docs/android-setup.md): Android builds
- [CHANGELOG.md](CHANGELOG.md), [RELEASES.md](RELEASES.md), [BUILD_STATUS.md](BUILD_STATUS.md)
