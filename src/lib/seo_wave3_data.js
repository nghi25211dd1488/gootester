/**
 * GOOtester V12 — Wave 3 Programmatic SEO, Engineering Framework Playbooks,
 * Exact-Match Play Console Error Encyclopedia & E-E-A-T Methodology Dataset
 * -------------------------------------------------------------------------
 * Single source of truth for https://gootester.com Wave 3 public routes:
 * - /frameworks & /frameworks/:slug (FRAMEWORK_PLAYBOOKS — 12 stack release playbooks)
 * - /errors & /errors/:slug (PLAY_CONSOLE_ERRORS — 12 forensic error diagnostics)
 * - /methodology (METHODOLOGY_PILLARS — 5 provenance & E-E-A-T architecture pillars)
 *
 * Truthfulness, Security & Compliance Invariants (V12):
 * - Google Play alone evaluates apps and grants or denies Production Access; GOOtester
 *   never guarantees approval or fabricates Play Store reviews/ratings.
 * - GOOtester's service clock starts ONLY after Play Console Google Group
 *   (gootester-community@googlegroups.com) configuration is verified and real recruitment begins.
 * - Automated physical-device ARM64 ADB QA runs (RAM PSS, gfxinfo frame jank, crash/ANR
 *   telemetry) are tracked strictly separately and NEVER count as human testers.
 * - Transparent one-time USD per-app pricing via Dodo Payments:
 *   Basic ($6: 12 testers / 14d), Standard ($12: 15 testers / 16d incl. 2 buffer days + ADB QA),
 *   Premium ($20: 25 testers / 24d incl. 3 buffer days + ADB QA + multi-release lineage).
 */

import { WAVE6_PLAY_ERRORS } from "./seo_wave6_hubs.js";
import { WAVE7_FRAMEWORKS, WAVE7_PLAY_ERRORS } from "./seo_wave7_hubs.js";
import { WAVE8_FRAMEWORKS, WAVE8_PLAY_ERRORS } from "./seo_wave8_hubs.js";
import { WAVE9_FRAMEWORKS, WAVE9_PLAY_ERRORS } from "./seo_wave9_hubs.js";

function deepFreeze(obj) {
  if (!obj || typeof obj !== "object" || Object.isFrozen(obj)) {
    return obj;
  }
  Object.freeze(obj);
  for (const key of Object.keys(obj)) {
    deepFreeze(obj[key]);
  }
  return obj;
}

function normalizeLookupKey(raw) {
  if (!raw || typeof raw !== "string") return "";
  return raw.trim().toLowerCase().replace(/^\/+|\/+$/g, "");
}

