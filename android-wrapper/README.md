# SIPONTREN Android

This directory packages the existing SIPONTREN web application for Android using Capacitor.

## App identity

- App name: SIPONTREN
- Android application ID: `id.sipontren.app`
- Capacitor major: 7

## Local Android build

Requirements: Node.js 20+, Android Studio, Android SDK, and a compatible JDK (17).

```bash
cd android-wrapper
npm install
npm run android:add
npm run android:build:debug
```

The debug APK is produced at:

`android/app/build/outputs/apk/debug/app-debug.apk`

For subsequent web changes:

```bash
npm run android:sync
```

Then open the generated Android project in Android Studio to test on an emulator or device.

## Google Play release

Google Play expects a signed Android App Bundle (AAB). Configure the release signing key securely in the Android Gradle project or CI secrets. Never commit keystore files, passwords, service credentials, Supabase secrets, or signing material.

Before release, verify the production backend and authorization model, privacy policy, data safety declarations, account deletion requirements (if accounts can be created), target SDK requirements, screenshots, app icon, and Play Console listing.

## Important integration note

The current root `index.html` is the web entry point. This wrapper stages that file into Capacitor's web directory. The repository has also contained Firebase security/emulator work on a separate branch, while the current main web entry point references Supabase JS. Confirm the authoritative production backend and test all role-based flows before publishing.
