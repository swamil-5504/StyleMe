# StyleMe architecture

## Principles

- **Local-first**: SQLite and the device filesystem are the source of truth; cloud sync is optional.
- **Closet-only recommendations**: every outfit references existing `clothing_items.id` values.
- **UI is thin**: business logic (image processing, classification, recommendations, persistence) lives in
  `src/features`, `src/ml`, `src/database` behind interfaces, never inside screens.
- **One codebase**: platform files (`*.ios.ts`, `*.android.ts`, `*.web.ts`) only where native APIs differ.

## Layers

| Layer | Location | Responsibility |
|---|---|---|
| Routes | `src/app` | Expo Router screens and layouts |
| Components | `src/components` | Reusable presentational components |
| Theme | `src/theme` | Design tokens |
| State | `src/store` | Zustand stores (session, UI state); TanStack Query for async data |
| Services | `src/services` | Storage, sync, auth adapters |
| Database | `src/database` | Connection, migrations, repositories (see docs/database.md) |
| ML (v0.4+) | `src/ml` | Segmentation, classification, embeddings, recommendations |

## Interfaces (introduced in the phase that needs them)

`AuthenticationProvider` (v0.2, implemented), `WardrobeRepository` (v0.3, implemented), `ImageProcessor` (v0.4),
`ClothingClassifier` (v0.5), `OutfitRecommendationEngine` (v0.6), `CloudSyncProvider` (v0.7).

## Navigation (v0.2)

```
/                    entry gate → /welcome, /onboarding or /home
signed out:          /welcome · /sign-up · /sign-in · /forgot-password      (src/app/(auth))
needs onboarding:    /onboarding (6 skippable steps)
in app:              (tabs) /home · /closet · /stylist · /copy-look · /profile, plus /saved, /trend/[id], /preferences, /settings
clothing (v0.3):     /clothing/add (sheet) · /clothing/camera · /clothing/new (modal, one photo at a time)
                     /clothing/[id] · /clothing/[id]/edit · /clothing/filters (sheet)
```

Access is enforced with `Stack.Protected` guards in `src/app/_layout.tsx`, driven by `routeAccess()`.

## Wardrobe (v0.3)

`src/features/wardrobe`: `catalog.ts` (categories, groups, colours, patterns…), `model.ts` (draft validation),
`query.ts` (pure search/filter/sort/stats, unit tested), `useWardrobe.ts` (TanStack Query hooks over the
repository), `stores.ts` (add queue and filters in Zustand). Photos go through `src/services/images/imageStore`
(native: expo-image-manipulator + expo-file-system; web preview: canvas data URLs), which v0.4's
`ImageProcessor` will extend with background removal.

## Session and authentication

- `useSessionStore` (Zustand + persist, `expo-sqlite/kv-store` on native, `localStorage` on web) holds
  `mode` (none/guest/account), `userId`, `email`, the reusable `guestId` and which users finished onboarding.
- `AuthenticationProvider` (`src/features/auth/types.ts`) has two implementations: Supabase
  (`supabaseAuthProvider.ts`) when `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` are set,
  otherwise `notConfiguredAuthProvider` (guest-only build).
- `src/features/auth/session.ts` orchestrates provider, SQLite user row and store. `watchAuthSession()` signs the
  device out if the cloud session expires or is revoked.
- Password recovery uses a 6-digit emailed code (works in Expo Go without deep links). See docs/supabase-setup.md.

## Background removal: constraint and options

Without a paid Apple Developer account the app runs in Expo Go, which cannot load custom native ML runtimes.
Candidate approaches for v0.4:

1. **Local processing service** (free): a small Python service on the user's PC running an open-source
   segmentation model; the phone sends photos over the local network only. Works with Expo Go.
2. **On-device native** (needs a development build, so a paid Apple account): Apple Vision
   `VNGenerateForegroundInstanceMaskRequest` on iOS, U²-Net / ONNX Runtime on Android.

Model notes: RMBG-1.4 is licensed for non-commercial use only; BiRefNet is MIT but heavy for phones; U²-Net is
Apache-2.0 with a 4.7 MB `u2netp` variant.

## Release roadmap

0.1 Foundation · 0.2 Authentication & onboarding · 0.3 Digital closet · 0.4 Image processing ·
0.5 Clothing intelligence · 0.6 AI Stylist · 0.7 MVP.
