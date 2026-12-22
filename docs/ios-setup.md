# iOS setup and installation

Development happens on Windows, so there is no local Xcode. iOS binaries can only be produced by EAS Build
(cloud macOS) and signing them for a physical iPhone requires an Apple Developer Program membership.

## What each option allows

| Option | Cost | Physical iPhone? | Expiry | Notes |
|---|---|---|---|---|
| **Expo Go** (App Store) | Free | Yes | None | Runs StyleMe's JavaScript; only native modules bundled in Expo Go work. **Current path.** |
| Free Apple ID (Personal Team) | Free | Yes, via Xcode on a **Mac** only | 7 days, max 3 apps | EAS Build cannot sign with a Personal Team. Not usable from Windows. |
| EAS simulator build | Free (Expo account) | No | — | Runs only in the iOS Simulator on a Mac. |
| EAS development / Ad Hoc build | $99/yr Apple Developer Program | Yes, registered UDIDs (max 100) | Profile valid ~1 year | Needed for custom native code (on-device ML). |
| TestFlight | $99/yr Apple Developer Program | Yes | 90 days per build | Easiest repeated installs, no UDID registration. |

## Current workflow (free)

1. Create a free Expo account (https://expo.dev/signup). **Required:** on a physical iPhone, Expo Go only opens
   a project from a dev server when Expo CLI and Expo Go are signed in to the *same* Expo account; otherwise it shows
   "You need to be signed in to Expo Go and Expo CLI".
2. On the PC: `npx expo login`, then check with `npx expo whoami`.
3. Install **Expo Go** from the App Store, tap the account icon (top-right) and sign in with the same account.
4. Start the server: `npm start` (same Wi-Fi), `npx expo start --tunnel` (any network, Expo tunnel) or
   `npm run start:tunnel` (ngrok tunnel).
5. Scan the QR code with the iPhone Camera. The app opens in Expo Go and reloads on save.

Expo Go only supports the newest SDK. This project uses SDK 58; if Expo Go reports an incompatible SDK,
update Expo Go from the App Store.

## When native code is required

Expo Go cannot load custom native modules. Features that need them (for example Apple Vision background removal
or Core ML models) need a development build, which needs the paid membership. If you join the program later:

1. `npx eas-cli@latest login` (free Expo account).
2. `npx eas-cli@latest device:create`: open the link on the iPhone to register its UDID.
3. `npm run ios:build`: EAS generates the certificate and provisioning profile (sign in with your Apple ID when asked).
4. Open the build URL from EAS on the iPhone and install; enable **Developer Mode** in Settings → Privacy & Security.
5. Day to day: `npm run ios:dev` and open the dev build.

Ad Hoc preview builds (`npm run ios:preview`) follow the same steps and install from the EAS build page.

## EAS Update vs. a new build

- JavaScript/asset-only changes: OTA update (`npm run ios:update`, once `expo-updates` is added).
- New native module, permission, config plugin or native ML runtime: a new native build.