export const FRAMEWORK_PLAYBOOKS = deepFreeze([
  {
    slug: "flutter",
    stackName: "Flutter",
    badge: "Cross-Platform Dart & Impeller",
    title: "Flutter Google Play Closed Testing Playbook: App Bundles, Impeller QA & 12-Tester Releases",
    subtitle:
      "Configure pubspec.yaml build numbers, AGP 8.7+ 16 KB ELF alignment, R8 keep rules, and Impeller Vulkan fallback behavior before starting your 14-day Google Play closed testing window.",
    metaTitle: "Flutter Google Play Closed Testing & AAB Release Playbook — GOOtester",
    metaDescription:
      "Ship Flutter .aab builds through Google Play's 12-tester, 14-day closed testing track with API 35/36 Impeller configs, R8 shrinking, and 16 KB alignment.",
    canonicalPath: "/frameworks/flutter",
    configFile: "pubspec.yaml & android/app/build.gradle.kts",
    packageIdField: "applicationId in android/app/build.gradle.kts",
    buildCommand: "flutter build appbundle --release --build-name=1.0.2 --build-number=3 --obfuscate --split-debug-info=build/app/outputs/symbols",
    configSnippet: {
      language: "kotlin",
      filename: "android/app/build.gradle.kts",
      code: `android {
    namespace = "com.example.flutterapp"
    compileSdk = 36
    ndkVersion = "28.0.13004108"
    defaultConfig {
        applicationId = "com.example.flutterapp"
        minSdk = 24
        targetSdk = 35
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }
    buildTypes {
        release {
            signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
}`
    },
    gotchas: [
      {
        title: "Leaving signingConfigs set to debug in release block",
        detail:
          "Fresh Flutter scaffolds bind release builds to the debug signing key so local profiling works out of the box. Google Play Console immediately blocks debug-signed App Bundles, so wire key.properties to a dedicated upload keystore before building."
      },
      {
        title: "Forgetting to increment +buildNumber in pubspec.yaml",
        detail:
          "Flutter maps the integer after the plus sign in version: 1.0.1+2 directly to Android versionCode. Changing 1.0.1 to 1.0.2 without bumping +2 to +3 triggers a Play Console duplicate version code error during mid-test bugfix uploads."
      },
      {
        title: "Outdated native plugins failing 16 KB ELF page alignment",
        detail:
          "Flutter 3.27+ engines ship 16 KB aligned libflutter.so binaries, yet older camera, SQLite, or ML Kit plugins still bundle 4 KB aligned .so files. Upgrade to Android Gradle Plugin 8.5.1+ and NDK r28 before targeting Android 15+ devices."
      },
      {
        title: "R8 stripping Dart platform channel or Gson reflection classes",
        detail:
          "Enabling isMinifyEnabled in release mode removes unused Java and Kotlin classes referenced dynamically by Firebase Messaging, local notifications, or in-app purchase plugins. Test the Play-signed bundle via bundletool before inviting 12+ human testers to prevent startup crashes."
      }
    ],
    sections: [
      {
        heading: "Structuring Flutter App Bundles for 14-Day Closed Testing Continuity",
        paragraphs: [
          "Flutter developers shipping on personal Google Play Console accounts created after November 13, 2023 must keep at least 12 real human testers continuously opted into a Closed Testing track for 14 consecutive days before Play Console unlocks the Production Access questionnaire. Unlike local `flutter run --release` sessions that deploy fat APKs directly over USB, Google Play App Signing unpacks your `.aab` archive and generates split APKs tailored to each tester's CPU ABI (`arm64-v8a`, `armeabi-v7a`, `x86_64`) and screen density (`xxhdpi`, `xxxhdpi`). Because R8 code shrinking, Dart `--obfuscate` symbol splitting, and split-APK resource stripping only execute in full release App Bundle pipelines, subtle plugin reflection bugs frequently appear only after Play Store delivery.",
          "Before configuring Google Group access (`gootester-community@googlegroups.com`) inside Play Console, audit `android/app/build.gradle.kts` to confirm that `namespace` and `applicationId` use your permanent reverse-domain identifier rather than `com.example.*`. Once your first bundle is uploaded to a Closed Testing track, `applicationId` becomes immutable for the lifetime of that Play Store listing, and your upload certificate fingerprint is permanently bound to Play App Signing. Archiving both `upload-keystore.jks` and the split Dart debug symbols generated by `--split-debug-info` ensures every mid-window update maintains deterministic stack-trace deobfuscation inside Android Vitals.",
          "Plan to ship two or three incremental Flutter `.aab` releases during your 14-day campaign rather than leaving `1.0.0+1` untouched. Pushing `1.0.1+2` around Day 5 and `1.0.2+3` around Day 10 never resets Google Play's consecutive opt-in clock; instead, it creates an unmistakable engineering changelog inside Play Console that directly substantiates your Production Access readiness responses."
        ],
        bullets: [
          "Upload `build/app/outputs/bundle/release/app-release.aab` along with R8 `mapping.txt` and native symbol archives so Android Vitals deobfuscates Dart and JNI traces.",
          "Automate version bumps in GitHub Actions with `flutter build appbundle --build-number=$GITHUB_RUN_NUMBER` and notify GOOtester's `/api/v1/ci/release` webhook using a scoped `gt_live_example_token_12345` token.",
          "Keep GOOtester's human tester cohort (12 on $6 Basic, 15 on $12 Standard, 25 on $20 Premium) opted into one canonical Closed Testing track across all version increments."
        ]
      },
      {
        heading: "Impeller Rendering Engine, Vulkan Fallbacks & Physical ARM64 Telemetry",
        paragraphs: [
          "Modern Flutter releases enable the Impeller rendering runtime by default on Android, precompiling shaders into SPIR-V/GLES packages at build time to eliminate the first-run Skia shader-compilation jank that plagued earlier Flutter apps. On flagship Pixel and Samsung Galaxy hardware with mature Vulkan 1.3 drivers, Impeller delivers smooth 120 Hz frame pacing. However, across budget and mid-range MediaTek Helio, Unisoc, or older Adreno GPUs running OEM skins like Xiaomi HyperOS or ColorOS, broken Vulkan driver extensions can trigger black surfaces, texture corruption, or high UI frame jank during transitions.",
          "Relying solely on an x86_64 desktop Android Emulator hides these GPU driver divergences completely. During GOOtester Standard ($12) and Premium ($20) campaigns, separate automated physical-device ADB QA runs execute against real ARM64 smartphones, capturing `adb shell dumpsys gfxinfo <package> framestats` percentile render times and `adb shell dumpsys meminfo <package>` Proportional Set Size (RAM PSS) footprints. In compliance with GOOtester's provenance architecture, those automated ADB hardware runs are isolated in your Automated QA ledger and never counted toward your 12-to-25 consented human testers.",
          "If physical-device ADB profiling or human tester feedback reveals Vulkan rendering artifacts on specific mid-tier chipsets during Week 1 of closed testing, you can ship a targeted Day-6 `.aab` update adding `<meta-data android:name=\"io.flutter.embedding.android.EnableImpeller\" android:value=\"false\" />` or upgrading to the latest Flutter patch channel that blacklists the faulty GPU driver."
        ]
      },
      {
        heading: "Aligning Flutter Plugins with Android 15/16 (API 35 & API 36) Policies",
        paragraphs: [
          "Google Play enforces Target SDK 35 (Android 15) and transitions active tracks toward Target SDK 36 (Android 16), introducing two major technical hurdles for Flutter repositories: mandatory edge-to-edge window insets and 16 KB memory page alignment for native shared libraries. On API 35+, system navigation and status bars draw transparently over your `Scaffold` by default; Flutter views that omit `SafeArea` or `MediaQuery.paddingOf(context)` render bottom action buttons directly underneath Android's three-button or gesture navigation bar, generating immediate usability complaints from closed testers.",
          "Simultaneously, inspect your `.aab` inside Play Console's App Bundle Explorer after upload to confirm zero `4 KB LOAD segment` warnings across transitive native plugins such as `isar_flutter_libs`, `tflite_flutter`, `mobile_scanner`, or `flutter_webrtc`. Replacing unmaintained plugins with pure-Dart FFI packages or rebuilding native CMake targets under NDK r28 with `-Wl,-z,max-page-size=16384` prevents Play Console compliance blocks before your 14-day clock begins — note that GOOtester's service clock only starts once your `gootester-community@googlegroups.com` Google Group track setup is verified and live."
        ]
      }
    ],
    faqs: [
      {
        question: "Why does Google Sign-In work in `flutter run` but throw ApiException: 10 for closed testers?",
        answer:
          "Local builds use your debug or upload keystore SHA-1, whereas Google Play re-signs your Flutter `.aab` with its Play App Signing key. Copy the SHA-1 and SHA-256 fingerprints from Play Console -> Test and release -> Setup -> App signing into Firebase Project Settings and Google Cloud OAuth credentials."
      },
      {
        question: "Does uploading a new Flutter `--build-number` mid-test reset the 14-day Play Console timer?",
        answer:
          "No. Incrementing the build number in `pubspec.yaml` (for example from `1.0.0+1` to `1.0.1+2`) and publishing to the same Closed Testing track preserves every existing tester opt-in while demonstrating active bug-fix iteration to Google Play reviewers."
      },
      {
        question: "Do GOOtester's physical-device ADB Impeller checks count toward my 12 human testers?",
        answer:
          "Never. Automated ARM64 ADB QA diagnostics (RAM PSS, `gfxinfo` frame jank, crash/ANR telemetry) included in Standard ($12) and Premium ($20) plans are tracked strictly separately from your 12, 15, or 25 consented human Google Play testers."
      }
    ],
    relatedBlogSlugs: [
      "flutter-appbundle-google-play-closed-testing-12-testers-guide",
      "android-15-target-sdk-35-16kb-page-size-closed-testing-checklist",
      "how-many-app-updates-to-ship-during-14-day-closed-testing"
    ]
  },
  {
    slug: "expo-react-native",
    stackName: "Expo & EAS Build",
    badge: "Managed React Native & EAS",
    title: "Expo & EAS Build Google Play Closed Testing Playbook: app.json, Hermes & 14-Day Cadence",
    subtitle:
      "Master Expo SDK 52/53+ EAS production profiles, remote versionCode auto-incrementing, expo-build-properties API 35/36 targeting, and Play App Signing SHA-1 wiring for 12+ human testers.",
    metaTitle: "Expo & EAS Build Google Play Closed Testing Playbook — GOOtester",
    metaDescription:
      "Configure Expo and EAS Build for Google Play's 12-tester, 14-day closed testing: app.json package IDs, autoIncrement versionCodes, Hermes, and API 35/36.",
    canonicalPath: "/frameworks/expo-react-native",
    configFile: "app.json (or app.config.ts) & eas.json",
    packageIdField: "expo.android.package in app.json",
    buildCommand: "npx eas-cli build --platform android --profile production --non-interactive",
    configSnippet: {
      language: "json",
      filename: "eas.json",
      code: `{
  "cli": {
    "version": ">= 14.0.0",
    "appVersionSource": "remote"
  },
  "build": {
    "production": {
      "android": {
        "buildType": "app-bundle",
        "autoIncrement": true
      },
      "env": {
        "EXPO_PUBLIC_API_ORIGIN": "https://api.example.com"
      }
    }
  }
}`
    },
    gotchas: [
      {
        title: "Using development or preview APK profiles instead of app-bundle",
        detail:
          "EAS preview profiles default to APK output or bundle expo-dev-client, which attempts to connect to a local Metro bundler on startup. Always compile Closed Testing releases with buildType set to app-bundle under your production EAS profile."
      },
      {
        title: "Desynchronized local app.json versionCode vs remote EAS state",
        detail:
          "Mixing manual android.versionCode edits in app.json with EAS remote autoIncrement causes version collisions if you previously uploaded a manual build to Internal Testing. Set cli.appVersionSource to remote and initialize it above Play Console's highest versionCode."
      },
      {
        title: "Transitive Android permissions injected by unused Expo config plugins",
        detail:
          "Installing expo-image-picker, expo-media-library, or expo-location can automatically merge READ_MEDIA_IMAGES or ACCESS_BACKGROUND_LOCATION into AndroidManifest.xml during prebuild. Explicitly list unwanted permissions inside expo.android.blockedPermissions in app.json so Google Play automated policy scanners never reject your initial Closed Testing release."
      },
      {
        title: "Mixing EAS Updates OTA patches with native Closed Testing releases",
        detail:
          "Shipping JavaScript-only OTA patches via expo-updates fixes UI logic fast, but Google Play reviewers inspect your Play Console release history when evaluating Production Access. Pair OTA hotfixes with at least two real versionCode .aab uploads."
      }
    ],
    sections: [
      {
        heading: "Configuring Expo Prebuild & EAS Production Profiles for Play Console",
        paragraphs: [
          "Expo Continuous Native Generation (CNG) generates the `android/` native project dynamically from `app.json` or `app.config.ts` on EAS Build workers, making configuration hygiene critical before starting a 14-day Google Play closed testing campaign. Begin by locking `expo.android.package` to a unique reverse-DNS identifier, configuring `expo-build-properties` to target `compileSdkVersion: 36` and `targetSdkVersion: 35` (or `36` on Expo SDK 53+), and enabling R8 shrinking via `enableProguardInReleaseBuilds: true` and `enableShrinkResourcesInReleaseBuilds: true`. Without explicit `blockedPermissions`, media and file plugins often inject broad storage permissions that trigger immediate Photo and Video Permissions policy blocks in Play Console.",
          "Remember a foundational Google Play Console quirk when automating EAS submissions: the Google Play Android Publisher API (`eas submit --platform android`) cannot create a brand-new app record from scratch. You must manually upload your very first production `.aab` in the Play Console web UI, enroll in Play App Signing, complete the Data Safety, Content Rating, Advertising ID, and Target Audience declarations, add `gootester-community@googlegroups.com` to your Closed Testing track's Google Groups setting, and send held changes for review in Publishing Overview.",
          "Once that initial Closed Testing release transitions to live availability and GOOtester verifies your `gootester-community@googlegroups.com` opt-in URL, our 14-to-24-day service clock begins. Subsequent `versionCode` updates can be built and pushed straight from GitHub Actions via `eas build --platform android --profile production --auto-submit` and synchronized with GOOtester's `/api/v1/ci/release` endpoint."
        ],
        bullets: [
          "Run `npx expo config --type introspect` locally before triggering EAS cloud builds to audit every merged AndroidManifest permission and intent filter.",
          "Store your EAS upload keystore backup offline alongside Play Console's App Signing SHA-1 and SHA-256 certificates for Firebase Auth and Google Sign-In.",
          "Use `EXPO_PUBLIC_*` environment variables strictly for public endpoints; keep LLM and database credentials behind an authenticated backend Worker."
        ]
      },
      {
        heading: "Hermes Bytecode, New Architecture (Fabric/TurboModules) & Native Stability",
        paragraphs: [
          "Expo SDK 52 and 53 enable React Native's New Architecture (Fabric renderer and JSI TurboModules) alongside Hermes bytecode compilation by default. While Hermes dramatically improves cold-start Time to Initial Display (TTID) and lowers baseline memory consumption compared to JSC, C++ JSI host-object exceptions or unguarded native module promises surface as `SIGABRT` / `libhermes.so` native crashes in Android Vitals rather than catchable JavaScript redboxes. If your user-perceived crash rate exceeds Google Play's 1.09% bad-behavior threshold during closed testing, reviewers routinely deny Production Access with a 'More testing required' notice.",
          "To catch Hermes and Fabric regressions early, combine consented human exploratory testing with GOOtester's separate physical-device ARM64 ADB QA (included in the $12 Standard 15-tester/16-day plan and $20 Premium 25-tester/24-day plan). Real-device ADB telemetry inspects `logcat -b crash`, measures native heap + Hermes heap RAM PSS via `dumpsys meminfo`, and verifies 16 KB ELF segment alignment across bundled C++ `.so` libraries (`libreactnative.so`, `libreanimated.so`, `libskia.so`).",
          "Upload your Hermes source maps and R8 mapping files or pair Sentry/Crashlytics symbolication during closed testing so any exception encountered by your human testers on Samsung One UI, Pixel, or Xiaomi devices maps cleanly back to TypeScript line numbers."
        ]
      },
      {
        heading: "Balancing EAS Update OTA Channels with Play Console Version Cadence",
        paragraphs: [
          "One of Expo's strongest developer velocity features — `eas update` over-the-air JavaScript bundle delivery — can inadvertently hurt solo developers during Google Play's Production Access review if overused as a substitute for `.aab` releases. When Google Play reviewers inspect your Closed Testing track after 14 consecutive days, they evaluate your Play Console release timeline, tester opt-in retention, and versioned release notes. An app that stays frozen on `versionCode 1` inside Play Console for 14 straight days while silently receiving ten OTA JS pushes looks indistinguishable in Console metadata from an abandoned single-upload build.",
          "Adopt a hybrid cadence: use `eas update --branch production` for urgent copy or styling tweaks, but deliberately cut at least two full EAS `.aab` builds (`versionCode 2` on Day 5 and `versionCode 3` on Day 10) incorporating real human tester feedback. Because Google Play alone decides Production Access, pairing continuous human tester retention above the 12-tester minimum with visible multi-version `.aab` iteration gives reviewers concrete, verifiable engineering evidence.",
          "Configure `runtimeVersion: { policy: 'appVersion' }` in `app.json` whenever native dependencies or Expo SDK plugins change between builds, preventing incompatible JavaScript OTA bundles from executing against older native binaries still installed on closed testers' phones during rollout transitions."
        ]
      }
    ],
    faqs: [
      {
        question: "Why did Play Console reject my Expo app for READ_MEDIA_IMAGES when I only pick user avatars?",
        answer:
          "Older or misconfigured `expo-image-picker` / `expo-media-library` plugins add `READ_MEDIA_IMAGES` and `READ_MEDIA_VIDEO` to `AndroidManifest.xml`. Switch avatar selection to the system Android Photo Picker (which requires zero storage permissions) and add both permissions to `expo.android.blockedPermissions` in `app.json`."
      },
      {
        question: "Can EAS Submit upload directly to my active Closed Testing track without resetting testers?",
        answer:
          "Yes. Configure `submit.production.android.track` in `eas.json` to target your Closed Testing track name (such as `alpha`). Pushing higher `versionCode` bundles updates opted-in testers via Google Play without interrupting your 14-day consecutive quorum."
      },
      {
        question: "When does GOOtester start counting days for my Expo closed test?",
        answer:
          "GOOtester's service clock never starts at checkout or while your first EAS `.aab` sits in Google's initial review queue. It starts only after your Closed Testing track is live and `gootester-community@googlegroups.com` Google Group access is verified."
      }
    ],
    relatedBlogSlugs: [
      "expo-react-native-eas-build-google-play-closed-testing-guide",
      "automating-closed-testing-releases-github-actions-ci-bridge",
      "fix-google-sign-in-firebase-auth-sha1-mismatch-play-signing"
    ]
  },
  {
    slug: "react-native-cli",
    stackName: "React Native Bare Workflow",
    badge: "Bare Gradle & CMake JSI",
    title: "React Native Bare Workflow Closed Testing Playbook: Gradle Signing, NDK r28 & Hermes R8",
    subtitle:
      "Harden bare `android/app/build.gradle` pipelines for React Native 0.76–0.78+: upload keystores, CMake 16 KB page flags, R8 ProGuard keep rules, and 14-day Play Console release automation.",
    metaTitle: "React Native Bare Workflow Closed Testing Playbook — GOOtester",
    metaDescription:
      "Prepare React Native Bare Workflow .aab releases for Google Play 14-day closed testing with Gradle signing, Hermes R8 rules, NDK r28 16 KB, and API 35/36.",
    canonicalPath: "/frameworks/react-native-cli",
    configFile: "android/build.gradle & android/app/build.gradle",
    packageIdField: "applicationId in android/app/build.gradle",
    buildCommand: "cd android && ./gradlew clean bundleRelease --no-daemon --stacktrace",
    configSnippet: {
      language: "groovy",
      filename: "android/app/build.gradle",
      code: `android {
    namespace "com.example.rnbareapp"
    compileSdk rootProject.ext.compileSdkVersion // 36
    ndkVersion "28.0.13004108"
    defaultConfig {
        applicationId "com.example.rnbareapp"
        minSdkVersion rootProject.ext.minSdkVersion // 24
        targetSdkVersion rootProject.ext.targetSdkVersion // 35
        versionCode 3
        versionName "1.0.2"
    }
    buildTypes {
        release {
            signingConfig signingConfigs.release
            minifyEnabled true
            shrinkResources true
            proguardFiles getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro"
        }
    }
}`
    },
    gotchas: [
      {
        title: "Committing debug signingConfig inside release buildTypes",
        detail:
          "React Native CLI templates initialize release.signingConfig to signingConfigs.debug so ./gradlew bundleRelease succeeds locally without external credentials. Replace that placeholder with signingConfigs.release backed by CI keystore environment variables before uploading your signed bundle to Google Play Console."
      },
      {
        title: "Custom C++ TurboModules compiled with 4 KB ELF alignment",
        detail:
          "Bare React Native projects with custom CMakeLists.txt or older NDK r25/r26 toolchains emit 4 KB aligned .so binaries such as libappmodules.so. Upgrade to React Native 0.77+, AGP 8.7+, and NDK r28 so 16 KB page sizes pass."
      },
      {
        title: "Missing ProGuard keep rules for TurboModules and Retrofit DTOs",
        detail:
          "Turning on `minifyEnabled` in bare React Native strips `@DoNotStrip` JNI bindings and JSON model fields unless `proguard-rules.pro` preserves `com.facebook.jni.**`, `com.facebook.react.turbomodule.**`, and your API serialization classes. Always verify release split APKs locally using `bundletool` before inviting closed testers."
      },
      {
        title: "ABI split configurations conflicting with Android App Bundle delivery",
        detail:
          "Legacy bare projects often enable splits.abi { enable true } to shrink standalone APK downloads. When building an .aab via bundleRelease, disable manual ABI splits so Google Play App Signing dynamically slices arm64-v8a and armeabi-v7a."
      }
    ],
    sections: [
      {
        heading: "Hardening Bare Gradle Pipelines Before Inviting 12+ Closed Testers",
        paragraphs: [
          "Teams using the React Native Bare Workflow (`@react-native-community/cli`) manage `android/build.gradle`, `android/app/build.gradle`, `AndroidManifest.xml`, and native CMake/JNI linkers directly rather than delegating native generation to cloud builders. That control unlocks custom C++ JSI modules, background services, and bespoke Android flavors, but it also means every Gradle misconfiguration lands squarely in your Closed Testing track. Before uploading `app-release.aab` to Play Console, confirm `compileSdkVersion = 36`, `targetSdkVersion = 35` (or `36`), `hermesEnabled = true` in `gradle.properties`, and an isolated `signingConfigs.release` block reading keystore credentials from CI environment variables rather than tracked repository files.",
          "Because React Native's `bundleRelease` task invokes Metro (`react-native bundle`) to compile `index.android.bundle` into Hermes bytecode (`hermesc`) and simultaneously invokes R8 across all Java/Kotlin autolinked modules, local debug runs never exercise your production binary layout. Before exposing your build to GOOtester's consented human testers, run `bundletool build-apks --bundle=android/app/build/outputs/bundle/release/app-release.aab --output=app.apks --mode=default` and install the split APKs onto a physical device to confirm zero JNI `UnsatisfiedLinkError` or missing reflection crashes on cold boot.",
          "Also verify whether `android/app/build/outputs/mapping/release/mapping.txt` and merged native debug symbols (`native-debug-symbols.zip`) are produced during `./gradlew bundleRelease`. Attaching both artifacts to your Closed Testing release in Play Console ensures Android Vitals translates obfuscated Kotlin frames and `libappmodules.so` addresses into actionable source lines."
        ],
        bullets: [
          "Set `android.bundle.enableUncompressedNativeLibs=false` cleanup and upgrade to AGP 8.5.1+ so `zipalign` enforces 16 KB page alignment.",
          "Never commit `.keystore` or `.jks` files to Git; inject base64-encoded upload keys exclusively inside ephemeral GitHub Actions runners.",
          "Keep `gootester-community@googlegroups.com` attached to your Closed Testing track via Google Groups so zero Play Console admin credentials are ever shared."
        ]
      },
      {
        heading: "Diagnosing ANRs, Main-Thread Bridge Stalls & 16 KB Native Libraries",
        paragraphs: [
          "In bare React Native apps, Application Not Responding (ANR) events — exceeding Google Play's strict 0.47% user-perceived ANR threshold — most commonly originate from synchronous native module initialization Inside `MainApplication.onCreate()`, heavy encrypted storage reads blocking the Android UI thread for >5 seconds, or deadlocks between background BroadcastReceivers and the ReactInstanceManager lifecycle. When closed testers open your app on mid-range Snapdragon 6-series or Dimensity 7000 hardware under real cellular latency, synchronous startup work that takes 800 ms on a flagship test phone can stall for 5.5 seconds and record a Play Console ANR.",
          "GOOtester's Standard ($12, 15 human testers for 16 days) and Premium ($20, 25 human testers for 24 days) tiers pair real human tester enrollment with separate automated physical-device ARM64 ADB QA runs. Those ADB runs execute deterministic cold-start, warm-start, and UI navigation sweeps while recording `dumpsys meminfo` RAM PSS, `dumpsys gfxinfo` janky-frame ratios, and crash/ANR exits — always kept strictly separate from your human tester headcount.",
          "For Android 15/16 readiness, run `llvm-objdump -p` against every `.so` inside `app-release.aab` (`libhermes.so`, `libjsi.so`, `libfbjni.so`, `libmmkv.so`, `libvisioncamera.so`). Any library showing `align 2**12` (4 KB) instead of `align 2**14` (16 KB) requires updating the autolinked npm dependency or passing `ANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON` to CMake under NDK r28."
        ]
      },
      {
        heading: "Automating Multi-Release Closed Testing Loops via GitHub Actions",
        paragraphs: [
          "Bare React Native repositories shine when wired to deterministic CI/CD release loops during the 14-day closed testing window. Configure a GitHub Actions workflow triggered on version tags (`v1.0.1`, `v1.0.2`) that caches `~/.gradle/caches` and `node_modules`, runs `./gradlew bundleRelease`, uploads the signed `.aab` to your Play Console Closed Testing track via the Google Play Developer API (`edits.bundles.upload` + `edits.tracks.update`), and immediately notifies GOOtester's `/api/v1/ci/release` bridge using `Authorization: Bearer gt_live_example_token_12345`.",
          "Shipping two or three versioned releases across your 14-to-24-day campaign accomplishes two critical goals without interrupting opt-in continuity: existing human testers receive seamless Play Store updates (or prompts via `sp-react-native-in-app-updates`), and your Play Console release log accumulates clear, timestamped evidence of defect resolution that you can reference verbatim in Google's three Production Access questions.",
          "Remember that GOOtester's service clock starts only after your Closed Testing track and `gootester-community@googlegroups.com` Google Group configuration are verified live, and Google Play alone evaluates app quality, Android Vitals stability, and testing telemetry to grant or deny Production Access."
        ]
      }
    ],
    faqs: [
      {
        question: "How do I fix flavor-specific package IDs (`applicationIdSuffix`) breaking closed testing links?",
        answer:
          "Ensure your `staging` or `qa` product flavor does not append `.staging` to the `.aab` you upload to Play Console's Closed Testing track. Your opt-in URL (`https://play.google.com/apps/testing/<package>`) must match the exact production `applicationId`."
      },
      {
        question: "Why do release builds fail with `Duplicate class` errors when building `bundleRelease`?",
        answer:
          "Autolinked React Native libraries sometimes pull conflicting `androidx.*` or Kotlin stdlib versions alongside `kotlin-stdlib-jdk8`. Align versions via `resolutionStrategy` in `android/build.gradle` and upgrade Kotlin Gradle Plugin to 2.0+."
      },
      {
        question: "Does GOOtester require access to my Google Play service account JSON key?",
        answer:
          "Never. Your Google Play Developer API service account (`ci-deployer@example.com`) stays exclusively inside your own GitHub Actions secrets. GOOtester operates zero-credential via Google Groups (`gootester-community@googlegroups.com`) and scoped `gt_live_*` CI release metadata webhooks."
      }
    ],
    relatedBlogSlugs: [
      "expo-react-native-eas-build-google-play-closed-testing-guide",
      "android-15-target-sdk-35-16kb-page-size-closed-testing-checklist",
      "google-play-app-signing-upload-key-reset-aab-errors"
    ]
  },
  {
    slug: "kotlin-jetpack-compose",
    stackName: "Native Kotlin & Jetpack Compose",
    badge: "First-Party Android & AGP 8.8+",
    title: "Native Kotlin & Jetpack Compose Closed Testing Playbook: R8 Full Mode, Baseline Profiles & API 36",
    subtitle:
      "Ship idiomatic Kotlin 2.1+ and Jetpack Compose Material 3 App Bundles through Google Play's 12-tester, 14-day closed testing mandate with R8 full mode, Baseline Profiles, and In-App Updates.",
    metaTitle: "Kotlin & Jetpack Compose Closed Testing Playbook — GOOtester",
    metaDescription:
      "Deploy Native Kotlin and Jetpack Compose .aab releases to Google Play 14-day closed testing with R8 full mode, baseline profiles, and API 35/36 targeting.",
    canonicalPath: "/frameworks/kotlin-jetpack-compose",
    configFile: "app/build.gradle.kts & gradle/libs.versions.toml",
    packageIdField: "applicationId in app/build.gradle.kts",
    buildCommand: "./gradlew :app:bundleRelease :app:assembleReleaseBaselineProfile --no-daemon",
    configSnippet: {
      language: "kotlin",
      filename: "app/build.gradle.kts",
      code: `android {
    namespace = "com.example.composeapp"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.example.composeapp"
        minSdk = 26
        targetSdk = 36
        versionCode = 4
        versionName = "1.1.0"
    }
    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            signingConfig = signingConfigs.getByName("upload")
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
}`
    },
    gotchas: [
      {
        title: "Shipping Jetpack Compose release builds without R8 and Baseline Profiles",
        detail:
          "Unminified Jetpack Compose builds interpret thousands of unoptimized composable lambdas via JIT on first launch, causing sluggish cold starts and 25%+ initial scroll frame jank on mid-range hardware. Enable isMinifyEnabled = true and bundle androidx.profileinstaller Baseline Profiles in release."
      },
      {
        title: "Kotlin Serialization or Retrofit crashing under R8 full mode",
        detail:
          "Android Gradle Plugin 8.0+ enables android.enableR8.fullMode=true by default, aggressively stripping generic type signatures and reflection constructors. Prefer kotlinx.serialization with explicit @Serializable annotations or add targeted -keepattributes Signature and model rules for Retrofit, Moshi, and Gson."
      },
      {
        title: "Edge-to-edge overlapping Compose Scaffold content on API 35 and 36",
        detail:
          "Calling enableEdgeToEdge()—alongside mandatory system behavior when targetSdk >= 35—draws UI directly behind status bars, camera cutouts, and gesture navigation bars. Always pass Scaffold innerPadding into screen containers and apply Modifier.imePadding() on bottom text inputs."
      },
      {
        title: "Leaving Play Core legacy libraries instead of split Play Services",
        detail:
          "The monolithic com.google.android.play:core dependency is deprecated and incompatible with Android 14/15+ broadcast receiver security flags, triggering immediate Play Console warnings. Migrate to modular com.google.android.play:app-update-ktx and review-ktx artifacts before starting closed testing."
      }
    ],
    sections: [
      {
        heading: "Optimizing Jetpack Compose Release Bundles for Real Tester Hardware",
        paragraphs: [
          "Native Kotlin and Jetpack Compose give solo Android developers direct access to Android 15 (API 35) and Android 16 (API 36) platform capabilities without cross-platform bridge overhead, yet Compose has a sharp performance cliff between debug builds and properly configured release App Bundles. Because Compose is distributed as unbundled library code rather than pre-compiled system framework views, the Android Runtime (ART) relies heavily on R8 whole-program optimization (`isMinifyEnabled = true`) and Ahead-of-Time (AOT) Baseline Profiles (`androidx.baselineprofile`) to compile hot composable trees on installation. Skipping R8 or Baseline Profiles routinely produces severe first-scroll frame jank on mid-range devices during closed testing.",
          "Pair Kotlin 2.1's strong skipping mode in the Compose compiler Gradle plugin (`org.jetbrains.kotlin.plugin.compose`) with immutable UI state data classes so recomposition skips unchanged subtrees deterministically. When Google Play App Signing processes your `app-release.aab`, Cloud Profiles and bundled Baseline Profiles convert critical startup and navigation paths into native machine code before your closed testers even tap the launcher icon.",
          "Verify your release build locally via `bundletool` before adding `gootester-community@googlegroups.com` to your Closed Testing track's Google Groups list. Confirm that R8 full mode has not stripped `kotlinx.serialization` serializers, Room `Database` implementations, Hilt/Koin entry points, or Jetpack Navigation type-safe route graphs."
        ],
        bullets: [
          "Include `androidx.profileinstaller:profileinstaller:1.4.1+` so ART installs Baseline Profiles immediately from Google Play Store split APKs.",
          "Enable `ndk.debugSymbolLevel = \"FULL\"` if linking any JNI/NDK modules (such as SQLCipher, Media3 FFmpeg, or Llama.cpp) to auto-bundle symbol tables inside `.aab`.",
          "Wire Google Play's `AppUpdateManager` (`AppUpdateType.FLEXIBLE`) so opted-in closed testers adopt Day-5 and Day-10 updates within hours."
        ]
      },
      {
        heading: "Target SDK 35/36 Compliance: Edge-to-Edge, Predictive Back & FGS Types",
        paragraphs: [
          "Targeting `targetSdk = 35` or `targetSdk = 36` activates strict OS and Play Console enforcement across window insets, background work, and foreground service declarations. In Jetpack Compose, verify every top-level screen consumes `Scaffold` `PaddingValues` and applies `WindowInsets.safeDrawing` or `Modifier.navigationBarsPadding()` on modal `ModalBottomSheet` components; clipped primary CTA buttons at the bottom of onboarding flows are one of the top functional defects uncovered during 14-day human closed testing.",
          "Additionally, Android 15/16 enforces strict runtime checks on Foreground Services (`android:foregroundServiceType` in `AndroidManifest.xml`). Declaring `dataSync`, `location`, `mediaPlayback`, or `connectedDevice` in your manifest without both requesting the matching `FOREGROUND_SERVICE_*` permission and submitting the mandatory Play Console Foreground Service video justification under App Content stalls your Closed Testing track review before a single tester can opt in. Prefer `WorkManager` expedited jobs (`setExpedited`) for short network syncs to eliminate FGS policy friction entirely.",
          "During GOOtester Standard ($12) and Premium ($20) campaigns, separate automated physical-device ARM64 ADB QA runs inspect cold-start latency, `dumpsys gfxinfo` Compose frame rendering times, and `dumpsys meminfo` PSS memory usage on real Android hardware while keeping automated runs completely isolated from your 12, 15, or 25 human testers."
        ]
      },
      {
        heading: "Using In-App Updates & Feedback Hooks to Strengthen Production Access",
        paragraphs: [
          "Native Kotlin apps can integrate two tiny official Play libraries — `com.google.android.play:app-update-ktx` and a lightweight in-app feedback sheet — in under fifty lines of Compose code to dramatically elevate closed testing quality. Checking `appUpdateManager.appUpdateInfo` on `Lifecycle.Event.ON_RESUME` prompts your active closed testers to install `versionCode 2` and `versionCode 3` as soon as Google Play approves each mid-window `.aab`, guaranteeing rapid version convergence across your 12-to-25 tester cohort.",
          "Remember that Google Play alone grants or denies Production Access based on holistic policy compliance, Android Vitals stability, tester retention across 14 consecutive days, and your answers to the three Production Access readiness prompts. Citing concrete Compose layout fixes, Baseline Profile jank reductions, and verified multi-release `versionCode` adoption gives reviewers verifiable technical substance rather than generic boilerplate.",
          "Pair your Compose release builds with Jetpack Macrobenchmark or local Layout Inspector recomposition counters prior to cutting Day-5 and Day-10 `.aab` updates, ensuring adaptive window size classes (`WindowWidthSizeClass`) render cleanly across compact phones, foldables, and large-screen tablets."
        ]
      }
    ],
    faqs: [
      {
        question: "Should I set `targetSdk = 35` or `targetSdk = 36` for a new Compose app in 2026?",
        answer:
          "Setting `compileSdk = 36` and `targetSdk = 36` (Android 16) future-proofs your listing against upcoming annual Google Play target API deadlines, provided you test edge-to-edge Compose insets, adaptive orientation behavior on large screens, and predictive back gestures."
      },
      {
        question: "Why did my Compose release crash with `ClassNotFoundException` or `SerializationException` only on Play Store?",
        answer:
          "AGP 8+ runs R8 in full mode on `bundleRelease`, stripping reflection-accessed classes that survived debug builds. Apply the `org.jetbrains.kotlin.plugin.serialization` plugin or add explicit `@Keep` / `proguard-rules.pro` entries and verify with `bundletool`."
      },
      {
        question: "How does GOOtester verify my Closed Testing track without Play Console login access?",
        answer:
          "You simply add `gootester-community@googlegroups.com` under Closed Testing -> Testers -> Google Groups in your own Play Console and submit your opt-in URL. GOOtester never asks for Play Console admin roles, OAuth tokens, or signing keys."
      }
    ],
    relatedBlogSlugs: [
      "target-api-36-android-16-google-play-closed-testing",
      "profiling-android-ram-pss-and-ui-frame-jank-on-real-devices",
      "in-app-updates-api-immediate-vs-flexible-closed-testing"
    ]
  },
  {
    slug: "kotlin-multiplatform",
    stackName: "Kotlin & Compose Multiplatform (KMP)",
    badge: "Shared Kotlin & Compose Multiplatform",
    title: "Kotlin & Compose Multiplatform (KMP) Closed Testing Playbook: Android Target, SQLDelight & R8",
    subtitle:
      "Configure `:composeApp` Android targets, Ktor/SQLDelight ProGuard rules, 16 KB JNI alignment, and deterministic `.aab` versioning for Google Play's 12-tester, 14-day closed testing rule.",
    metaTitle: "Kotlin Multiplatform (KMP) Closed Testing Playbook — GOOtester",
    metaDescription:
      "Publish Kotlin and Compose Multiplatform (KMP) Android bundles to Google Play 14-day closed testing with shared R8 rules, SQLDelight/Ktor, and API 35/36.",
    canonicalPath: "/frameworks/kotlin-multiplatform",
    configFile: "composeApp/build.gradle.kts & gradle/libs.versions.toml",
    packageIdField: "android.defaultConfig.applicationId in composeApp/build.gradle.kts",
    buildCommand: "./gradlew :composeApp:bundleRelease --no-daemon --stacktrace",
    configSnippet: {
      language: "kotlin",
      filename: "composeApp/build.gradle.kts",
      code: `android {
    namespace = "com.example.kmpapp"
    compileSdk = 36
    defaultConfig {
        applicationId = "com.example.kmpapp"
        minSdk = 24
        targetSdk = 35
        versionCode = 3
        versionName = "1.0.2"
    }
    packaging {
        resources.excludes += "/META-INF/{AL2.0,LGPL2.1}"
    }
    buildTypes.getByName("release") {
        isMinifyEnabled = true
        isShrinkResources = true
        signingConfig = signingConfigs.getByName("release")
        proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
    }
}`
    },
    gotchas: [
      {
        title: "Ktor OkHttp/CIO engine or kotlinx-datetime stripped by Android R8",
        detail:
          "Shared commonMain networking and serialization code compiles to JVM bytecode on Android where R8 full mode removes service-loader implementations and companion serializers. Add explicit Ktor, kotlinx.coroutines, and SQLDelight driver keep rules inside composeApp/proguard-rules.pro before bundling."
      },
      {
        title: "Conflicting META-INF resources breaking :composeApp:bundleRelease packaging",
        detail:
          "Multiplatform libraries such as Ktor, BouncyCastle, Coroutines, or Arrow frequently bundle duplicate META-INF/INDEX.LIST or license metadata files inside transitive JARs. Configure android.packaging.resources.excludes inside composeApp/build.gradle.kts so release Android App Bundle packaging tasks succeed cleanly in CI."
      },
      {
        title: "Native SQLite or Cryptography JNI artifacts lacking 16 KB alignment",
        detail:
          "While pure Kotlin commonMain compiles to DEX bytecode unaffected by ELF page size, KMP libraries bundling SQLCipher, Realm Kotlin, or custom cinterop JNI .so binaries must upgrade to NDK r28+ for Android 15/16 16 KB compliance."
      },
      {
        title: "Hardcoding iOS-centric navigation back gestures without Android Predictive Back",
        detail:
          "Compose Multiplatform apps using Voyager, Decompose, or Jetpack Navigation Multiplatform sometimes intercept system back presses improperly on Android 15 and 16. Wire BackHandler or PredictiveBackHandler in androidMain so closed testers never get trapped inside modal sheets."
      }
    ],
    sections: [
      {
        heading: "Packaging `:composeApp` Shared Modules into Production-Grade Android Bundles",
        paragraphs: [
          "Kotlin Multiplatform (KMP) and Compose Multiplatform let indie teams share domain logic, Ktor networking, SQLDelight/Room Multiplatform persistence, and Material 3 UI across Android, iOS, and Desktop from a single `commonMain` source set. On Android, Gradle compiles both `commonMain` and `androidMain` directly into JVM/DEX bytecode packaged inside `:composeApp:bundleRelease` (or a dedicated `:androidApp` module). Unlike iOS builds compiled via Kotlin/Native LLVM into an `.ipa`, your Android `.aab` runs on ART and undergoes aggressive R8 shrinking, resource optimization, and Play App Signing split-APK slicing.",
          "A frequent pitfall in KMP wizard templates is leaving `buildTypes.getByName(\"release\") { isMinifyEnabled = false }` in `composeApp/build.gradle.kts` to avoid early ProGuard friction. Shipping an unminified KMP Compose Multiplatform bundle balloons download size and degrades startup frame pacing on budget Android phones. Enable `isMinifyEnabled = true` and `isShrinkResources = true`, add ProGuard rules for `io.ktor.**`, `kotlinx.serialization.**`, and your DI container (Koin annotations or Kotlin-Inject), and validate the resulting split APKs via `bundletool` prior to starting your 14-day closed test.",
          "Ensure `applicationId`, `versionCode`, and `versionName` inside `composeApp/build.gradle.kts` follow monotonic Android versioning independent of iOS `CFBundleVersion` strings, allowing you to ship fast Android-specific bugfix bundles during closed testing without Coupling iOS App Store review cycles."
        ],
        bullets: [
          "Use JetBrains `org.jetbrains.compose.resources` multiplatform resources cleanly alongside Android adaptive launcher icons (`mipmap-anydpi-v26`) in `androidMain/res`.",
          "Test `expect`/`actual` platform implementations (biometrics, deep links, file pickers, notifications) on real Android 14/15/16 devices rather than assuming parity with iOS Simulator runs.",
          "Upload `composeApp/build/outputs/mapping/release/mapping.txt` to Play Console on every `.aab` release so shared `commonMain` stack traces deobfuscate accurately."
        ]
      },
      {
        heading: "Android-Specific Lifecycle, Process Death & SQLDelight/Room QA",
        paragraphs: [
          "Developers bringing a Compose Multiplatform codebase from iOS to Google Play often underestimate how aggressively Android OEMs reclaim background processes compared to iOS scene suspension. When a closed tester switches from your KMP app to open a camera or browser on a 4 GB or 6 GB RAM Android phone and returns thirty seconds later, Android may recreate `ComponentActivity` in a fresh process while restoring saved `Bundle` state. ViewModels or Decompose components that store transient IDs only in in-memory Kotlin singletons instead of `SavedStateHandle` or `StateKeeper` crash immediately with `NullPointerException` or blank screens upon restoration.",
          "During GOOtester Standard ($12) and Premium ($20) campaigns, real human closed testers exercise natural multi-app switching across diverse OEM skins while separate automated physical-device ARM64 ADB QA runs capture cold-start telemetry, `dumpsys meminfo` RAM PSS footprints, and `dumpsys gfxinfo` UI frame jank. In accordance with GOOtester's strict provenance separation, automated ADB hardware diagnostics never count toward your 12, 15, or 25 consented human testers.",
          "Also audit `androidMain` database initialization for SQLDelight (`AndroidSqliteDriver`) or Room Multiplatform: ensure schema migrations run on `Dispatchers.IO` rather than blocking `MainActivity.onCreate()` on the main UI thread, preventing startup ANRs in Android Vitals."
        ]
      },
      {
        heading: "Coordinating 14-Day KMP Closed Testing & Iterative Version Releases",
        paragraphs: [
          "Once your first signed `:composeApp` `.aab` passes initial Play Console track review and you attach `gootester-community@googlegroups.com` under Closed Testing -> Testers -> Google Groups (remembering to submit any held changes inside Publishing Overview), GOOtester verifies your opt-in link and starts your local service clock. Basic ($6) coordinates 12 testers for 14 days, Standard ($12) coordinates 15 testers for 16 days (14 days + 2 buffer days) plus separate physical-device ADB QA, and Premium ($20) coordinates 25 testers for 24 days (21 days + 3 buffer days) for maximum dropout margin.",
          "Schedule at least two incremental `:composeApp:bundleRelease` updates during your testing window (`versionCode 2` and `versionCode 3`) addressing Android-specific insets, predictive back navigation, or font-scaling edge cases reported by testers, and synchronize each tag via `/api/v1/ci/release` so your final evidence packet aligns cleanly with Google Play's Production Access questionnaire.",
          "Keeping Android release numbers decoupled from iOS TestFlight build numbers inside `gradle.properties` lets you respond to Android closed tester UX reports within hours, building a transparent multi-release changelog without disrupting cross-platform `commonMain` feature velocity."
        ]
      }
    ],
    faqs: [
      {
        question: "Should I put Android packaging config in `:composeApp` or a separate `:androidApp` Gradle module?",
        answer:
          "Both architectures produce identical compliant `.aab` artifacts. Note that upcoming Android Gradle Plugin KMP library plugin migrations increasingly favor separating a thin `:androidApp` application module (`com.android.application`) from a shared `:shared` / `:composeApp` multiplatform library module."
      },
      {
        question: "Does Compose Multiplatform trigger 16 KB memory page warnings on Google Play?",
        answer:
          "Compose Multiplatform on Android uses Google's Jetpack Compose runtime (pure DEX bytecode) plus Skiko/Android Canvas where applicable; check Play Console's App Bundle Explorer for any third-party JNI `.so` libraries (like Realm, SQLCipher, or MMKV) and upgrade them to NDK r28+ builds."
      },
      {
        question: "Can GOOtester guarantee Google Play approves my KMP app for Production Access?",
        answer:
          "No. Google Play alone evaluates app quality, policy compliance, Android Vitals, and closed testing telemetry to grant or deny Production Access. GOOtester provides real consented human testers, separate physical-device ADB QA, and verifiable campaign lineage."
      }
    ],
    relatedBlogSlugs: [
      "kotlin-compose-multiplatform-google-play-closed-testing",
      "android-app-bundle-size-r8-shrinking-play-feature-delivery",
      "android-vitals-crash-rate-anr-thresholds-production-access"
    ]
  },
  {
    slug: "capacitor-ionic",
    stackName: "Capacitor & Ionic Web-to-Android",
    badge: "Capacitor 6/7 & Hybrid WebView",
    title: "Capacitor & Ionic Google Play Closed Testing Playbook: Bundled Assets, Native Plugins & WebView Policy",
    subtitle:
      "Package React, Vue, Svelte, Angular, or Ionic web apps with Capacitor 6/7 into native-grade Android App Bundles that pass Google Play's Minimum Functionality and 14-day closed testing review.",
    metaTitle: "Capacitor & Ionic Google Play Closed Testing Playbook — GOOtester",
    metaDescription:
      "Package Capacitor and Ionic web apps into compliant Android .aab builds for Google Play 14-day closed testing without WebView spam rejections on API 35/36.",
    canonicalPath: "/frameworks/capacitor-ionic",
    configFile: "capacitor.config.ts & android/variables.gradle",
    packageIdField: "appId in capacitor.config.ts & applicationId in android/app/build.gradle",
    buildCommand: "npm run build && npx cap sync android && cd android && ./gradlew bundleRelease --no-daemon",
    configSnippet: {
      language: "typescript",
      filename: "capacitor.config.ts",
      code: `import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.example.capacitorapp",
  appName: "PulseNote Mobile",
  webDir: "dist",
  server: {
    androidScheme: "https"
  },
  plugins: {
    SystemBars: { insetsHandling: "css" },
    SplashScreen: { launchShowDuration: 1200, launchAutoHide: true }
  }
};
export default config;`
    },
    gotchas: [
      {
        title: "Leaving server.url pointing to localhost or a remote Vercel website",
        detail:
          "Leaving server.url configured in capacitor.config.ts makes your release .aab either crash with ERR_CONNECTION_REFUSED on tester phones or act as a thin remote website wrapper, risking a Google Play Minimum Functionality policy rejection. Bundle compiled static assets locally."
      },
      {
        title: "Forgetting npx cap sync android before running ./gradlew bundleRelease",
        detail:
          "Running vite build updates dist/, but Android Studio and Gradle package assets from android/app/src/main/assets/public. Omitting npx cap sync android ships stale JavaScript and CSS inside a incremented versionCode .aab, confusing closed testers verifying bug fixes."
      },
      {
        title: "Android 15/16 edge-to-edge clipping fixed top navbars and bottom tabs",
        detail:
          "Android System WebView on API 35+ does not always populate CSS env(safe-area-inset-top) and env(safe-area-inset-bottom) reliably across OEM WebView versions without Capacitor 7's SystemBars plugin or explicit WindowInsets injection. Test sticky bottom navigation bars on real gesture-nav devices."
      },
      {
        title: "Hardware back button exiting the app immediately instead of popping routes",
        detail:
          "Without @capacitor/app's backButton listener wired to your React Router, Vue Router, or Ionic NavController history stack, pressing Android's system back gesture closes the entire activity from deep screens—a top usability failure flagged during closed testing."
      }
    ],
    sections: [
      {
        heading: "Avoiding Google Play 'WebView Wrapper / Minimum Functionality' Rejections",
        paragraphs: [
          "Capacitor 6 and Capacitor 7 empower web engineers to compile Vite, Next.js static exports (`output: 'export'`), SvelteKit, Nuxt, or Ionic UI codebases into genuine Android App Bundles (`.aab`). However, Google Play's Spam and Minimum Functionality policy explicitly rejects apps whose primary purpose is rendering an external mobile website inside a frame without offline resilience or native mobile ergonomics. To pass both initial Closed Testing review and final Production Access inspection, bundle all HTML, JS, CSS, and font assets locally inside `android/app/src/main/assets/public` via `npx cap copy` / `npx cap sync` with `server.androidScheme: 'https'` and zero remote `server.url` overrides.",
          "Elevate the native feel of your Capacitor app before inviting 12+ closed testers: disable accidental text selection (`user-select: none`) on app chrome, replace browser `window.alert()` dialogs with `@capacitor/dialog` or native-styled sheets, wire `@capacitor/haptics` for tactile feedback, handle offline state gracefully via `@capacitor/network` so airplane-mode launches never show Chromium's dinosaur error screen, and bind `@capacitor/app` `backButton` events to pop modals and in-app routes cleanly.",
          "Inspect `android/variables.gradle` in Capacitor 7+ to verify `compileSdkVersion = 36` (or `35`) and `targetSdkVersion = 35` (or `36`), and audit `android/app/src/main/AndroidManifest.xml` to strip unused `READ_EXTERNAL_STORAGE` or `READ_MEDIA_IMAGES` permissions injected by legacy camera or filesystem plugins."
        ],
        bullets: [
          "Always run `npm run build && npx cap sync android` in a single atomic script so `assets/public` never drifts behind your web build.",
          "Verify `https://localhost` CORS origin allowlists on your backend API (`Access-Control-Allow-Origin: https://localhost`), as Capacitor Android serves local assets from `https://localhost` by default.",
          "Use `@capacitor/preferences` or `@capacitor-community/sqlite` for persistent client state instead of relying solely on volatile WebView storage."
        ]
      },
      {
        heading: "Profiling Android System WebView Memory (RAM PSS) & Safe-Area Insets",
        paragraphs: [
          "Unlike Flutter or native Jetpack Compose, Capacitor delegates layout and GPU compositing to the user's installed `com.google.android.webview` (Chromium) package. On a 12 GB RAM flagship Pixel running the newest Trichrome WebView, heavy DOM trees, unvirtualized lists, and CSS `backdrop-filter: blur()` layers scroll effortlessly. On a 4 GB RAM budget Samsung Galaxy A-series or Motorola device, large unoptimized PNG textures and multi-megabyte JS bundles can spike WebView renderer memory above 350 MB PSS, causing Android's low-memory killer (`lmkd`) to terminate the WebView renderer process mid-session.",
          "Pairing human testers with GOOtester's separate physical-device ARM64 ADB QA (included in the $12 Standard and $20 Premium plans) surfaces Chromium renderer crashes, cold-start white-screen delays behind `@capacitor/splash-screen`, and `dumpsys gfxinfo` jank early in Week 1. As an immutable GOOtester rule, automated ADB device runs never count toward your 12, 15, or 25 consented human Play Store testers.",
          "Pay special attention to Android 15 (API 35) and Android 16 (API 36) edge-to-edge behavior: upgrade to Capacitor 7 (which includes built-in `SystemBars` CSS safe-area variable injection) or bridge `ViewCompat.setOnApplyWindowInsetsListener` in `MainActivity.java` to inject `--safe-area-inset-top` and `--safe-area-inset-bottom` CSS custom properties onto `:root`."
        ]
      },
      {
        heading: "Running a Disciplined 14-Day Release Cadence Without Live-ReloadShortcuts",
        paragraphs: [
          "During Google Play's 14-consecutive-day closed testing requirement, avoid pointing your production `.aab` at third-party self-hosted live-update servers that download arbitrary executable web code without user consent, as improperly configured hot-code-push mechanisms can violate Google Play's Device and Network Abuse policy. Instead, embrace standard `.aab` version increments in `android/app/build.gradle` (`versionCode 1` -> `2` -> `3`).",
          "Once your initial Capacitor `.aab` is approved on your Closed Testing track and `gootester-community@googlegroups.com` Google Group membership is verified, GOOtester starts your service clock. Shipping two native `.aab` updates during the 14-to-24-day window leaves an authentic Play Console release history that strengthens your final Production Access submission — which Google Play alone evaluates and approves.",
          "Before rolling out each Capacitor `.aab` increment, test deep links, keyboard scroll behavior (`@capacitor/keyboard` `KeyboardResize.Body` or `Native`), and dark-mode system bar contrast across real Android 14, 15, and 16 handsets so hybrid views feel indistinguishable from first-party native screens."
        ]
      }
    ],
    faqs: [
      {
        question: "Why do my API fetch() calls fail with CORS errors inside Capacitor Android release builds?",
        answer:
          "Capacitor Android serves bundled assets from `https://localhost` (unlike `http://localhost:5173` in Vite dev). Either add `https://localhost` to your API server's CORS `Access-Control-Allow-Origin` header or enable the built-in `CapacitorHttp` native plugin."
      },
      {
        question: "Will Google Play reject a Capacitor app just because it uses HTML/CSS/TypeScript?",
        answer:
          "No — thousands of production Play Store apps run on Capacitor. Rejections happen when apps load remote URLs with broken offline states, lack Android back-button handling, or omit mobile-native UI navigation patterns."
      },
      {
        question: "How much does GOOtester cost for a Capacitor indie app?",
        answer:
          "GOOtester charges a transparent one-time USD fee per app with zero subscriptions: $6 Basic (12 human testers / 14 days), $12 Standard (15 human testers / 16 days + separate physical-device ADB QA), or $20 Premium (25 human testers / 24 days + ADB QA)."
      }
    ],
    relatedBlogSlugs: [
      "capacitor-ionic-web-to-android-google-play-closed-testing",
      "testing-android-app-links-assetlinks-json-closed-testing",
      "google-play-data-safety-permissions-policy-rejections-guide"
    ]
  },
  {
    slug: "google-ai-studio",
    stackName: "Google AI Studio & Gemini Web Apps",
    badge: "AI-Native & Gemini SDK Packaging",
    title: "Google AI Studio & Gemini Web Apps Closed Testing Playbook: Key Proxy, Capacitor AAB & UGC Policy",
    subtitle:
      "Transform exported Google AI Studio React/Vite prototypes into secure, Play-compliant Android App Bundles without leaking Gemini API keys or failing Generative AI UGC policies.",
    metaTitle: "Google AI Studio Apps Closed Testing Playbook — GOOtester",
    metaDescription:
      "Turn Google AI Studio and Gemini web prototypes into secure Android .aab builds for Google Play's 12-tester, 14-day closed testing with API key isolation.",
    canonicalPath: "/frameworks/google-ai-studio",
    configFile: "vite.config.ts, capacitor.config.ts & android/app/build.gradle",
    packageIdField: "appId in capacitor.config.ts & applicationId in android/app/build.gradle",
    buildCommand: "npm run build && npx cap sync android && cd android && ./gradlew bundleRelease --no-daemon",
    configSnippet: {
      language: "typescript",
      filename: "vite.config.ts",
      code: `import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// IMPORTANT: Never inject GEMINI_API_KEY into client define{} for Android builds!
export default defineConfig({
  plugins: [react()],
  base: "./",
  build: {
    outDir: "dist",
    sourcemap: false,
    target: "es2022"
  },
  define: {
    __APP_API_PROXY__: JSON.stringify("https://ai-proxy.example.com/v1/generate")
  }
});`
    },
    gotchas: [
      {
        title: "Embedding GEMINI_API_KEY inside Vite client bundles via define",
        detail:
          "Exported Google AI Studio starter ZIPs map process.env.GEMINI_API_KEY directly into client-side Vite bundles for browser prototyping. Any person or automated scanner unpacking assets/public inside your .aab extracts that plaintext key in seconds, risking runaway billing."
      },
      {
        title: "Missing AI-generated content reporting and block controls in UI",
        detail:
          "Google Play's AI-Generated Content policy mandates in-app user reporting or flagging controls whenever an app renders open-ended LLM text, images, or audio. Omitting a visible Report Output button causes immediate Play Console App Content policy rejections."
      },
      {
        title: "CDN importmap scripts failing offline inside Android WebView",
        detail:
          "AI Studio browser sandboxes frequently load React, Lucide icons, or Tailwind from esm.sh or cdn.tailwindcss.com inside index.html. Install npm dependencies locally and bundle offline assets so airplane-mode startup checks do not render a blank white screen."
      },
      {
        title: "Omitting Data Safety disclosures for user prompts sent to Gemini",
        detail:
          "Sending user text, voice recordings, or camera photos to a Gemini proxy constitutes off-device data transmission under Google Play's Data Safety policy. Declare encrypted transit and data handling accurately inside Play Console before submitting your Closed Testing track."
      }
    ],
    sections: [
      {
        heading: "Hardening Exported Google AI Studio Prototypes for Play Store Security",
        paragraphs: [
          "Google AI Studio enables solo builders to prototype multimodal Gemini 2.5/3.x web applications in minutes and export a ready-to-run Vite + TypeScript archive. Moving that prototype onto the Google Play Store via Capacitor 7 or Tauri 2 requires eliminating two browser-sandbox shortcuts before generating your first `.aab`: plaintext client API keys and CDN-fetched runtime modules. In AI Studio's exported `vite.config.ts`, remove any `define: { 'process.env.GEMINI_API_KEY': ... }` mapping immediately. Route all `@google/genai` calls through a server-side Cloudflare Worker, Firebase Cloud Function, or Cloud Run proxy protected by Play Integrity API verdicts or Firebase App Check attestation.",
          "Next, inspect `index.html` for `<script type=\"importmap\">` blocks referencing `aistudiocdn.com` or `esm.sh` as well as `<script src=\"https://cdn.tailwindcss.com\">`. Replace runtime CDN scripts with pinned local `package.json` dependencies (`react`, `react-dom`, `@tailwindcss/vite`, `lucide-react`) compiled into `dist/` with `base: './'`. When Google Play reviewers or closed testers launch your app under spotty cellular connectivity or airplane mode, local asset bundling guarantees instant rendering and crisp offline fallback messaging rather than an unstyled white screen.",
          "Wrap the hardened `dist/` build using Capacitor (`npx cap add android && npx cap sync android`), assign a unique reverse-DNS `applicationId` in `android/app/build.gradle`, configure `compileSdkVersion = 36` and `targetSdkVersion = 35`, and sign `app-release.aab` with a dedicated upload keystore."
        ],
        bullets: [
          "Run `strings` or grep your compiled `dist/assets/*.js` before `npx cap sync` to verify zero `AIzaSy` API key substrings exist in client code.",
          "Enforce per-user rate limits and Play Integrity device tokens on your backend Gemini proxy so automated scrapers cannot abuse closed testing builds.",
          "Request `RECORD_AUDIO` or `CAMERA` runtime permissions lazily only when the user taps a multimodal input button, never on cold app boot."
        ]
      },
      {
        heading: "Passing Google Play's Generative AI Content & Data Safety Policies",
        paragraphs: [
          "Every Android app powered by Gemini, Claude, or OpenAI models undergoes dedicated policy scrutiny under Google Play's AI-Generated Content guidelines during Closed Testing track review. Regardless of whether your app summarizes lecture notes, coaches language learners, or generates recipes, every LLM response card must include an accessible mechanism allowing users to report offensive, inaccurate, or harmful AI generations (`Report / Thumbs Down`), backed either by a telemetry endpoint or prefilled moderation handler.",
          "Equally important is matching your runtime network behavior to Play Console's Data Safety form. If users type text prompts, upload document PDFs, or capture photos analyzed by Gemini, declare those exact data types under Data Safety -> Data collected / shared, specify that all traffic uses HTTPS TLS encryption in transit, and provide a live web URL (plus in-app link) for account and conversation history deletion if your app authenticates users.",
          "During GOOtester Standard ($12) and Premium ($20) campaigns, real human testers exercise your onboarding and AI prompt flows across 14 to 24 days while separate automated physical-device ARM64 ADB QA runs profile WebView RAM PSS and startup frame stability — never conflating automated ADB runs with your 12-to-25 human tester count."
        ]
      },
      {
        heading: "Executing a High-Signal 14-Day Closed Test for AI Apps",
        paragraphs: [
          "Personal Google Play developer accounts must complete 14 consecutive days with at least 12 opted-in human testers before applying for Production Access. Remember that GOOtester's service clock starts only after your initial `.aab` passes Play Console's Closed Testing review and your `gootester-community@googlegroups.com` Google Group setup is verified live — protecting you from losing paid testing days if Google's initial AI policy review requests a Data Safety adjustment.",
          "Use feedback gathered during Week 1 (streaming token latency indicators, markdown code-block wrapping on narrow 360dp screens, keyboard `imePadding` overlaps on prompt inputs) to ship `versionCode 2` and `versionCode 3` `.aab` updates. Documenting those concrete UX improvements gives Google Play — the sole decision-maker for Production Access — clear proof of active product maturation.",
          "Include graceful client-side HTTP 429 rate-limit backoff banners and token-budget indicators inside your AI chat interface before Day 1 so simultaneous tester sessions never render uncaught JSON parse exceptions or blank assistant bubbles."
        ]
      }
    ],
    faqs: [
      {
        question: "Can I use Firebase AI Logic / Vertex AI in Firebase instead of writing a custom proxy?",
        answer:
          "Yes. Firebase AI Logic paired with Firebase App Check (using the Play Integrity provider registered with your Play App Signing SHA-256 fingerprint) lets Android apps invoke Gemini models securely without embedding raw `AIza` keys."
      },
      {
        question: "Why did my AI Studio app show a blank white screen on tester phones?",
        answer:
          "Check `adb logcat` for `Chromium: Uncaught TypeError: Failed to resolve module specifier` or absolute asset paths (`/assets/...` instead of `./assets/...`). Remove HTML `importmap` tags and bundle all packages through Vite before running `npx cap sync android`."
      },
      {
        question: "Does my AI app need a Privacy Policy URL even during Closed Testing?",
        answer:
          "Yes. Google Play requires a valid, publicly accessible HTTPS Privacy Policy URL inside Store Presence -> App content -> Privacy policy before you can roll out a Closed Testing track that processes user inputs or network telemetry."
      }
    ],
    relatedBlogSlugs: [
      "shipping-google-ai-studio-cursor-claude-code-apps-to-google-play",
      "securing-ai-api-keys-play-integrity-firebase-app-check",
      "capacitor-ionic-web-to-android-google-play-closed-testing"
    ]
  },
  {
    slug: "cursor-lovable-bolt",
    stackName: "Cursor, Claude Code, Lovable & Bolt Apps",
    badge: "Vibe-Coded Full-Stack to Android",
    title: "Cursor, Claude Code, Lovable & Bolt Closed Testing Playbook: Supabase Auth, Deep Links & AABs",
    subtitle:
      "Bridge AI-assisted repositories from Lovable, Bolt.new, Cursor, and Claude Code into production-signed Android App Bundles ready for Google Play's 12-tester, 14-day closed testing track.",
    metaTitle: "Cursor, Lovable & Bolt Apps Closed Testing Playbook — GOOtester",
    metaDescription:
      "Ship vibe-coded Cursor, Claude Code, Lovable, and Bolt apps through Google Play's 12-tester, 14-day closed testing with production AAB signing and API 35.",
    canonicalPath: "/frameworks/cursor-lovable-bolt",
    configFile: "capacitor.config.ts (or app.json) & android/app/src/main/AndroidManifest.xml",
    packageIdField: "applicationId in android/app/build.gradle (or expo.android.package)",
    buildCommand: "npm run build && npx cap sync android && cd android && ./gradlew bundleRelease --no-daemon",
    configSnippet: {
      language: "xml",
      filename: "android/app/src/main/AndroidManifest.xml",
      code: `<activity
    android:name=".MainActivity"
    android:exported="true"
    android:launchMode="singleTask">
    <intent-filter android:autoVerify="true">
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <category android:name="android.intent.category.BROWSABLE" />
        <data
            android:scheme="https"
            android:host="app.example.com"
            android:pathPrefix="/auth/callback" />
    </intent-filter>
</activity>`
    },
    gotchas: [
      {
        title: "OAuth redirects stranding testers inside external Chrome tabs",
        detail:
          "Lovable and Bolt templates configure Supabase or Clerk Google OAuth for browser window.location.origin redirects. Inside an Android app, OAuth callbacks will strand testers in Chrome unless you configure Android App Links with Play App Signing SHA-256 assetlinks.json."
      },
      {
        title: "AI coding agents hallucinating deprecated Gradle 7 or SDK 33 configs",
        detail:
          "LLM assistants trained on older repositories frequently generate build.gradle files using targetSdkVersion 33, deprecated Kotlin synthetic imports, or legacy Play Core dependencies. Pin AGP 8.7+, compileSdk 36, and targetSdk 35/36 explicitly before building your release AAB."
      },
      {
        title: "Missing Reviewer test credentials for login-walled apps",
        detail:
          "Vibe-coded SaaS apps almost always gate the home screen behind Supabase, Firebase, or magic-link login. Failing to supply working demo credentials under Play Console -> App content -> App access causes instant Closed Testing rejection."
      },
      {
        title: "Shipping Stripe or Paddle web checkouts for digital in-app goods",
        detail:
          "Web apps ported from Lovable or Cursor frequently keep Stripe Checkout links for unlocking digital subscriptions or AI credits. Google Play's Payments policy requires Google Play Billing (or RevenueCat) for in-app digital features on Android."
      }
    ],
    sections: [
      {
        heading: "Translating Vibe-Coded Web & Expo Scaffolds into Play-Compliant Android Builds",
        paragraphs: [
          "AI-native development environments — Cursor, Claude Code, Lovable, and Bolt.new — let solo founders ship remarkably complete React/Vite + Supabase or Expo/React Native products in a weekend. Yet the leap from a working `localhost:5173` preview to an approved Google Play Closed Testing track trips up thousands of first-time publishers because browser assumptions break inside native Android sandboxes. Before generating your `.aab`, audit four pillars: authentication deep linking, billing compliance, account deletion, and Target SDK 35/36 manifest hygiene.",
          "If your app authenticates via Supabase Auth, Clerk, or Firebase OAuth, browser popup flows (`signInWithOAuth`) open an Android Custom Tab (`androidx.browser`) that must return tokens back to your native activity (`launchMode=\"singleTask\"`). Host `/.well-known/assetlinks.json` on your production HTTPS domain containing **both** your upload key SHA-256 and Google Play Console's App Signing certificate SHA-256 so `android:autoVerify=\"true\"` App Links hand off seamlessly without disorienting closed testers.",
          "Equally critical: audit your monetization layer. While physical goods or B2B SaaS consumption outside the app follow specific exemptions, selling digital AI credits, pro tiers, or locked app features inside an Android build via embedded Stripe web links triggers immediate Google Play Payments policy rejections. Integrate Google Play Billing (`@revenuecat/purchases-capacitor` or `react-native-iap`) and register your tester Google Group under License Testing so closed testers can test sandbox subscriptions free of charge."
        ],
        bullets: [
          "Provide a dedicated non-expiring demo login (`developer@example.com` + static password/OTP bypass) inside Play Console -> App content -> App access.",
          "Implement both an in-app 'Delete Account' button and a public web deletion URL whenever your app supports account creation (mandatory Play policy).",
          "Replace generic Vite/Expo placeholder launcher icons with adaptive Android foreground/background layers (`108x108dp` safe zone) and a 512x512 Play Store icon."
        ]
      },
      {
        heading: "Catching LLM-Generated Android Antipatterns with Physical-Device QA",
        paragraphs: [
          "When prompting Cursor or Claude Code to add camera scanning, push notifications, or offline caching, AI agents often pull older Stack Overflow patterns — adding `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, `READ_MEDIA_IMAGES`, or unguarded `FOREGROUND_SERVICE` tags to `AndroidManifest.xml`. Google Play's automated pre-review scanner flags unnecessary high-risk permissions before human testers ever see your build. Ask your coding agent to run `./gradlew :app:processReleaseMainManifest` and review the merged `AndroidManifest.xml` line by line prior to uploading `app-release.aab`.",
          "Once your build is packaged, real hardware behavior matters. AI-generated UI layouts frequently rely on fixed viewport heights (`100vh` instead of `100dvh` + safe-area insets) that break when Android's soft keyboard slides up or when Android 15/16 enforces edge-to-edge system bars. GOOtester's Standard ($12, 15 human testers / 16 days) and Premium ($20, 25 human testers / 24 days) tiers pair real human testers with separate automated ARM64 physical-device ADB QA runs (`dumpsys meminfo` RAM PSS, `dumpsys gfxinfo` jank, crash/ANR checks) — always tracking automated ADB telemetry strictly separately from human testers.",
          "Validate Supabase Row-Level Security (RLS) policies, anonymous guest fallbacks, and cold-start offline error states prior to Day 1 so network latency on cellular devices never leaves testers staring at infinite loading skeletons."
        ]
      },
      {
        heading: "Fast Iteration Loops with Claude Code, GitHub Actions & GOOtester CI",
        paragraphs: [
          "Solo vibe coders possess an unfair advantage during the 14-day closed testing window: you can turn human tester UI feedback into a shipped `.aab` update in twenty minutes. Wire a GitHub Actions workflow that increments `versionCode`, builds a signed release `.aab`, uploads to your Closed Testing track, and sends release metadata to GOOtester's `/api/v1/ci/release` endpoint (`Authorization: Bearer gt_live_example_token_12345`).",
          "Remember GOOtester's core truthfulness invariants: our service clock begins only after your Closed Testing track and `gootester-community@googlegroups.com` Google Group setup are verified live, pricing is a single transparent per-app payment ($6 / $12 / $20), and Google Play alone evaluates your app and grants Production Access.",
          "Keep a crisp versioned changelog mapping each closed tester report to `versionCode 2` and `versionCode 3` commits so your three Production Access questionnaire answers cite concrete, verifiable engineering changes rather than generic AI prose."
        ]
      }
    ],
    faqs: [
      {
        question: "Should I wrap my Lovable or Bolt Vite app with Capacitor or rewrite it in Expo?",
        answer:
          "Wrap with Capacitor 7 first unless your app requires heavy custom 3D gestures or native list virtualization. A well-polished Capacitor build with bundled offline assets, native safe-area insets, haptics, and hardware back-button routing passes Play Console closed testing cleanly."
      },
      {
        question: "Why did Google Play reject my Supabase app for missing Account Deletion?",
        answer:
          "Any app allowing users to sign up in-app (including Google Sign-In or email magic links) must provide both an in-app account deletion path and a public web link declared in Play Console's Data Safety section."
      },
      {
        question: "Can closed testers test my RevenueCat / Play Billing paywall without paying real money?",
        answer:
          "Yes, if you add tester emails to License Testing in Play Console or provide a free promotional/sandbox tier during closed testing so testers can explore core functionality without hitting a hard real-money paywall."
      }
    ],
    relatedBlogSlugs: [
      "shipping-google-ai-studio-cursor-claude-code-apps-to-google-play",
      "securing-ai-api-keys-play-integrity-firebase-app-check",
      "pre-flight-checklist-before-starting-14-day-google-play-closed-test"
    ]
  },
  {
    slug: "unity",
    stackName: "Unity Mobile Games (IL2CPP)",
    badge: "Unity 6 / 2022 LTS & IL2CPP",
    title: "Unity Mobile Games Closed Testing Playbook: IL2CPP ARM64, 16 KB Pages & Play Asset Delivery",
    subtitle:
      "Configure Unity 6 and patched 2022.3 LTS Player Settings for Google Play's 12-tester, 14-day closed testing: IL2CPP symbol zips, 16 KB ELF alignment, ARM64 targets, and frame-pacing QA.",
    metaTitle: "Unity Android Games Closed Testing Playbook — GOOtester",
    metaDescription:
      "Publish Unity 6 and LTS IL2CPP Android App Bundles (.aab) through Google Play's 12-tester, 14-day closed testing with ARM64, PAD, and 16 KB page support.",
    canonicalPath: "/frameworks/unity",
    configFile: "ProjectSettings/ProjectSettings.asset & Assets/Plugins/Android/mainTemplate.gradle",
    packageIdField: "PlayerSettings -> Android -> Identification -> Package Name",
    buildCommand: "Unity -batchmode -nographics -quit -projectPath . -executeMethod BuildPipelineCli.BuildAndroidReleaseAab",
    configSnippet: {
      language: "csharp",
      filename: "Assets/Editor/BuildPipelineCli.cs",
      code: `using UnityEditor;
using UnityEditor.Build.Reporting;

public static class BuildPipelineCli {
    public static void BuildAndroidReleaseAab() {
        EditorUserBuildSettings.buildAppBundle = true;
        EditorUserBuildSettings.androidCreateSymbols = AndroidCreateSymbols.Public;
        PlayerSettings.SetScriptingBackend(BuildTargetGroup.Android, ScriptingImplementation.IL2CPP);
        PlayerSettings.Android.targetArchitectures = AndroidArchitecture.ARM64 | AndroidArchitecture.ARMv7;
        PlayerSettings.Android.bundleVersionCode = 3;
        PlayerSettings.Android.targetSdkVersion = (AndroidSdkVersions)35;
        BuildPipeline.BuildPlayer(EditorBuildSettings.scenes, "Builds/game-release.aab", BuildTarget.Android, BuildOptions.None);
    }
}`
    },
    gotchas: [
      {
        title: "Unpatched Unity 2021/2022 engines failing 16 KB memory page checks",
        detail:
          "Older Unity Editor versions ship precompiled libunity.so and libil2cpp.so binaries linked with 4 KB ELF page alignment. Upgrade to Unity 6000.0.38f1+ or patched Unity 2022.3.56f1+ LTS releases so Google Play's 16 KB page size validator passes."
      },
      {
        title: "Leaving Scripting Backend on Mono or omitting ARM64 architecture",
        detail:
          "Unity defaults new projects to the 32-bit Mono backend for fast editor iteration, which Google Play immediately blocks on upload. Switch Scripting Backend to IL2CPP and enable ARM64 inside Player Settings before building your .aab."
      },
      {
        title: "Exceeding the 200 MB base module cap without Play Asset Delivery",
        detail:
          "Google Play enforces a 200 MB compressed download limit on the base module inside an Android App Bundle. Games with large 3D textures or audio banks must enable Split Application Binary (Play Asset Delivery install-time packs)."
      },
      {
        title: "Forgetting to upload IL2CPP symbols.zip alongside your game AAB",
        detail:
          "Without IL2CPP symbol archives uploaded to Play Console, every native C++ or NullReferenceException crash inside Android Vitals renders as unreadable hexadecimal memory offsets in libil2cpp.so. Set Create Symbols.zip to Public or Debugging on every build."
      }
    ],
    sections: [
      {
        heading: "Configuring Unity IL2CPP, Symbols & Play Asset Delivery for Closed Testing",
        paragraphs: [
          "Indie game studios publishing on personal Google Play developer accounts face the exact same 12-tester, 14-consecutive-day Closed Testing mandate as utility apps, compounded by stricter binary size, thermal, and Android Vitals stability pressures. In Unity Editor (`Edit -> Project Settings -> Player -> Android`), verify five non-negotiable settings before generating your first `.aab`: set a permanent reverse-DNS `Package Name`, switch `Scripting Backend` from Mono to `IL2CPP`, check `ARM64` under Target Architectures, enable `Build App Bundle (Google Play)` inside Build Settings, and set `Create Symbols.zip` to `Public` or `Debugging`.",
          "Pay close attention to Unity engine patch levels for Android 15 (API 35) and Android 16 (API 36) 16 KB memory page size compliance. Because Unity links engine runtimes (`libunity.so`, `libmain.so`, `libil2cpp.so`) natively, upgrading to Unity 6 (`6000.0.38f1+`) or the latest patched Unity `2022.3 LTS` maintenance drop — along with updating third-party native SDKs such as FMOD, Wwise, Firebase Unity, or LevelPlay/AdMob — ensures all ELF `LOAD` segments align to 16 KB (`0x4000`) boundaries.",
          "If your compressed base module approaches 200 MB, enable `Split Application Binary` (which generates an `install-time` Play Asset Delivery pack up to 1 GB) or migrate episodic level assets to Addressables backed by `fast-follow` / `on-demand` asset packs so closed testers on cellular connections download and launch your game effortlessly."
        ],
        bullets: [
          "Upload the generated `*-symbols.zip` in Play Console's App Bundle Explorer on every `bundleVersionCode` increment so `libil2cpp.so` stack traces resolve to C# methods.",
          "Enable `Managed Stripping Level = Medium` or `High` paired with `link.xml` preservation rules for reflection-heavy JSON or dependency-injection libraries.",
          "Configure Google Play Games Services v2 sign-in using your **Play App Signing** SHA-1 certificate, never your local Unity upload keystore SHA-1."
        ]
      },
      {
        heading: "Preventing Shader Compilation Jank, Thermal Throttling & ANRs on Real Phones",
        paragraphs: [
          "Mobile games fail Google Play Production Access reviews most often when Android Vitals flags elevated crash (>1.09%) or ANR (>0.47%) rates during closed testing. In Unity, two hidden culprits cause mid-range Android ANRs: synchronous asset deserialization on the main thread during scene transitions (`SceneManager.LoadScene` instead of `LoadSceneAsync`), and unthrottled AdMob / Unity Ads mediation SDK initialization stalling `UnityPlayerActivity` pause/resume lifecycles when testers receive phone calls or switch apps.",
          "Equally important is GPU frame pacing on diverse Vulkan and OpenGL ES 3.2 drivers. Enabling `Optimized Frame Pacing` (Android Swappy library) in Unity Player Settings smooths 30 FPS / 60 FPS frame delivery and prevents thermal throttling spikes on mid-tier Adreno and Mali GPUs. During GOOtester Standard ($12, 15 human testers / 16 days) and Premium ($20, 25 human testers / 24 days) campaigns, separate automated physical-device ARM64 ADB QA runs capture real-hardware `dumpsys meminfo` RAM PSS and `dumpsys gfxinfo` frame-time distributions while keeping automated ADB telemetry strictly separate from your consented human testers."
        ]
      },
      {
        heading: "Managing Families Policy, Ad SDK Declarations & 14-Day Game Updates",
        paragraphs: [
          "Before submitting your Closed Testing track for Google's initial review, scrutinize Play Console -> App content -> Target audience and content. Casual indie games with bright artwork often get flagged if you select under-13 age brackets (or accidentally appeal to children) while bundling standard AdMob / Unity Ads SDKs that transmit `com.google.android.gms.permission.AD_ID` without Families Self-Certified Ad SDK configurations. Unless your game is explicitly engineered for COPPA/Families compliance, set Target Audience strictly to 13+ or 18+ and align your Advertising ID and Data Safety forms accordingly.",
          "Once your Closed Testing track is live and GOOtester verifies `gootester-community@googlegroups.com` Google Group access, our service clock begins. Ship two tuned `bundleVersionCode` updates during the 14-to-24-day window (for example adjusting touch hitboxes, tutorial difficulty, or default graphics quality tiers based on tester feedback) to present a compelling release history when Google Play evaluates your Production Access application.",
          "Compress ASTC texture mipmaps (`ASTC 6x6` or `8x8` for mobile backgrounds) and stream background music from Vorbis audio clips rather than decompressing on load, keeping baseline RAM PSS well below low-memory thresholds on 4 GB Android handsets."
        ]
      }
    ],
    faqs: [
      {
        question: "Why does Google Play Games Sign-In silently fail for closed testers when APK builds worked?",
        answer:
          "Google Play App Signing re-signs your `.aab` with Google's production signing certificate. Register the SHA-1 fingerprint from Play Console -> App signing inside Google Cloud Console OAuth credentials and Play Games Services configuration."
      },
      {
        question: "How do I test a 450 MB Unity `.aab` with Play Asset Delivery locally before uploading?",
        answer:
          "Run `bundletool build-apks --bundle=Builds/game-release.aab --output=game.apks --local-testing` and `bundletool install-apks --apks=game.apks`. The `--local-testing` flag emulates Play Asset Delivery asset packs offline over ADB."
      },
      {
        question: "Do GOOtester's physical-device ADB runs play through game levels or replace human testers?",
        answer:
          "No. Automated ARM64 ADB QA verifies installation, cold boot, native library stability, RAM PSS, and surface rendering metrics in an isolated Automated QA log; your 12, 15, or 25 consented human testers enroll separately via Google Play."
      }
    ],
    relatedBlogSlugs: [
      "unity-godot-indie-mobile-games-google-play-closed-testing",
      "android-15-target-sdk-35-16kb-page-size-closed-testing-checklist",
      "android-app-bundle-size-r8-shrinking-play-feature-delivery"
    ]
  },
  {
    slug: "godot",
    stackName: "Godot 4 Android Games",
    badge: "Godot 4.3/4.4+ & Gradle Export",
    title: "Godot 4 Android Games Closed Testing Playbook: Gradle AAB Export, Compatibility Renderer & 16 KB",
    subtitle:
      "Export signed Godot 4.3/4.4+ Android App Bundles (.aab) with Gradle Build enabled, ARM64 export templates, Vulkan Mobile / GLES3 fallbacks, and 14-day closed testing continuity.",
    metaTitle: "Godot 4 Android Games Closed Testing Playbook — GOOtester",
    metaDescription:
      "Export Godot 4.3+ signed Android App Bundles (.aab) for Google Play's 12-tester, 14-day closed testing with Vulkan Mobile fallback, ARM64, and API 35/36.",
    canonicalPath: "/frameworks/godot",
    configFile: "export_presets.cfg & android/build/build.gradle",
    packageIdField: "package/unique_name in export_presets.cfg",
    buildCommand: "godot --headless --export-release \"Android\" builds/godot-game-release.aab",
    configSnippet: {
      language: "ini",
      filename: "export_presets.cfg",
      code: `[preset.0]
name="Android"
platform="Android"
export_path="builds/godot-game-release.aab"

[preset.0.options]
gradle_build/use_gradle_build=true
gradle_build/export_format=1
gradle_build/target_sdk=35
architectures/arm64-v8a=true
architectures/armeabi-v7a=true
version/code=3
version/name="1.0.2"
package/unique_name="com.example.godotgame"
package/signed=true`
    },
    gotchas: [
      {
        title: "Leaving Export Format set to 0 (APK) instead of 1 (AAB)",
        detail:
          "Godot's Android export preset defaults to standalone APK output unless Use Gradle Build is checked and Export Format is switched to Export AAB (export_format=1). Google Play Console rejects APK uploads for all newly created app listings."
      },
      {
        title: "Forward+ or Mobile Vulkan renderer crashing budget Mali/PowerVR GPUs",
        detail:
          "Godot 4's Vulkan Mobile renderer looks great on modern Snapdragon chips, but older PowerVR, Mali-G52, or budget Unisoc Android drivers frequently exhibit black screens or VK_ERROR_DEVICE_LOST crashes. Enable Compatibility (OpenGL ES 3) fallback for broad indie reach."
      },
      {
        title: "Exporting with Debug Keystore instead of Release Keystore in CI",
        detail:
          "Running godot --export-debug or leaving keystore/release blank inside Editor Settings or GODOT_ANDROID_KEYSTORE_RELEASE_* CI environment variables signs your .aab with Android's debug.keystore, triggering an immediate Play Console untrusted certificate upload rejection on rollout."
      },
      {
        title: "Legacy Godot 4.0–4.2 export templates failing 16 KB page alignment",
        detail:
          "Precompiled libgodot_android.so templates prior to Godot 4.3/4.4+ were linked with 4 KB ELF page alignment and older NDK versions. Upgrade your project and export templates to Godot 4.3+ / 4.4+ (or rebuild templates with NDK r28) before closed testing."
      }
    ],
    sections: [
      {
        heading: "Setting Up Godot 4 Gradle Builds, Keystores & Export Templates",
        paragraphs: [
          "Godot 4 has become a powerhouse for solo 2D and 3D indie Android developers thanks to sub-40 MB binary footprints and zero engine royalties. To produce a Google Play-compliant Android App Bundle (`.aab`), install the matching Godot Export Templates, run `Project -> Install Android Build Template` (when using GDExtension plugins like AdMob, Play Billing, or Play Games Services), enable `Use Gradle Build` inside `Project -> Export -> Android`, and switch `Export Format` to `Export AAB` (`gradle_build/export_format=1`).",
          "Double-check `package/unique_name` in `export_presets.cfg` before uploading your first Closed Testing release: Godot defaults to `com.example.$genname`, which Play Console permanently rejects. Generate a dedicated RSA-2048/4096 upload keystore (`keytool -genkeypair -v -keystore upload.keystore -alias upload -keyalg RSA -keysize 2048 -validity 10000`), supply credentials via `GODOT_ANDROID_KEYSTORE_RELEASE_PATH`, `GODOT_ANDROID_KEYSTORE_RELEASE_USER`, and `GODOT_ANDROID_KEYSTORE_RELEASE_PASSWORD` in CI, and never commit keystore secrets to Git.",
          "For Godot C# (`.NET 8/9`) projects rather than pure GDScript, verify you are running Godot 4.3+ `.NET` builds where Android ARM64 AOT export templates are fully supported, and inspect any custom GDExtension `.so` binaries in Play Console's App Bundle Explorer to confirm 16 KB ELF page size alignment (`target_sdk=35` or `36`)."
        ],
        bullets: [
          "Enable both `arm64-v8a` and `armeabi-v7a` in `export_presets.cfg`; Play App Signing automatically serves tiny single-ABI split APKs to each tester.",
          "Check `xr_features/xr_mode` is set to `Regular` (`0`) unless shipping a dedicated OpenXR headset title, avoiding unintended manifest hardware filters that hide your game from phones.",
          "Strip checked unused Android permissions (`INTERNET` only if needed; avoid `RECORD_AUDIO` or `READ_EXTERNAL_STORAGE` checkboxes unless actively used)."
        ]
      },
      {
        heading: "Choosing Between Mobile (Vulkan) and Compatibility (GLES3) Renderers",
        paragraphs: [
          "One of the highest-leverage technical decisions for Godot 4 Android games entering a 12-tester, 14-day closed testing campaign is renderer selection (`rendering/renderer/rendering_method.mobile`). While the `mobile` renderer leverages Vulkan 1.0+ for PBR lighting and compute shaders, real-world Android tester fleets include mid-range and entry-level devices whose OEM Vulkan drivers contain conformance bugs, slow pipeline cache compilation, or high memory overhead. For 2D pixel-art, UI-driven strategy, puzzle, and stylized low-poly 3D titles, switching the mobile renderer to `gl_compatibility` (OpenGL ES 3.0) routinely slashes cold-start times, cuts RAM PSS by 40–80 MB, and eliminates driver-induced crashes across 99%+ of active Android devices.",
          "If your game requires Vulkan `mobile` features, enable shader baker / Ubershaders in Godot 4.4+ to prevent first-hit particle stutter and verify fallback settings (`rendering/rendering_device/fallback_to_opengl3`). Pairing human gameplay testers with GOOtester's separate physical-device ARM64 ADB QA ($12 Standard and $20 Premium tiers) captures objective `dumpsys meminfo` PSS memory and `dumpsys gfxinfo` frame-jank metrics on real smartphones without ever mixing automated ADB runs into your human tester count.",
          "Also test Android lifecycle audio and input focus transitions carefully: pause `AudioServer` buses and save local progress inside `_notification(NOTIFICATION_APPLICATION_FOCUS_OUT)` and `NOTIFICATION_APPLICATION_PAUSED` so incoming phone calls or lock-screen transitions never cause background audio leaks or state loss."
        ]
      },
      {
        heading: "Shipping Iterative Godot Releases Across Your 14-Day Closed Test",
        paragraphs: [
          "Godot's headless CLI (`godot --headless --export-release \"Android\" builds/game.aab`) runs cleanly in GitHub Actions in under two minutes, making mid-test iteration painless. After your initial Closed Testing release passes Google review and GOOtester confirms your `gootester-community@googlegroups.com` Google Group opt-in link, our local service clock starts (`$6` Basic for 12 testers/14d, `$12` Standard for 15 testers/16d, `$20` Premium for 25 testers/24d).",
          "Push `version/code=2` around Day 5 (fixing safe-area camera cutouts via `DisplayServer.get_display_safe_area()` or audio pause behavior on `NOTIFICATION_APPLICATION_PAUSED`) and `version/code=3` around Day 10. Because Google Play alone grants Production Access, pairing continuous 14-day human opt-in retention with clear GDScript/engine stability iterations maximizes readiness for review.",
          "Verify touch target scaling across 16:9, 20:9, and foldable aspect ratios using `stretch/mode = \"canvas_items\"` and `stretch/aspect = \"expand\"` in `project.godot` so HUD controls remain crisp and reachable for every closed tester."
        ]
      }
    ],
    faqs: [
      {
        question: "How do I keep Godot 4 UI buttons away from Android 15/16 punch-hole cameras and gesture bars?",
        answer:
          "Enable `display/window/ios/hide_home_indicator` equivalents and query `DisplayServer.get_display_safe_area()` in GDScript on `_ready()` and `size_changed` signals to pad your root `MarginContainer` dynamically on notched and edge-to-edge screens."
      },
      {
        question: "Why does Google Play Console say my Godot game supports 0 devices or very few phones?",
        answer:
          "Check `export_presets.cfg` and any custom Android plugin manifests for unintentional `<uses-feature android:name=\"android.hardware.vulkan.version\" android:required=\"true\" />` or OpenXR `<uses-feature>` tags that exclude standard Android phones."
      },
      {
        question: "Can I update `version/code` via GitHub Actions during GOOtester's 14-day campaign?",
        answer:
          "Yes! Patch `version/code` in `export_presets.cfg` (or pass CLI overrides), upload the new `.aab` to your Closed Testing track, and optionally notify `/api/v1/ci/release` with your `gt_live_example_token_12345` token."
      }
    ],
    relatedBlogSlugs: [
      "unity-godot-indie-mobile-games-google-play-closed-testing",
      "profiling-android-ram-pss-and-ui-frame-jank-on-real-devices",
      "install-aab-locally-bundletool-android-testing"
    ]
  },
  {
    slug: "dotnet-maui",
    stackName: ".NET MAUI & C# Android",
    badge: ".NET 9 MAUI & Mono AOT",
    title: ".NET MAUI & C# Android Closed Testing Playbook: AAB Signing, ILLink Trimming & 16 KB NDK",
    subtitle:
      "Compile signed .NET 9 MAUI and Blazor Hybrid Android App Bundles (.aab) with RunAOTCompilation, R8/ILLink trimming safety, 16 KB runtime alignment, and 14-day Play Console testing.",
    metaTitle: ".NET MAUI & C# Android Closed Testing Playbook — GOOtester",
    metaDescription:
      "Build .NET 9 MAUI Android App Bundles (.aab) for Google Play's 12-tester, 14-day closed testing with AOT trimming, R8 linking, 16 KB NDK, and API 35/36.",
    canonicalPath: "/frameworks/dotnet-maui",
    configFile: "MyApp.csproj & Platforms/Android/AndroidManifest.xml",
    packageIdField: "<ApplicationId> in .csproj",
    buildCommand: "dotnet publish -f net9.0-android -c Release -p:AndroidPackageFormat=aab -p:AndroidKeyStore=true",
    configSnippet: {
      language: "xml",
      filename: "MyApp.csproj",
      code: `<PropertyGroup Condition="$(TargetFramework.Contains('-android')) and '$(Configuration)' == 'Release'">
  <ApplicationId>com.example.mauiapp</ApplicationId>
  <ApplicationDisplayVersion>1.0.2</ApplicationDisplayVersion>
  <ApplicationVersion>3</ApplicationVersion>
  <SupportedOSPlatformVersion>24.0</SupportedOSPlatformVersion>
  <TargetPlatformVersion>35.0</TargetPlatformVersion>
  <AndroidPackageFormat>aab</AndroidPackageFormat>
  <RunAOTCompilation>true</RunAOTCompilation>
  <EnableLLVM>true</EnableLLVM>
  <PublishTrimmed>true</PublishTrimmed>
  <AndroidLinkTool>r8</AndroidLinkTool>
  <AndroidKeyStore>true</AndroidKeyStore>
</PropertyGroup>`
    },
    gotchas: [
      {
        title: "ILLink trimming stripping System.Text.Json or XAML bindings in Release",
        detail:
          "Debug MAUI builds disable IL trimming, whereas dotnet publish -c Release activates PublishTrimmed=true and removes unreferenced C# reflection properties automatically. Use C# source-generated JsonSerializerContext classes and compiled XAML bindings (x:DataType) to prevent silent Release crashes."
      },
      {
        title: "Targeting net8.0-android prior to 16 KB Mono runtime updates",
        detail:
          "Early .NET 8 Android workloads packaged libmonosgen-2.0.so and libxa-internal-api.so with 4 KB ELF page alignment, triggering immediate Play Console 16 KB compatibility alerts. Migrate to net9.0-android with updated workloads before submitting your bundle to closed testing."
      },
      {
        title: "Leaving ApplicationId set to com.companyname.* template default",
        detail:
          "Visual Studio and dotnet new maui project templates set <ApplicationId>com.companyname.appname</ApplicationId> inside your .csproj file by default. Google Play Console either blocks com.companyname namespaces outright or locks your listing into an unprofessional permanent package identifier."
      },
      {
        title: "Fast Deployment assembly loading breaking local Release verification",
        detail:
          "Visual Studio's EmbedAssembliesIntoApk=false debug optimization deploys loose DLL assemblies over ADB and hides real packaging errors. Always install and test your Release .aab locally via bundletool on a physical Android phone before inviting closed testers."
      }
    ],
    sections: [
      {
        heading: "Hardening `.csproj` Release Properties, ILLink Trimming & Startup AOT",
        paragraphs: [
          "Developers building cross-platform mobile apps in C# with .NET 9 MAUI (or .NET MAUI Blazor Hybrid) experience one of the sharpest Debug-versus-Release divergence curves in mobile engineering. In `Debug` configuration, Mono runs with JIT interpretation, `PublishTrimmed` is off, and R8 Java shrinking is bypassed. The moment you run `dotnet publish -f net9.0-android -c Release -p:AndroidPackageFormat=aab`, both the .NET Intermediate Language Linker (`ILLink`) and Android's `r8` shrinker prune types aggressively while Mono Ahead-of-Time (`RunAOTCompilation=true` with startup profiling) compiles hot C# assemblies into native `.so` modules.",
          "To prevent first-launch `MissingMethodException` or blank CollectionView templates on closed testers' phones, adopt three .NET 9 MAUI practices before cutting `ApplicationVersion` `1`: annotate every XAML page and `DataTemplate` with `x:DataType` compiled bindings instead of string reflection bindings, replace runtime `JsonSerializer.Deserialize<T>()` reflection with `[JsonSerializable(typeof(T))]` source-generated contexts, and inspect trimmer warnings (`IL2026`, `IL2087`) during `dotnet publish` instead of suppressing them.",
          "Pass signing secrets strictly through CLI or GitHub Actions environment parameters (`-p:AndroidSigningKeyStore=$KEYSTORE_PATH -p:AndroidSigningKeyAlias=upload -p:AndroidSigningKeyPass=$KEY_PASS -p:AndroidSigningStorePass=$STORE_PASS`) so keystore binaries and passwords never enter source control."
        ],
        bullets: [
          "Migrate from `net8.0-android` to `net9.0-android` (`TargetPlatformVersion` `35.0` or `36.0`) to inherit 16 KB ELF page alignment in `libmonodroid.so` and `libmonosgen-2.0.so`.",
          "Enable `<AndroidEnableProfiledAot>true</AndroidEnableProfiledAot>` to balance cold-start speed on mid-range ARM64 phones against `.aab` download size.",
          "Archive `mapping.txt` and native symbol outputs generated under `bin/Release/net9.0-android/publish/` for Play Console Android Vitals symbolication."
        ]
      },
      {
        heading: "Validating Cold-Start Latency, SQLite-net & Blazor Hybrid WebViews",
        paragraphs: [
          "Cold-start Time to Initial Display (TTID) and startup ANRs deserve special focus on .NET MAUI Android apps. Initializing heavy DI containers (`MauiProgram.CreateMauiApp()`), running synchronous `sqlite-net-pcl` or EF Core migrations on the UI thread inside `App.xaml.cs`, or loading large uncompressed splash SVGs can push cold boot past 4–5 seconds on budget Snapdragon and MediaTek hardware. Defer database migrations and API token refresh calls to asynchronous background initialization after the initial shell frame renders.",
          "For MAUI Blazor Hybrid apps (`BlazorWebView`), remember that Android renders Razor components inside the system Chromium WebView hosted at `https://0.0.0.0/` (or `appdir`). Verify Android 15/16 edge-to-edge safe-area padding across both native MAUI Shell bars and inner Blazor CSS layouts. GOOtester's Standard ($12, 15 human testers / 16 days) and Premium ($20, 25 human testers / 24 days) plans execute separate automated physical-device ARM64 ADB QA runs (`dumpsys meminfo` RAM PSS, `dumpsys gfxinfo` frame jank, cold-start crash/ANR telemetry) without ever counting automated ADB runs as human testers.",
          "Replace legacy `CollectionView` nested `StackLayout` templates with flat `Grid` definitions and recycling `ItemSizingStrategy=\"MeasureFirstItem\"` where uniform row heights apply, preventing layout thrashing and dropped frames on 60 Hz and 120 Hz Android screens."
        ]
      },
      {
        heading: "Coordinating 14-Day Closed Testing & Multi-Version `.aab` Updates",
        paragraphs: [
          "Personal Google Play Console accounts must maintain at least 12 opted-in human testers continuously for 14 consecutive days on a Closed Testing track. Once your initial `.aab` passes Play Console track review and you link `gootester-community@googlegroups.com` under Closed Testing -> Testers -> Google Groups (and publish any held changes in Publishing Overview), GOOtester verifies your opt-in URL and starts your local service clock.",
          "Increment `<ApplicationVersion>` (`1` -> `2` -> `3`) in `MyApp.csproj` to publish two targeted bugfix bundles during your 14-to-24-day campaign, syncing version metadata via GOOtester's `/api/v1/ci/release` webhook (`gt_live_example_token_12345`). While Google Play alone decides Production Access, demonstrating multi-release C# stability improvements alongside steady human tester retention provides verifiable engineering rigor.",
          "Wire `AppDomain.CurrentDomain.UnhandledException` and `TaskScheduler.UnobservedTaskException` crash breadcrumbing to Sentry or Firebase Crashlytics during closed testing so asynchronous `Task` faults on OEM Android variants surface immediately with full C# stack frames."
        ]
      }
    ],
    faqs: [
      {
        question: "How do I fix `This app does not support 16 KB memory page sizes` in a .NET MAUI app?",
        answer:
          "Upgrade your project target framework to `net9.0-android` using the latest `.NET 9` workload (`dotnet workload update`) and update native NuGet packages like `SkiaSharp` (v3.116+) and `SQLitePCLRaw` so all bundled `.so` binaries align to 16 KB."
      },
      {
        question: "Why does `WebAuthenticator.Default.AuthenticateAsync` fail to return to my MAUI app?",
        answer:
          "Ensure you added a `[Activity(NoHistory = true, LaunchMode = LaunchMode.SingleTop, Exported = true)]` subclass inheriting `WebAuthenticatorCallbackActivity` in `Platforms/Android/` matching your callback scheme or verified HTTPS App Link."
      },
      {
        question: "Does GOOtester charge monthly subscriptions for .NET MAUI testing?",
        answer:
          "Never. All GOOtester tiers are one-time USD payments per app: $6 Basic (12 testers / 14d), $12 Standard (15 testers / 16d + ADB QA), and $20 Premium (25 testers / 24d + ADB QA)."
      }
    ],
    relatedBlogSlugs: [
      "target-api-36-android-16-google-play-closed-testing",
      "google-play-app-signing-upload-key-reset-aab-errors",
      "android-vitals-crash-rate-anr-thresholds-production-access"
    ]
  },
  {
    slug: "tauri-pwa-twa",
    stackName: "Tauri 2 Mobile & PWA Bubblewrap (TWA)",
    badge: "Tauri v2 Rust JNI & TWA Bubblewrap",
    title: "Tauri 2 Mobile & PWA Bubblewrap (TWA) Closed Testing Playbook: Digital Asset Links & NDK r28",
    subtitle:
      "Ship Tauri 2 Rust-powered Android App Bundles or Bubblewrap Trusted Web Activities (TWA) through Google Play's 12-tester, 14-day closed testing without URL bar leaks or 16 KB NDK failures.",
    metaTitle: "Tauri 2 & PWA Bubblewrap Closed Testing Playbook — GOOtester",
    metaDescription:
      "Deploy Tauri 2 Android Rust bundles and Bubblewrap Trusted Web Activities (TWA) to Google Play 14-day closed testing with assetlinks.json SHA-256 setup.",
    canonicalPath: "/frameworks/tauri-pwa-twa",
    configFile: "src-tauri/tauri.conf.json (Tauri 2) or twa-manifest.json (Bubblewrap)",
    packageIdField: "identifier in tauri.conf.json or packageId in twa-manifest.json",
    buildCommand: "npx @tauri-apps/cli android build --aab --target aarch64",
    configSnippet: {
      language: "json",
      filename: "public/.well-known/assetlinks.json",
      code: `[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "com.example.twaapp",
      "sha256_cert_fingerprints": [
        "AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99",
        "11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00"
      ]
    }
  }
]`
    },
    gotchas: [
      {
        title: "TWA showing Chrome's top URL address bar to closed testers",
        detail:
          "Trusted Web Activities hide the browser URL bar only when /.well-known/assetlinks.json lists Google Play App Signing's SHA-256 fingerprint. Listing only your local upload key causes closed testers to see a browser bar, triggering Minimum Functionality rejections."
      },
      {
        title: "Tauri 2 Rust cargo NDK builds missing 16 KB link-arg alignment",
        detail:
          "Tauri 2 compiles Rust backend crates into a native lib<app>_lib.so JNI shared library. When building with NDK r27 or older without -C link-arg=-Wl,-z,max-page-size=16384 (or upgrading directly to NDK r28+), Google Play Console flags 16 KB memory page incompatibility."
      },
      {
        title: "Service Worker offline fallback missing in Bubblewrap PWA builds",
        detail:
          "If a closed tester opens your Bubblewrap TWA without network connectivity and your PWA lacks a registered offline Service Worker cache, Chrome renders a raw ERR_INTERNET_DISCONNECTED browser error page that fails Google Play quality checks."
      },
      {
        title: "Building single-target Tauri AABs without matching versionCode increments",
        detail:
          "Tauri 2 computes Android versionCode automatically from tauri.conf.json version strings unless bundle.android.versionCode is explicitly configured. Set explicit monotonic integer versionCode values inside tauri.conf.json before running tauri android build --aab so mid-test updates never collide."
      }
    ],
    sections: [
      {
        heading: "Choosing & Configuring Tauri 2 Android vs. Bubblewrap Trusted Web Activities",
        paragraphs: [
          "Web and systems engineers targeting Google Play without React Native or Flutter typically choose between two lightweight architectures: **Tauri 2 Mobile** (which bundles static frontend assets locally alongside a compiled Rust `wry`/`tao` JNI library inside `src-tauri/gen/android`) and **PWA Bubblewrap / PWABuilder Trusted Web Activities (TWA)** (which launches your live HTTPS Progressive Web App full-screen inside the user's Chrome engine via `androidbrowserhelper`). Both compile genuine `.aab` packages subject to Google Play's 12-tester, 14-consecutive-day Closed Testing policy on personal developer accounts.",
          "For **Bubblewrap TWA** apps (`@bubblewrap/cli` -> `bubblewrap build`), the #1 failure mode during closed testing is Digital Asset Links verification. Because Google Play App Signing strips your local upload signature and re-signs split APKs with Google's production key, you must copy the **App signing key certificate SHA-256** from `Play Console -> Test and release -> Setup -> App signing` into `https://<your-domain>/.well-known/assetlinks.json` served with `Content-Type: application/json` and HTTP 200 (zero redirects). Without that exact SHA-256 entry, every closed tester sees a visible Chrome URL bar across the top of your app, almost guaranteeing a Play Console 'WebView/Website wrapper' rejection.",
          "For **Tauri 2 Mobile** apps (`tauri android init` / `tauri android build --aab`), frontend HTML/JS/CSS lives offline inside the signed bundle while Rust commands execute over JNI. Upgrade `ANDROID_NDK_HOME` to **NDK r28+** (or pass `RUSTFLAGS=\"-C link-arg=-Wl,-z,max-page-size=16384\"` in `.cargo/config.toml`) so your compiled `libapp_lib.so` satisfies Android 15/16 16 KB memory page alignment on first upload."
        ],
        bullets: [
          "Test Digital Asset Links verification on a real device via `adb shell pm get-app-links com.example.twaapp` and confirm domain state equals `verified`.",
          "In Tauri 2 `tauri.conf.json`, set `bundle.android.minSdkVersion: 24` and explicit monotonic `bundle.android.versionCode` integers.",
          "For TWA apps that sell digital subscriptions, integrate the Digital Goods API (`window.getDigitalGoodsService(\"https://play.google.com/billing\")`) wired to Google Play Billing."
        ]
      },
      {
        heading: "Offline Resilience, Rust Panic Safety & Physical-Device ADB Telemetry",
        paragraphs: [
          "Whether shipping Tauri 2 or a TWA, Google Play reviewers test cold-start behavior under degraded or offline network conditions. In a TWA, ensure `bubblewrap` generates a native offline fallback screen or verify your Workbox Service Worker pre-caches the app shell so offline launches display an intentional mobile UI. In Tauri 2, guard every `#[tauri::command]` Rust handler against `.unwrap()` panics across FFI boundaries; an uncaught Rust panic crossing JNI aborts the entire Android process (`SIGABRT`) and increments your Android Vitals user-perceived crash rate.",
          "During GOOtester Standard ($12, 15 human testers / 16 days) and Premium ($20, 25 human testers / 24 days) campaigns, separate automated physical-device ARM64 ADB QA runs inspect cold boot, App Link verification state, `dumpsys meminfo` RAM PSS, and `dumpsys gfxinfo` frame rendering while keeping automated ADB telemetry strictly isolated from your 12, 15, or 25 consented human testers.",
          "Audit Tauri 2 capability permissions inside `src-tauri/capabilities/mobile.json` so Android plugin bridges (`tauri-plugin-fs`, `tauri-plugin-notification`, `tauri-plugin-biometric`) expose only the minimal command surface needed on mobile."
        ]
      },
      {
        heading: "Maintaining Versioned `.aab` Releases Even When Updating Backend/PWA Assets",
        paragraphs: [
          "Developers running TWA apps often assume they never need to upload a second `.aab` during their 14-day closed test because deploying to Cloudflare Pages or Vercel updates the live PWA instantaneously. Just like Expo OTA updates, relying exclusively on silent server deploys leaves your Play Console Closed Testing track showing only a single stagnant `versionCode 1` release across all 14 days. Cut at least one or two updated `.aab` releases (`appVersionCode` `2` and `3` in `twa-manifest.json` or `tauri.conf.json`) refining splash screens, adaptive icons, shortcut intents, or Rust/native plugins.",
          "GOOtester's service clock begins only after your Closed Testing track is live and `gootester-community@googlegroups.com` Google Group setup is verified, and Google Play alone makes all Production Access decisions.",
          "Pair each Tauri or Bubblewrap `.aab` bump with detailed Play Console release notes and GOOtester `/api/v1/ci/release` metadata syncs so your Production Access submission documents clear native packaging refinements alongside web UX polish."
        ]
      }
    ],
    faqs: [
      {
        question: "Why does `pm get-app-links` show `1024` or `legacy_failure` on my Bubblewrap TWA?",
        answer:
          "Either `/.well-known/assetlinks.json` is returning a 301/302 redirect (for example `example.com` redirecting to `www.example.com`), missing `Content-Type: application/json`, or missing the SHA-256 fingerprint from Play Console's App Signing page."
      },
      {
        question: "Should I pass `--target aarch64` or build all ABIs in `tauri android build --aab`?",
        answer:
          "Omit `--target` (or pass `--target aarch64 --target armv7`) for production Closed Testing releases so Play App Signing serves both 64-bit ARMv8 and older 32-bit ARMv7 phones cleanly from a single `.aab`."
      },
      {
        question: "Does Google Play allow PWA / TWA apps onto Production if they pass 12-tester closed testing?",
        answer:
          "Yes — Trusted Web Activities are an officially supported Google Chrome/Android standard, provided Digital Asset Links hide the browser bar, offline states work cleanly, and Play policies (Data Safety, Play Billing for digital goods, Account Deletion) are satisfied."
      }
    ],
    relatedBlogSlugs: [
      "twa-bubblewrap-pwa-google-play-closed-testing",
      "testing-android-app-links-assetlinks-json-closed-testing",
      "fix-google-play-closed-testing-item-not-found-404-error"
    ]
  },
  ...WAVE7_FRAMEWORKS,
  ...WAVE8_FRAMEWORKS,
  ...WAVE9_FRAMEWORKS
]);

