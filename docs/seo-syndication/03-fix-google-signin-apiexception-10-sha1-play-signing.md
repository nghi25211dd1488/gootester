---
title: "Fixing Google Sign-In & Firebase Auth ApiException: 10 (DEVELOPER_ERROR) in Play Closed Testing"
published: true
description: "Why Google Sign-In works in Android Studio debug builds but fails with ApiException: 10 in Closed Testing — and how to register Play App Signing SHA-1."
tags: android, firebase, flutter, kotlin
canonical_url: https://gootester.com/errors/google-sign-in-api-exception-10
cover_image: https://gootester.com/assets/landing/blog-cover-troubleshooting.png
---

Your Android app signs in with Google or Firebase Auth flawlessly on your local phone via Android Studio, `flutter run`, or `npx expo run:android`. You upload your signed `.aab` to Google Play Closed Testing, invite 12+ real testers, and **100% of testers hit an immediate login failure**:

```text
com.google.android.gms.common.api.ApiException: 10: DEVELOPER_ERROR
```

If testers cannot get past your login screen, your 14-day closed test accumulates zero post-login engagement — one of the fastest ways to trigger a *"Your app needs more testing"* Production Access rejection.

---

## Root Cause: Upload Key SHA-1 ≠ Google Play App Signing SHA-1

When **Play App Signing** is enabled (mandatory for `.aab` bundles), Google strips your local **Upload Key** signature and re-signs split APKs delivered to testers using Google's cloud-held **App Signing Key**.

Google OAuth / Credential Manager checks the tuple `(packageName, certificate SHA-1)` at runtime. Because Firebase / Google Cloud Console only knows your local debug or upload SHA-1, Google Play Services rejects the Play-signed binary with `ApiException: 10`.

---

## 4-Step Fix (Often Zero New `.aab` Upload Required!)

1. **Copy the App Signing SHA-1 & SHA-256 from Play Console:**
   Navigate to **Test and release → Setup → App integrity → Play app signing** (or **App signing** tab) and copy both the **SHA-1** and **SHA-256** fingerprints under **App signing key certificate** (not Upload key certificate!).
2. **Register in Firebase / Google Cloud Console:**
   Open **Firebase Console → Project Settings → Your apps → Android app → Add fingerprint**, paste both the App Signing SHA-1 and SHA-256, and save.
3. **Verify `serverClientId` Uses the Web Client ID (Type 3):**
   In Credential Manager, `GoogleSignInOptions.requestIdToken(...)`, `@react-native-google-signin`, or Flutter `google_sign_in`, pass the **Web application OAuth 2.0 Client ID** (`client_type: 3`), never the Android client ID (`client_type: 1`).
4. **Download Updated `google-services.json`:**
   Adding SHA-1 fingerprints in Firebase updates Google's server-side OAuth registry within ~5–15 minutes for existing builds, and bundling the refreshed `google-services.json` in your next `versionCode` keeps everything synchronized.

---

## Full Diagnostic Playbook

- Complete guide & keytool commands: **[Fix `ApiException: 10 (DEVELOPER_ERROR)` in Closed Testing — GOOtester](https://gootester.com/errors/google-sign-in-api-exception-10)**
- Stack-specific guides: **[Flutter](https://gootester.com/frameworks/flutter)** · **[Expo & React Native](https://gootester.com/frameworks/expo-react-native)** · **[Jetpack Compose](https://gootester.com/frameworks/kotlin-jetpack-compose)**
