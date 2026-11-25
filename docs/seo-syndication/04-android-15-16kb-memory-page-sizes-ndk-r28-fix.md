---
title: "Fixing Google Play's 'This App Does Not Support 16 KB Memory Page Sizes' Warning (NDK r28 & AGP 8.5.1+)"
published: true
description: "How to audit 4 KB ELF LOAD segments inside Android App Bundles (.aab) and make Flutter, React Native, Unity, and Kotlin apps 16 KB page compliant."
tags: android, cpp, flutter, gamedev
canonical_url: https://gootester.com/errors/16kb-memory-page-size-not-supported
cover_image: https://gootester.com/assets/landing/pillar-physical-adb-qa.png
---

Uploading a release `.aab` targeting **Android 15 (API 35)** or **Android 16 (API 36)** increasingly surfaces this blocker inside Google Play Console's App Bundle Explorer:

> **`This app does not support 16 KB memory page sizes`**

Even if you wrote zero C or C++ code yourself, **a single transitive SDK** bundling an older `arm64-v8a/*.so` binary (such as CameraX, ML Kit, SQLCipher, FFmpeg, MMKV, or game engine runtimes) compiled with `4 KB` (`0x1000`) ELF `LOAD` alignment triggers bundle-wide failure on 16 KB Android kernels.

> **Instant Local Audit:** Paste your `llvm-readelf` or `zipalign` output into the free browser-only **[Android 15/16 16 KB Page Size & Bundle Auditor](https://gootester.com/tools/android-15-16kb-bundle-auditor)** (zero `.aab` upload required).

---

## Step-by-Step Resolution Across Stacks

1. **Upgrade Android Gradle Plugin to `8.5.1+` (Recommended `8.7+`):**
   AGP 8.5.1+ automatically zip-aligns uncompressed `.so` shared libraries on 16 KB boundaries inside split APKs.
2. **Compile Native Code with Android NDK `r28+`:**
   NDK r28 defaults to 16 KB ELF `max-page-size` alignment automatically (`r27` requires `ANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON` or `-Wl,-z,max-page-size=16384`).
3. **Framework Minimums:**
   - **Flutter:** Upgrade to latest stable Flutter 3.24+/3.27+ with NDK r28 (`flutter.ndkVersion = "28.0.13004108"`). See the [Flutter Playbook](https://gootester.com/frameworks/flutter).
   - **React Native / Expo:** Upgrade to React Native `0.77+` / Expo SDK `52+` so `libhermes.so` and `libfbjni.so` ship with `0x4000` alignment. See the [Expo Playbook](https://gootester.com/frameworks/expo-react-native).
   - **Unity / Godot:** Upgrade to Unity 6 (or 2022.3 LTS 16 KB patched revision) or Godot 4.3+/4.4+ export templates. See the [Unity](https://gootester.com/frameworks/unity) & [Godot](https://gootester.com/frameworks/godot) playbooks.

```bash
# Inspect every ARM64 .so ELF alignment locally:
unzip -q app-release.aab -d /tmp/aab_audit
for so in /tmp/aab_audit/base/lib/arm64-v8a/*.so; do
  echo "=== $(basename "$so") ==="
  llvm-readelf -l "$so" | grep LOAD
done
# Every LOAD line must end with 0x4000 (16 KB) or 0x10000 (64 KB), never 0x1000!
```

---

## Full Reference & Physical-Device ARM64 QA

- Full diagnostic guide: **[Fix 'Does Not Support 16 KB Memory Page Sizes' — GOOtester](https://gootester.com/errors/16kb-memory-page-size-not-supported)**
- Real human 14-day closed testing + separate physical ARM64 ADB QA: **[https://gootester.com](https://gootester.com)**