export const PLAY_CONSOLE_ERRORS = deepFreeze([
  ...WAVE9_PLAY_ERRORS,
  ...WAVE8_PLAY_ERRORS,
  ...WAVE7_PLAY_ERRORS,
  ...WAVE6_PLAY_ERRORS,
  {
    slug: "item-not-found-testing-url",
    errorBannerText: "We're sorry, the requested URL was not found on this server. / Item not found",
    severity: "Blocker",
    surface: "Play Store Opt-In Web/App",
    title: "Fix Google Play Closed Testing 'Item Not Found' & Opt-In URL HTTP 404 Errors",
    subtitle:
      "Diagnose why https://play.google.com/apps/testing/<package> returns HTTP 404 or why Play Store shows 'Item not found' after clicking Download it on Google Play.",
    metaTitle: "Fix Google Play Closed Testing 'Item Not Found' 404 Error — GOOtester",
    metaDescription:
      "Fix Google Play Closed Testing 'Item not found' and opt-in URL HTTP 404 errors: Publishing Overview approvals, Google Groups sync, and country settings.",
    canonicalPath: "/errors/item-not-found-testing-url",
    rootCauses: [
      {
        title: "Unapproved or unsent changes sitting inside Publishing Overview",
        detail:
          "Saving your Google Group email or rolling out a Closed Testing release does not always publish immediately. If Managed Publishing is active or changes sit in 'Changes ready to send for review' inside Publishing Overview, external testers hit HTTP 404."
      },
      {
        title: "Opening the Closed Testing opt-in URL in an incognito or non-enrolled session",
        detail:
          "By security design, Google Play returns HTTP 404 ('requested URL was not found on this server') to unauthenticated browsers and accounts outside your allowed Google Group to prevent unreleased package ID enumeration."
      },
      {
        title: "Closed Testing track Countries/Regions left empty or missing tester locales",
        detail:
          "Closed Testing tracks do not automatically inherit country selections added later to Production. If a tester opts in successfully on the web but their Play Store billing country is excluded on the Closed Track, Play Store displays 'Item not found'."
      },
      {
        title: "Initial Closed Testing track review still 'In review' or 'Draft'",
        detail:
          "First-time Closed Testing releases on new personal developer accounts undergo full Google policy review (1–7 days). Until track status reads 'Available to selected testers', the opt-in URL remains inactive."
      }
    ],
    fixSteps: [
      {
        title: "Inspect Publishing Overview for held or unsubmitted review batches",
        detail:
          "Open Google Play Console -> Publishing overview. Click 'Send changes for review' if a blue button appears, and if Managed Publishing is enabled with approved changes queued, click 'Publish changes' immediately."
      },
      {
        title: "Enable All Countries/Regions explicitly on your Closed Testing track",
        detail:
          "Navigate to Test and release -> Testing -> Closed testing -> Manage track -> Countries / regions, add all 170+ available countries (not just your home country), save, and push that update through Publishing Overview."
      },
      {
        title: "Verify Google Groups radio selection and exact gootester-community@googlegroups.com address",
        detail:
          "Inside your active Closed Testing track -> Testers tab, confirm the 'Google Groups' radio button is selected (not Email lists), enter gootester-community@googlegroups.com with zero trailing typos, and click Save changes."
      },
      {
        title: "Confirm release status says 'Available to selected testers'",
        detail:
          "Check the Releases tab of your Closed Testing track. Verify your signed .aab release is rolled out to 100% of the track and displays green 'Available to selected testers' rather than 'In review' or 'Draft'."
      },
      {
        title: "Test opt-in from an enrolled Google account with matching Play Store profile",
        detail:
          "Open the Web opt-in URL in a normal browser signed into an account belonging to your Google Group, click 'Become a tester', and open the Play Store link on an Android phone whose active Play Store account matches that exact email."
      }
    ],
    diagnosticSnippet: {
      language: "bash",
      filename: "verify-optin-and-device-account.sh",
      code: `# 1. Expected behavior: unauthenticated curl ALWAYS returns HTTP 404 for Closed Testing!
curl -s -o /dev/null -w "Unauthenticated HTTP status: %{http_code}\n" \\
  "https://play.google.com/apps/testing/com.example.yourapp"

# 2. On tester phone: clear Play Store cache if 'Item not found' persists after opting in
adb shell pm clear com.android.vending
adb shell am start -a android.intent.action.VIEW \\
  -d "market://details?id=com.example.yourapp"`
    },
    sections: [
      {
        heading: "Why Google Play Intentionally Serves HTTP 404 on Private Testing Links",
        paragraphs: [
          "Few moments alarm a first-time Android publisher faster than copying the freshly generated Web opt-in URL (`https://play.google.com/apps/testing/com.example.app`) from Google Play Console, pasting it into an incognito Chrome window to double-check it, and seeing a stark white Google error page: `We're sorry, the requested URL was not found on this server.` That HTTP 404 response is not necessarily a broken link — Google's Play frontend deliberately masks restricted Internal and Closed Testing URLs behind HTTP 404 whenever the requesting browser lacks a valid Google session cookie belonging to an authorized tester list or Google Group. Returning HTTP 403 Forbidden would allow competitors to brute-force unreleased package names across Google's catalog.",
          "Because unauthenticated HTTP probes always receive 404 on unpublished apps, GOOtester's backend verification system marks public HTTP 404 checks strictly as `not_listed_or_unverified` until authenticated track setup with `gootester-community@googlegroups.com` is confirmed. However, when a signed-in tester who *is* inside your Google Group still sees HTTP 404 on the web opt-in screen — or opts in on the web only to hit `Item not found` inside the Android Google Play Store app — one of four Play Console propagation gates is still closed.",
          "You can also validate your opt-in URL structure offline using GOOtester's `/tools/play-testing-link-validator` before distributing links, ensuring you copied the canonical `https://play.google.com/apps/testing/<package>` format rather than an internal Play Console admin dashboard URL (`play.google.com/console/u/0/developers/...`) that external testers can never open."
        ]
      },
      {
        heading: "Untangling Web Opt-In 404 vs. Play Store App 'Item Not Found'",
        paragraphs: [
          "Separate the failure into two distinct stages to isolate the root cause in under three minutes. **Stage A (Web Opt-In HTTP 404)** means Google's backend has not yet published your track + tester list combination. In over 70% of support cases, the developer added `gootester-community@googlegroups.com` under Closed Testing -> Testers and clicked `Save`, but never navigated to `Publishing overview` in the left sidebar to click `Send changes for review` (or left `Managed publishing` holding the approved change in a staging queue). Until both your first `.aab` release and your Google Group modification complete Google Play review, the web opt-in endpoint stays dark.",
          "**Stage B (Web Opt-In Works, Play Store App Says 'Item Not Found')** almost always points to Country/Region availability or multi-account Play Store switching on the Android handset. Closed Testing tracks maintain their own `Countries / regions` matrix independent of Internal Testing. If you enabled only one country while recruiting global closed testers, testers outside that billing country can click `Become a tester` on the web yet hit `Item not found` when `com.android.vending` resolves regional store availability. Enabling all countries/regions on the Closed Testing track eliminates geo-blocked opt-in failures permanently.",
          "Additionally, inspect your merged `AndroidManifest.xml` for overly restrictive `<uses-feature>` declarations (such as `android.hardware.telephony`, `android.hardware.nfc`, or high `minSdkVersion` values) that could mark specific tester handsets incompatible inside Google Play's Device Catalog."
        ]
      },
      {
        heading: "Protecting Your Paid Testing Window with Verified Setup Gating",
        paragraphs: [
          "On personal Google Play developer accounts, Google's 14-consecutive-day counter cannot tick upward until real testers opt in and resolve your listing cleanly. Starting a paid testing timer while your Closed Testing track is still stuck in Google's 4-day initial review or missing Publishing Overview approval would waste half your campaign before Tester #1 could even install the `.aab`.",
          "That operational reality is why GOOtester enforces a strict setup verification gate across Basic ($6, 12 testers / 14d), Standard ($12, 15 testers / 16d), and Premium ($20, 25 testers / 24d): your GOOtester service clock starts **only** after your Closed Testing track is live and `gootester-community@googlegroups.com` Google Group access is verified functional.",
          "Once verified, keep Managed Publishing turned **Off** for the remainder of your 14-day closed test so mid-window bugfix `.aab` updates (`versionCode 2` and `versionCode 3`) roll out automatically to all opted-in testers the moment Google Play approves each build."
        ]
      }
    ],
    faqs: [
      {
        question: "How long after Google Play approves my Closed Testing track does 'Item not found' clear?",
        answer:
          "Once Publishing Overview shows zero held changes and your release status reads 'Available to selected testers', Play Store edge caches typically propagate globally within 15 to 60 minutes (clearing Play Store app cache via Settings -> Apps -> Google Play Store speeds up local pickup)."
      },
      {
        question: "Why did my Internal Testing link work instantly while Closed Testing returned 404 for three days?",
        answer:
          "Internal Testing skips Google Play's full policy review for up to 100 internal testers, but Internal Testing NEVER counts toward Google's 12-tester, 14-day Production Access requirement. Closed Testing requires initial Google policy approval before going live."
      },
      {
        question: "Can paid apps cause 'Item not found' or purchase blocks for closed testers?",
        answer:
          "Paid Closed Testing listings require either running a 100%-discount Play Console sale or switching to a free download model during closed testing, as Google Groups license testing covers in-app billing rather than paid upfront store downloads for external groups."
      }
    ],
    relatedBlogSlugs: [
      "fix-google-play-closed-testing-item-not-found-404-error",
      "google-play-publishing-overview-managed-publishing-traps",
      "google-groups-vs-email-lists-play-console-closed-testing"
    ]
  },
  {
    slug: "app-not-available-for-this-account",
    errorBannerText: "App not available — Your account isn't currently eligible for this app's testing program",
    severity: "Blocker",
    surface: "Play Store Opt-In Web/App",
    title: "Fix 'App Not Available — Your Account Isn't Currently Eligible for This App's Testing Program'",
    subtitle:
      "Resolve Google Play opt-in eligibility mismatches caused by wrong Closed Testing track links, Email Lists vs. Google Groups confusion, or multi-account browser sessions.",
    metaTitle: "Fix 'Your Account Isn't Eligible for Testing Program' — GOOtester",
    metaDescription:
      "Resolve 'App not available — Your account isn't currently eligible for this app's testing program' by fixing Google Groups, active accounts, and tracks.",
    canonicalPath: "/errors/app-not-available-for-this-account",
    rootCauses: [
      {
        title: "Adding gootester-community@googlegroups.com to Email Lists instead of Google Groups",
        detail:
          "Play Console's Testers tab has two mutually exclusive radio options: 'Email lists' (individual Google accounts via CSV) and 'Google Groups'. Typing a Google Group address inside a CSV Email List only authorizes the group owner address, blocking every group member."
      },
      {
        title: "Multiple Closed Testing tracks active with Google Group attached to the wrong track",
        detail:
          "Play Console creates a default 'Closed testing - Alpha' track and allows custom tracks (e.g., 'Beta'). Attaching gootester-community@googlegroups.com to an empty Draft track while your approved .aab lives on Alpha leaves members ineligible."
      },
      {
        title: "Browser signed into multiple Google accounts (/u/0 vs /u/1 mismatch)",
        detail:
          "When a tester has both a personal account and a Google Workspace account signed into Chrome, play.google.com/apps/testing/<pkg> always evaluates the default session slot, displaying 'Your account isn't currently eligible' if the wrong avatar is active."
      },
      {
        title: "Paused Closed Testing track or unsubmitted tester-group edit",
        detail:
          "If a Closed Testing track is paused, or if adding the Google Group is still awaiting Publishing Overview submission, Play's opt-in server recognizes the app exists (avoiding 404) but denies account eligibility."
      }
    ],
    fixSteps: [
      {
        title: "Switch the Testers tab explicitly to 'Google Groups'",
        detail:
          "Go to Play Console -> Test and release -> Testing -> Closed testing -> Manage track (on the active track holding your .aab) -> Testers. Select the 'Google Groups' radio button, enter gootester-community@googlegroups.com, and click Save."
      },
      {
        title: "Consolidate onto a single active Closed Testing track",
        detail:
          "Verify you do not have parallel 'Alpha' and custom Closed Testing tracks splitting your release and tester configuration. Pause unused custom tracks and copy the Web opt-in URL from the exact active track."
      },
      {
        title: "Flush pending tester changes in Publishing Overview",
        detail:
          "Open Publishing overview in the left navigation. If your Google Group addition is listed under 'Changes ready to send for review' or held by Managed Publishing, submit and publish it immediately."
      },
      {
        title: "Verify the Google Group itself allows external member lookup/visibility",
        detail:
          "If using your own custom Google Group alongside gootester-community@googlegroups.com, confirm at groups.google.com that 'Who can join/view' permissions are not locked solely to an internal Google Workspace domain."
      },
      {
        title: "Switch the active Google account avatar on the opt-in page",
        detail:
          "On the 'App not available' screen, inspect the top-right Google account switcher or open an isolated Chrome profile signed strictly into the single enrolled tester email address before clicking 'Become a tester'."
      }
    ],
    diagnosticSnippet: {
      language: "text",
      filename: "play-console-closed-track-audit.txt",
      code: `Play Console -> Test and release -> Testing -> Closed testing
  └── Active Track: "Closed testing - Alpha" (Status: Active, NOT Paused)
        ├── Releases tab: versionCode >= 1 ("Available to selected testers")
        ├── Countries / regions tab: 170+ countries enabled
        └── Testers tab:
              ( ) Email lists   <-- DO NOT put Google Group addresses here!
              (*) Google Groups <-- MUST select this radio button:
                    + gootester-community@googlegroups.com
              └── Copy link -> "Join on the web":
                    https://play.google.com/apps/testing/com.example.yourapp`
    },
    sections: [
      {
        heading: "How This Error Differs from 'Item Not Found' (HTTP 404)",
        paragraphs: [
          "Seeing `App not available — Your account isn't currently eligible for this app's testing program` is actually encouraging diagnostic news compared to a raw HTTP 404: it proves your `applicationId` exists in Google Play's testing router and at least one testing track is active, **but** the specific Google identity currently authenticated in the browser failed Google Play's Access Control List (ACL) check for that track.",
          "In 80% of developer setups we inspect, the culprit is a subtle UI trap inside Google Play Console's `Testers` tab. Google presents two radio buttons — `Email lists` and `Google Groups` — that look nearly identical when typing an email address. If you create a CSV email list named `GOOtester` and type `gootester-community@googlegroups.com` inside `Email lists`, Google Play treats `gootester-community@googlegroups.com` as a single literal Gmail inbox rather than expanding its underlying Google Group membership roster. Every real human tester inside the group is subsequently rejected with `Your account isn't currently eligible` until you flip the radio button to `Google Groups` and save.",
          "Also double-check for invisible leading or trailing whitespace or domain typos when pasting `gootester-community@googlegroups.com` into the Google Groups input box, and ensure you pressed Enter/Add so the group pill renders inside the saved list below the text input before clicking Save changes."
        ]
      },
      {
        heading: "Multi-Track Collisions & Multi-Account Chrome / Play Store Sessions",
        paragraphs: [
          "A second frequent cause involves accidental track proliferation. Many solo developers initially upload `versionCode 1` to the built-in `Closed testing - Alpha` track, hit a policy warning, and later click `Create track` to spin up a second track named `Closed Beta` or `12 Testers Track`. Although both tracks share the same Web opt-in URL (`https://play.google.com/apps/testing/<package>`), if `Alpha` holds the live `.aab` without `gootester-community@googlegroups.com` while `12 Testers Track` has `gootester-community@googlegroups.com` with an unapproved draft release, testers hit an eligibility wall. Keep one canonical Closed Testing track (`Alpha`) carrying both your approved `.aab` and your `gootester-community@googlegroups.com` Google Group.",
          "On the tester side, Chrome's multi-login session index (`/u/0/`, `/u/1/`) and Android's Play Store account picker must also align. A user signed into `developer@example.com` as their primary browser account while enrolled via a secondary testing account will see the ineligibility banner until switching the active Google session on the opt-in screen and selecting that same Google account inside the Play Store app's top-right avatar menu.",
          "Corporate or university Google Workspace accounts (`@company` or `@edu` managed profiles) can also block external Google Group membership resolution or unreleased app installations via MDM policies; consumer Google accounts resolve Closed Testing opt-ins without MDM friction."
        ]
      },
      {
        heading: "Zero-Credential Google Group Architecture for Safe 14-Day Testing",
        paragraphs: [
          "Using Google Groups (`gootester-community@googlegroups.com`) instead of handing over CSV lists of personal emails or granting third-party admin access to your Google Play Console is a cornerstone of GOOtester's zero-credential security model. You retain 100% ownership of your Play Console account, upload keystores, and track settings at all times, and you can detach the Google Group in two clicks once Google Play approves your Production Access application.",
          "Remember that GOOtester's service clock ($6 Basic for 12 testers/14d, $12 Standard for 15 testers/16d, $20 Premium for 25 testers/24d) starts only after your Google Group configuration passes eligibility verification so zero days are wasted on ACL mismatches.",
          "Never switch between `Google Groups` and `Email lists` mid-way through an active 14-day closed testing window! Toggling the radio button away from `Google Groups` instantly de-authorizes every group-enrolled tester at once, severing your consecutive 12-tester quorum inside Play Console."
        ]
      }
    ],
    faqs: [
      {
        question: "Can I keep both my personal friends Email List and `gootester-community@googlegroups.com` active at once?",
        answer:
          "Play Console requires choosing either 'Email lists' OR 'Google Groups' per Closed Testing track. If you want friends to join alongside GOOtester, create your own Google Group for friends and add both Google Group addresses under the 'Google Groups' option."
      },
      {
        question: "Why does Play Console show a warning icon next to my Google Group address?",
        answer:
          "Play Console cannot preview external Google Group member rosters you do not own, so it displays a standard informational reminder to verify the address spelling. Double-check `gootester-community@googlegroups.com` character-for-character and click Save."
      },
      {
        question: "Does fixing the Google Group radio button require waiting another 7 days for review?",
        answer:
          "Usually not — if your `.aab` binary and store listing are already approved, updating the tester group assignment in Publishing Overview typically propagates within minutes to a few hours."
      }
    ],
    relatedBlogSlugs: [
      "google-groups-vs-email-lists-play-console-closed-testing",
      "google-play-closed-testing-country-availability-region-locks",
      "fix-google-play-closed-testing-item-not-found-404-error"
    ]
  },
  {
    slug: "production-access-more-testing-required",
    errorBannerText: "Apply for production access: More testing required",
    severity: "Policy Rejection",
    surface: "Play Console Publishing",
    title: "Fix 'Apply for Production Access: More Testing Required' Rejection in Play Console",
    subtitle:
      "Execute a forensic 14-day Cycle 2 recovery plan after Google Play denies your first Production Access application without deleting your package ID or falling for risky shortcuts.",
    metaTitle: "Fix 'More Testing Required' Production Access Rejection — GOOtester",
    metaDescription:
      "Recover from Google Play's 'Apply for production access: More testing required' rejection with a 14-day Cycle 2 plan, AAB updates, and evidence answers.",
    canonicalPath: "/errors/production-access-more-testing-required",
    rootCauses: [
      {
        title: "Zero mid-window .aab updates shipped across the entire 14-day period",
        detail:
          "Leaving versionCode 1 untouched from Day 1 to Day 14 signals to Google Play reviewers that no defects were discovered or fixed—undermining the core purpose of pre-production closed testing."
      },
      {
        title: "Shallow, install-and-abandon tester telemetry or Day-9 P2P dropouts",
        detail:
          "Reciprocal 'test-for-test' exchange apps and uncompensated volunteers frequently install an app for 10 seconds or uninstall mid-window, producing near-zero session engagement and quorum dips visible in Play Console."
      },
      {
        title: "Generic, AI-boilerplate answers on the 3 Production Access questions",
        detail:
          "Submitting vague one-sentence answers ('Friends tested the app and found no bugs, it is ready for production') instead of citing specific versionCode changelogs, device classes, and resolved UX issues triggers routine denials."
      },
      {
        title: "Unresolved Android Vitals crashes, ANRs, or Pre-Launch Report errors",
        detail:
          "Applying for Production Access while Android Vitals shows crash rates above 1.09%, ANRs above 0.47%, or Firebase Robo crawler crashes on basic onboarding screens prompts reviewers to require another 14-day cycle."
      }
    ],
    fixSteps: [
      {
        title: "Keep your existing applicationId and Closed Testing track intact",
        detail:
          "Do NOT create a brand-new app listing with a renamed package ID to dodge the rejection. Google Play resets the clock cleanly on your existing Closed Testing track while preserving your prior release lineage."
      },
      {
        title: "Expand your Cycle 2 human cohort with dropout buffer (15 to 25 testers)",
        detail:
          "Avoid running Cycle 2 right on the fragile 12-tester razor's edge. Recruit 15 to 25 real consented human testers across 16 to 24 days so natural participant variance never dips close to the 12-tester floor."
      },
      {
        title: "Audit Pre-Launch Reports and physical-device ARM64 stability first",
        detail:
          "Resolve every crash, ANR, edge-to-edge inset overlap, and broken login gate before Day 1 of Cycle 2 using bundletool and physical-device ADB profiling (RAM PSS, gfxinfo frame jank)."
      },
      {
        title: "Ship 2 to 3 versioned .aab updates (v1.1.0 -> v1.1.1 -> v1.1.2) during Cycle 2",
        detail:
          "Publish incremental Closed Testing releases around Day 5 and Day 10 with detailed release notes addressing concrete usability, layout, and edge-case feedback gathered from active testers."
      },
      {
        title: "Write evidence-backed responses to Google's 3 Production Access prompts",
        detail:
          "Reference exact versionCodes, specific UI/functional bugs caught by testers, measurable stability metrics, and why your target audience readiness criteria are met—avoiding generic filler prose."
      }
    ],
    diagnosticSnippet: {
      language: "markdown",
      filename: "production-access-changelog-evidence-template.md",
      code: `### Production Access Question 2 — Changes Made Based on Tester Feedback
- **Release v1.0.2 (versionCode 4, Day 5):** Fixed Android 15 edge-to-edge bottom navigation overlap on 6.1" gesture-nav screens and added offline retry banners when API requests time out.
- **Release v1.0.3 (versionCode 5, Day 11):** Reduced cold-start latency by deferring SQLite index warmups off the UI thread and fixed dark-mode contrast on onboarding forms reported by closed testers.
- **Stability Verification:** 0 unhandled crashes / 0 ANRs across active Closed Testing sessions in Android Vitals.`
    },
    sections: [
      {
        heading: "Decoding What 'More Testing Required' Actually Means Inside Google Play",
        paragraphs: [
          "Receiving `Apply for production access: More testing required` after waiting two full weeks is the single most demoralizing setback for independent Android developers — especially because Google's notification email intentionally omits a granular pass/fail rubric to prevent bad actors from gaming anti-abuse signals. When Google Play rejects a Production Access request, it enforces a mandatory second closed testing cycle (typically requiring another 14 consecutive days of testing before the `Apply for production` button unlocks again).",
          "Understanding why reviewers issue this decision prevents repeating the exact same mistake in Cycle 2. Google Play's human and automated review pipeline cross-references four signals simultaneously: (1) continuous opt-in quorum stability (>=12 real opted-in accounts across 14 uninterrupted days), (2) genuine device diversity and installation/update telemetry rather than emulated device farms, (3) engineering iteration visible in your Closed Testing release log (`versionCode` updates and release notes), and (4) substantive, specific technical answers across the three Production Access readiness prompts (recruitment/feedback methodology, changes shipped based on feedback, and production readiness justification).",
          "Reviewers also inspect your app listing holistically during Production Access evaluation: broken demo login credentials in `App access`, placeholder Lorem Ipsum screenshots, or unresolved Pre-Launch Report accessibility crashes frequently tip borderline applications into `More testing required`."
        ]
      },
      {
        heading: "Why Deleting Your App and Creating a New Package ID Backfires",
        paragraphs: [
          "A dangerous myth circulates on developer forums suggesting that if your app hits `More testing required`, you should abandon `com.studio.app` and upload a renamed `com.studio.app2` to start fresh. Not only does creating a duplicate app waste another 2–7 days in initial track review and break all existing Firebase Auth SHA-1 bindings, OAuth clients, RevenueCat entitlements, and Digital Asset Links — repeated delete-and-reupload patterns of identical binaries on the same personal developer account look suspicious to Play Console abuse heuristics.",
          "Staying on your original `applicationId` works in your favor during Cycle 2: your Cycle 1 and Cycle 2 `versionCode` history accumulates into a cohesive multi-week engineering arc (`versionCode 1` through `versionCode 6`), proving to the Cycle 2 reviewer that you treated their feedback seriously and systematically matured the build.",
          "Before starting Cycle 2, add a lightweight in-app 'Send Feedback / Report Bug' sheet inside your Settings menu or onboarding header so closed testers can submit structured UX suggestions directly to you rather than leaving public Play Store complaints."
        ]
      },
      {
        heading: "Executing a High-Margin Cycle 2 Recovery Without False Guarantees",
        paragraphs: [
          "For developers recovering from a first rejection, GOOtester recommends stepping up from zero-margin 12-tester setups to higher-headcount, buffered tiers: **Standard ($12 one-time)** provides 15 consented human testers across 16 days (14 days + 2 buffer days) plus separate physical-device ARM64 ADB QA, while **Premium ($20 one-time)** provides 25 consented human testers across 24 days (21 days + 3 buffer days) plus separate ADB QA and multi-release feedback lineage.",
          "In strict adherence to GOOtester's truthfulness standards, no legitimate platform can 'guarantee' Production Access because **Google Play alone** evaluates apps and makes Production Access decisions, and automated ADB QA runs never count as human testers. What a structured Cycle 2 campaign delivers is real human opt-in margin, objective ARM64 stability diagnostics before you push `versionCode` updates, and clean empirical documentation for your re-application.",
          "Integrate the Google Play In-App Updates API (`AppUpdateType.FLEXIBLE` or `IMMEDIATE`) inside your first Cycle 2 build so every opted-in tester upgrades rapidly to your Day-5 and Day-10 `.aab` releases, creating unmistakable update-adoption telemetry inside Play Console Statistics."
        ]
      }
    ],
    faqs: [
      {
        question: "Do I lose my existing closed testers when Google Play demands 14 more days of testing?",
        answer:
          "Existing testers who stay opted into your Closed Testing track remain enrolled automatically. However, if you previously used casual volunteers or reciprocal P2P testers who already uninstalled, attach `gootester-community@googlegroups.com` to establish a fresh 15-to-25 human tester cohort."
      },
      {
        question: "How many `.aab` updates should I push during my second 14-day closed testing cycle?",
        answer:
          "Aim for 2 to 3 meaningful `.aab` increments (for example on Day 4, Day 9, and Day 12) accompanied by clear release notes and in-app update prompts so active testers install the latest `versionCode` before you re-apply."
      },
      {
        question: "Can I use GOOtester's Production Access Questionnaire Builder to structure my Cycle 2 answers?",
        answer:
          "Yes — use `/tools/production-access-questionnaire-builder` to organize your real `versionCode` changelogs, resolved bugs, and stability metrics into structured, reviewer-ready answers within Play Console's character limits."
      }
    ],
    relatedBlogSlugs: [
      "fix-google-play-production-access-rejected-more-testing-required",
      "how-to-answer-google-play-production-access-3-mandatory-questions",
      "second-attempt-closed-testing-audit-trail-after-rejection"
    ]
  },
  {
    slug: "google-sign-in-api-exception-10",
    errorBannerText: "com.google.android.gms.common.api.ApiException: 10 (DEVELOPER_ERROR)",
    severity: "Runtime Auth Failure",
    surface: "Closed Testing Runtime",
    title: "Fix Google Sign-In ApiException: 10 (DEVELOPER_ERROR) in Google Play Closed Testing",
    subtitle:
      "Eliminate broken 'Sign in with Google' and Firebase Auth login walls on Play-signed Closed Testing builds by registering your Play App Signing SHA-1/SHA-256 and Web Client ID.",
    metaTitle: "Fix Google Sign-In ApiException 10 Error — GOOtester",
    metaDescription:
      "Fix com.google.android.gms.common.api.ApiException: 10 (DEVELOPER_ERROR) in Google Play Closed Testing by registering Play App Signing SHA-1 and Web ID.",
    canonicalPath: "/errors/google-sign-in-api-exception-10",
    rootCauses: [
      {
        title: "Missing Google Play App Signing SHA-1 in Firebase or Google Cloud Console",
        detail:
          "You registered your local debug.keystore or upload-keystore.jks SHA-1 in Firebase, but Google Play App Signing strips your upload signature and re-signs split APKs delivered to closed testers with Google's App Signing key."
      },
      {
        title: "Passing Android OAuth Client ID instead of Web Application Client ID",
        detail:
          "Credential Manager (GetGoogleIdOption.Builder.setServerClientId) and GoogleSignInOptions.requestIdToken require the OAuth 2.0 Web Client ID (type 3 in google-services.json), NOT the Android Client ID."
      },
      {
        title: "OAuth Consent Screen stuck in 'Testing' mode blocking external testers",
        detail:
          "If your Google Cloud OAuth Consent Screen publishing status is left in 'Testing' (max 100 manually whitelisted emails) instead of 'In production', any closed tester outside that manual GCP list fails OAuth token exchange."
      },
      {
        title: "ApplicationId flavor suffix mismatch against google-services.json",
        detail:
          "Building with an unexpected package name or stale google-services.json downloaded before adding the SHA-1 fingerprint causes Google Play Services on tester phones to reject the calling package."
      }
    ],
    fixSteps: [
      {
        title: "Copy the App Signing Key SHA-1 and SHA-256 from Play Console",
        detail:
          "In Google Play Console, open Test and release -> Setup -> App signing. Copy both SHA-1 and SHA-256 hex fingerprints from the top 'App signing key certificate' card (not just the lower Upload key card)."
      },
      {
        title: "Add both fingerprints to Firebase Project Settings (or GCP Credentials)",
        detail:
          "Open Firebase Console -> Project settings -> Your apps -> Android app -> Add fingerprint. Paste both Play App Signing SHA-1 and SHA-256 alongside your debug and upload fingerprints."
      },
      {
        title: "Verify Web Client ID (client_type: 3) is passed to setServerClientId",
        detail:
          "Re-download google-services.json into android/app/ (if using Firebase) and confirm your Credential Manager / Supabase / Expo Google Auth code passes the Web Application OAuth client ID ending in .apps.googleusercontent.com."
      },
      {
        title: "Switch Google Cloud OAuth Consent Screen to 'In production'",
        detail:
          "Visit Google Cloud Console -> APIs & Services -> OAuth consent screen. If status is 'Testing', click 'Publish App' so external closed testers (and Google Play reviewers!) can authenticate with basic email/profile scopes."
      },
      {
        title: "Verify signature alignment and push a hotfix versionCode .aab",
        detail:
          "Increment versionCode if google-services.json or client ID constants changed (pure server-side Firebase SHA-1 additions often propagate within 15 minutes without a rebuild, though a fresh release confirms end-to-end auth)."
      }
    ],
    diagnosticSnippet: {
      language: "bash",
      filename: "inspect-signing-sha1-and-logcat.sh",
      code: `# 1. Inspect your local upload keystore SHA-1/SHA-256 (compare vs Play Console -> App signing!)
keytool -list -v -keystore android/app/upload-keystore.jks -alias upload | grep -E "SHA1:|SHA-256:"

# 2. Watch Google Play Services auth diagnostics live on an attached Android device
adb logcat -v time | grep -iE "Auth|SignIn|CredentialManager|ApiException"`
    },
    sections: [
      {
        heading: "Why Google Sign-In Works Over USB (`debug` / `upload`) Yet Breaks on Play Store",
        paragraphs: [
          "Virtually every solo developer building with Flutter (`google_sign_in`), Expo/React Native (`@react-native-google-signin/google-signin`), Capacitor, Supabase Auth, or native Kotlin Credential Manager hits `com.google.android.gms.common.api.ApiException: 10` at least once. You test Google Sign-In on your own phone via `flutter run --release` or `./gradlew installRelease`, see your account sign in flawlessly, upload the `.aab` to Closed Testing, and immediately hear from closed testers (and Google Play's human reviewer!) that tapping `Continue with Google` fails or silently spins forever.",
          "The culprit is **Google Play App Signing**. When you upload an `.aab` signed with your local `upload-keystore.jks`, Google Play verifies your upload signature, removes it, and re-signs the generated split APKs with a separate Google-managed **App signing key certificate**. On a closed tester's phone, Google Play Services (`com.google.android.gms`) hashes the installed APK's certificate (`Packagename + Play App Signing SHA-1`) and queries Google's OAuth backend. Because Google Cloud only recognizes your laptop's debug or upload SHA-1, it rejects the handshake with `StatusCode 10: DEVELOPER_ERROR`.",
          "This exact certificate swap also affects Firebase Phone Auth (SafetyNet / Play Integrity verification), Google Maps Android SDK keys restricted by package + SHA-1, Google Wallet, and Android App Links (`assetlinks.json`), making Play App Signing certificate registration a mandatory Day-0 checklist step."
        ]
      },
      {
        heading: "The Second Trap: Web Client ID (`type 3`) vs. Android Client ID (`type 1`)",
        paragraphs: [
          "If you already added your Play App Signing SHA-1 and SHA-256 to Firebase/Google Cloud and `ApiException: 10` *still* fires in Closed Testing, inspect which OAuth Client ID string you passed into your SDK configuration. Android OAuth Client IDs (`client_type: 1` inside `google-services.json`) never require passing an explicit client ID string in Kotlin/Java code — Google Play Services matches them implicitly by `applicationId + SHA-1`.",
          "Whenever your app requests an OIDC `idToken` or `serverAuthCode` for Firebase Auth, Supabase Auth, Clerk, or your own backend (`requestIdToken(serverClientId)` or AndroidX Credential Manager `GetGoogleIdOption.Builder().setServerClientId(...)`), that parameter **must** be your **Web application** OAuth 2.0 Client ID (`client_type: 3`), never your Android or iOS Client ID. Passing the Android Client ID into `setServerClientId` throws `ApiException: 10` even when every SHA-1 certificate is configured accurately.",
          "In Supabase Auth specifically, paste that exact Web Client ID into the Supabase Dashboard under `Authentication -> Providers -> Google -> Client IDs` (and toggle `Skip nonce check` only if required by legacy wrappers, preferring modern `CredentialManager` raw-nonce SHA-256 hashing)."
        ]
      },
      {
        heading: "How Broken Login Walls Destroy 14-Day Closed Testing Engagement",
        paragraphs: [
          "During a 12-tester, 14-consecutive-day Closed Testing campaign, an unfixed `ApiException: 10` on your welcome screen is catastrophic: even if 15 or 25 real human testers opt in and install your app, zero testers can reach your home screen, leaving session duration under ten seconds and preventing Google Play's reviewer from auditing post-login screens. Always pair Google Sign-In with a fallback email/password or guest demo flow (`developer@example.com` documented in Play Console -> App access).",
          "In GOOtester Standard ($12) and Premium ($20) campaigns, separate automated physical-device ARM64 ADB QA runs inspect cold-boot `logcat` errors alongside human tester bug reports so auth configuration failures can be patched in an immediate `versionCode + 1` `.aab` release.",
          "Display actionable user-facing error toasts with diagnostic error codes (rather than silently catching `GetCredentialException` and doing nothing) so testers can report auth issues immediately on Day 1 instead of quietly abandoning your app."
        ]
      }
    ],
    faqs: [
      {
        question: "Do I need to build and upload a new `.aab` after adding the Play App Signing SHA-1 in Firebase?",
        answer:
          "If you only added the missing Play App Signing SHA-1 in Firebase/Google Cloud Console and your app already passes the right Web Client ID, Google's OAuth servers propagate the new SHA-1 to existing Closed Testing installs within 5–30 minutes without a binary rebuild."
      },
      {
        question: "How many SHA-1 fingerprints should my Firebase Android app entry contain?",
        answer:
          "Register all three: (1) team/local `debug.keystore` SHA-1, (2) your CI `upload-keystore.jks` SHA-1 (for local `bundletool` release tests), and (3) Google Play Console's **App signing key certificate** SHA-1 (plus SHA-256 for App Links and Play Integrity)."
      },
      {
        question: "Why does Android Credential Manager throw `GetCredentialCancellationException` or developer error on emulators?",
        answer:
          "Ensure the test device has an updated Google Play Store image with a signed-in Google account and verify `setFilterByAuthorizedAccounts(false)` is used on first-time sign-up flows so new users see the account chooser."
      }
    ],
    relatedBlogSlugs: [
      "fix-google-sign-in-firebase-auth-sha1-mismatch-play-signing",
      "google-play-app-signing-upload-key-reset-aab-errors",
      "shipping-google-ai-studio-cursor-claude-code-apps-to-google-play"
    ]
  },
  {
    slug: "version-code-already-used",
    errorBannerText: "Version code X has already been used. Try another version code.",
    severity: "Blocker",
    surface: "Play Console Publishing",
    title: "Fix 'Version Code X Has Already Been Used. Try Another Version Code' in Play Console",
    subtitle:
      "Understand Play Console's global App Bundle Explorer version registry across Internal, Closed, Open, and Draft archives — and automate monotonic versionCode increments.",
    metaTitle: "Fix 'Version Code Has Already Been Used' Play Error — GOOtester",
    metaDescription:
      "Fix Google Play Console 'Version code X has already been used' across Internal, Closed, and Archived tracks with monotonic Gradle and CI version numbering.",
    canonicalPath: "/errors/version-code-already-used",
    rootCauses: [
      {
        title: "Previous upload stored permanently inside App Bundle Explorer",
        detail:
          "Even if you discard a draft release without rolling it out, any .aab that finishes uploading into Play Console permanently claims that integer versionCode inside App Bundle Explorer for that package ID."
      },
      {
        title: "Higher versionCode already uploaded to Internal Testing",
        detail:
          "Uploading versionCode 5 to Internal Testing and later trying to upload a newly compiled versionCode 2 to Closed Testing fails; versionCode uniqueness applies globally across every track in your app listing."
      },
      {
        title: "Bumping semantic versionName (1.0.1 -> 1.0.2) without bumping versionCode",
        detail:
          "Google Play ignores human-readable versionName strings for upgrade ordering. Updating pubspec.yaml to 1.0.2+1, app.json version to 1.0.2, or package.json without incrementing the integer versionCode triggers an instant duplicate collision."
      },
      {
        title: "ABI split versionCode multipliers colliding across architectures",
        detail:
          "Legacy Gradle scripts multiplying versionCode by 1000 + abiCode (e.g., 1001, 2001) jump high integers unexpectedly, causing later standard App Bundle builds with versionCode 4 to be rejected or shadowed."
      }
    ],
    fixSteps: [
      {
        title: "Check the highest existing versionCode in App Bundle Explorer",
        detail:
          "In Google Play Console, navigate to Test and release -> App bundle explorer. Sort the Version code column descending to find the highest integer ever uploaded across all active, draft, and halted tracks."
      },
      {
        title: "Promote existing tested artifacts instead of re-uploading identical builds",
        detail:
          "If the exact .aab you want is already inside Internal Testing or App Bundle Explorer, click 'Promote release -> Closed testing' (or 'Add from library' inside Release creation) instead of uploading the same .aab twice."
      },
      {
        title: "Set your next build integer strictly higher than the global maximum",
        detail:
          "Update versionCode in build.gradle.kts, +buildNumber in pubspec.yaml, ApplicationVersion in .csproj, or eas build:version:set so your new build uses max(AppBundleExplorer) + 1."
      },
      {
        title: "Verify your new versionCode exceeds lower-priority tracks to prevent shadowing",
        detail:
          "Ensure a tester opted into both Internal Testing and Closed Testing does not have a stale Internal Testing versionCode 50 shadowing your active Closed Testing versionCode 4."
      },
      {
        title: "Automate monotonic versionCodes in CI/CD pipelines",
        detail:
          "Derive versionCode from a monotonic CI run counter (e.g., BASE_OFFSET + GITHUB_RUN_NUMBER) or remote EAS/Play Developer API lookup so parallel branches never reuse integers during your 14-day closed test."
      }
    ],
    diagnosticSnippet: {
      language: "yaml",
      filename: ".github/workflows/closed-track-release.yml",
      code: `jobs:
  build-aab:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Compute monotonic Android versionCode above Play Console max
        run: echo "ANDROID_VERSION_CODE=$((100 + GITHUB_RUN_NUMBER))" >> "$GITHUB_ENV"
      - name: Build signed Flutter / Gradle AAB
        run: flutter build appbundle --release --build-number="$ANDROID_VERSION_CODE"
      - name: Notify GOOtester CI Release Bridge
        run: |
          curl -fsSL -X POST "https://gootester.com/api/v1/ci/release" \\
            -H "Authorization: Bearer gt_live_example_token_12345" \\
            -H "Content-Type: application/json" \\
            -d "{\"package_name\":\"com.example.app\",\"version_code\":$ANDROID_VERSION_CODE}"`
    },
    sections: [
      {
        heading: "How Play Console's Global `versionCode` Ledger Works",
        paragraphs: [
          "Android's package installer (`PackageManager`) and Google Play's update resolver rely exclusively on the signed 32-bit positive integer `android:versionCode` (`1` up to `2,100,000,000`) to determine whether one binary is newer than another; `versionName` (`\"1.0.2-beta\"`) is purely cosmetic display text. Inside Google Play Console, **App Bundle Explorer** acts as an append-only ledger scoped to your `applicationId`. The instant an `.aab` finishes uploading — even if you cancel the release wizard five seconds later without ever clicking Save or Rollout — that integer `versionCode` is permanently consumed and can never be uploaded again with different bytes.",
          "Developers frequently run into `Version code X has already been used` when transitioning from Internal Testing into their 14-day Closed Testing campaign. If you want to deploy the *exact same* `.aab` already sitting in Internal Testing onto your Closed Testing track, do not drag-and-drop the `.aab` file a second time; instead, open Internal Testing -> `Promote release -> Closed testing`, or click `Add from library` inside the Closed Testing release editor to select the already-stored artifact from App Bundle Explorer.",
          "Every artifact stored inside App Bundle Explorer also retains its associated ProGuard/R8 `mapping.txt` file and native debug symbol ZIP permanently, allowing you to promote an already-verified Internal Testing candidate into Closed Testing with zero re-compilation risk."
        ]
      },
      {
        heading: "Avoiding Track Shadowing Between Internal and Closed Testing",
        paragraphs: [
          "A closely related trap occurs when developers experiment with timestamp-based version codes (such as `20261101` in Internal Testing) and later switch back to clean sequential integers (`2`, `3`, `4`) for Closed Testing. Although Play Console allows uploading `versionCode 4` if `4` itself was never used, any tester or developer device enrolled in Internal Testing will continue receiving `20261101` because `20261101 > 4`! Worse, Play Console displays a `Version code X is shadowed by version code Y` warning if a lower-priority track holds a higher version number.",
          "Before starting your 12-tester, 14-day Closed Testing window, check `App bundle explorer`, identify the highest integer ever uploaded, and set your Closed Testing baseline strictly above it (for example jumping cleanly to `101`, `102`, `103`, while pausing or updating stale Internal Testing tracks).",
          "Keep your developer account email removed from Internal Testing tester lists on devices where you want to verify the exact Closed Testing Play Store binary served to external participants, eliminating cross-track version shadowing confusion."
        ]
      },
      {
        heading: "Clean Version Lineage Across Your 14-Day GOOtester Campaign",
        paragraphs: [
          "Shipping two or three monotonically increasing `.aab` releases during your 14-to-24-day closed test (`versionCode 101` -> `102` -> `103`) does **not** reset Google Play's 14-consecutive-day opt-in counter. Instead, it creates an auditable progression of tester-driven improvements inside Play Console.",
          "When paired with GOOtester's scoped CI webhook (`/api/v1/ci/release`), each `versionCode` bump records release timestamps alongside your separate physical-device ADB QA runs ($12 Standard and $20 Premium plans) and human tester feedback — giving you crisp version references when answering Google Play's Production Access questionnaire.",
          "Use GOOtester's `/tools/release-notes-changelog-generator` whenever cutting a new `versionCode` to format localized `<en-US>` Play Console What's New notes within Google's strict 500-character per-locale limit."
        ]
      }
    ],
    faqs: [
      {
        question: "Can I delete an unused draft bundle from App Bundle Explorer to free up `versionCode 1`?",
        answer:
          "If an `.aab` was never attached to any saved or published release, App Bundle Explorer sometimes offers a 'Delete app bundle' action in the top right; once attached to any track history, that integer is permanently retired—simply increment to `2`."
      },
      {
        question: "What is the maximum `versionCode` allowed by Google Play?",
        answer:
          "Google Play enforces a hard ceiling of `2100000000` (just below signed 32-bit `INT_MAX` `2147483647`). Avoid Unix epoch seconds (`1764000000`) if multiplying by ABI digits, as values over `2.1B` permanently lock future updates."
      },
      {
        question: "In Flutter or Expo, why did changing `1.0.0` to `1.0.1` still trigger this error?",
        answer:
          "In Flutter `pubspec.yaml`, you must increment the integer after `+` (`version: 1.0.1+2`). In Expo `app.json`, you must increment `expo.android.versionCode` (or enable `autoIncrement: true` with `appVersionSource: \"remote\"` in `eas.json`)."
      }
    ],
    relatedBlogSlugs: [
      "google-play-app-signing-upload-key-reset-aab-errors",
      "how-many-app-updates-to-ship-during-14-day-closed-testing",
      "automating-closed-testing-releases-github-actions-ci-bridge"
    ]
  },
  {
    slug: "wrong-upload-key-sha1-mismatch",
    errorBannerText:
      "You uploaded an APK or Android App Bundle that is signed with a key that is also used to sign APKs delivered to users / Wrong upload key",
    severity: "Blocker",
    surface: "Play Console Publishing",
    title: "Fix Google Play Console 'Wrong Upload Key' & Keystore SHA-1 Mismatch Errors",
    subtitle:
      "Compare your local `.aab` certificate against Play Console's expected Upload Key SHA-1 and execute an official PEM Upload Key Reset without losing your 14-day Closed Testing progress.",
    metaTitle: "Fix Google Play 'Wrong Upload Key' SHA-1 Mismatch — GOOtester",
    metaDescription:
      "Resolve Google Play Console 'Wrong upload key' SHA-1 mismatches using keytool certificate inspection and Play App Signing PEM upload key reset workflows.",
    canonicalPath: "/errors/wrong-upload-key-sha1-mismatch",
    rootCauses: [
      {
        title: "Rebuilding on a second laptop or fresh CI runner with a regenerated keystore",
        detail:
          "If your initial versionCode 1 AAB was built in Android Studio on Laptop A and Day-6 versionCode 2 is built in GitHub Actions or EAS with a newly generated keystore, the SHA-1 fingerprint mismatches Play Console's pinned upload key."
      },
      {
        title: "Signing the release AAB with Android's auto-generated debug.keystore",
        detail:
          "Gradle configurations where release.signingConfig still points to signingConfigs.debug embed CN=Android Debug, which Play Console rejects either as an untrusted debug key or a wrong upload certificate."
      },
      {
        title: "Selecting the wrong key alias inside a multi-alias JKS/PKCS12 keystore",
        detail:
          "A single .jks file can store multiple aliases (e.g., key0 and upload). Specifying the wrong keyAlias in key.properties signs the bundle with a completely different RSA keypair inside the same file."
      },
      {
        title: "Uploading a bundle signed with the legacy App Signing key after opting into Play Signing",
        detail:
          "When migrating an older keystore into Play App Signing with a dedicated separate upload key, continuing to sign CI builds with the original user-facing distribution key triggers the 'also used to sign APKs delivered to users' error."
      }
    ],
    fixSteps: [
      {
        title: "Read the exact expected SHA-1 fingerprint from the Play Console error banner",
        detail:
          "Play Console's rejection message prints both 'Expected SHA1: AA:BB:...' and 'Found SHA1: 11:22:...'. Confirm they also match Test and release -> Setup -> App signing -> Upload key certificate."
      },
      {
        title: "Inspect your local .aab signature and all local .jks / .keystore files",
        detail:
          "Run keytool -printcert -jarfile app-release.aab to verify what actually signed your bundle, and scan local developer machines, password managers, or EAS credentials (`eas credentials`) for the keystore matching Expected SHA1."
      },
      {
        title: "If the original upload keystore is lost, generate a new 2048-bit RSA keystore + PEM",
        detail:
          "Generate a fresh upload-keystore.jks with keytool -genkeypair and export its public X.509 certificate (NOT the private key!) to upload_certificate.pem using keytool -export -rfc."
      },
      {
        title: "Submit an Upload Key Reset inside Play Console -> App signing",
        detail:
          "Open Play Console -> Test and release -> Setup -> App signing -> 'Request upload key reset', select the reason, upload upload_certificate.pem, and note the 48-hour security cooldown window."
      },
      {
        title: "Back up the new upload keystore in your password vault and CI secrets",
        detail:
          "Once Google Play's 48-hour activation email arrives, re-build your incremented versionCode .aab with the new upload key and store its base64 archive + alias + password in encrypted team storage."
      }
    ],
    diagnosticSnippet: {
      language: "bash",
      filename: "verify-and-export-upload-key-pem.sh",
      code: `# 1. Check which certificate actually signed your compiled .aab file
keytool -printcert -jarfile build/app/outputs/bundle/release/app-release.aab | grep -E "Owner:|SHA1:"

# 2. Only if original upload keystore is permanently lost: generate new upload key & export public .pem
keytool -genkeypair -v -keystore new-upload-key.jks -alias upload \\
  -keyalg RSA -keysize 2048 -validity 10000
keytool -export -rfc -keystore new-upload-key.jks -alias upload -file upload_certificate.pem`
    },
    sections: [
      {
        heading: "Why Losing Your Upload Key Is Recoverable Under Play App Signing",
        paragraphs: [
          "Prior to Google Play App Signing, losing your Android `.keystore` file was an unrecoverable disaster that permanently orphaned your app's `applicationId` on the Play Store. Fortunately, every new app created in Google Play Console today is enrolled in **Play App Signing** from `versionCode 1`. Under this dual-key architecture, Google holds the master **App signing key** (which signs split APKs delivered to your closed testers and production users) inside Google's hardware security infrastructure, while you hold an **Upload key** used strictly to authenticate `.aab` uploads between your build pipeline and Play Console.",
          "When Play Console blocks a build with `Wrong upload key`, first verify you did not simply forget to pass `key.properties` or CI signing secrets during a build on a secondary machine (check `eas credentials` if using Expo, as EAS stores managed upload keystores safely in your Expo account!). Running `keytool -printcert -jarfile app-release.aab` immediately reveals whether Gradle fell back to `CN=Android Debug` or used the wrong alias.",
          "If you use Android Studio's `Generate Signed Bundle / APK` wizard on multiple machines, verify whether `Export encrypted key` paths or PKCS#12 (`.p12` / `.pfx`) vs. JKS container conversions selected a secondary alias (`key0` vs. `upload`), which accounts for nearly half of unexpected SHA-1 mismatches."
        ]
      },
      {
        heading: "How the 48-Hour Upload Key Reset Affects an Active 14-Day Closed Test",
        paragraphs: [
          "If your original laptop died or an unbacked-up upload keystore was accidentally wiped mid-way through your 14-day Closed Testing campaign, **do not panic and do not delete your app**. Submitting `upload_certificate.pem` through `Play Console -> Test and release -> Setup -> App signing -> Request upload key reset` rotates only the developer-to-Play upload credential; Google's master App Signing certificate remains completely unchanged.",
          "Because the user-facing App Signing key never changes during an upload key reset: (1) none of your 12-to-25 opted-in closed testers are opted out or forced to uninstall, (2) Google Play's 14-consecutive-day opt-in counter keeps ticking uninterrupted during the 48-hour security cooldown, and (3) Firebase Auth, Google Sign-In, and Digital Asset Links SHA-1/SHA-256 bindings keep working seamlessly. Once the 48-hour activation window completes, you simply sign and upload your next `versionCode` `.aab`.",
          "When generating the replacement keystore, always use a modern PKCS#12 or JKS keystore with at least 2048-bit (or 4096-bit) RSA key strength and a validity horizon of 25+ years (`-validity 10000`) so certificate expiration never interrupts future production updates."
        ]
      },
      {
        heading: "Keystore Hygiene & Zero-Credential Boundary Invariants",
        paragraphs: [
          "Never email `.jks` or `.keystore` files to external contractors, testing agencies, or third-party platforms, and never grant third-party accounts `Admin` permissions inside your Google Play Console (which could allow an untrusted actor to initiate unauthorized upload key resets or link associated developer accounts).",
          "GOOtester's zero-credential workflow requires only your public package ID and adding `gootester-community@googlegroups.com` to your Closed Testing track's Google Groups setting — keeping your upload keystore, Play App Signing settings, and Console credentials 100% isolated under your own control.",
          "Store an encrypted offline backup of `upload-keystore.jks`, its `keyAlias`, `storePassword`, and `keyPassword` inside a team password vault immediately upon creation, alongside base64-encoded GitHub Actions repository secrets for deterministic CI builds."
        ]
      }
    ],
    faqs: [
      {
        question: "How long does a Google Play Upload Key Reset take to activate?",
        answer:
          "After Play Console approves an automated upload key reset request via `upload_certificate.pem`, Google enforces a mandatory 48-hour security delay (emitting an email alert to all account admins) before the new upload key begins accepting `.aab` uploads."
      },
      {
        question: "How many times per year can I reset my upload key in Play Console?",
        answer:
          "Google Play typically limits self-service upload key resets to once per year per app via the Console UI (additional emergency resets require contacting Google Play Developer Support), so back up your new `.jks` file immediately in 1Password/Bitwarden and GitHub Actions Secrets."
      },
      {
        question: "Does resetting my upload key break Firebase Google Sign-In (`ApiException: 10`)?",
        answer:
          "Not on Play Store installs, because Play Store builds use Google's unchanged App Signing key. Only update your local upload SHA-1 in Firebase if you also test locally signed release builds via `bundletool`."
      }
    ],
    relatedBlogSlugs: [
      "google-play-app-signing-upload-key-reset-aab-errors",
      "zero-credential-security-never-share-play-console-login-or-keystore",
      "fix-google-sign-in-firebase-auth-sha1-mismatch-play-signing"
    ]
  },
  {
    slug: "16kb-memory-page-size-not-supported",
    errorBannerText: "This app does not support 16 KB memory page sizes",
    severity: "Policy Rejection",
    surface: "Play Console App Bundle Explorer",
    title: "Fix 'This App Does Not Support 16 KB Memory Page Sizes' in Google Play Console",
    subtitle:
      "Audit 4 KB ELF LOAD segments across native C/C++/Rust `.so` libraries and upgrade to NDK r28+, AGP 8.5.1+, and 16 KB-ready Flutter, React Native, or Unity engines.",
    metaTitle: "Fix 'Does Not Support 16 KB Memory Page Sizes' Error — GOOtester",
    metaDescription:
      "Fix Google Play's 'This app does not support 16 KB memory page sizes' error with NDK r28, AGP 8.5.1+ zipalign, and ELF LOAD segment audits for API 35+.",
    canonicalPath: "/errors/16kb-memory-page-size-not-supported",
    rootCauses: [
      {
        title: "Native .so binaries linked with 4 KB (0x1000) ELF p_align segments",
        detail:
          "Shared libraries compiled under NDK r26 or earlier without -Wl,-z,max-page-size=16384 emit 4 KB aligned ELF LOAD segments that fail dynamic loading on 16 KB Android 15/16 kernels."
      },
      {
        title: "Android Gradle Plugin older than 8.5.1 packing uncompressed .so files at 4 KB",
        detail:
          "Even when .so files have 16 KB ELF segments, uncompressed native libraries inside split APKs must be zip-aligned on 16 KB boundaries—handled automatically only by AGP 8.5.1+."
      },
      {
        title: "Outdated third-party SDKs (ML Kit, CameraX, SQLCipher, FFmpeg, Unity/Flutter plugins)",
        detail:
          "Pure Kotlin/Dart/JS code has no ELF segments, yet a single transitive AAR dependency bundling a prebuilt 2022 arm64-v8a/libfoo.so triggers Play Console's bundle-wide 16 KB compliance failure."
      },
      {
        title: "Hardcoded PAGE_SIZE = 4096 assumptions in native C/C++ memory allocators",
        detail:
          "Custom C++ engines or cryptography wrappers calling mmap() or mprotect() with compile-time 4096-byte constants instead of runtime getpagesize() / sysconf(_SC_PAGESIZE) crash on 16 KB hardware."
      }
    ],
    fixSteps: [
      {
        title: "Identify the exact offending .so libraries in App Bundle Explorer",
        detail:
          "Open Play Console -> Test and release -> App bundle explorer -> select your uploaded versionCode -> expand the 'Memory page size' details list to see every non-compliant .so path."
      },
      {
        title: "Upgrade Android Gradle Plugin to 8.5.1+ (ideally 8.7/8.8+) and NDK to r28+",
        detail:
          "NDK r28 defaults to 16 KB ELF max-page-size alignment out of the box for arm64-v8a and x86_64, while AGP 8.5.1+ configures bundletool and zipalign (-P 16) automatically."
      },
      {
        title: "Upgrade cross-platform engine and native plugin versions",
        detail:
          "Update to Flutter 3.27+, React Native 0.77+ / Expo SDK 52+, Unity 6000.0.38f1+ (or 2022.3.56f1+), Godot 4.3/4.4+, or .NET 9 MAUI, and bump native AAR dependencies (CameraX 1.4+, ML Kit, SQLCipher 4.6+)."
      },
      {
        title: "Add linker flags if stuck on NDK r27 for custom CMake / Rust targets",
        detail:
          "In CMakeLists.txt set ANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON (or target_link_options(-Wl,-z,max-page-size=16384)), and in Rust Cargo .cargo/config.toml pass -C link-arg=-Wl,-z,max-page-size=16384."
      },
      {
        title: "Verify every arm64-v8a .so locally with llvm-objdump before re-uploading",
        detail:
          "Unzip your compiled `.aab` and inspect `base/lib/arm64-v8a/*.so` with `llvm-objdump -p`, confirming every `LOAD` segment ends with `align 2**14` (or `2**16`) and zero `2**12` entries remain."
      }
    ],
    diagnosticSnippet: {
      language: "bash",
      filename: "check-aab-16kb-elf-alignment.sh",
      code: `# Extract arm64-v8a native libraries from your release .aab and check ELF LOAD alignment
mkdir -p /tmp/aab_inspect && unzip -q -o app-release.aab "*/lib/arm64-v8a/*.so" -d /tmp/aab_inspect
for so in $(find /tmp/aab_inspect -name "*.so"); do
  bad=$(llvm-objdump -p "$so" | awk '/LOAD/{print $NF}' | grep -E "2\\*\\*(12|13)$" || true)
  if [ -n "$bad" ]; then
    echo "FAIL (4KB/8KB aligned): $so -> $bad"
  else
    echo "PASS (16KB+ aligned):  $so"
  fi
done`
    },
    sections: [
      {
        heading: "Why Google Play Enforces 16 KB Memory Page Sizes on Android 15 & 16",
        paragraphs: [
          "Historically, Android ARM64 kernels operated exclusively with 4 KB (`4096`-byte) virtual memory pages. Beginning with Android 15 (API level 35) and expanding across flagship Android 16 (API level 36) silicon, OEMs ship devices configured with **16 KB (`16384`-byte) kernel memory pages** — cutting Translation Lookaside Buffer (TLB) misses, accelerating app cold starts, improving camera launch latency, and lowering power draw by 4%–8%. However, the Linux kernel's `dlopen()` loader on a 16 KB kernel physically cannot map an ELF shared library (`.so`) whose `PT_LOAD` segments were linked on 4 KB (`2**12`) boundaries or stored uncompressed inside an APK at a non-16-KB zip offset.",
          "To prevent millions of apps from crashing immediately with `dlopen failed: empty/missing DT_HASH` or segment alignment errors on new flagship phones, Google Play Console's App Bundle Explorer scans every `arm64-v8a` and `x86_64` `.so` inside uploaded `.aab` bundles and enforces 16 KB page support alongside Target SDK 35+ publishing deadlines.",
          "Note that both layers of alignment must pass simultaneously: (1) ELF `PT_LOAD` segment alignment inside each `.so` binary (`p_align >= 0x4000`) controlled by the C/C++/Rust linker (`lld` in NDK r28+), and (2) uncompressed ZIP entry alignment on 16 KB boundaries inside split APKs controlled by Android Gradle Plugin `8.5.1+` and `bundletool`."
        ]
      },
      {
        heading: "Pinpointing Transitive Third-Party AAR Culprits Quickly",
        paragraphs: [
          "Developers writing 100% pure Kotlin, Dart, or TypeScript are often baffled when Play Console flags `This app does not support 16 KB memory page sizes`. Remember that pure JVM/DEX bytecode and JavaScript bundles contain zero ELF `.so` files — if your app has **no** `lib/` directory inside `app-release.aab`, it is automatically 16 KB compatible! The error appears only because at least one native engine runtime or third-party Gradle/CocoaPods/Pub/NPM plugin injected a compiled `.so` library.",
          "Run `./gradlew :app:dependencies --configuration releaseRuntimeClasspath` alongside the `unzip` + `llvm-objdump -p` script above (or inspect your `.aab` client-side in `/tools/android-15-16kb-bundle-auditor`). Common offenders include outdated PDF viewers (`android-pdf-viewer`), legacy barcode scanners (`zbar` / older `mlkit-barcode-scanning`), unmaintained FFmpeg wrappers (`ffmpeg-kit`), older `sqlite3` / `isar` native binaries, and pre-2025 game audio plugins. Replacing abandoned native wrappers with Jetpack/AndroidX equivalents or rebuilding from source under **NDK r28** resolves the block cleanly.",
          "If an upstream open-source AAR is abandoned and you only need other libraries from the tree, you can exclude a non-essential `.so` via `android.packaging.jniLibs.excludes += \"**/libunused.so\"`, or fork and recompile its JNI CMake project with `ndkVersion = \"28.0.13004108\"`."
        ]
      },
      {
        heading: "Validating 16 KB Builds Before Starting Your 14-Day Closed Test",
        paragraphs: [
          "Clearing 16 KB alignment warnings *before* rolling out `versionCode 1` to your Closed Testing track ensures modern Pixel 9/10 and Android 15/16 flagship testers can install your app without OS compatibility blocks, and prevents an emergency engine upgrade mid-way through your 14-day testing window.",
          "During GOOtester Standard ($12, 15 human testers / 16 days) and Premium ($20, 25 human testers / 24 days) campaigns, separate automated physical-device ARM64 ADB QA runs verify clean native library loading, RAM PSS (`dumpsys meminfo`), and frame rendering on real hardware while keeping automated ADB runs strictly separated from your consented human testers.",
          "Booting your release split APKs once inside Android Studio's **Android 15/16 16 KB Page Size Emulator** (`adb shell getconf PAGESIZE` -> `16384`) before uploading to Play Console catches runtime `PAGE_SIZE` assumptions in custom C++ allocators in under five minutes."
        ]
      }
    ],
    faqs: [
      {
        question: "Do 32-bit `armeabi-v7a` `.so` libraries need 16 KB page alignment?",
        answer:
          "No — 16 KB kernel page sizes apply strictly to 64-bit architectures (`arm64-v8a` and `x86_64`). Google Play's validator only checks 64-bit ABI directories inside your `.aab`."
      },
      {
        question: "Can I test 16 KB runtime behavior without owning a 16 KB physical phone?",
        answer:
          "Yes. Android Studio's SDK Manager includes official **Android 15 / 16 16 KB Page Size** system images (both `arm64-v8a` on Apple Silicon Macs and `x86_64`) where `adb shell getconf PAGESIZE` returns `16384`."
      },
      {
        question: "Does setting `useLegacyPackaging = true` permanently solve 16 KB errors?",
        answer:
          "Compressing `.so` files on disk (`useLegacyPackaging = true`) only works around older *zipalign* offsets while increasing install size; it does **not** fix 4 KB ELF `LOAD` segments or hardcoded `4096` constants inside C/C++ code. Always recompile with NDK r28+ and AGP 8.5.1+."
      }
    ],
    relatedBlogSlugs: [
      "android-15-target-sdk-35-16kb-page-size-closed-testing-checklist",
      "target-api-36-android-16-google-play-closed-testing",
      "flutter-appbundle-google-play-closed-testing-12-testers-guide"
    ]
  },
  {
    slug: "read-media-images-video-policy-violation",
    errorBannerText:
      "Violation of Photo and Video Permissions policy (READ_MEDIA_IMAGES / READ_MEDIA_VIDEO)",
    severity: "Policy Rejection",
    surface: "Play Console App Content & Policy",
    title: "Fix Google Play 'Photo and Video Permissions Policy' Rejection (READ_MEDIA_IMAGES)",
    subtitle:
      "Remove transitive broad media permissions from your merged AndroidManifest.xml and migrate avatar, receipt, and chat uploads to the zero-permission Android Photo Picker.",
    metaTitle: "Fix READ_MEDIA_IMAGES Photo & Video Policy Violation — GOOtester",
    metaDescription:
      "Fix Google Play 'Violation of Photo and Video Permissions policy' by stripping READ_MEDIA_IMAGES/READ_MEDIA_VIDEO and switching to Android Photo Picker.",
    canonicalPath: "/errors/read-media-images-video-policy-violation",
    rootCauses: [
      {
        title: "Using broad gallery permissions for one-off avatar, receipt, or post uploads",
        detail:
          "Google Play strictly restricts READ_MEDIA_IMAGES and READ_MEDIA_VIDEO to apps whose core purpose requires persistent broad gallery browsing (like file managers, backup tools, or dedicated gallery editors)."
      },
      {
        title: "Transitive cross-platform plugins silently merging permissions into Manifest",
        detail:
          "Plugins like image_picker (older versions), permission_handler, expo-media-library, or Cordova/Capacitor camera helpers often inject READ_MEDIA_IMAGES into your merged AndroidManifest.xml even if your Dart/TS code never calls them."
      },
      {
        title: "Older historical bundles still active on Internal, Closed, or Open tracks",
        detail:
          "Uploading a fixed versionCode 5 to Closed Testing fails policy review if versionCode 2 sitting on an unpaused Internal Testing track still declares READ_MEDIA_IMAGES in its manifest."
      },
      {
        title: "Submitting a weak 'Core Functionality' justification form in App Content",
        detail:
          "Filling out the Photo and Video Permissions declaration claiming your SaaS, AI chat, or fitness tracker 'needs gallery access for profile pictures' results in an automatic policy rejection."
      }
    ],
    fixSteps: [
      {
        title: "Migrate image/video selection to the Android System Photo Picker",
        detail:
          "Use AndroidX ActivityResultContracts.PickVisualMedia (used automatically by modern Flutter image_picker, Expo ImagePicker without media-library, and Capacitor Camera), which requires ZERO manifest storage permissions."
      },
      {
        title: "Strip transitive permissions with tools:node=\"remove\" in AndroidManifest.xml",
        detail:
          "Explicitly add <uses-permission android:name=\"android.permission.READ_MEDIA_IMAGES\" tools:node=\"remove\" /> (and READ_MEDIA_VIDEO) in android/app/src/main/AndroidManifest.xml (or blockedPermissions in Expo app.json)."
      },
      {
        title: "Inspect the merged release manifest before building your .aab",
        detail:
          "Run ./gradlew :app:processReleaseMainManifest and check build/intermediates/merged_manifests/release/AndroidManifest.xml (or bundletool dump manifest) to guarantee zero READ_MEDIA_* lines survive."
      },
      {
        title: "Deactivate old non-compliant bundles across EVERY Play Console track",
        detail:
          "Roll out your clean incremented versionCode .aab not only to Closed Testing, but also replace or pause any older release on Internal Testing or Open Testing that still held the permission."
      },
      {
        title: "Update App Content -> Photo and Video Permissions to 'No'",
        detail:
          "Once every active track carries a clean manifest, Play Console automatically clears the Photo and Video Permissions declaration requirement; submit all pending changes in Publishing Overview."
      }
    ],
    diagnosticSnippet: {
      language: "xml",
      filename: "android/app/src/main/AndroidManifest.xml",
      code: `<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">

    <!-- Force-strip broad media permissions injected by third-party AAR plugins -->
    <uses-permission android:name="android.permission.READ_MEDIA_IMAGES" tools:node="remove" />
    <uses-permission android:name="android.permission.READ_MEDIA_VIDEO" tools:node="remove" />
    <uses-permission android:name="android.permission.READ_MEDIA_VISUAL_USER_SELECTED" tools:node="remove" />
    <uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" tools:node="remove" />
</manifest>`
    },
    sections: [
      {
        heading: "Why 95% of Indie Apps Must Remove `READ_MEDIA_IMAGES` Instead of Declaring It",
        paragraphs: [
          "Under Google Play's Photo and Video Permissions policy (enforced across API 33, 34, 35, and 36), `android.permission.READ_MEDIA_IMAGES` and `android.permission.READ_MEDIA_VIDEO` grant sweeping read access to every private photo and video on a user's device. Consequently, Google Play restricts those permissions exclusively to apps where persistent, automatic, whole-library access is the **undisputed core purpose** — such as cloud photo backup clients, dedicated device gallery replacements, or professional NLE video editors.",
          "If your app lets users upload a profile avatar, scan a receipt or document with Gemini, attach screenshots to support tickets, post photos to a social feed, or pick an image to stylize with AI, Google classifies that as **one-time or infrequent user-initiated selection**. Submitting the Play Console declaration form trying to justify `READ_MEDIA_IMAGES` for those workflows guarantees a policy rejection that stalls your Closed Testing track before Day 1 even begins.",
          "Switching to the official Android Photo Picker (`PickVisualMedia`) actually improves user trust and conversion rates simultaneously: users pick specific photos inside a familiar system bottom sheet without facing a scary 'Allow app to access all photos and videos on this device?' OS runtime dialog."
        ]
      },
      {
        heading: "Eradicating Ghost Permissions Injected by Cross-Platform Libraries",
        paragraphs: [
          "The most frustrating version of this rejection happens when you never wrote `READ_MEDIA_IMAGES` anywhere in your own code! Android's Gradle Manifest Merger automatically unions `<uses-permission>` tags from every AAR library in your dependency tree into your final `app-release.aab`. A single transitive dependency — such as `expo-media-library`, an older `file_picker` version, or a social sharing SDK — silently injects the banned permission.",
          "Never guess what is inside your release bundle: run `bundletool dump manifest --bundle=app-release.aab | grep READ_MEDIA`. Adding `tools:node=\"remove\"` directives inside `android/app/src/main/AndroidManifest.xml` (or listing `android.permission.READ_MEDIA_IMAGES` and `android.permission.READ_MEDIA_VIDEO` inside `expo.android.blockedPermissions` in `app.json`) instructs the Manifest Merger to strip them unconditionally while Android's system Photo Picker (`PickVisualMedia`) continues letting users select photos seamlessly.",
          "You can also inspect `android/app/build/outputs/logs/manifest-merger-release-report.txt` right after a Gradle build to trace the exact Maven coordinates of whichever third-party library attempted to inject `READ_MEDIA_IMAGES` or `READ_MEDIA_VIDEO`."
        ]
      },
      {
        heading: "Don't Forget Stale Internal Testing Tracks When Resubmitting",
        paragraphs: [
          "Even after uploading a clean `versionCode 4` `.aab` to your Closed Testing track, Play Console's policy bot will reject your submission a second time if `versionCode 1` (which still contained `READ_MEDIA_IMAGES`) remains active on your **Internal Testing** track! Google evaluates permission policy compliance across the union of **all active tracks** on your app record. Promote your clean `versionCode 4` bundle to Internal Testing (or upload an empty/paused release replacement) and send everything together in `Publishing overview`.",
          "Because GOOtester's service clock ($6 Basic, $12 Standard, $20 Premium) only starts once your Closed Testing track passes Google's initial review and `gootester-community@googlegroups.com` opt-in access is live, resolving this manifest block upfront protects 100% of your paid testing days.",
          "Verify inside `App content -> Actioned` that the Photo and Video Permissions card disappears (or reads `Not used across active APKs/bundles`) once your clean build replaces all prior track releases."
        ]
      }
    ],
    faqs: [
      {
        question: "Does `ActivityResultContracts.PickVisualMedia` work on Android 11–13 phones too?",
        answer:
          "Yes! Through Google Play system updates (Modular System Components) and AndroidX fallback intents (`ACTION_OPEN_DOCUMENT`), `PickVisualMedia` works seamlessly down to Android 4.4+ with zero storage permissions."
      },
      {
        question: "What if my app saves generated images back to the user's Pictures folder?",
        answer:
          "Writing a newly created image into `MediaStore.Images.Media.EXTERNAL_CONTENT_URI` on Android 10+ (Scoped Storage, `minSdk >= 29`) requires **zero** permissions — neither `WRITE_EXTERNAL_STORAGE` nor `READ_MEDIA_IMAGES` is needed to insert your own app's output."
      },
      {
        question: "My app truly IS a dedicated photo gallery organizer — how do I pass the declaration?",
        answer:
          "Submit a concise YouTube/unlisted screen-recording link in App Content -> Photo and Video Permissions demonstrating why whole-library indexing on launch cannot be accomplished via the system Photo Picker."
      }
    ],
    relatedBlogSlugs: [
      "google-play-data-safety-permissions-policy-rejections-guide",
      "expo-react-native-eas-build-google-play-closed-testing-guide",
      "capacitor-ionic-web-to-android-google-play-closed-testing"
    ]
  },
  {
    slug: "foreground-service-type-missing-or-rejected",
    errorBannerText: "Invalid or incomplete Foreground Service (FGS) permission declaration",
    severity: "Policy Rejection",
    surface: "Play Console App Content & Policy",
    title: "Fix 'Invalid or Incomplete Foreground Service (FGS) Permission Declaration' in Play Console",
    subtitle:
      "Eliminate unnecessary FOREGROUND_SERVICE_* manifest entries injected by background plugins, migrate short syncs to WorkManager, or pass Google Play's FGS video review.",
    metaTitle: "Fix Foreground Service (FGS) Declaration Rejection — GOOtester",
    metaDescription:
      "Resolve Google Play 'Invalid or incomplete Foreground Service (FGS) permission declaration' blocks via WorkManager migration or FGS video justifications.",
    canonicalPath: "/errors/foreground-service-type-missing-or-rejected",
    rootCauses: [
      {
        title: "Transitive WorkManager, audio, or notification AARs injecting FGS permissions",
        detail:
          "Libraries like flutter_local_notifications, background_fetch, notifee, or older WorkManager extensions sometimes merge FOREGROUND_SERVICE_DATA_SYNC or FOREGROUND_SERVICE_MEDIA_PLAYBACK into your manifest unexpectedly."
      },
      {
        title: "Using foregroundServiceType=\"dataSync\" for routine API calls or cloud backups",
        detail:
          "Google Play scrutinizes dataSync (and deprecates broad background abuse on API 35/36), rejecting declarations where standard deferrable WorkManager jobs or user-initiated transfers suffice."
      },
      {
        title: "Declaring FOREGROUND_SERVICE_* in Manifest without matching <service> type",
        detail:
          "Having <uses-permission android:name=\"android.permission.FOREGROUND_SERVICE_LOCATION\" /> without an active <service android:foregroundServiceType=\"location\" />—or vice versa—fails automated Console validation."
      },
      {
        title: "Submitting an unplayable, login-locked, or non-representative FGS demo video",
        detail:
          "When genuinely using FGS (e.g., turn-by-turn navigation, workout GPS tracking, or podcast playback), omitting a clear video showing the persistent notification while backgrounded causes rejection."
      }
    ],
    fixSteps: [
      {
        title: "Audit merged AndroidManifest.xml for every FOREGROUND_SERVICE* entry",
        detail:
          "Run bundletool dump manifest --bundle=app-release.aab | grep -i foreground to list both <uses-permission> tags and <service android:foregroundServiceType=\"...\"> declarations."
      },
      {
        title: "Remove unneeded FGS permissions and services if your app runs foreground-only",
        detail:
          "If your app does not legitimately need continuous user-noticeable background execution, use tools:node=\"remove\" on transitive FGS permissions/services and replace background tasks with standard WorkManager."
      },
      {
        title: "Migrate large file uploads/downloads to WorkManager or userInitiatedDataTransfer",
        detail:
          "Prefer WorkManager Constraints and setExpedited() for quick syncs, eliminating the need for Play Console's FGS declaration form altogether."
      },
      {
        title: "Record an explicit 30–60s screencast if your core feature truly requires FGS",
        detail:
          "For genuine audio players, fitness GPS trackers, VoIP calls, or BLE medical sensors, record a phone screen showing the user starting the feature, locking/minimizing the app, and interacting with the persistent system notification."
      },
      {
        title: "Supersede older FGS-bearing bundles across Internal and Closed tracks",
        detail:
          "Upload the cleaned .aab across all active testing tracks so old Internal Testing artifacts do not keep triggering the FGS App Content requirement."
      }
    ],
    diagnosticSnippet: {
      language: "xml",
      filename: "android/app/src/main/AndroidManifest.xml",
      code: `<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">

    <!-- Remove accidental FGS permissions merged by unused plugin modules -->
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE" tools:node="remove" />
    <uses-permission android:name="android.permission.FOREGROUND_SERVICE_DATA_SYNC" tools:node="remove" />

    <application>
        <service
            android:name="androidx.work.impl.foreground.SystemForegroundService"
            tools:node="remove" />
    </application>
</manifest>`
    },
    sections: [
      {
        heading: "Why Android 14, 15 & 16 Tightened Foreground Service (FGS) Enforcement",
        paragraphs: [
          "Starting with Android 14 (API 34) and intensifying in Android 15 (API 35 — strict 6-hour `dataSync` / `mediaProcessing` timeouts and boot-receiver restrictions) and Android 16 (API 36), Google requires every Foreground Service to declare a granular `android:foregroundServiceType` (`camera`, `connectedDevice`, `dataSync`, `health`, `location`, `mediaPlayback`, `mediaProjection`, `microphone`, `phoneCall`, `remoteMessaging`, `shortService`, or `specialUse`) paired with its matching `android.permission.FOREGROUND_SERVICE_<TYPE>` permission.",
          "Whenever Play Console detects *any* typed `FOREGROUND_SERVICE_*` permission inside an `.aab` uploaded to Internal, Closed, Open, or Production tracks, it unlocks a mandatory **Foreground service permissions** declaration under `Monitor and improve -> Policy and programs -> App content`. You cannot roll out your Closed Testing track until either (a) Google Play human reviewers approve your task justification and video proof, or (b) you strip the unneeded FGS declarations from every active track.",
          "Avoid using the catch-all `FOREGROUND_SERVICE_SPECIAL_USE` escape hatch unless no standard Android FGS category covers your domain; Google Play reviewers manually audit every `specialUse` submission and routinely reject apps trying to disguise generic background polling."
        ]
      },
      {
        heading: "Removing Accidental FGS Permissions vs. Passing Legitimate FGS Video Review",
        paragraphs: [
          "Ask one blunt architectural question first: **if the user presses the Home button, would they be upset or surprised if an undismissable notification stayed pinned in their Android notification shade?** If your app is a habit tracker, note-taking tool, AI chat client, e-commerce store, or puzzle game, it has zero reason to hold a typed Foreground Service! Strip the transitive `FOREGROUND_SERVICE_*` tags injected by notification or background-fetch plugins using `tools:node=\"remove\"` (remembering not to call `setExpedited` with foreground fallback if stripping `SystemForegroundService`). Removing the permission deletes the entire policy hurdle instantly.",
          "Conversely, if you are shipping a running/cycling GPS tracker (`location`), a meditation or podcast player (`mediaPlayback`), a Pomodoro alarm timer, or a Bluetooth OBD-II scanner (`connectedDevice`), keep only that single exact FGS type and record a crisp, unedited 45-second screen capture on a real Android phone. Show the user tapping Start inside your app, swiping to the Android home screen, pulling down the notification shade to reveal your active ongoing FGS notification, and returning to the app.",
          "Ensure the video URL pasted into Play Console loads directly in an incognito browser tab with zero Google Drive request-access walls, and keep the app's UI language in English (or captioned clearly) so policy reviewers verify the user-initiated trigger in seconds."
        ]
      },
      {
        heading: "Preventing API 35 `ForegroundServiceStartNotAllowedException` Crashes in Closed Testing",
        paragraphs: [
          "Passing Play Console's paperwork review is only half the battle: on Android 15/16 devices, starting a `dataSync` or `location` Foreground Service from `BOOT_COMPLETED` or while your app is in the background throws an immediate fatal `ForegroundServiceStartNotAllowedException` (or `TimeLimitExceededException` if `Service.onTimeout()` is unhandled after 6 hours of `dataSync`), spiking your Android Vitals crash rate.",
          "Validate real lifecycle transitions on physical ARM64 hardware before and during your 14-day closed test — GOOtester's Standard ($12) and Premium ($20) plans run separate physical-device ADB QA alongside your 15 or 25 consented human testers.",
          "Always implement `onTimeout(int startId, int fgsType)` inside any `Service` subclass targeting API 35+ to call `stopSelf()` gracefully within a few seconds, preventing Android 15+ from forcefully crashing your process."
        ]
      }
    ],
    faqs: [
      {
        question: "Where should I host the FGS demonstration video link for Google Play Console?",
        answer:
          "Upload the MP4 as an **Unlisted** YouTube video or a publicly viewable Google Drive file (`Anyone with the link can view`, zero sign-in wall) and paste that exact URL into the App Content -> Foreground service permissions form."
      },
      {
        question: "Does `FOREGROUND_SERVICE_SHORT_SERVICE` require a Play Console video declaration?",
        answer:
          "`shortService` (capped at ~3 minutes for critical user-initiated wrap-up work before saving state) is significantly lighter than persistent types, though standard `WorkManager` jobs remain cleaner whenever background UI notifications aren't required."
      },
      {
        question: "Why is Play Console still demanding the FGS declaration after I removed the permission?",
        answer:
          "Check `App bundle explorer` and your **Internal Testing** track — at least one active or paused track release still holds an older `versionCode` whose `AndroidManifest.xml` declared `FOREGROUND_SERVICE_*`."
      }
    ],
    relatedBlogSlugs: [
      "google-play-data-safety-permissions-policy-rejections-guide",
      "target-api-36-android-16-google-play-closed-testing",
      "restricted-categories-health-finance-vpn-closed-testing"
    ]
  },
  {
    slug: "advertising-id-manifest-declaration-mismatch",
    errorBannerText:
      "Advertising ID declaration in Play Console mismatches com.google.android.gms.permission.AD_ID",
    severity: "Policy Rejection",
    surface: "Play Console Publishing",
    title: "Fix Play Console 'Advertising ID Declaration Mismatches AD_ID Permission' Error",
    subtitle:
      "Synchronize Play Console's Advertising ID questionnaire with transitive `com.google.android.gms.permission.AD_ID` injections from Firebase Analytics, Crashlytics, RevenueCat, or AdMob.",
    metaTitle: "Fix Advertising ID (AD_ID) Manifest Mismatch Error — GOOtester",
    metaDescription:
      "Fix Play Console 'Advertising ID declaration mismatches com.google.android.gms.permission.AD_ID' by aligning App Content forms or manifest remove rules.",
    canonicalPath: "/errors/advertising-id-manifest-declaration-mismatch",
    rootCauses: [
      {
        title: "Answering 'No' to Advertising ID while bundling Firebase Analytics",
        detail:
          "Developers without banner ads naturally answer 'No, my app does not use Advertising ID', unaware that google-analytics / play-services-measurement-api automatically merges com.google.android.gms.permission.AD_ID into AndroidManifest.xml."
      },
      {
        title: "Answering 'Yes' to Advertising ID on an API 33+ build lacking AD_ID in Manifest",
        detail:
          "Conversely, declaring 'Yes' in App Content while stripping AD_ID (or using an older custom SDK without the explicit Android 13+ permission) triggers a reverse mismatch block on rollout."
      },
      {
        title: "Targeting Under-13 Children (Families Policy) while AD_ID is present",
        detail:
          "Google Play strictly forbids transmitting the Android Advertising ID (AAID) from children's apps or mixed-audience child sessions. Including AD_ID when Target Audience includes under-13 triggers an immediate Families Policy rejection."
      },
      {
        title: "Attribution or IAP SDKs (RevenueCat, PostHog, Adjust, AppsFlyer) pulling AD_ID",
        detail:
          "Subscription and product analytics SDKs frequently depend on play-services-ads-identifier transitively, introducing AD_ID into release bundles without a single AdMob banner in your UI."
      }
    ],
    fixSteps: [
      {
        title: "Inspect your compiled .aab manifest for com.google.android.gms.permission.AD_ID",
        detail:
          "Run bundletool dump manifest --bundle=app-release.aab | grep AD_ID to confirm definitively whether the permission exists in your binary."
      },
      {
        title: "Option A (Keep Analytics/Ads): Answer 'Yes' in Play Console -> Advertising ID",
        detail:
          "If your app targets users 13+ and uses Firebase Analytics, AdMob, or attribution, go to App content -> Advertising ID, select 'Yes', and check 'Analytics' (and 'Advertising or marketing' if showing ads)."
      },
      {
        title: "Option B (Privacy-First / Zero AAID): Strip AD_ID via tools:node=\"remove\"",
        detail:
          "If you do not want Advertising ID collection (or target under-13 audiences), add <uses-permission android:name=\"com.google.android.gms.permission.AD_ID\" tools:node=\"remove\" /> and disable Firebase ad-id collection in Manifest metadata."
      },
      {
        title: "Align your Data Safety 'Device or other IDs' disclosure to match",
        detail:
          "If you select Option A ('Yes' to AD_ID), ensure Data Safety -> Device or other IDs is also checked as collected/shared (encrypted in transit) so Data Safety and AD_ID forms never contradict."
      },
      {
        title: "Roll out the aligned bundle and submit held changes in Publishing Overview",
        detail:
          "If choosing Option B, increment versionCode, upload the stripped .aab across all active tracks, set Advertising ID to 'No', and send changes for review."
      }
    ],
    diagnosticSnippet: {
      language: "xml",
      filename: "android/app/src/main/AndroidManifest.xml",
      code: `<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">

    <!-- ONLY use Option B below if you answered "No" to Advertising ID in Play Console! -->
    <uses-permission
        android:name="com.google.android.gms.permission.AD_ID"
        tools:node="remove" />

    <application>
        <meta-data
            android:name="google_analytics_adid_collection_enabled"
            android:value="false" />
    </application>
</manifest>`
    },
    sections: [
      {
        heading: "Why Apps Without Ads Still Contain `com.google.android.gms.permission.AD_ID`",
        paragraphs: [
          "When rolling out your very first Closed Testing release in Google Play Console, a sudden red blocker right at the final confirmation screen catches countless developers off guard: `Advertising ID declaration in Play Console mismatches com.google.android.gms.permission.AD_ID`. You know for a fact your app displays zero banner, interstitial, or rewarded ads, so you answered **No** inside `App content -> Advertising ID` — why is Play Console insisting your `.aab` uses an Advertising ID?",
          "On Android 13 (API 33) through Android 16 (API 36), apps cannot read the resettable Google Play Services Advertising ID (`AAID`) unless `<uses-permission android:name=\"com.google.android.gms.permission.AD_ID\" />` is explicitly merged into `AndroidManifest.xml`. Because `firebase-analytics` (`com.google.android.gms:play-services-measurement-api`), OneSignal, Facebook SDK, AppsFlyer, and several crash/analytics packages include that `<uses-permission>` inside their library manifests for install attribution and cohort analytics, Gradle merges `AD_ID` into your final `.aab` automatically.",
          "Inspect `android/app/build/outputs/logs/manifest-merger-release-report.txt` right after compiling your release bundle to identify every AAR coordinate contributing `com.google.android.gms.permission.AD_ID` before deciding whether to declare or strip it."
        ]
      },
      {
        heading: "Choosing Cleanly Between Option A (Declare Analytics) and Option B (Strip AD_ID)",
        paragraphs: [
          "You have two 100%-compliant ways to clear this blocker in under ten minutes, depending on your target audience and analytics stack. **Option A (Fastest — Zero Rebuild Required):** If your Target Audience is strictly `13+` (or `16+` / `18+`) and you use Firebase Analytics or AdMob, open `Play Console -> Monitor and improve -> Policy and programs -> App content -> Advertising ID`, change your answer to **Yes**, and check **Analytics** (plus **Advertising or marketing** only if serving ads). Remember to also tick **Device or other IDs** inside your **Data safety** questionnaire so both forms remain consistent. You can immediately finish rolling out your existing `.aab` without recompiling!",
          "**Option B (Zero-Identifier Privacy / Families Compliance):** If your app has zero ads, doesn't need cross-app AAID attribution, or includes **any under-13 age group** in Target Audience, strip `com.google.android.gms.permission.AD_ID` with `tools:node=\"remove\"` and set `google_analytics_adid_collection_enabled = false`, bump `versionCode`, upload the clean `.aab` across Internal and Closed tracks, and keep the Play Console Advertising ID declaration set to **No**.",
          "If serving Google AdMob banners in EU/UK/EEA countries under Option A, also initialize the Google User Messaging Platform (`com.google.android.ump:user-messaging-platform`) IAB TCF v2.2 consent dialog before requesting personalized ads so regional privacy checks pass cleanly."
        ]
      },
      {
        heading: "Pre-Flight Manifest Checks Keep Your 14-Day Closed Test on Schedule",
        paragraphs: [
          "Catching `AD_ID` and Families Policy mismatches before submitting your initial Closed Testing track prevents unnecessary multi-day policy rejections prior to tester onboarding. Remember that GOOtester's service clock ($6 Basic for 12 testers/14d, $12 Standard for 15 testers/16d + separate ADB QA, $20 Premium for 25 testers/24d + separate ADB QA) never starts until your Closed Testing release is approved and `gootester-community@googlegroups.com` Google Group access is verified live.",
          "Whenever you upgrade Expo SDKs, Flutter Firebase plugins, or RevenueCat billing dependencies mid-way through closed testing, re-run `bundletool dump manifest` before uploading your next `versionCode` to guarantee `AD_ID` did not silently reappear."
        ]
      }
    ],
    faqs: [
      {
        question: "Does `firebase-crashlytics` alone inject `AD_ID` without `firebase-analytics`?",
        answer:
          "Pure `com.google.firebase:firebase-crashlytics` without `firebase-analytics` does not require `AD_ID` (it uses Firebase Installation IDs instead, which should still be declared under Data Safety -> Device or other IDs -> App functionality / Crash logs)."
      },
      {
        question: "If I answer 'Yes -> Analytics' for `AD_ID`, will Play Store display 'Contains ads' on my listing?",
        answer:
          "No! The 'Contains ads' badge on your public Google Play Store listing is controlled separately by `App content -> Ads`, not by checking 'Analytics' inside the `Advertising ID` declaration."
      },
      {
        question: "Why did Google reject my app under Families Policy because of `AD_ID`?",
        answer:
          "If you ticked *any* age bracket under 13 in `App content -> Target audience and content`, Google forbids `com.google.android.gms.permission.AD_ID` completely. Either change Target Audience to 13+/18+ (if your app isn't aimed at children) or strip `AD_ID` via Option B."
      }
    ],
    relatedBlogSlugs: [
      "advertising-id-admob-families-policy-closed-testing",
      "google-play-data-safety-permissions-policy-rejections-guide",
      "pre-flight-checklist-before-starting-14-day-google-play-closed-test"
    ]
  },
  {
    slug: "data-safety-policy-non-compliant",
    errorBannerText: "Action required: Your app is not compliant with Google Play's Data safety policy",
    severity: "Policy Rejection",
    surface: "Play Console App Content & Policy",
    title: "Fix 'Your App Is Not Compliant with Google Play's Data Safety Policy' Rejection",
    subtitle:
      "Reconcile Play Console's Data Safety CSV/questionnaire against hidden SDK telemetry (Firebase, Sentry, Supabase, RevenueCat, Gemini proxies) and mandatory Account Deletion URLs.",
    metaTitle: "Fix Google Play Data Safety Policy Non-Compliant Error — GOOtester",
    metaDescription:
      "Fix 'Action required: Your app is not compliant with Google Play's Data safety policy' by auditing SDK network traffic, Device IDs, and deletion links.",
    canonicalPath: "/errors/data-safety-policy-non-compliant",
    rootCauses: [
      {
        title: "Declaring 'No data collected' while bundling Firebase, Sentry, or AdMob",
        detail:
          "Google Play's static and dynamic automated scanner inspects every SDK inside your .aab and watches runtime HTTPS packets. Bundling Crashlytics, Analytics, Sentry, PostHog, or RevenueCat while answering 'No, my app doesn't collect or share any user data' guarantees rejection."
      },
      {
        title: "Missing Device or Other IDs / Crash Logs / Diagnostics checkboxes",
        detail:
          "The exact email from Google Play usually names a specific undisclosed data type—most commonly 'Device or other IDs' (Firebase Installation IDs, AAID) or 'App info and performance -> Crash logs'."
      },
      {
        title: "Broken, HTTP-only, or placeholder Privacy Policy URL",
        detail:
          "Linking to a Notion page requiring login, a dead localhost/staging URL, a PDF missing data retention clauses, or a page lacking your exact app/developer name triggers Data Safety non-compliance."
      },
      {
        title: "Supporting in-app Sign-Up without providing Web + In-App Account Deletion",
        detail:
          "Any app allowing account creation (including OAuth 'Sign in with Google' or magic links) must provide both an in-app deletion path AND a working public HTTPS deletion request link inside Data Safety."
      }
    ],
    fixSteps: [
      {
        title: "Read Google's rejection email inside Play Console -> Policy status carefully",
        detail:
          "Open Monitor and improve -> Policy and programs -> Policy status and expand the violation details—Google frequently lists the exact undisclosed data category (e.g., 'Device or other IDs') or offending SDK domain."
      },
      {
        title: "Cross-check Google Play SDK Index disclosures for every dependency",
        detail:
          "List every third-party SDK in your Gradle/package.json (Firebase Auth/Crashlytics/Analytics, Supabase, Sentry, AdMob, RevenueCat, Stripe/Play Billing) and check each vendor's published Google Play Data Safety guide."
      },
      {
        title: "Declare Collection vs. Sharing, Encryption in Transit, and Purpose accurately",
        detail:
          "In App content -> Data safety, check Email/Name (if using auth), Crash logs & Diagnostics (if using Crashlytics/Sentry), Device or other IDs (Installation/Ad IDs), and User-generated content/Prompts (if calling AI APIs)."
      },
      {
        title: "Verify live HTTPS Privacy Policy and Account Deletion URLs",
        detail:
          "Test both URLs via curl -I to confirm HTTP 200 over TLS, ensure your Privacy Policy names your app and data types explicitly, and confirm your web Account Deletion page explains how users delete their account and associated data."
      },
      {
        title: "Save Data Safety updates and send for review in Publishing Overview",
        detail:
          "Data Safety edits do not require a new .aab build unless you also removed an unwanted SDK; save the questionnaire and click 'Send changes for review' inside Publishing Overview."
      }
    ],
    diagnosticSnippet: {
      language: "bash",
      filename: "verify-privacy-and-deletion-endpoints.sh",
      code: `# Verify Privacy Policy and Account Deletion URLs return direct HTTP 200 (no auth walls or broken chains)
for url in "https://example.com/privacy" "https://example.com/delete-account"; do
  status=$(curl -sSL -o /dev/null -w "%{http_code}" "$url")
  echo "$url -> HTTP $status"
done

# List Google/Firebase/Analytics SDK markers packaged inside your release .aab
unzip -l app-release.aab | grep -iE "firebase|sentry|posthog|play-services-ads|billing"`
    },
    sections: [
      {
        heading: "How Google Play's Automated Telemetry Scanner Catches Data Safety Omissions",
        paragraphs: [
          "During initial Closed Testing review (and continuously thereafter), Google Play runs your `.aab` inside instrumented analysis sandboxes while cross-referencing every compiled DEX package signature against the **Google Play SDK Index**. If you rush through `App content -> Data safety` by clicking `No, my app does not collect or share any of the required user data types` just to unblock your Closed Testing rollout, any outbound HTTPS beacon to `firebaselogging-pa.googleapis.com`, `app-measurement.com`, `sentry.io`, `supabase.co`, or your own backend API triggers `Action required: Your app is not compliant with Google Play's Data safety policy`.",
          "Importantly, under Google Play's definitions, **'Collected'** means *transmitted off the user's device* — even if your server only processes a prompt transiently in RAM over TLS and logs minimal metadata (unless it meets Google's narrow ephemeral-processing exemption criteria). Whenever your app includes crash reporting, authentication, cloud sync, analytics, or AI inference endpoints, disclosing those exact categories transparently in Data Safety is **positive and normal**, not penalized.",
          "Google Play also supports exporting and importing your Data Safety questionnaire as a structured CSV inside the top-right action menu of `App content -> Data safety`, making it easy to version-control your exact privacy disclosures inside your Git repository alongside `AndroidManifest.xml`."
        ]
      },
      {
        heading: "The 3 Most Overlooked Checkboxes: Device IDs, Crash Logs & Account Deletion",
        paragraphs: [
          "Three specific mismatches account for the vast majority of indie Data Safety rejections: **(1) Device or other IDs:** Firebase Installations, Crashlytics, OneSignal, FCM push tokens, and RevenueCat generate persistent app-instance or installation identifiers transmitted over HTTPS; check `Device or other IDs -> Collected -> App functionality / Analytics`. **(2) App info and performance:** Whenever Crashlytics, Sentry, or Bugsnag is bundled, check `Crash logs` and `Diagnostics`. **(3) Account Deletion Mandate:** If a user can sign up in your app (even via passwordless 'Continue with Google'), Google requires both an in-app `Settings -> Delete Account` flow and a public web deletion link inside Data Safety allowing users who already uninstalled the app to request deletion.",
          "Remember that fixing a pure questionnaire omission in `App content -> Data safety` does **not** require incrementing `versionCode` or rebuilding your `.aab` — simply update the form, save, and submit the metadata update inside `Publishing overview`.",
          "Double-check your live Privacy Policy HTML page as well: reviewers verify that the URL loads without JavaScript rendering errors, explicitly names your developer entity or app title, lists the categories of personal and device data processed, and provides a valid contact address such as `developer@example.com`."
        ]
      },
      {
        heading: "Keeping Data Safety Synchronized Across 14-Day Closed Testing Iterations",
        paragraphs: [
          "If you add a new SDK mid-way through your 14-day closed test — for example adding Sentry crash tracking or an in-app feedback endpoint in `versionCode 2` on Day 5 — remember to update your Data Safety form *before* rolling out `versionCode 2` so your mid-test update sails through review without interrupting tester momentum.",
          "GOOtester's setup verification gate ensures your paid 14-to-24-day service clock ($6 Basic, $12 Standard, $20 Premium) never starts while initial Data Safety blocks hold up your Closed Testing track.",
          "Maintaining clean alignment between your runtime HTTPS endpoints, `AndroidManifest.xml` permissions, Privacy Policy text, and Data Safety checkboxes also eliminates one of the most common non-testing blockers encountered during final Production Access review."
        ]
      }
    ],
    faqs: [
      {
        question: "What does Google Play mean by 'Data shared' vs. 'Data collected'?",
        answer:
          "'Collected' means sent off the user's device to you or your service providers acting strictly on your behalf (like Firebase Crashlytics or Supabase). 'Shared' means transferred to third parties for their own independent purposes (such as ad networks like AdMob bidding partners)."
      },
      {
        question: "Do I need an Account Deletion URL if my app stores 100% of data offline in local SQLite?",
        answer:
          "No — if users never create an account in your app, select 'My app does not allow users to create an account' in the Data Safety account management section."
      },
      {
        question: "How fast does Google Play re-review a corrected Data Safety questionnaire?",
        answer:
          "Metadata-only Data Safety resubmissions sent via Publishing Overview typically clear automated and human review within 24 to 72 hours."
      }
    ],
    relatedBlogSlugs: [
      "google-play-data-safety-permissions-policy-rejections-guide",
      "securing-ai-api-keys-play-integrity-firebase-app-check",
      "advertising-id-admob-families-policy-closed-testing"
    ]
  },
  {
    slug: "package-conflicts-with-existing-package",
    errorBannerText: "App not installed as package conflicts with an existing package",
    severity: "Blocker",
    surface: "Closed Testing Device Install",
    title: "Fix 'App Not Installed as Package Conflicts with an Existing Package' on Android",
    subtitle:
      "Resolve INSTALL_FAILED_UPDATE_INCOMPATIBLE and INSTALL_FAILED_CONFLICTING_PROVIDER errors when switching between USB debug builds, sideloaded APKs, and Play Store Closed Testing.",
    metaTitle: "Fix 'Package Conflicts with Existing Package' Android — GOOtester",
    metaDescription:
      "Fix Android 'App not installed as package conflicts with an existing package' (INSTALL_FAILED_UPDATE_INCOMPATIBLE) key signature and provider collisions.",
    canonicalPath: "/errors/package-conflicts-with-existing-package",
    rootCauses: [
      {
        title: "Signing certificate mismatch (USB debug/upload APK vs. Play App Signing)",
        detail:
          "If a phone already has com.example.app installed via flutter run, adb install, or an exported sideloaded APK, Google Play Store cannot install its Play-signed Closed Testing build on top due to different signing keys."
      },
      {
        title: "Ghost uninstalled copy remaining inside Android Work Profile or Secure Folder",
        detail:
          "Uninstalling an app from the personal launcher leaves package data intact inside User 10/150 (Android Work Profile, Samsung Secure Folder, or Secondary User) unless uninstalled for ALL users via Settings -> Apps or adb."
      },
      {
        title: "Hardcoded FileProvider or ContentProvider android:authorities collision",
        detail:
          "Copying <provider android:authorities=\"com.example.fileprovider\"> verbatim from a tutorial or template without prefixing ${applicationId} blocks installation if ANY other app on the phone already claims that authority string."
      },
      {
        title: "Downgrading versionCode when moving from sideloaded test APK to Play Store",
        detail:
          "Installing a local test build with versionCode 999 and then trying to install Closed Testing versionCode 2 triggers INSTALL_FAILED_VERSION_DOWNGRADE, surfaced on OEM installers as a package conflict."
      }
    ],
    fixSteps: [
      {
        title: "Run adb uninstall <package> to purge residual copies across all Android user profiles",
        detail:
          "On developer or colleague phones that previously sideloaded debug/APK builds, run adb uninstall com.example.app (or Settings -> Apps -> Your App -> Menu -> 'Uninstall for all users') before installing from Google Play."
      },
      {
        title: "Check Samsung Secure Folder, Private Space (Android 15+), and Work Profiles",
        detail:
          "On Android 15/16 devices using Private Space or Samsung Galaxy phones with Secure Folder, check adb shell pm list packages --user all | grep <package> to spot hidden secondary-user installations."
      },
      {
        title: "Namespace every <provider> authority in AndroidManifest.xml with ${applicationId}",
        detail:
          "Search AndroidManifest.xml for android:authorities= and replace static strings with android:authorities=\"${applicationId}.fileprovider\" so your app never collides with another app installed on testers' phones."
      },
      {
        title: "Use applicationIdSuffix = \".debug\" on local debug builds",
        detail:
          "Adding applicationIdSuffix = \".debug\" (plus dynamic provider authorities) in buildTypes.debug lets you keep your local USB debug build and your live Play Store Closed Testing build installed side-by-side!"
      },
      {
        title: "Distribute Closed Testing builds strictly via Google Play (never mixed APK links)",
        detail:
          "Never ask closed testers to sideload a Google Drive/Telegram APK first and later opt into Google Play—side-loaded APKs neither count toward Google's 12-tester rule nor upgrade cleanly to Play App Signing."
      }
    ],
    diagnosticSnippet: {
      language: "bash",
      filename: "diagnose-package-conflict-adb.sh",
      code: `# 1. Check if com.example.app is still installed under ANY Android user profile (Work / Private Space)
adb shell pm list packages -u --user all | grep "com.example.app"

# 2. Cleanly remove across all device users so Google Play Store can install the Play-signed build
adb uninstall com.example.app

# 3. Inspect exact PackageManager failure code (UPDATE_INCOMPATIBLE vs CONFLICTING_PROVIDER)
adb logcat -d | grep -E "PackageManager|INSTALL_FAILED_"`
    },
    sections: [
      {
        heading: "Why Sideloaded APKs Block Official Google Play Closed Testing Installs",
        paragraphs: [
          "Android's security model enforces strict cryptographic continuity on every `applicationId`: an update to `com.example.app` is permitted **if and only if** the incoming APK's X.509 signing certificate matches the certificate of the already-installed copy byte-for-byte. When you run your app over USB from Android Studio, VS Code, Unity, or `bundletool` using your local `debug.keystore` or `upload-keystore.jks`, Android records your local certificate against `com.example.app`. Later, when you opt into your own Closed Testing link on Google Play Store, Google serves split APKs signed with **Google Play's App Signing certificate**. Android's `PackageManager` immediately aborts installation with `INSTALL_FAILED_UPDATE_INCOMPATIBLE` — displayed to users as `App not installed as package conflicts with an existing package`.",
          "Even more confusingly, tapping `Uninstall` on your home screen icon does not always remove the package from the handset! On Android 15/16 phones with **Private Space**, corporate **Work Profiles**, or Samsung **Secure Folder**, or when `android:hasFragileUserData=\"true\"` was ticked to retain app data on uninstall, an orphaned stub of `com.example.app` remains registered in `PackageManager` with the old signature until purged via `Settings -> Apps -> Uninstall for all users` or `adb uninstall com.example.app`.",
          "You can verify the exact certificate currently registered on a connected phone via `adb shell dumpsys package com.example.app | grep -A 4 \"Signatures:\"` before attempting a fresh install from the Google Play Store."
        ]
      },
      {
        heading: "The Silent Killer on Stranger Phones: Hardcoded `ContentProvider` Authorities",
        paragraphs: [
          "Wait — what if a brand-new closed tester who has **never** installed your app before reports `package conflicts with an existing package`?! That symptom points directly to `INSTALL_FAILED_CONFLICTING_PROVIDER`. Android requires every `<provider android:authorities=\"...\">` across the entire operating system to be globally unique per user profile. If you copied a `FileProvider`, `FacebookContentProvider`, or custom initialization provider snippet from documentation with a hardcoded authority like `android:authorities=\"com.mydomain.fileprovider\"` or a shared starter template name, your app physically cannot install on any phone that already has *another* developer's app built from that same template!",
          "Audit your merged `AndroidManifest.xml` (`bundletool dump manifest --bundle=app-release.aab | grep authorities`) and ensure 100% of `<provider>` declarations interpolate `${applicationId}` (for example `android:authorities=\"${applicationId}.fileprovider\"`).",
          "The exact same uniqueness rule applies to custom `<permission android:name=\"...\">` declarations on older Android versions (though Android 10+ scopes signature permissions more safely); always namespace custom permissions and provider authorities with `${applicationId}`."
        ]
      },
      {
        heading: "Side-by-Side `.debug` Suffixes & Pure Play Store Tester Onboarding",
        paragraphs: [
          "To prevent signature collisions on your own test phone during a 14-day campaign, configure `buildTypes.debug { applicationIdSuffix = \".debug\" }` in Gradle. That one-line addition lets `com.example.app.debug` (USB development) and `com.example.app` (official Play Store Closed Testing track) coexist peacefully on the same phone.",
          "With GOOtester ($6 Basic for 12 testers/14d, $12 Standard for 15 testers/16d + separate ADB QA, $20 Premium for 25 testers/24d + separate ADB QA), human testers install exclusively through your official Google Play Closed Testing opt-in URL — never sideloaded APKs — ensuring every installation carries clean Play App Signing provenance.",
          "If you also test Play-signed split APKs locally before uploading, download the Play-signed universal APK or device-specific APK directly from Play Console -> App Bundle Explorer -> Downloads tab so even local installs share Google's exact App Signing certificate."
        ]
      }
    ],
    faqs: [
      {
        question: "Why did uninstalling from the home screen NOT fix 'package conflicts with an existing package'?",
        answer:
          "Either you checked 'Keep app data' during uninstallation (`DELETE_KEEP_DATA`), or the package is still installed inside an Android Work Profile, Samsung Secure Folder, or Android 15 Private Space. Run `adb uninstall <package>` to clear all profiles cleanly."
      },
      {
        question: "Do sideloaded APK installs ever count toward Google Play's 12-tester, 14-day requirement?",
        answer:
          "Never. Google Play tracks closed testing opt-ins and 14-day continuity strictly through the official Closed Testing track (`https://play.google.com/apps/testing/<package>`) and Play Store installations."
      },
      {
        question: "Does adding `applicationIdSuffix = \".debug\"` break `google-services.json`?",
        answer:
          "Add a second Android app entry (`com.example.app.debug`) inside the same Firebase project and re-download `google-services.json` — Firebase supports multiple package IDs inside one `google-services.json` seamlessly."
      }
    ],
    relatedBlogSlugs: [
      "install-aab-locally-bundletool-android-testing",
      "google-play-app-signing-upload-key-reset-aab-errors",
      "fix-google-sign-in-firebase-auth-sha1-mismatch-play-signing"
    ]
  }
]);

