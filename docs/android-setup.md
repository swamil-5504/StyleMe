# Android setup

The whole app is one shared Expo codebase; Android uses the same screens, stores and (later) the same database,
classification and recommendation logic. Platform-specific code uses `.ios.ts` / `.android.ts` / `.web.ts` files
behind shared interfaces.

## Run during development

- **Expo Go for Android** (Play Store): `npm start`, scan the QR code from inside Expo Go.
- **Emulator**: install Android Studio, create an emulator, then `npm run android`.

## Installable APK (free)

```bash
npx eas-cli@latest login
npm run android:preview
```

The `preview` profile produces an `.apk` you can download from the EAS build page and sideload.
No paid Google account is needed for this.

## Platform differences to track

- Tab bar: native Material 3 bar on Android, native UITabBar on iOS (icons: Material Symbols vs SF Symbols).
- Background removal (v0.4): iOS and Android need separate native inference paths; see docs/architecture.md.