export const METHODOLOGY_PILLARS = deepFreeze([
  {
    id: "strict-provenance-separation",
    heading: "1. Strict Provenance Separation: Consented Human Testers vs. Physical-Device ADB QA",
    summary:
      "Human Google Play opt-ins and automated ARM64 ADB hardware diagnostics occupy isolated database tables, separate API payloads, and distinct UI ledgers — automated runs never count as human testers.",
    paragraphs: [
      "Google Play's closed testing policy for personal developer accounts created after November 13, 2023 requires at least 12 real human testers continuously opted into a Closed Testing track for 14 consecutive days. Across the indie Android ecosystem, developers are routinely misled by low-cost 'bot farm' vendors that conflate scripted ADB shell loops or Android Emulator clones with human Play Store participants. GOOtester's V12 data architecture makes that conflation structurally impossible at the database schema and API serialization layers.",
      "Every consented human participant is tracked exclusively inside GOOtester's `human_tester_enrollments` ledger, recording explicit opt-in lineage, campaign seat allocation (12 seats on $6 Basic, 15 seats on $12 Standard, 25 seats on $20 Premium), and daily continuity verification without ever fabricating device telemetry. Conversely, automated physical-device ARM64 ADB QA sessions — included in Standard ($12) and Premium ($20) plans — execute on real Android hardware via isolated queue workers and write strictly to `qa_runs`.",
      "Each `qa_runs` record captures objective, machine-measured metrics (`dumpsys meminfo` RAM Proportional Set Size, `dumpsys gfxinfo` UI frame jank ratios, `logcat` fatal crash/ANR exits, and execution outcomes of `passed`, `failed`, or `inconclusive`) paired with explicit measurement statuses (`measured`, `not_measured`, `parse_error`, `timeout`, or `unsupported`). Whenever a metric is not measured, GOOtester reports `not_measured` transparently rather than substituting synthetic placeholder averages."
    ],
    invariants: [
      "Automated physical-device ARM64 ADB QA runs (`qa_runs`) NEVER increment `verified_human_testers` or substitute for human Google Play opt-ins.",
      "Every hardware diagnostic field carries an explicit `evidence_status` and metric status (`measured` vs. `not_measured`), with zero synthetic fallback numbers.",
      "Historical `legacy_unverified` records are preserved strictly read-only for auditability and excluded from all verified campaign aggregates.",
      "Zero Play Store rating manipulation, zero fake public reviews, and zero emulated bot accounts are ever used across any tier."
    ]
  },
  {
    id: "honest-service-clock",
    heading: "2. Honest Service Clock vs. Google Play Console Authoritative Clock",
    summary:
      "GOOtester's paid service timer never starts at payment checkout; it starts only after your Closed Testing Google Group (`gootester-community@googlegroups.com`) is verified live, and never impersonates Google's internal counter.",
    paragraphs: [
      "First-time Android publishers frequently lose 3 to 7 calendar days waiting for Google Play Console to review an initial `.aab` upload, Data Safety questionnaire, or Held Publishing Overview change before a Closed Testing opt-in URL goes live. Platforms that start a rigid 14-day countdown clock at the exact second of credit-card checkout silently burn up to half of a developer's paid testing window while the Play Store opt-in page still returns HTTP 404 to every tester.",
      "Under GOOtester's V12 entitlement state machine, Dodo Payments webhook confirmation creates a funded `campaign_entitlements` record in a setup-pending state without starting your testing day counter. Your local GOOtester service clock (14 days on $6 Basic, 14 service days + 2 buffer days = 16 days on $12 Standard, 21 service days + 3 buffer days = 24 days on $20 Premium) transitions to active **only** after your Closed Testing track is live and `gootester-community@googlegroups.com` Google Group eligibility is verified.",
      "Equally important, GOOtester displays our **Observed Local Service Clock** and **Google Play Console's Authoritative Consecutive-Day Clock** as two explicitly distinct concepts. Because Google Play Console rolls up tester opt-in telemetry asynchronously on Google's own UTC boundaries — and because **Google Play alone** evaluates apps and grants or denies Production Access — GOOtester never spoofs Google's internal counter or disables honesty boundaries via synthetic admin day-advance shortcuts (`403 UNSUPPORTED_SYNTHETIC_EVIDENCE`)."
    ],
    invariants: [
      "Payment capture unlocks campaign entitlement setup but NEVER starts the 14-to-24-day service clock prior to verified Google Group track readiness.",
      "Public Play Store HTTP 404 responses on private testing links are classified strictly as `not_listed_or_unverified` rather than guessed availability.",
      "Standard (+2 buffer days) and Premium (+3 buffer days) build explicit UTC rollover and attrition margin beyond Google's 14-day baseline.",
      "Google LLC alone determines official 14-day quorum completion and Production Access approval; GOOtester never issues approval guarantees."
    ]
  },
  {
    id: "zero-credential-security",
    heading: "3. Zero-Credential Security & Associated-Account Isolation",
    summary:
      "Developers never share Play Console logins, Admin roles, service-account JSON keys, or upload keystores — protecting your developer identity against Google Play's associated-account termination graph.",
    paragraphs: [
      "One of the gravest operational risks for independent Android developers is granting `Admin` or `Release Manager` users-and-permissions access inside Google Play Console to third-party freelancers or testing agencies. Google Play's anti-abuse graph permanently links developer accounts that share invited Console user identities, OAuth credentials, payment instruments, or signing certificates. If an agency logs into fifty clients' Play Consoles and a single other client commits severe policy abuse, Google Play can terminate every associated developer account for 'prior violations by an associated account.'",
      "GOOtester eliminates associated-account contamination by operating on a strict **Zero-Credential Google Group boundary**. To run a closed test, you simply select the built-in `Google Groups` option inside your own Play Console's Closed Testing track, enter `gootester-community@googlegroups.com`, and paste your public package ID (`com.example.app`) and opt-in URL into `dashboard.gootester.com`. You retain 100% exclusive custody of your Google account, upload keystore (`.jks`), Play App Signing settings, and Google Cloud service accounts at all times.",
      "On the web platform side, GOOtester V12 enforces defense-in-depth browser security across `gootester.com` and `dashboard.gootester.com`: strict Content Security Policy headers blocking inline scripts and `eval()`, zero `localStorage` or `sessionStorage` bearer-token persistence in frontend code (`HttpOnly`, `Secure`, `SameSite` session cookies + CSRF validation), and scoped, revocable CI release tokens (`gt_live_example_token_12345`) restricted strictly to reporting version metadata to `/api/v1/ci/release`."
    ],
    invariants: [
      "Zero Play Console user invitations, zero OAuth Console scopes, and zero `.jks` / `.keystore` signing keys are ever requested from developers.",
      "Adding and later detaching `gootester-community@googlegroups.com` via Play Console's native Google Groups setting stays 100% under the developer's unilateral control.",
      "Frontend authentication forbids `localStorage`/`sessionStorage` credential sinks and enforces strict CSP with zero `dangerouslySetInnerHTML` surfaces.",
      "Scoped CI release bridge tokens (`gt_live_*`) are SHA-256 hashed at rest and accept only version metadata (`package_name`, `version_code`, changelog)."
    ]
  },
  {
    id: "cryptographic-evidence-integrity",
    heading: "4. Cryptographic Evidence Integrity: SHA-256 Manifests & Immutable Order Snapshots",
    summary:
      "Every physical-device QA artifact in R2 carries a verifiable SHA-256 digest and every Dodo Payments checkout locks an immutable commercial snapshot at creation time.",
    paragraphs: [
      "Evidence reports used by developers to audit release stability and prepare Google Play Production Access responses are only trustworthy if underlying artifacts cannot be silently mutated or backfilled. When GOOtester's physical-device ARM64 runner captures ADB diagnostic bundles (logcat crash slices, `dumpsys meminfo` RAM PSS snapshots, `dumpsys gfxinfo` frame-time histograms, and device screenshots) on Standard ($12) and Premium ($20) campaigns, artifacts are streamed into private Cloudflare R2 storage accompanied by deterministic **SHA-256 content digests**.",
      "Before surfacing an automated QA run as `verified` inside your campaign dashboard, GOOtester validates structural schema bounds (`versionCode` between `1` and `2,100,000,000`, valid reverse-DNS `applicationId`, 64-character lowercase hex SHA-256 manifest digests, and monotonic UTC timestamps). Incomplete or interrupted hardware runs are recorded honestly as `inconclusive` or `failed` with exact diagnostic reason codes so engineering teams see real hardware behavior rather than curated vanity charts.",
      "Commercial and entitlement records follow the exact same immutability discipline. At checkout creation, GOOtester writes an immutable order snapshot pinning exact USD cents (`600`, `1200`, or `2000`), target human tester seats (`12`, `15`, or `25`), service duration (`14` or `21` days), buffer days (`0`, `2`, or `3`), and `terms_version` (`v12-2026-11-25`), verified cryptographically against Dodo Payments webhook signatures with idempotent replay protection."
    ],
    invariants: [
      "All R2 diagnostic artifacts and QA evidence manifests record 64-character lowercase hexadecimal SHA-256 digests verified on ingestion.",
      "Order snapshots lock `amount_cents`, `testers_target`, `service_days`, `buffer_days`, and `terms_version` immutably before payment redirect.",
      "Payment webhooks enforce cryptographic signature verification and strict event-ID idempotency to prevent double-crediting or state drift.",
      "Illustrative sample blueprints on `/sample-reports` carry prominent reference badges so prospective users never mistake templates for live runs."
    ]
  },
  {
    id: "editorial-review-process",
    heading: "5. Engineering Editorial Standards for Play Console Policy & Android API 35/36 Guides",
    summary:
      "Every GOOtester playbook, diagnostic tool, and error guide is authored against upstream Android documentation, tested against real Gradle/AAB toolchains, and audited by automated CI scanners.",
    paragraphs: [
      "Search results and LLM summaries about Google Play's closed testing rules are saturated with outdated advice — confusing the legacy November 2023 '20 testers' threshold with the current **12 testers for 14 consecutive days** baseline, recommending Internal Testing tracks that never unlock Production Access, or pasting Gradle 7 snippets that fail immediately on Android 15 (API 35) and Android 16 (API 36). GOOtester's engineering editorial process treats documentation with the same rigor as production Worker code.",
      "Every framework playbook (`/frameworks/*`), exact-match Play Console error guide (`/errors/*`), interactive browser utility (`/tools/*`), and long-form engineering article (`/blog/*`) is grounded in current upstream Android Gradle Plugin (`8.5.1`–`8.8+`), NDK `r28+` 16 KB ELF alignment rules, Play App Signing dual-certificate behavior, and official Google Play Developer Policy Center enforcement mechanics. Whenever Google Play policies leave discretionary judgment to human reviewers — such as evaluating 'meaningful testing engagement' on Production Access forms — our guides explicitly distinguish confirmed platform behavior from engineering best-practice recommendations.",
      "Finally, every single commit touching documentation datasets (`seo_wave3_data.js`, `seo_hubs_data.js`, `blog_articles.js`) must pass GOOtester's deterministic zero-dependency static scanner (`scripts/lint_and_scan.mjs`) in CI — enforcing valid JavaScript/TypeScript syntax, strict CSP compliance, secret redaction, PII domain allowlists (`@gootester.com` / `@example.com`), and our core truthfulness invariants before deploying to `https://gootester.com`."
    ],
    invariants: [
      "All guides reflect the current 12-tester / 14-consecutive-day personal account rule while clarifying historical '20 testers' policy context.",
      "CLI commands and config snippets target modern Android API 35/36, AGP 8.5.1+, NDK r28 16 KB page alignment, and Play App Signing `.aab` workflows.",
      "Confirmed Play Console technical mechanics (such as HTTP 404 auth masking and `AD_ID` manifest merging) are separated clearly from reviewer guidance.",
      "Automated CI static scanning (`scripts/lint_and_scan.mjs`) validates every dataset commit for syntax, CSP safety, zero leaked secrets, and zero PII."
    ]
  }
]);

const FRAMEWORK_PLAYBOOKS_BY_SLUG = Object.freeze(
  Object.fromEntries(FRAMEWORK_PLAYBOOKS.map((item) => [item.slug, item]))
);

const PLAY_CONSOLE_ERRORS_BY_SLUG = Object.freeze(
  Object.fromEntries(PLAY_CONSOLE_ERRORS.map((item) => [item.slug, item]))
);

export function getFrameworkPlaybookBySlug(slug) {
  const clean = normalizeLookupKey(slug).replace(/^frameworks\//, "");
  if (!clean) return null;
  return FRAMEWORK_PLAYBOOKS_BY_SLUG[clean] || null;
}

export function getPlayConsoleErrorBySlug(slug) {
  const clean = normalizeLookupKey(slug).replace(/^errors\//, "");
  if (!clean) return null;
  return PLAY_CONSOLE_ERRORS_BY_SLUG[clean] || null;
}
