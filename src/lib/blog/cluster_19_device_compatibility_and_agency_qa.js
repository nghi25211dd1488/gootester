/**
 * GOOtester V12 — SEO/GEO Blog Content Cluster 19:
 * Device Compatibility Diagnostics, Google Play Games on PC & Large Screens,
 * Foreground Service & Background Location Video Declarations, Flutter/Expo R8 ProGuard
 * Release Crash Fixes, Multi-App Agency Closed Testing Runbook & 2026 Indie Launch Master Checklist
 * (Articles 115–120)
 * Domain allowlist enforced: only @gootester.com, @example.com, and gootester-community@googlegroups.com.
 */

export const CLUSTER_19_DEVICE_COMPATIBILITY_AND_AGENCY_QA_ARTICLES = [
  // ============================================================================
  // ARTICLE 115
  // ============================================================================
  {
    slug: "fix-app-not-compatible-with-your-device-closed-testing-play-store",
    title: "Fix App Not Compatible With Your Device in Closed Testing",
    subtitle:
      "Diagnose and eliminate Play Store 'Your device isn't compatible with this version' errors blocking closed testers: audit minSdkVersion, missing arm64-v8a/armeabi-v7a ABI splits, implicit uses-feature manifest filters, and Device Catalog exclusions.",
    directAnswer:
      "Google Play's 'Your device isn't compatible with this version' error in Closed Testing usually stems from high `minSdkVersion`, missing `arm64-v8a` or `armeabi-v7a` ABIs, implicit `<uses-feature android:required=\"true\">` permission flags, or Device Catalog exclusions. Audit your merged manifest with `aapt2`, patch `AndroidManifest.xml`, and ship `versionCode + 1` on your existing track.",
    metaTitle: "Fix App Not Compatible With Your Device — GOOtester",
    metaDescription:
      "Fix 'Your device isn't compatible with this version' in Google Play closed testing: audit minSdk, arm64-v8a ABIs, uses-feature flags & Device Catalog.",
    category: "play-console-troubleshooting",
    categoryLabel: "Play Console Setup & Error Troubleshooting",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    readingTimeMinutes: 8,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Play Console Manifest & ABI Diagnostics"
    },
    tags: [
      "app not compatible with your device closed testing",
      "uses-feature android required false camera gps",
      "missing arm64-v8a armeabi-v7a play store",
      "google play device catalog excluded devices",
      "aapt2 dump badging manifest audit",
      "minsdkversion closed testing testers blocked"
    ],
    heroImage: {
      src: "/assets/blog/fix-app-not-compatible-with-your-device-closed-testing-play-store.svg",
      alt: "Diagnostic funnel showing how minSdkVersion, missing ABI splits, implicit uses-feature requirements, and Device Catalog rules filter out Android closed testers",
      caption: "Tracing every Play Store compatibility filter that turns a live Closed Testing opt-in URL into a blocked device warning."
    },
    diagramImage: {
      src: "/assets/blog/fix-app-not-compatible-with-your-device-closed-testing-play-store-diagram.svg",
      alt: "Android merged manifest inspection pipeline from build.gradle.kts and third-party AARs through aapt2 dump badging to Play Console Device Catalog reach",
      caption: "How third-party library permissions silently inject `uses-implied-feature` locks during Gradle manifest merging."
    },
    keyTakeaways: [
      "Unlike HTTP 404 ('Item not found'), **'Your device isn't compatible with this version'** means the tester successfully reached your Closed Testing track—Play Store's manifest and ABI filter intentionally hid the Install button for their handset.",
      "Declaring permissions such as `CAMERA`, `CALL_PHONE`, `ACCESS_FINE_LOCATION`, or `BLUETOOTH_LE` automatically injects implicit `<uses-feature android:required=\"true\" />` requirements unless you explicitly override each feature with `android:required=\"false\"`.",
      "Setting `minSdk = 31` or higher immediately cuts off a substantial share of Android 10 and 11 physical devices still active across real-world tester pools; keeping `minSdk = 24`–`26` maximizes cohort reach.",
      "Shipping only `x86_64` or accidentally stripping `arm64-v8a` / `armeabi-v7a` via `abiFilters` inside Gradle, Flutter, or Unity blocks mainstream physical smartphones from downloading your `.aab`.",
      "Always inspect **App bundle explorer > Device catalog** and run `aapt2 dump badging` locally before inviting testers; Google Play independently evaluates every Production Access submission after compatibility is resolved."
    ],
    sections: [
      {
        id: "root-causes-device-not-compatible-closed-testing",
        heading: "Why Closed Testers See 'Your Device Isn't Compatible' Even on a Live Track",
        paragraphs: [
          "When your Closed Testing track passes initial Google review (`Available to testers`), `gootester-community@googlegroups.com` is saved under Google Groups, and All Countries are enabled, testers can open your opt-in URL and click **Become a tester**. Yet seconds later on the Play Store listing, the green **Install** button is replaced by a red banner: **'Your device isn't compatible with this version.'**",
          "Because Google Play's **Device catalog** evaluates hardware, OS version, screen geometry, OpenGL/Vulkan level, and CPU architecture directly from your uploaded `.aab` merged manifest, a single misconfigured Gradle property or transitive SDK manifest entry can slash your supported Android device catalog from 14,000+ models down to fewer than 800."
        ],
        table: {
          caption: "6 Play Store Compatibility Filters That Block Closed Testers (and Exact Fixes)",
          headers: [
            "Compatibility Filter",
            "Typical Misconfiguration",
            "Play Store / Device Catalog Symptom",
            "Engineering Fix"
          ],
          rows: [
            [
              "Overly High `minSdkVersion`",
              "`minSdk = 31`–`34` set when `targetSdk = 36` was intended",
              "Blocks all Android 9–11 phones still used by real testers",
              "Lower `minSdk` to `24` (Android 7.0) or `26` (Android 8.0) and guard newer APIs"
            ],
            [
              "Missing Native CPU ABIs",
              "`abiFilters` lists only `armeabi-v7a` or omits `arm64-v8a` / `x86_64`",
              "Modern 64-bit-only phones (Pixel 7+/8/9) or 32-bit handsets rejected",
              "Ship `arm64-v8a` (mandatory) plus `armeabi-v7a` if supporting legacy 32-bit devices"
            ],
            [
              "Implicit `<uses-feature>` Locks",
              "`CAMERA`, `ACCESS_FINE_LOCATION`, or `CALL_PHONE` permission without `required=\"false\"`",
              "Tablets, Wi-Fi-only devices, or phones lacking autofocus/telephony excluded",
              "Add `<uses-feature ... android:required=\"false\" tools:replace=\"android:required\" />`"
            ],
            [
              "Wrong Form-Factor Feature Flag",
              "Merged AAR includes `android.hardware.type.watch` or `android.software.leanback`",
              "All standard Android smartphones excluded from Device Catalog",
              "Remove watch/TV feature declarations from the phone `.aab` manifest"
            ],
            [
              "Strict Graphics / Screen Rules",
              "`glEsVersion=\"0x00030002\"` (GLES 3.2) or `<compatible-screens>` whitelist",
              "Mid-range GPUs and non-standard aspect-ratio phones marked incompatible",
              "Use `glEsVersion=\"0x00030000\"` unless strictly required; delete `<compatible-screens>`"
            ],
            [
              "Manual Device Catalog Exclusions",
              "Developer excluded brands or low-RAM models to mask crashes",
              "Specific Samsung, Xiaomi, or Pixel testers blocked despite valid manifest",
              "Clear manual rules under Reach and devices > Device catalog and fix root crashes"
            ]
          ]
        }
      },
      {
        id: "local-aapt2-bundletool-compatibility-audit",
        heading: "Audit Your Merged Manifest & Native ABIs Locally with aapt2 and bundletool",
        paragraphs: [
          "Never guess which hardware feature Play Console extracted from your `.aab`. Gradle's **Manifest Merger** combines your `app/src/main/AndroidManifest.xml` with every Flutter plugin, Expo native module, Firebase library, and ad SDK inside your dependency graph—meaning a QR scanner or VoIP SDK you added weeks ago can quietly inject `android.hardware.camera.autofocus` or `android.hardware.telephony` as `required=\"true\"`.",
          "Before uploading to your Closed Testing track, build a local universal APK from your signed `.aab` using `bundletool` and run `aapt2 dump badging`. Every single `uses-feature` and `uses-implied-feature` line printed by `aapt2` is evaluated directly by Google Play's compatibility engine."
        ],
        codeBlock: {
          language: "bash",
          filename: "audit-aab-compatibility.sh",
          code: `#!/usr/bin/env bash
set -euo pipefail

AAB_PATH="app/build/outputs/bundle/release/app-release.aab"
APKS_OUT="build/universal-audit.apks"
TMP_DIR="build/universal-audit-unzip"
AAPT2="\${ANDROID_HOME}/build-tools/36.0.0/aapt2"

echo "=== 1. Native ABI libraries bundled inside .aab ==="
unzip -l "$AAB_PATH" | grep -E "base/lib/(arm64-v8a|armeabi-v7a|x86_64|x86)/" | awk '{print $4}' | cut -d/ -f1-3 | sort -u

echo "=== 2. Build universal APK & dump Play Store badging rules ==="
rm -rf "$APKS_OUT" "$TMP_DIR"
bundletool build-apks --bundle="$AAB_PATH" --output="$APKS_OUT" --mode=universal
unzip -q "$APKS_OUT" universal.apk -d "$TMP_DIR"

"$AAPT2" dump badging "$TMP_DIR/universal.apk" | grep -E \
  "^(package:|sdkVersion:|targetSdkVersion:|native-code:|uses-feature|uses-implied-feature|supports-screens:|densities:)"

echo "=== 3. Check merged manifest for unexpected required=true flags ==="
bundletool dump manifest --bundle="$AAB_PATH" | grep -E "uses-feature|uses-sdk|compatible-screens|glEsVersion" || true`
        }
      },
      {
        id: "override-implicit-uses-feature-and-abi-filters",
        heading: "Override Implicit uses-feature Locks & Fix Gradle ABI Splits Cleanly",
        paragraphs: [
          "If `aapt2 dump badging` outputs lines like `uses-implied-feature: name='android.hardware.camera.autofocus' reason='requested android.permission.CAMERA permission'`, you have found a classic Play Store compatibility trap. Even if your code only uses the camera optionally for profile avatars, Google Play treats that implied feature as strictly mandatory unless overridden.",
          "Add explicit `<uses-feature android:required=\"false\" />` overrides with `tools:replace=\"android:required\"` in your primary `AndroidManifest.xml`, confirm `minSdk` is intentionally scoped in `build.gradle.kts`, and verify your native ABI splits include `arm64-v8a` (required by Google Play's 64-bit mandate) alongside `armeabi-v7a` if you have C++/NDK code targeting older 32-bit handsets."
        ],
        codeBlock: {
          language: "xml",
          filename: "AndroidManifest-compatibility-overrides.xml",
          code: `<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">

    <!-- Optional hardware permissions: always pair with required="false" overrides -->
    <uses-permission android:name="android.permission.CAMERA" />
    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />

    <!-- Override both direct and implied hardware requirements merged from SDKs -->
    <uses-feature android:name="android.hardware.camera" android:required="false" tools:replace="android:required" />
    <uses-feature android:name="android.hardware.camera.autofocus" android:required="false" tools:replace="android:required" />
    <uses-feature android:name="android.hardware.camera.flash" android:required="false" tools:replace="android:required" />
    <uses-feature android:name="android.hardware.location.gps" android:required="false" tools:replace="android:required" />
    <uses-feature android:name="android.hardware.telephony" android:required="false" tools:replace="android:required" />
    <uses-feature android:name="android.hardware.bluetooth_le" android:required="false" tools:replace="android:required" />
    <uses-feature android:name="android.hardware.microphone" android:required="false" tools:replace="android:required" />
</manifest>`
        },
        bullets: [
          "In `app/build.gradle.kts`, verify `defaultConfig { minSdk = 24; targetSdk = 36 }` and confirm no leftover debug `abiFilters` line restricts release builds to `x86_64` or `armeabi-v7a` only.",
          "If using Flutter (`flutter build appbundle --release`), avoid passing `--target-platform android-arm` alone; let Flutter emit both `arm64-v8a` and `armeabi-v7a` inside the release `.aab`.",
          "If using Unity IL2CPP or Godot 4, verify **ARM64** is checked under Android Player/Export settings—Mono-only 32-bit builds fail Google Play's 64-bit compliance and exclude modern ARM64-only devices.",
          "Guard every optional hardware call at runtime with `packageManager.hasSystemFeature(PackageManager.FEATURE_CAMERA_ANY)` so devices without that sensor degrade gracefully instead of crashing."
        ]
      },
      {
        id: "play-console-device-catalog-recovery-workflow",
        heading: "4-Step Recovery in Play Console Device Catalog Without Resetting Your 14-Day Clock",
        paragraphs: [
          "Once you fix the manifest or ABI configuration locally, you do **not** need to abandon your active Closed Testing track or restart your tester recruitment from zero. Shipping an updated bundle (`versionCode + 1`) directly to the same Closed Testing track automatically recalculates Play Console's Device Catalog and immediately unblocks previously excluded testers once Google's review clears."
        ],
        numberedSteps: [
          {
            title: "Audit Supported vs. Excluded Models in Play Console Device Catalog",
            detail: "Open **Release > Reach and devices > Device catalog** (or **App bundle explorer > Downloads / Device support**). Check the total supported device count (a healthy phone app reaches 12,000–20,000+ models) and click **Unsupported devices** to read Play Console's exact exclusion reason per model."
          },
          {
            title: "Re-verify Repaired .aab with aapt2 & Increment versionCode",
            detail: "Apply your manifest `<uses-feature android:required=\"false\">` and ABI fixes, bump `versionCode` by 1, rebuild your signed release `.aab`, and confirm `aapt2 dump badging` prints `uses-feature-not-required` for every optional hardware feature."
          },
          {
            title: "Ship Directly to Your Existing Canonical Closed Testing Track",
            detail: "Upload the repaired `.aab` to the exact same active Closed Testing track (`gootester-community@googlegroups.com`), verify **Countries / regions** includes all target territories, and publish via **Publishing Overview** if Managed Publishing is enabled."
          },
          {
            title: "Confirm Multi-Device Installability & Separate ARM64 QA",
            detail: "Wait for Google's review to mark the new release `Available to testers`, then verify installation across diverse real Android handsets. If you use GOOtester's `$12 Standard` (15 human testers / 16d) or `$20 Premium` (25 human testers / 24d), its standalone ARM64 physical-device ADB QA verifies startup independently from real human Play Store opt-ins."
          }
        ],
        callout: {
          tone: "warning",
          title: "Do Not Use Manual Device Catalog Exclusions as a Shortcut",
          body: "Manually excluding dozens of Samsung, Xiaomi, or Oppo models in Device Catalog shrinks your eligible closed-tester pool and risks leaving fewer than 12 active devices opted in. Fix the underlying ABI, memory, or manifest defect instead, and remember that Google Play evaluates every Production Access application independently."
        }
      }
    ],
    checklist: [
      "Run `aapt2 dump badging` on a universal APK built from your release `.aab` to inspect every `uses-feature` and `uses-implied-feature` line.",
      "Pair every optional hardware permission (`CAMERA`, `GPS`, `CALL_PHONE`, `BLE`) with `<uses-feature android:required=\"false\" tools:replace=\"android:required\" />`.",
      "Verify `minSdk` is `24`–`26` (not accidentally bumped to `31`–`36`) while `targetSdk` stays on Android 16 (`36`).",
      "Confirm `base/lib/` inside your release `.aab` ships `arm64-v8a` (and `armeabi-v7a` if supporting 32-bit ARM devices).",
      "Check **Reach and devices > Device catalog** in Play Console to confirm zero accidental manual exclusions and 12,000+ supported models.",
      "Ship the fixed `.aab` (`versionCode + 1`) to the exact same active Closed Testing track so existing opted-in testers remain counted."
    ],
    faqs: [
      {
        question: "What is the difference between 'Item not found' (404) and 'Your device isn't compatible' in Closed Testing?",
        answer: "'Item not found' (404) means the tester's Google account is not authorized for the track, the track is still in review, or their country is excluded. 'Your device isn't compatible with this version' means authorization succeeded, but your `.aab` manifest (`minSdk`, ABIs, `<uses-feature>`, or Device Catalog rules) explicitly excludes their handset."
      },
      {
        question: "Can a third-party Flutter or Expo plugin cause a device compatibility error without me editing AndroidManifest.xml?",
        answer: "Yes. Gradle merges every library's internal `AndroidManifest.xml` into your final bundle. A camera, barcode, NFC, or telephony plugin can silently declare `<uses-feature android:required=\"true\">`, which you can uncover with `aapt2 dump badging` and override with `tools:replace=\"android:required\"`."
      },
      {
        question: "Will uploading a fixed .aab to fix device compatibility reset my 14-day Closed Testing clock?",
        answer: "No—uploading `versionCode + 1` to the same active Closed Testing track does not reset an active 14-day clock. Resets happen if your opted-in tester count drops below 12 or if you pause/delete the track and start a separate track."
      },
      {
        question: "Why do Pixel 7, Pixel 8, and Pixel 9 testers get blocked when older Android phones can install my app?",
        answer: "Pixel 7 and newer devices run 64-bit-only Android builds that reject 32-bit-only (`armeabi-v7a`) native binaries. Ensuring your `.aab` includes properly aligned `arm64-v8a` `.so` libraries resolves the block immediately."
      }
    ],
    relatedSlugs: [
      "fix-google-play-closed-testing-item-not-found-404-error",
      "install-aab-locally-bundletool-android-testing",
      "google-play-closed-testing-country-availability-region-locks"
    ]
  },

  // ============================================================================
  // ARTICLE 116
  // ============================================================================
  {
    slug: "google-play-games-pc-multi-form-factor-closed-testing-guide",
    title: "Google Play Games on PC, Foldables & Large Screens Testing",
    subtitle:
      "Prepare Android apps and games for Android 16 (API 36) large-screen resizability enforcement, foldable posture continuity, and Google Play Games on PC x86_64 and keyboard/mouse checklists without splitting your Closed Testing cohort.",
    directAnswer:
      "Apps targeting Android 16 (API 36) automatically ignore orientation and resizability locks on displays at or above `600dp` smallest width unless flagged as `android:appCategory=\"game\"`. To pass multi-form-factor QA cleanly, adopt adaptive layouts, ship `arm64-v8a` plus `x86_64` ABIs and Input SDK controls for Google Play Games on PC, and keep Closed Testing consolidated on one mobile track.",
    metaTitle: "Play Games on PC, Foldables & Large Screens — GOOtester",
    metaDescription:
      "Test Android 16 (API 36) large-screen resizability, foldable continuity, and Google Play Games on PC x86_64/input rules cleanly during closed testing.",
    category: "frameworks-vibe-coding",
    categoryLabel: "Indie Frameworks, Vibe Coding & CI/CD",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    readingTimeMinutes: 8,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Multi-Form-Factor & Game Release Engineering"
    },
    tags: [
      "google play games on pc closed testing",
      "android 16 api 36 large screen resizability",
      "foldable continuity jetpack windowmanager",
      "play games pc x86_64 input sdk checklist",
      "multi form factor play console testing",
      "tablet orientation lock ignored api 36"
    ],
    heroImage: {
      src: "/assets/blog/google-play-games-pc-multi-form-factor-closed-testing-guide.svg",
      alt: "Multi-form-factor Android testing matrix spanning smartphone, unfolded foldable, tablet multi-window, and Google Play Games on PC desktop displays",
      caption: "Validating adaptive Android 16 layouts, foldable posture continuity, and Play Games on PC desktop input before Production release."
    },
    diagramImage: {
      src: "/assets/blog/google-play-games-pc-multi-form-factor-closed-testing-guide-diagram.svg",
      alt: "Architecture diagram illustrating Android 16 API 36 600dp resizability rules, WindowSizeClass breakpoints, and unified vs. staged Play Console form-factor tracks",
      caption: "How Play Console separates mobile Closed Testing opt-in cohorts from optional Google Play Games on PC release tracks."
    },
    keyTakeaways: [
      "On Android 16 (API 36), the system **ignores** `screenOrientation`, `minAspectRatio`, `maxAspectRatio`, and `resizeableActivity=\"false\"` on large screens (`sw >= 600dp`) for non-game apps—forcing portrait-locked UIs to render full-width in landscape and multi-window.",
      "Games declare `android:appCategory=\"game\"` to retain intentional orientation locks on Android 16 tablets while still supporting smooth resizing when targeting **Google Play Games on PC**.",
      "Google Play Games on PC requires native `x86_64` libraries (or approved binary translation checks), mouse/keyboard navigation via the **Play Games PC Input SDK**, Play Games Services v2 sign-in, and zero hard dependencies on mobile-only sensors like GPS or cellular telephony.",
      "Foldable devices trigger rapid configuration and posture transitions (`FLAT` / `HALF_OPENED`); preserve UI state with `ViewModel` and `rememberSaveable` rather than locking orientation or restarting activities blindly.",
      "Never split your 12-tester personal-account cohort across separate form-factor tracks; satisfy your 14-day Closed Testing requirement on your canonical phone/tablet track first, then stage Play Games on PC certification cleanly—remembering Google Play decides every review independently."
    ],
    sections: [
      {
        id: "android-16-large-screen-and-form-factor-matrix",
        heading: "Android 16 (API 36) Large-Screen Rules Across Phones, Foldables, Tablets & PC",
        paragraphs: [
          "For years, indie developers avoided tablet and foldable QA by dropping `android:screenOrientation=\"portrait\"` and `android:resizeableActivity=\"false\"` into `AndroidManifest.xml`. Starting with **Android 16 (API 36)**, that shortcut stops working on displays with `smallestWidth >= 600dp` (tablets, unfolded book-style foldables, and ChromeOS / desktop windowing). Android ignores those manifest locks and stretches your activity across the window.",
          "While Google provided a temporary API 36 opt-out property (`PROPERTY_COMPAT_ALLOW_RESTRICTED_RESIZABILITY`) for legacy non-game apps, that opt-out disappears completely in API 37—and Play Console's large-screen quality checks already surface layout clipping, stretched camera previews, and letterboxed warnings directly on your store listing."
        ],
        table: {
          caption: "2026 Multi-Form-Factor Technical Requirements Matrix",
          headers: [
            "Form Factor",
            "Required Native ABIs",
            "API 36 Orientation & Resizability",
            "Input & Hardware Rules",
            "Closed Testing Track Strategy"
          ],
          rows: [
            [
              "Standard Smartphone (`< 600dp`)",
              "`arm64-v8a` (+ optional `armeabi-v7a`)",
              "Portrait/landscape manifest locks still respected",
              "Touch + Android 16 edge-to-edge `WindowInsets`",
              "Primary canonical Closed Testing track (`12–25` testers / 14d)"
            ],
            [
              "Foldable (Outer + Unfolded)",
              "`arm64-v8a`",
              "Unfolded `>= 600dp` enforces full resizability & rotation",
              "Preserve state across fold/unfold + tabletop `FoldingFeature`",
              "Included automatically in primary phone/tablet `.aab`"
            ],
            [
              "Tablet & ChromeOS (`>= 600dp`)",
              "`arm64-v8a` (+ `x86_64` for ChromeOS)",
              "Manifest orientation & aspect locks ignored on API 36",
              "Keyboard shortcuts, mouse scroll, hover & stylus support",
              "Included in primary track; upload tablet screenshots in Store Listing"
            ],
            [
              "Google Play Games on PC",
              "`x86_64` native (strongly required for certification)",
              "16:9 / 21:9 landscape window + freeform desktop scaling",
              "Mouse/keyboard mapping (Input SDK), Esc back, no GPS/gyro lock",
              "Enable under `Setup > Advanced settings > Form factors` (separate review)"
            ]
          ]
        }
      },
      {
        id: "play-games-pc-manifest-gradle-and-input-sdk",
        heading: "Google Play Games on PC: x86_64 ABI, Manifest & Input SDK Checklist",
        paragraphs: [
          "Shipping an indie Unity, Godot, Unreal, or native Android game to **Google Play Games on PC** opens desktop Windows players directly inside the Google Play ecosystem, but PC certification rejects mobile bundles that assume touchscreens or ARM-only native code. First, compile native `x86_64` binaries alongside `arm64-v8a` (with 16 KB ELF page alignment on both architectures) and compress textures using formats supported smoothly by desktop ANGLE/Vulkan pipelines.",
          "Second, mark touch-only hardware optional (`android:required=\"false\"`), declare `android:appCategory=\"game\"` on `<application>`, integrate **Play Games Services v2** for cross-device cloud save continuity, and map keyboard/mouse bindings via Google's **Input SDK** so players can inspect controls in the Play Games PC overlay (`Shift + Tab`)."
        ],
        codeBlock: {
          language: "xml",
          filename: "AndroidManifest-multi-form-factor.xml",
          code: `<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">

    <!-- Optional mobile hardware so tablets, ChromeOS, and Play Games on PC stay compatible -->
    <uses-feature android:name="android.hardware.touchscreen" android:required="false" />
    <uses-feature android:name="android.hardware.sensor.gyroscope" android:required="false" />
    <uses-feature android:name="android.hardware.location.gps" android:required="false" />
    <uses-feature android:name="android.hardware.camera" android:required="false" tools:replace="android:required" />

    <!-- Declare optional PC feature for Google Play Games on PC builds -->
    <uses-feature android:name="android.hardware.type.pc" android:required="false" />

    <application
        android:appCategory="game"
        android:enableOnBackInvokedCallback="true">
        <activity
            android:name=".MainActivity"
            android:exported="true"
            android:resizeableActivity="true"
            android:configChanges="orientation|screenSize|screenLayout|smallestScreenSize|keyboard|keyboardHidden|navigation">
        </activity>
    </application>
</manifest>`
        }
      },
      {
        id: "foldable-continuity-and-adaptive-layouts",
        heading: "Preventing Crashes & Clipped UI on Foldables and Large Screens",
        paragraphs: [
          "Foldable and tablet bugs rarely show up on a single 6.1-inch test emulator, yet they appear immediately in Google Play's automated **Pre-Launch Report** tablet crawls and real-world closed tester sessions. When a user unfolds a Galaxy Z Fold or Pixel Fold mid-checkout, Android changes `screenSize`, `smallestScreenSize`, and `screenLayout` simultaneously. If your screen caches coordinates in raw pixels or stores form inputs in ephemeral local variables, the screen either wipes user input or throws a layout overflow exception.",
          "Adopt adaptive breakpoints using Jetpack Compose `WindowSizeClass` (or `MediaQuery` / `LayoutBuilder` in Flutter and `useWindowDimensions()` in React Native/Expo) so your navigation automatically upgrades from a bottom bar (`Compact < 600dp`) to a navigation rail (`Medium 600–839dp`) or persistent drawer (`Expanded >= 840dp`)."
        ],
        bullets: [
          "Store transient form state, scroll positions, and active tab selections in `ViewModel` + `SavedStateHandle` (or `rememberSaveable`) so folding/unfolding never drops user progress.",
          "Replace deprecated `Display.getMetrics()` with `WindowMetricsCalculator.getOrCreate().computeCurrentWindowMetrics(activity)` so multi-window split-screen heights calculate accurately.",
          "For camera views on foldables and tablets, use **CameraX PreviewView** (which handles sensor-to-display rotation automatically) instead of manual portrait-hardcoded SurfaceView matrices.",
          "Verify both portrait and landscape edge-to-edge `WindowInsets` (`safeDrawingPadding` / `SafeArea`) so floating buttons and bottom nav bars never collide with Android 16 taskbars or gesture pills.",
          "Test freeform desktop resizing inside Android Studio's **Resizable (Experimental)** AVD (`Phone -> Foldable -> Tablet -> Desktop`) before uploading to Closed Testing."
        ]
      },
      {
        id: "coordinating-closed-testing-across-form-factors",
        heading: "4-Step Strategy: Run Closed Testing Without Splitting Your 12-Tester Cohort",
        paragraphs: [
          "A common Play Console mistake is activating **Google Play Games on PC** (or Wear OS / Android TV) release tracks *before* clearing a personal developer account's 14-day mobile Closed Testing gate. Because Play Console counts your 12 opted-in testers per active Closed Testing track—and PC certification enforces a separate review checklist—mixing an uncertified PC build with your initial 14-day mobile closed test can stall both launches."
        ],
        numberedSteps: [
          {
            title: "Ship a Single Adaptive Mobile + Tablet AAB on Your Primary Closed Track",
            detail: "Include responsive phone, foldable, and tablet layouts inside your primary `.aab` (`arm64-v8a` + `armeabi-v7a`) and bind `gootester-community@googlegroups.com` on one canonical Closed Testing track with All Countries enabled."
          },
          {
            title: "Verify Pre-Launch Report Tablet Crawls & Standalone ARM64 QA",
            detail: "Inspect Play Console's Pre-Launch Report screenshots across tablet and foldable test devices alongside standalone ARM64 physical-device ADB QA (included in GOOtester `$12 Standard` / `$20 Premium`), fixing any clipped layouts in a mid-cycle `versionCode + 1` update."
          },
          {
            title: "Validate x86_64 & Input Controls in the Play Games on PC Developer Emulator",
            detail: "Test your desktop build locally on Windows using Google's official Play Games on PC Developer Emulator: confirm `x86_64` boot stability, mouse-click/scroll responsiveness, `Esc` back navigation, 16:9/21:9 scaling, and Play Billing desktop checkout."
          },
          {
            title: "Stage the Play Games on PC Form Factor Cleanly After Core Track Verification",
            detail: "Once your core Android release is stable—or after Production Access is granted—enable **Google Play Games on PC** under **Setup > Advanced settings > Form factors** and submit a dedicated PC-verified `.aab` (or unified `arm64-v8a` + `x86_64` bundle) for Play Games PC review."
          }
        ],
        callout: {
          tone: "info",
          title: "Independent Review Across Form Factors",
          body: "Passing mobile Closed Testing with 12–25 real consented human testers builds strong release evidence for your Android phone and tablet launch, while Google Play Games on PC applies its own technical certification review. Google Play evaluates every Production Access and form-factor approval independently."
        }
      }
    ],
    checklist: [
      "Test every primary screen in Android Studio's Resizable Emulator across Phone, Unfolded Foldable, Tablet, and Desktop window sizes.",
      "Ensure Android 16 (API 36) non-game apps never rely on `screenOrientation=\"portrait\"` or `resizeableActivity=\"false\"` to hide layout bugs on `>= 600dp` screens.",
      "Mark `android:appCategory=\"game\"` for games and set `android:required=\"false\"` on touchscreen, gyroscope, GPS, and camera features when targeting tablets or PC.",
      "Compile native `x86_64` binaries alongside `arm64-v8a` and integrate the Play Games PC Input SDK + Play Games Services v2 before enabling the PC form factor.",
      "Preserve user input and playback state across foldable posture changes using `ViewModel` / `rememberSaveable`.",
      "Keep your 14-day personal-account Closed Testing cohort consolidated on one primary track with `gootester-community@googlegroups.com` before adding secondary form-factor tracks."
    ],
    faqs: [
      {
        question: "Do I need 12 separate Google Play Games on PC testers in addition to 12 mobile testers?",
        answer: "Google Play's 12-tester / 14-day personal developer account gate applies to achieving Production Access for your Android app on your primary Closed Testing track. Adding Google Play Games on PC triggers Google Play's PC technical certification review (checking x86_64 support, mouse/keyboard input, and graphics stability) rather than forcing a separate second 12-tester personal-account clock once the app has Production Access."
      },
      {
        question: "Does Android 16 (API 36) force my portrait-only mobile game into landscape on tablets?",
        answer: "No—games explicitly declared via `android:appCategory=\"game\"` (or the `games` flag) are exempt from Android 16's automatic large-screen orientation/resizability override. Standard non-game apps targeting API 36, however, must adapt cleanly when opened on displays with `smallestWidth >= 600dp`."
      },
      {
        question: "Why did my Flutter or Unity app work on Android phones but fail to launch on Google Play Games on PC?",
        answer: "Most PC boot failures trace to missing `x86_64` native libraries, unsupported mobile-only graphics extensions, hard-coded SafetyNet/sensor crashes, or an unconfigured Play Games Services v2 desktop sign-in flow. Always verify on the official Play Games on PC Developer Emulator first."
      },
      {
        question: "Will testing on Android Studio foldable emulators replace real physical-device testing for Closed Testing?",
        answer: "No. Emulators are essential for local layout and multi-window debugging, but Google Play's 14-day Closed Testing mandate requires real consented human testers on physical Android devices (and GOOtester's optional ADB QA also runs strictly on physical ARM64 hardware separated from human opt-ins)."
      }
    ],
    relatedSlugs: [
      "wear-os-android-tv-tablet-closed-testing-guide",
      "android-16-api-36-edge-to-edge-windowinsets-migration-guide",
      "unity-godot-indie-mobile-games-google-play-closed-testing"
    ]
  },

  // ============================================================================
  // ARTICLE 117
  // ============================================================================
  {
    slug: "android-foreground-service-background-location-video-declaration",
    title: "Foreground Service & Background Location Video Declaration",
    subtitle:
      "Pass Google Play Console's Foreground Service (FOREGROUND_SERVICE_*) and Background Location (ACCESS_BACKGROUND_LOCATION) policy reviews on the first try with exact prominent-disclosure wording, a 45-second unlisted YouTube script, and merged-manifest audits.",
    directAnswer:
      "To pass Google Play's `ACCESS_BACKGROUND_LOCATION` and `FOREGROUND_SERVICE_*` video declarations, remove any unused SDK-injected permissions first, display an in-app prominent disclosure stating data collection occurs even when the app is closed or not in use before invoking OS prompts, and submit an unlisted 45-second English video proving real-time user-initiated execution and persistent notification controls.",
    metaTitle: "Foreground Service & Location Video Guide — GOOtester",
    metaDescription:
      "Pass Play Console Foreground Service and Background Location video declarations: prominent disclosure wording, 45-second YouTube script & audit steps.",
    category: "policy-compliance",
    categoryLabel: "Play Console Policy & Compliance",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    readingTimeMinutes: 8,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Play Policy Declarations & Runtime Permissions"
    },
    tags: [
      "foreground service video declaration google play",
      "access_background_location prominent disclosure wording",
      "google play location permission video script",
      "foreground_service_data_sync rejected play console",
      "remove merged foreground service permission gradle",
      "android 15 16 foregroundServiceType policy"
    ],
    heroImage: {
      src: "/assets/blog/android-foreground-service-background-location-video-declaration.svg",
      alt: "Step-by-step Play Console video verification flow covering in-app prominent disclosure, Android runtime permission prompt, persistent foreground notification, and unlisted YouTube submission",
      caption: "Structuring a 45-second Play Console compliance walkthrough that proves genuine user-facing value for Background Location and Foreground Services."
    },
    diagramImage: {
      src: "/assets/blog/android-foreground-service-background-location-video-declaration-diagram.svg",
      alt: "Decision tree showing when to replace Foreground Services with WorkManager or User-Initiated Data Transfer versus submitting a prominent-disclosure compliance video",
      caption: "Choosing between safer Android background APIs and a compliant Foreground Service / Background Location video declaration."
    },
    keyTakeaways: [
      "Before recording a compliance video, inspect your merged `.aab` permissions with `aapt2 dump permissions`—many indie rejections stem from a third-party SDK silently injecting `FOREGROUND_SERVICE_DATA_SYNC` or `ACCESS_BACKGROUND_LOCATION` that your app never uses.",
      "For `ACCESS_BACKGROUND_LOCATION`, Play Console requires an **in-app prominent disclosure dialog** shown *before* the system permission prompt, explicitly stating that the app collects location data to enable a named feature **'even when the app is closed or not in use.'**",
      "Since Android 14/15/16, every declared `FOREGROUND_SERVICE_*` type (`location`, `health`, `mediaPlayback`, `connectedDevice`, `dataSync`, `specialUse`) must be justified in **Policy > App content > Foreground service permissions**—and `WorkManager` or user-initiated data transfer jobs should replace unnecessary `dataSync` services.",
      "Keep your compliance video between **30 and 60 seconds**, hosted as an **Unlisted** (never Private) YouTube link with readable English UI, showing the exact flow from app launch through prominent disclosure, OS permission grant, active persistent notification, backgrounded execution, and user stop control.",
      "Complete all App Content permission video declarations *before* launching your 14-day Closed Testing window so policy rejections do not pause your track; Google Play always reviews policy compliance and Production Access independently."
    ],
    sections: [
      {
        id: "why-play-console-auto-rejects-fgs-and-background-location",
        heading: "Why Google Play Rejects Foreground Service & Background Location Declarations",
        paragraphs: [
          "Google Play enforces strict human and automated scrutiny on `ACCESS_BACKGROUND_LOCATION` and every typed `FOREGROUND_SERVICE_*` permission declared in your release `.aab`. Even a legitimate running tracker, delivery dispatch app, or podcast player receives an automatic **App Update Rejected** email if the reviewer cannot visually confirm three facts inside your video: the user explicitly initiated the action, the feature visibly breaks without background execution, and the disclosure appears before Android's OS prompt.",
          "Equally common is the **'wrong API' rejection**: requesting `FOREGROUND_SERVICE_DATA_SYNC` for routine cloud backups or `FOREGROUND_SERVICE_SPECIAL_USE` as a catch-all wrapper when Android's `WorkManager` or `JobScheduler` user-initiated data transfer API handles the job natively without requiring a Foreground Service declaration."
        ],
        table: {
          caption: "High-Scrutiny Permissions & Foreground Service Types: Reviewer Checks vs. Safer Alternatives",
          headers: [
            "Manifest Permission",
            "What Reviewers Must See in Video",
            "Safer Alternative (Zero Video Declaration)",
            "Top Automatic Rejection Trigger"
          ],
          rows: [
            [
              "`ACCESS_BACKGROUND_LOCATION`",
              "Prominent disclosure ('even when closed or not in use') + OS 'Allow all the time' + real background value",
              "`ACCESS_FINE_LOCATION` foreground-only + `FOREGROUND_SERVICE_LOCATION` for active trips",
              "Missing prominent disclosure before OS prompt, or ads/analytics cited as reason"
            ],
            [
              "`FOREGROUND_SERVICE_LOCATION`",
              "User taps 'Start Run/Navigation' + visible ongoing notification + GPS updates while locked",
              "One-shot `getCurrentLocation()` while activity is in foreground",
              "Service starts silently at boot or app launch without user action"
            ],
            [
              "`FOREGROUND_SERVICE_DATA_SYNC`",
              "User-visible long-running upload/download progress bar that cannot safely pause",
              "`WorkManager` expedited work or Android 14+ User-Initiated Data Transfer (`setUserInitiated(true)`)",
              "Using `dataSync` for periodic background polling, analytics, or silent sync"
            ],
            [
              "`FOREGROUND_SERVICE_HEALTH`",
              "User initiates active workout/step/heart-rate session with persistent stoppable notification",
              "Health Connect background read permission or passive OS sensors",
              "Running 24/7 health foreground service without an active user workout"
            ],
            [
              "`FOREGROUND_SERVICE_MEDIA_PLAYBACK`",
              "Audio/video continues playing when backgrounded with Play/Pause MediaStyle notification",
              "Foreground-only ExoPlayer paused inside `onStop()`",
              "No audible/visible media controls shown in the notification shade"
            ],
            [
              "`FOREGROUND_SERVICE_SPECIAL_USE`",
              "Irrefutable proof that no standard FGS type or WorkManager API supports the core feature",
              "Use an exact standard FGS type (`location`, `connectedDevice`, `shortService`)",
              "Selecting `specialUse` as a lazy catch-all without subtype justification"
            ]
          ]
        }
      },
      {
        id: "prominent-disclosure-wording-and-two-step-code",
        heading: "Exact Prominent Disclosure Wording & Two-Step Runtime Permission Flow",
        paragraphs: [
          "Google Play's **Location Permissions Policy** rejects apps that jump straight from tapping a button to Android's system location modal, or that hide location disclosures inside a scrollable Terms of Service wall. Your prominent disclosure MUST be a dedicated, uncluttered in-app screen or dialog explaining (1) that the app collects **location data**, (2) the exact user-facing feature powered by it, and (3) the literal phrase **'even when the app is closed or not in use.'**",
          "On Android 11+ (API 30+), you must also request foreground location (`ACCESS_FINE_LOCATION`) *first*, then open Android's system settings screen for `ACCESS_BACKGROUND_LOCATION` ('Allow all the time') in a second explicit step. The Kotlin/Compose snippet below implements this compliant flow alongside a properly typed `location` foreground service declaration."
        ],
        codeBlock: {
          language: "kotlin",
          filename: "BackgroundLocationDisclosureDialog.kt",
          code: `// 1. In-app Prominent Disclosure shown BEFORE any Android system permission dialog
@Composable
fun BackgroundLocationDisclosureModal(
    onAccept: () -> Unit,
    onDecline: () -> Unit
) {
    AlertDialog(
        onDismissRequest = onDecline,
        title = { Text("Allow Background Location for Route Tracking") },
        text = {
            Text(
                "TrailPulse collects location data to record your live hiking route " +
                "and calculate distance traveled even when the app is closed or not in use. " +
                "Location tracking runs only while you have an active workout started and " +
                "can be stopped anytime from the persistent notification."
            )
        },
        confirmButton = {
            Button(onClick = onAccept) { Text("Continue") }
        },
        dismissButton = {
            TextButton(onClick = onDecline) { Text("Not Now") }
        }
    )
}

// 2. AndroidManifest.xml typed foreground service + notification channel pairing
/*
<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE_LOCATION" />
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />

<service
    android:name=".tracking.ActiveRouteForegroundService"
    android:exported="false"
    android:foregroundServiceType="location" />
*/`
        }
      },
      {
        id: "forty-five-second-unlisted-youtube-script",
        heading: "The 45-Second Unlisted YouTube Video Script That Reviewers Approve Fast",
        paragraphs: [
          "Policy reviewers watch dozens of compliance videos per hour. A three-minute rambling demo with tiny text, fast cuts, or a Private YouTube link guarantees a rejection. Record a clean **45-second continuous screen capture** (`adb shell screenrecord /sdcard/fgs-review.mp4` on a real phone or clean emulator) in English with zero jump cuts, upload it to YouTube as **Unlisted** (accessible without signing in), and hit these four exact timestamps."
        ],
        numberedSteps: [
          {
            title: "0:00–0:08 — App Launch & Feature Entry Point",
            detail: "Start from the Android home screen showing your app icon and exact Store Listing name. Open the app, navigate directly to the feature needing the permission (for example, 'Start Live Run'), and avoid lingering on login walls."
          },
          {
            title: "0:08–0:20 — Prominent Disclosure & System Permission Grant",
            detail: "Trigger the in-app **Prominent Disclosure** modal and pause for **3 full seconds** so the reviewer can read 'even when the app is closed or not in use' clearly. Tap **Continue**, then grant foreground location (`While using the app`) and, if declaring `ACCESS_BACKGROUND_LOCATION`, tap **Allow all the time** in Android Settings."
          },
          {
            title: "0:20–0:35 — Active Foreground Service & Background Execution Proof",
            detail: "Tap **Start Tracking / Playback / Sync**. Pull down the Android notification shade to clearly show the **persistent foreground notification** naming the active task. Press Home (or lock/background the app for 5 seconds) to prove execution continues meaningfully outside the foreground UI."
          },
          {
            title: "0:35–0:45 — Return via Notification & Clean User Stop Control",
            detail: "Tap the persistent notification to re-open the app, show the updated background progress (new distance/route points recorded while backgrounded), and tap **Stop** to prove the foreground service and notification terminate cleanly when the user ends the session."
          }
        ],
        callout: {
          tone: "warning",
          title: "Check Link Privacy & SDK-Injected Phantom Permissions",
          body: "Setting your YouTube video to **Private** instead of **Unlisted** causes an immediate rejection because Google reviewers cannot open it. Likewise, never keep an unused `FOREGROUND_SERVICE_*` permission merged from a library—strip it with `<uses-permission android:name=\"...\" tools:node=\"remove\" />` and verify with `aapt2 dump permissions` before submitting."
        }
      },
      {
        id: "strip-phantom-sdk-permissions-before-closed-testing",
        heading: "Auditing Merged Manifest Permissions Before Launching Closed Testing",
        paragraphs: [
          "Dozens of Flutter, Expo, and Kotlin developers get blindsided in Play Console's **App content** tab by a sudden prompt demanding a `FOREGROUND_SERVICE_DATA_SYNC` or `ACCESS_BACKGROUND_LOCATION` video declaration for a simple utility app that never runs background services. Almost always, an audio plugin, WorkManager version, geofencing library, or analytics SDK injected the permission during Gradle manifest merging.",
          "Before starting your 14-day Closed Testing campaign with `gootester-community@googlegroups.com`, audit the exact permissions inside your release `.aab` and explicitly strip any permission your app does not genuinely require—remembering that Google Play reviews every App Content declaration and Production Access submission independently."
        ],
        codeBlock: {
          language: "bash",
          filename: "audit-aab-fgs-permissions.sh",
          code: `#!/usr/bin/env bash
set -euo pipefail

# Inspect every foreground-service & background-location permission merged into your .aab
bundletool dump manifest --bundle=app/build/outputs/bundle/release/app-release.aab \
  | grep -E "ACCESS_BACKGROUND_LOCATION|FOREGROUND_SERVICE|foregroundServiceType" || echo "Clean: zero FGS/BG location permissions"

# If an unused library injected FOREGROUND_SERVICE_DATA_SYNC, strip it in AndroidManifest.xml:
# <uses-permission android:name="android.permission.FOREGROUND_SERVICE_DATA_SYNC" tools:node="remove" />`
        },
        bullets: [
          "Match your Play Console **App content** written justification word-for-word with the feature name shown on screen in your 45-second YouTube video.",
          "Test your Unlisted YouTube URL in a signed-out Incognito browser window before pasting it into Play Console to verify zero login walls or regional blocks.",
          "If your app requires login to reach the foreground-service feature, supply working non-OTP test credentials (`reviewer@example.com`) under **App content > App access**.",
          "If you only need live GPS while a workout or navigation screen is active with a visible notification, use `FOREGROUND_SERVICE_LOCATION` + `ACCESS_FINE_LOCATION` and drop `ACCESS_BACKGROUND_LOCATION` entirely to simplify review."
        ]
      }
    ],
    checklist: [
      "Run `bundletool dump manifest` on your release `.aab` to confirm zero unintended SDK-merged `FOREGROUND_SERVICE_*` or `ACCESS_BACKGROUND_LOCATION` permissions.",
      "Replace unnecessary `FOREGROUND_SERVICE_DATA_SYNC` jobs with `WorkManager` or Android 14+ User-Initiated Data Transfer APIs.",
      "Display a clear in-app Prominent Disclosure stating data collection happens 'even when the app is closed or not in use' before triggering Android's OS location dialog.",
      "Record a continuous 30–60 second English screen video showing prominent disclosure, OS grant, persistent notification, backgrounded progress, and Stop control.",
      "Host the video as **Unlisted** (verified in an Incognito browser) and ensure your written Play Console declaration matches the UI shown.",
      "Complete App Content permission video approvals before starting your 14-day Closed Testing cohort so review holds never delay tester onboarding."
    ],
    faqs: [
      {
        question: "Do I need ACCESS_BACKGROUND_LOCATION if I already declare FOREGROUND_SERVICE_LOCATION?",
        answer: "Not for user-initiated active sessions like turn-by-turn navigation or an active workout started while the app is open! When the user taps Start in the foreground and your app launches a visible `location` foreground service before backgrounding, Android allows foreground location (`ACCESS_FINE_LOCATION` / `ACCESS_COARSE_LOCATION`) to continue without requiring the much stricter `ACCESS_BACKGROUND_LOCATION` ('Allow all the time') permission."
      },
      {
        question: "Can I record the Foreground Service declaration video on an Android Studio emulator instead of a physical phone?",
        answer: "Yes, provided the emulator clearly displays your real release UI, prominent disclosure, OS permission dialogs, notification shade, and live feature behavior (for example, using emulator extended controls to feed GPX coordinates). Recording on a physical Android phone is even smoother for Bluetooth or sensor features."
      },
      {
        question: "Why did Play Console reject my video even though my Privacy Policy explains background location?",
        answer: "Google Play policy explicitly prohibits relying solely on a Privacy Policy or Terms screen. Reviewers require an in-app prominent disclosure displayed immediately before the runtime permission prompt, stating what data is collected, why, and that it occurs even when the app is closed or not in use."
      },
      {
        question: "What happens if I upload a new Closed Testing build that adds a new FOREGROUND_SERVICE_* permission mid-test?",
        answer: "Play Console will block or hold the new release until you fill out the updated Foreground Service Permissions declaration in **Policy > App content** and submit a supporting video. Always finalize permission declarations prior to Day 1 of Closed Testing."
      }
    ],
    relatedSlugs: [
      "complete-google-play-app-content-declarations-walkthrough-2026",
      "google-play-data-safety-permissions-policy-rejections-guide",
      "replace-read-call-log-sms-permissions-credential-manager-play-store"
    ]
  },

  // ============================================================================
  // ARTICLE 118
  // ============================================================================
  {
    slug: "flutter-expo-r8-proguard-release-crash-fixes-signed-aab",
    title: "Fix Flutter & Expo R8 ProGuard Crashes on Signed Release AAB",
    subtitle:
      "Diagnose why Flutter and Expo/React Native apps work perfectly in debug mode (`flutter run` / `expo start`) but crash immediately on closed testers' phones after R8 full-mode minification strips Retrofit, Gson, Firebase, or Hermes bridge classes.",
    directAnswer:
      "Flutter and Expo apps often pass local debug runs yet crash immediately on closed testers' phones because Android Gradle Plugin's **R8 full mode** strips reflection-accessed Retrofit/Gson DTOs, Firebase callbacks, Flutter plugin channels, and Expo/Hermes native bridges during signed `.aab` builds. Add scoped `proguard-rules.pro` keep directives, keep `mapping.txt` bundled, and verify locally via `bundletool` before uploading.",
    metaTitle: "Fix Flutter & Expo R8 ProGuard AAB Crashes — GOOtester",
    metaDescription:
      "Debug why Flutter & Expo apps run in debug mode but crash on signed release AABs: R8 full mode, Retrofit/Gson/Firebase/Hermes keep rules & local testing.",
    category: "android-vitals-qa",
    categoryLabel: "Physical-Device QA & Android Vitals",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    readingTimeMinutes: 8,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Android Build Systems & Crash Forensics"
    },
    tags: [
      "flutter release aab crash r8 proguard",
      "expo eas build proguard crash fix",
      "r8 full mode gson retrofit classnotfoundexception",
      "proguard-rules.pro flutter expo hermes firebase",
      "bundletool test minified release aab locally",
      "android vitals retrace mapping.txt deobfuscate"
    ],
    heroImage: {
      src: "/assets/blog/flutter-expo-r8-proguard-release-crash-fixes-signed-aab.svg",
      alt: "Comparison pipeline contrasting unminified debug builds against R8 full-mode signed release AAB builds where reflection classes are stripped without proguard-rules.pro directives",
      caption: "Why `flutter run` and `expo start` hide fatal reflection and resource-shrinking bugs until your signed `.aab` reaches closed testers."
    },
    diagramImage: {
      src: "/assets/blog/flutter-expo-r8-proguard-release-crash-fixes-signed-aab-diagram.svg",
      alt: "R8 shrinker and resource-shrinking workflow showing consumer ProGuard rules, custom proguard-rules.pro keep directives, mapping.txt generation, and retrace symbolication",
      caption: "How R8 full mode strips unreferenced constructors, generic type signatures, and dynamic resources—and how `mapping.txt` restores readable stack traces."
    },
    keyTakeaways: [
      "Android Gradle Plugin 8+ runs **R8 in full mode** by default on release builds (`isMinifyEnabled = true`), stripping generic `TypeToken` signatures, no-arg constructors, and reflection-bound fields that legacy ProGuard used to spare.",
      "Debug sessions (`flutter run`, `npx expo start`) disable R8 code shrinking and resource shrinking completely, meaning fatal release-only crashes stay invisible until you install a locally built release `.aab` via `bundletool`.",
      "Never fix R8 crashes by permanently setting `minifyEnabled = false` or `-keep class ** { *; }`—use targeted `-keep` rules for your DTO models, Retrofit/Gson/Moshi annotations, Flutter embedding/plugins, Expo/Hermes JNI bridges, and `res/raw/keep.xml` for dynamic drawables.",
      "Always keep `mapping.txt` (`proguard.map`) embedded inside your `.aab` and upload Flutter `--split-debug-info` symbols so Play Console Android Vitals and Firebase Crashlytics show readable class and method names.",
      "Catching startup crashes *before* inviting 12–25 closed testers protects your Android Vitals bad-behavior rate (`< 1.09%` crash threshold) and prevents wasted days during Google Play's independent Production Access evaluation."
    ],
    sections: [
      {
        id: "why-debug-passes-and-signed-release-aab-crashes",
        heading: "Why Debug Builds Pass While Signed Release AABs Crash on Closed Testers' Phones",
        paragraphs: [
          "One of the most demoralizing Closed Testing failures hits on Day 1: your Flutter or Expo/React Native app runs smoothly for weeks under `flutter run` or `npx expo start`, passes Gradle compilation with zero warnings, and uploads cleanly to Play Console—then immediately crashes to the home screen on every physical handset that installs it from the Play Store.",
          "The culprit is almost always the jump from an unminified debug APK to a **signed release `.aab` processed by R8 full mode** (`isMinifyEnabled = true` and `isShrinkResources = true`). Because R8 traces static call graphs at compile time, any class instantiated dynamically via Java/Kotlin reflection (JSON deserializers, Retrofit interfaces, Firebase Firestore POJOs, Flutter MethodChannel handlers, or Expo/React Native TurboModules) looks 'unused' and gets renamed or deleted unless protected."
        ],
        table: {
          caption: "6 Release-Only R8 / ProGuard Crash Signatures in Flutter, Expo & Android Apps",
          headers: [
            "Release Logcat Crash Signature",
            "Root R8 / Shrinking Cause",
            "Affected Stacks",
            "Targeted Fix"
          ],
          rows: [
            [
              "`java.lang.ClassNotFoundException` / `NoSuchMethodException`",
              "R8 stripped default constructor or reflection-loaded plugin class",
              "Flutter plugins, Expo modules, Firebase SDKs",
              "Add scoped `-keep` rule for plugin/module package + `<init>(...)`"
            ],
            [
              "`NullPointerException` on deserialized JSON fields",
              "R8 renamed DTO field names (`a`, `b`) or stripped `Signature` generic metadata",
              "Gson, Moshi, Retrofit, Firestore `toObject()`",
              "Annotate with `@SerializedName` / `@Keep` + keep `Signature` attribute"
            ],
            [
              "`IllegalArgumentException: Unable to create converter`",
              "R8 full mode erased Retrofit method parameter annotations & generic return types",
              "Native Kotlin/Java SDKs inside Flutter/Expo bridges",
              "Keep `RuntimeVisibleAnnotations`, `Signature`, and Retrofit interfaces"
            ],
            [
              "`JNI DETECTED ERROR` / `UnsatisfiedLinkError`",
              "Java method invoked from C++/Hermes/Dart FFI renamed by obfuscator",
              "React Native/Expo Hermes, Flutter native plugins",
              "Keep `@DoNotStrip` / `com.facebook.jni.**` / `io.flutter.embedding.**`"
            ],
            [
              "`android.content.res.Resources$NotFoundException`",
              "`isShrinkResources = true` deleted icon/sound referenced by string name",
              "Push notification icons (`ic_notification`), Lottie, raw audio",
              "Declare `tools:keep` inside `android/app/src/main/res/raw/keep.xml`"
            ],
            [
              "`MissingPluginException` / Billing callback crash",
              "Transitive plugin missing consumer ProGuard rules in AGP 8+ full mode",
              "Play Billing v8, RevenueCat, local notifications",
              "Add explicit keep rules for `com.android.billingclient.**` & plugin package"
            ]
          ]
        }
      },
      {
        id: "battle-tested-proguard-rules-flutter-expo-firebase",
        heading: "Battle-Tested proguard-rules.pro Keep Directives for Flutter, Expo & Firebase",
        paragraphs: [
          "Avoid the temptation to dump `-dontobfuscate` or `-keep class ** { *; }` into `proguard-rules.pro`—that disables dead-code elimination, inflates `.aab` size, and leaves sensitive API logic un-obfuscated. Instead, apply surgical keep directives covering only the reflection boundaries your stack actually crosses.",
          "Drop the relevant sections below into `android/app/proguard-rules.pro` (for Flutter and bare React Native) or inject them cleanly via `expo-build-properties` in Expo CNG / EAS Build projects."
        ],
        codeBlock: {
          language: "proguard",
          filename: "android/app/proguard-rules.pro",
          code: `# 1. Preserve generic signatures, annotations & line numbers for Gson/Retrofit/Crashlytics
-keepattributes Signature,InnerClasses,EnclosingMethod,RuntimeVisibleAnnotations,RuntimeVisibleParameterAnnotations,SourceFile,LineNumberTable
-keep class androidx.annotation.Keep
-keep @androidx.annotation.Keep class * { *; }
-keepclasseswithmembers class * {
    @androidx.annotation.Keep <methods>;
    @androidx.annotation.Keep <fields>;
}

# 2. Protect your own JSON / Retrofit / Firestore DTO models (adjust package prefix)
-keep class com.example.myapp.model.** { *; }
-keepclassmembers,allowobfuscation class * {
    @com.google.gson.annotations.SerializedName <fields>;
}

# 3. Flutter Engine, Embedding & Platform-Channel Plugins
-keep class io.flutter.app.** { *; }
-keep class io.flutter.plugin.** { *; }
-keep class io.flutter.util.** { *; }
-keep class io.flutter.view.** { *; }
-keep class io.flutter.embedding.** { *; }
-keep class io.flutter.plugins.** { *; }

# 4. Expo Modules, React Native Bridges & Hermes JNI/JSI Boundaries
-keep class expo.modules.** { *; }
-keep class com.facebook.jni.** { *; }
-keep class com.facebook.react.bridge.** { *; }
-keep class com.facebook.hermes.unicode.** { *; }
-keep @com.facebook.proguard.annotations.DoNotStrip class * { *; }
-keepclassmembers class * {
    @com.facebook.proguard.annotations.DoNotStrip *;
}

# 5. Firebase & Google Play Billing Library 8
-keep class com.google.firebase.** { *; }
-keep class com.android.billingclient.api.** { *; }`
        }
      },
      {
        id: "expo-build-properties-and-local-bundletool-verification",
        heading: "Configure Expo CNG & Test Your Exact Signed Release AAB Locally Before Upload",
        paragraphs: [
          "In managed Expo projects using Continuous Native Generation (CNG) and EAS Build, never hand-edit files inside a git-ignored `android/` folder—they vanish on the next `npx expo prebuild`. Instead, declare `enableProguardInReleaseBuilds`, `enableShrinkResourcesInReleaseBuilds`, and `extraProguardRules` inside `app.json` via `expo-build-properties`.",
          "Then verify the **exact release `.aab`** locally on a USB-connected physical Android phone with `bundletool` and `retrace` before pushing to Play Console. Two minutes of local release verification catches 95% of R8 startup crashes before a single tester sees them."
        ],
        codeBlock: {
          language: "bash",
          filename: "verify-minified-release-aab.sh",
          code: `#!/usr/bin/env bash
set -euo pipefail

# --- Flutter release AAB with split Dart symbols ---
# flutter build appbundle --release --obfuscate --split-debug-info=build/app/outputs/symbols

# --- Expo / React Native release AAB ---
# npx expo prebuild --platform android --clean && (cd android && ./gradlew bundleRelease)

AAB="android/app/build/outputs/bundle/release/app-release.aab"
MAP="android/app/build/outputs/mapping/release/mapping.txt"

echo "=== 1. Confirm R8 mapping.txt is embedded inside the AAB ==="
unzip -l "$AAB" | grep -E "proguard\.map|native-debug-symbols" || echo "WARNING: proguard.map missing!"

echo "=== 2. Build device-matched APKs from the signed release AAB & install via USB ADB ==="
rm -f build/release-local.apks
bundletool build-apks \
  --bundle="$AAB" \
  --output=build/release-local.apks \
  --connected-device \
  --ks="$RELEASE_KEYSTORE_PATH" \
  --ks-pass="env:RELEASE_KEYSTORE_PASS" \
  --ks-key-alias="$RELEASE_KEY_ALIAS" \
  --key-pass="env:RELEASE_KEY_PASS"

bundletool install-apks --apks=build/release-local.apks

echo "=== 3. Capture fatal release crashes & deobfuscate any obfuscated trace ==="
adb logcat -c
echo "Launch the app and exercise login, API JSON, notifications, and IAP now..."
# Deobfuscate captured crash trace locally:
# "\${ANDROID_HOME}/cmdline-tools/latest/bin/retrace" "$MAP" crash-stacktrace.txt`
        }
      },
      {
        id: "pre-upload-release-crash-prevention-workflow",
        heading: "4-Step Release Hygiene Workflow Before Starting Your 14-Day Closed Test",
        paragraphs: [
          "Shipping a release `.aab` with a Day-1 R8 crash doesn't just frustrate closed testers—it immediately spikes your **Android Vitals user-perceived crash rate** above Google Play's `1.09%` bad-behavior threshold and leaves reviewers questioning your build quality during Production Access evaluation."
        ],
        numberedSteps: [
          {
            title: "Protect Dynamic Resources Against ShrinkResources Deletion",
            detail: "If `isShrinkResources = true` is active and you reference push notification small icons (`ic_stat_notify`) or raw audio/Lottie files by string name from Dart or JS, create `android/app/src/main/res/raw/keep.xml` with `tools:keep=\"@drawable/ic_stat_*,@raw/*\"`."
          },
          {
            title: "Verify Signed Release AAB Locally via bundletool on Physical Hardware",
            detail: "Never upload an `.aab` tested only via `flutter run` or `expo start`. Install the minified release `.aab` onto a real Android phone with `bundletool install-apks`, cold-start the app, sign in, trigger network JSON calls, open notification deep links, and check `adb logcat *:E`."
          },
          {
            title: "Confirm Automatic Mapping & Native Symbol Upload in Play Console",
            detail: "After uploading to Closed Testing, open **App bundle explorer > Downloads** and verify Play Console displays a **ReTrace mapping file** (and native debug symbols if using NDK/Flutter/Hermes) so Android Vitals and Crashlytics stack traces are 100% readable."
          },
          {
            title: "Pair Human Closed Testing with Strictly Separate ARM64 ADB QA",
            detail: "Use GOOtester's `$12 Standard` (15 human testers / 16d) or `$20 Premium` (25 human testers / 24d) to run standalone physical-device ARM64 ADB QA alongside—but strictly separated from—real human Play Store opt-ins via `gootester-community@googlegroups.com`, giving you deterministic logcat diagnostics if any release regression slips through."
          }
        ],
        callout: {
          tone: "warning",
          title: "Do Not Confuse R8 Crashes with SHA-1 Auth Failures",
          body: "A signed Play Store `.aab` changes two things simultaneously relative to debug mode: R8 minification turns on AND Google Play App Signing re-signs the APK with your Play release certificate. If sign-in fails without a `ClassNotFoundException`, verify your Play App Signing SHA-1/SHA-256 in Firebase/Google Cloud too. Google Play always evaluates Production Access independently."
        },
        bullets: [
          "In Expo `app.json`, configure `[\"expo-build-properties\", { \"android\": { \"enableProguardInReleaseBuilds\": true, \"enableShrinkResourcesInReleaseBuilds\": true, \"extraProguardRules\": \"...\" } }]` so rules survive every EAS cloud build.",
          "Archive your `mapping.txt` and Flutter `build/symbols/` zip per `versionCode` in CI artifacts so historical Crashlytics traces can always be retraced.",
          "If a single third-party SDK breaks only under R8 full mode, diagnose with `-printconfiguration build/r8-merged-config.txt` to see exact merged consumer rules instead of disabling R8 globally.",
          "Always test cold start after force-stopping the app (`adb shell am force-stop com.example.myapp`) to catch lazy-initialized reflection bugs."
        ]
      }
    ],
    checklist: [
      "Audit `android/app/proguard-rules.pro` (or Expo `extraProguardRules`) to keep JSON DTOs, generic `Signature` metadata, Flutter/Expo bridges, Firebase, and Play Billing classes.",
      "Add `android/app/src/main/res/raw/keep.xml` if `isShrinkResources = true` is enabled alongside string-referenced notification icons or raw assets.",
      "Build the signed release `.aab` locally and test every critical user flow on a physical ARM64 phone via `bundletool install-apks` before Play Console upload.",
      "Verify `BUNDLE-METADATA/com.android.tools.build.obfuscation/proguard.map` is embedded inside your `.aab` and visible in Play Console App Bundle Explorer.",
      "Keep `retrace` ready to deobfuscate any release stack trace immediately rather than blindly turning off `isMinifyEnabled`.",
      "Monitor Android Vitals crash rates throughout Days 1–14 and ship a mid-cycle `versionCode + 1` fix if any device-specific crash appears."
    ],
    faqs: [
      {
        question: "Should I just set minifyEnabled = false in Flutter or Expo to avoid R8 crashes?",
        answer: "Temporarily testing with `isMinifyEnabled = false` locally is a great diagnostic test to confirm whether R8 caused your crash. However, leaving R8 disabled in production bloats your `.aab` download size significantly, leaves bytecode easy to reverse-engineer, and skips dead-code removal. Once confirmed, re-enable R8 and add targeted `-keep` rules for the failing class."
      },
      {
        question: "Why did my app crash on Google Play even though `flutter build apk --release` worked locally?",
        answer: "Two frequent differences explain this: first, Play App Signing uses your Play release SHA-1 certificate (breaking Firebase Auth/Google Sign-In if unregistered); second, `.aab` split APKs deliver only device-matched resources and ABIs, exposing missing native `.so` splits or resource-shrinking bugs that a fat APK masked."
      },
      {
        question: "Does Flutter `--obfuscate` replace Android R8 ProGuard?",
        answer: "No. Flutter's `--obfuscate --split-debug-info` obfuscates your **Dart** symbols inside `libapp.so`, while Android's **R8** shrinks and obfuscates the **Java/Kotlin** host layer, Flutter embedding, Firebase/Billing SDKs, and native Android plugins. Both run during release `.aab` builds."
      },
      {
        question: "Where do I find `mapping.txt` to decode an obfuscated Android Vitals stack trace?",
        answer: "Gradle writes it to `android/app/build/outputs/mapping/release/mapping.txt` and automatically packages it inside your `.aab` (`proguard.map`). Play Console reads it automatically for `.aab` uploads; for local traces, run `$ANDROID_HOME/cmdline-tools/latest/bin/retrace mapping.txt trace.txt`."
      }
    ],
    relatedSlugs: [
      "firebase-crashlytics-anr-symbolication-ndk-proguard-aab-guide",
      "android-app-bundle-size-r8-shrinking-play-feature-delivery",
      "flutter-appbundle-google-play-closed-testing-12-testers-guide"
    ]
  },

  // ============================================================================
  // ARTICLE 119
  // ============================================================================
  {
    slug: "agency-reusable-closed-testing-qa-runbook-multi-app-studios",
    title: "Agency Closed Testing Runbook: Shipping 10+ Client Apps/Year",
    subtitle:
      "A scalable operational blueprint for Android dev studios and agencies managing 10+ client Personal Play Console launches per year: zero-credential handoffs via Google Groups, Studio 5-Pack bundle math, CI/CD release sync, and shareable PII-redacted Proof Links.",
    directAnswer:
      "Agencies shipping 10+ client Android apps annually avoid Associated Account contagion and Day-9 margin bleed by standardizing four controls: zero-credential client handoffs via `gootester-community@googlegroups.com`, Studio 5-Pack multi-app bundles (20% instant wallet cashback—1 extra app free), per-client local CI/CD track sync, and shareable PII-redacted read-only Proof Links (`/proof/:token`). Google Play always makes Production Access decisions independently.",
    metaTitle: "Agency Closed Testing Runbook: 10+ Apps/Yr — GOOtester",
    metaDescription:
      "Operational agency runbook for shipping 10+ client Android apps/year: zero-credential Google Groups, 5-Pack bundle math, CI/CD sync & Proof Links.",
    category: "strategy-comparisons",
    categoryLabel: "Testing Strategy, Comparisons & Security",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    readingTimeMinutes: 8,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Multi-App Studio Operations & QA Architecture"
    },
    tags: [
      "agency google play closed testing runbook",
      "multi app android studio qa workflow",
      "studio 5 pack closed testing pricing",
      "shareable proof links client reporting",
      "zero credential play console handoff",
      "github actions closed testing release sync"
    ],
    heroImage: {
      src: "/assets/blog/agency-reusable-closed-testing-qa-runbook-multi-app-studios.svg",
      alt: "Multi-app agency release operations board showing isolated client Play Console accounts, Studio 5-Pack bundle allocation, CI/CD sync, and shareable read-only Proof Links",
      caption: "Standardizing repeatable, air-gapped 14-day Closed Testing operations across 10+ annual client Android launches."
    },
    diagramImage: {
      src: "/assets/blog/agency-reusable-closed-testing-qa-runbook-multi-app-studios-diagram.svg",
      alt: "Swimlane architecture isolating client Play Console ownership and per-client CI secrets while feeding verified read-only Proof Links back to agency account managers",
      caption: "Zero-credential portfolio isolation: how agencies coordinate human closed testing, separate ARM64 ADB QA, and client reporting without touching client logins."
    },
    keyTakeaways: [
      "Ad-hoc closed testing collapses past 4–5 client apps/year: sharing agency Gmail logins across client Personal Play Console accounts creates **Associated Developer Account** contagion risks, while DIY peer swaps burn 12–16 billable hours per launch.",
      "Pre-funding **Studio 5-Packs** (20% instant wallet cashback—effectively 1 extra app slot free) drops effective per-app agency cost to **$10.00/app on Standard** (15 testers / 16d + separate ARM64 ADB QA) or **$16.67/app on Premium** (25 testers / 24d + separate ADB QA).",
      "Zero-credential client handoff stays strictly air-gapped: each client registers on their own card, uploads the studio's signed `.aab`, attaches `gootester-community@googlegroups.com`, and hands back only the public opt-in URL.",
      "For retainer clients using automated CI/CD, keep each client's Google Play Service Account JSON inside **that client's own repo secrets** and run local zero-trust track sync (`scripts/gootester-play-sync.mjs`) so credentials never leave the client's pipeline.",
      "Replace manual Slack screenshot decks with GOOtester's shareable read-only **Proof Links** (`/proof/:token`), which redact all PII while presenting live timeline verification and separate ARM64 QA evidence—and state clearly in every SOW that Google Play decides Production Access independently."
    ],
    sections: [
      {
        id: "multi-app-bundle-unit-economics-for-agencies",
        heading: "Unit Economics: Shipping 12 Client Android Apps/Year with Studio Multi-App Packs",
        paragraphs: [
          "When an agency ships one or two Android apps a year, ad-hoc tester coordination looks harmless. At **10 to 20 client launches per year**—especially startup MVPs launched on newly registered Personal Developer Accounts while founders wait on incorporation and D-U-N-S numbers—unstructured closed testing quietly destroys delivery margin. Every Day-9 opt-in reset adds 14+ calendar days of idle client check-ins, project manager overhead, and delayed milestone invoices.",
          "Standardizing on GOOtester's **Indie 3-Pack** (15% instant wallet cashback) or **Studio 5-Pack** (20% instant wallet cashback—equal to **1 extra app free** for every 5 purchased) turns closed testing into a fixed, predictable `$10–$17` pass-through line item with built-in headcount buffers and standalone ARM64 ADB QA."
        ],
        table: {
          caption: "Annualized Agency Cost Model for 12 Client Android Launches (USD)",
          headers: [
            "Procurement Model",
            "Cohort Buffer & Separate ADB QA",
            "Cashback / Discount",
            "Effective Cost per App",
            "12-App Annual Net Spend"
          ],
          rows: [
            [
              "DIY / Peer Swap Coordination (~14h @ $80/hr)",
              "High Day-9 churn; zero structured ADB QA",
              "None",
              "$1,120.00 (internal labor)",
              "$13,440.00 opportunity cost"
            ],
            [
              "Single-App Standard ($12/app)",
              "15 human testers / 16d + separate ARM64 ADB QA",
              "0%",
              "$12.00",
              "$144.00"
            ],
            [
              "Indie 3-Pack Standard ($36 + $5.40 cashback)",
              "15 human testers / 16d + separate ARM64 ADB QA",
              "15% instant wallet credit",
              "$10.20 (applied to future slots)",
              "$122.40"
            ],
            [
              "Studio 5-Pack Standard ($60 + $12.00 cashback)",
              "15 human testers / 16d + separate ARM64 ADB QA",
              "20% (= 1 extra Standard free)",
              "$10.00 (6 apps per $60)",
              "$120.00"
            ],
            [
              "Studio 5-Pack Premium ($100 + $20.00 cashback)",
              "25 human testers / 24d + separate ARM64 ADB QA",
              "20% (= 1 extra Premium free)",
              "$16.67 (6 apps per $100)",
              "$200.00"
            ]
          ]
        }
      },
      {
        id: "zero-credential-client-isolation-and-cicd-sync",
        heading: "Zero-Credential Client Isolation & Per-Client CI/CD Release Sync",
        paragraphs: [
          "The #1 existential risk for multi-app mobile studios is **Associated Developer Account contagion**. Never put `ops@example.com` as an Admin across 15 unrelated client Play Consoles, never pay client `$25` registration fees on an agency card, and never reuse an upload `.jks` keystore across projects. For fixed-bid MVP clients, use the **Zero-Access Screen-Share Handoff**: the client drives their own Play Console browser, uploads your signed `.aab`, attaches `gootester-community@googlegroups.com`, enables All Countries, and emails back the public opt-in link.",
          "For vetted retainer clients running automated GitHub Actions pipelines, isolate a **client-owned Google Cloud Service Account JSON** exclusively inside that client's repository secrets (scoped strictly to Release management on that single app). Run local zero-trust track sync inside CI so service account credentials never leave the client's runner while GOOtester receives only verified non-secret track metadata."
        ],
        codeBlock: {
          language: "yaml",
          filename: ".github/workflows/agency-closed-testing-sync.yml",
          code: `name: Client Closed Testing AAB & Zero-Trust Track Sync
on:
  workflow_dispatch:
    inputs:
      campaign_id:
        description: "GOOtester campaign ID for this client release"
        required: true

jobs:
  build-and-sync-closed-track:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: "17"
      - uses: actions/setup-node@v4
        with:
          node-version: "22"

      - name: Build signed release AAB (client-isolated keystore secret)
        run: ./gradlew :app:bundleRelease

      - name: Upload AAB to client Closed Testing track via Play Developer API
        uses: r0adkll/upload-google-play@v1
        with:
          serviceAccountJsonPlainText: \${{ secrets.CLIENT_PLAY_SA_JSON }}
          packageName: \${{ vars.CLIENT_PACKAGE_NAME }}
          releaseFiles: app/build/outputs/bundle/release/app-release.aab
          track: alpha
          status: completed

      - name: Zero-trust track sync (SA JSON stays 100% inside client runner)
        env:
          GOOGLE_APPLICATION_CREDENTIALS: /tmp/client-sa.json
          GOOTESTER_API_KEY: \${{ secrets.GOOTESTER_STUDIO_API_KEY }}
        run: |
          printf '%s' "\${{ secrets.CLIENT_PLAY_SA_JSON }}" > /tmp/client-sa.json
          node scripts/gootester-play-sync.mjs \
            --package "\${{ vars.CLIENT_PACKAGE_NAME }}" \
            --campaign "\${{ inputs.campaign_id }}" \
            --google-group "gootester-community@googlegroups.com"
          rm -f /tmp/client-sa.json`
        }
      },
      {
        id: "shareable-read-only-proof-links-client-reporting",
        heading: "Replacing Status Decks with Shareable Read-Only Proof Links (/proof/:token)",
        paragraphs: [
          "During a 14-day closed testing window, non-technical founders routinely message project managers every 48 hours asking: *'Are the testers actually using it? How many days are left? Did anything crash?'* Manually exporting spreadsheets or pasting raw internal screenshots wastes hours per week and risks accidentally exposing tester emails or agency billing amounts.",
          "GOOtester's **Shareable Read-Only Proof Links** (`/proof/:token`) eliminate weekly reporting friction cleanly. Each campaign generates a tokenized, read-only status page that **automatically redacts all PII and commercial metadata** (zero tester emails, zero raw tester IDs, zero agency checkout prices, zero internal notes) while presenting verified track readiness, 14-day human opt-in window progress, and strictly separated physical-device ARM64 ADB QA screenshots and evidence."
        ],
        bullets: [
          "Paste the client's `/proof/:token` URL directly into their Linear/Jira release ticket or Notion launch portal on Day 1 so stakeholders can self-serve live progress 24/7.",
          "Because commercial amounts are redacted by default, agencies can bundle `$12 Standard` or `$20 Premium` seamlessly inside fixed-bid QA & Launch SOW packages without billing awkwardness.",
          "Use instant **Regenerate** or **Revoke** controls on any Proof Link the moment a retainer closes or if a link is forwarded outside the client's team.",
          "Keep human Play Store opt-in counts and standalone ARM64 ADB QA evidence displayed in separate sections—never conflate automated device runs with human testers in client executive summaries."
        ]
      },
      {
        id: "repeatable-21-day-agency-launch-sprint-sop",
        heading: "The Reusable 21-Day Agency Closed Testing Sprint SOP",
        paragraphs: [
          "Standardize every client Android engagement around a deterministic 21-day launch sprint (accounting for initial Google Play review latency, 14 consecutive testing days, a mid-cycle update, and Production Access filing) so project managers and engineers execute the exact same checklist across App #1 and App #15."
        ],
        numberedSteps: [
          {
            title: "Sprint Gate A (Days -3 to 0): Air-Gapped Pre-Flight & Track Setup",
            detail: "Run local `bundletool` + 16 KB page alignment + API 36 + R8 checks on the client's signed `.aab`. Hold a 10-minute client screen-share to upload v1.0, bind `gootester-community@googlegroups.com`, enable All Countries, and verify **Publishing Overview** is clear. GOOtester's clock starts only after Google marks the track `Available to testers`."
          },
          {
            title: "Sprint Gate B (Days 1–6): Buffered Cohort Launch & Proof Link Handoff",
            detail: "Allocate a pre-funded **Studio 5-Pack** slot (`$20 Premium` 25 testers/24d is ideal when clients take extra days to submit Production Access; `$12 Standard` 15 testers/16d fits tight agency turnarounds). Share the client's read-only `/proof/:token` link and review standalone ARM64 ADB QA startup evidence."
          },
          {
            title: "Sprint Gate C (Days 7–11): Mandatory Mid-Cycle Polish Build (versionCode + 1)",
            detail: "Collect concrete usability, layout, and crash findings from Week 1, ship a real `versionCode + 1` improvement build (fixing insets, onboarding copy, or slow queries), and record exact commit summaries in the client's release changelog."
          },
          {
            title: "Sprint Gate D (Days 14–18): Evidence-Backed Production Access Brief",
            detail: "Deliver a bespoke, truthful draft for Google Play's 3 Production Access prompts referencing exact version codes and bug fixes shipped during Days 1–14. Have the client submit **Apply for Production** on their own console while keeping the Closed Testing track active until Production goes live."
          }
        ],
        callout: {
          tone: "info",
          title: "Truthful Agency SOW Language Protects Both Studio & Client",
          body: "Never promise fixed Play Store approval outcomes in agency contracts. State transparently that your studio guarantees a compliant `targetSdk = 36` release, 15–25 real consented human testers across 14–24 days, separate ARM64 QA evidence, and a documented mid-cycle update—while **Google Play alone makes every Production Access decision independently**."
        }
      }
    ],
    checklist: [
      "Require every client to register and fund their own Google Play Console account with a dedicated, single-app upload keystore (`.jks`).",
      "Standardize client onboarding on a 10-minute screen-share binding `gootester-community@googlegroups.com` and All Countries without touching client passwords.",
      "Pre-fund Studio 5-Packs (20% instant wallet cashback = 1 extra app free) to lock `$10.00/app` (Standard) or `$16.67/app` (Premium) unit economics across 10+ annual launches.",
      "Isolate retainer CI/CD Play Developer API Service Account JSONs inside each client's own repository secrets—never across multiple clients.",
      "Embed each campaign's PII-redacted read-only Proof Link (`/proof/:token`) in the client's project tracker and revoke/rotate after handoff.",
      "Build a mandatory Day 7–11 `versionCode + 1` bug-fix sprint and honest Production Access disclaimer into every agency launch SOW."
    ],
    faqs: [
      {
        question: "How does Studio 5-Pack cashback work when our agency runs 12 client apps a year?",
        answer: "Purchasing a Studio 5-Pack credits 5 campaign slots plus 20% instant wallet cashback (`$12.00` on a `$60` Standard 5-Pack or `$20.00` on a `$100` Premium 5-Pack)—which pays for a 6th app slot of the same tier automatically. Buying two Studio 5-Packs across a year covers 12 client launches cleanly."
      },
      {
        question: "Can clients see our agency's GOOtester pricing or tester emails inside a Shareable Proof Link?",
        answer: "No. Shareable read-only Proof Links (`/proof/:token`) strictly redact payment amounts, agency billing details, tester emails, raw tester IDs, and internal notes while showing verified track readiness, 14-day progress, and standalone ARM64 QA artifacts."
      },
      {
        question: "Should an agency choose Standard ($12) or Premium ($20) for client projects?",
        answer: "Most agencies prefer **Premium** (25 real human testers across 24 consecutive days + separate ARM64 ADB QA; `$16.67/app` effective via Studio 5-Pack) because slow client sign-off between Day 14 and clicking 'Apply for Production' never risks the window lapsing early."
      },
      {
        question: "What if our agency manages clients who already have D-U-N-S Organization accounts?",
        answer: "Verified D-U-N-S Organization accounts are exempt from Google Play's mandatory 12-tester / 14-day gate, though many agencies still run a rapid pre-launch closed test or standalone physical-device ARM64 QA to verify Android Vitals and Catch R8/16 KB defects before public rollout."
      }
    ],
    relatedSlugs: [
      "closed-testing-agency-client-handoff-zero-password-workflow",
      "automating-closed-testing-releases-github-actions-ci-bridge",
      "complete-2026-google-play-indie-android-launch-master-checklist"
    ]
  },

  // ============================================================================
  // ARTICLE 120
  // ============================================================================
  {
    slug: "complete-2026-google-play-indie-android-launch-master-checklist",
    title: "2026 Google Play Indie Android Launch Master Checklist",
    subtitle:
      "The complete Day -14 to Production Staged Rollout engineering checklist for solo and indie Android developers: upload keystores, Android 16 (API 36), 16 KB page alignment, Play Billing Library 8, App Content declarations, 14-day Closed Testing, and staged rollout gates.",
    directAnswer:
      "Launching an indie Android app on Google Play in 2026 spans three phases: Day -14 readiness (isolated keystore, `targetSdk = 36`, 16 KB alignment, Play Billing 8, App Content declarations, test login), Days 1–14 execution (12–25 real testers, mid-cycle update, separate ARM64 QA), and Day 15+ staged rollout. Google Play decides every approval independently.",
    metaTitle: "2026 Google Play Android Launch Checklist — GOOtester",
    metaDescription:
      "End-to-end 2026 Google Play indie launch checklist: Day -14 keystore, API 36, 16 KB pages, Billing v8, Days 1-14 closed testing & staged rollout.",
    category: "policy-compliance",
    categoryLabel: "Play Console Policy & Compliance",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    readingTimeMinutes: 8,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "End-to-End Android Release & Compliance Engineering"
    },
    tags: [
      "2026 google play indie launch checklist",
      "android 16 api 36 16kb launch guide",
      "play billing library 8 closed testing checklist",
      "google play personal account 12 testers master guide",
      "android release pre-flight bash audit",
      "google play production access staged rollout"
    ],
    heroImage: {
      src: "/assets/blog/complete-2026-google-play-indie-android-launch-master-checklist.svg",
      alt: "End-to-end 2026 Google Play Android launch timeline from Day -14 keystore and API 36 compliance through 14-day Closed Testing to staged Production rollout",
      caption: "Every engineering, policy, and QA gate required to take a 2026 indie Android app from local build to 100% Production rollout."
    },
    diagramImage: {
      src: "/assets/blog/complete-2026-google-play-indie-android-launch-master-checklist-diagram.svg",
      alt: "Five-phase release pipeline diagram mapping Pre-Flight Build Audits, App Content Declarations, Closed Testing Retention, Mid-Cycle Iteration, and Staged Rollout Monitoring",
      caption: "Synchronizing binary readiness, Play Console declarations, buffered human closed testing, and separate physical-device QA."
    },
    keyTakeaways: [
      "Lock core binary compliance by **Day -14**: dedicated upload keystore (`.jks`) backed up offline, `targetSdk = 36` (Android 16) with edge-to-edge `WindowInsets`, **16 KB ELF page alignment** for every `.so` library, and **Play Billing Library 8** (`billing-ktx:8.0.0`) if monetized.",
      "Complete every **Policy > App content** declaration before Day 0—Privacy Policy, working Account Deletion URL, Data Safety, IARC Content Rating, Ads/AdMob test IDs, Foreground Service/Location videos if used, and **App Access** sandbox login (`reviewer@example.com`) bypassing live SMS OTP.",
      "Configure a single canonical Closed Testing track with **All Countries** enabled and `gootester-community@googlegroups.com` bound under Google Groups, starting your 14-consecutive-day testing clock only after Google marks the track `Available to testers`.",
      "Choose a buffered cohort (`$12 Standard` 15 testers/16d or `$20 Premium` 25 testers/24d, both including strictly separate ARM64 physical-device ADB QA; or `$6 Basic` 12 testers/14d) and ship at least one genuine mid-cycle `versionCode + 1` update during Days 5–10.",
      "After Day 14, submit truthful, evidence-backed answers to Google Play's 3 Production Access questions, promote via **staged rollout** (`10% -> 25% -> 50% -> 100%`), and keep Closed Testing active until Production goes live; Google Play evaluates every approval independently."
    ],
    sections: [
      {
        id: "master-launch-timeline-day-minus-14-to-production",
        heading: "The 5-Phase 2026 Indie Android Launch Timeline (Day -14 to Staged Rollout)",
        paragraphs: [
          "Most indie Android launches do not fail because the app idea is weak—they stall for 3 to 6 weeks because technical gates, Play Console declarations, and Closed Testing steps are executed out of order. Uploading an `.aab` with a deprecated Play Billing 7 SDK, missing 16 KB alignment, or broken SMS-only login triggers avoidable rejections right in the middle of your launch schedule.",
          "Follow this five-phase sequence strictly in order so every binary, policy, and telemetry gate passes cleanly before you open your Production Access application."
        ],
        table: {
          caption: "2026 Google Play Indie Android Launch Master Matrix",
          headers: [
            "Launch Phase",
            "Mandatory Engineering & Policy Gates",
            "Play Console Location",
            "Common Blocker Prevented"
          ],
          rows: [
            [
              "Phase 1: Day -14 to -8 (Binary & Signing)",
              "Dedicated `.jks` keystore, Play App Signing, `targetSdk = 36`, `minSdk = 24–26`, 16 KB `.so` alignment, R8 `proguard.map`, Play Billing 8",
              "Setup > App signing & local CI / `bundletool`",
              "Upload rejections, Day-1 R8 crashes, 16 KB hard blocks"
            ],
            [
              "Phase 2: Day -7 to -1 (Declarations & Access)",
              "Privacy Policy + Account Deletion URL, Data Safety, IARC, Ads/test AdMob IDs, FGS/Location video (if needed), `reviewer@example.com` login",
              "Policy > App content & Grow > Main store listing",
              "App Access login rejections, Data Safety mismatches, AdMob IVT bans"
            ],
            [
              "Phase 3: Day 0 (Closed Track Launch)",
              "Single Closed Testing track, All Countries enabled, `gootester-community@googlegroups.com`, Publishing Overview cleared, wait for `Available to testers`",
              "Testing > Closed testing & Publishing overview",
              "Opt-in URL HTTP 404 ('Item not found'), region locks, wasted clock days"
            ],
            [
              "Phase 4: Days 1–14 (Active Cohort & QA)",
              "12–25 real human testers continuously opted in, standalone ARM64 ADB QA, mid-cycle `versionCode + 1` fix (Days 5–10), Android Vitals < 1.09% crash",
              "Closed testing dashboard & Quality > Android vitals",
              "Day-9/10 clock reset below 12 testers, 'More testing required' rejection"
            ],
            [
              "Phase 5: Day 15+ (Production & Rollout)",
              "Truthful 3-question Production Access form, keep Closed track active during review, switch to live AdMob/Billing, staged rollout `10% -> 100%`",
              "Dashboard > Apply for production & Release > Production",
              "Premature track pause, unmonitored Day-1 production crash spike"
            ]
          ]
        }
      },
      {
        id: "day-minus-14-automated-preflight-aab-audit",
        heading: "Day -14 Pre-Flight Audit Script: Verify API 36, 16 KB Alignment, ABIs & R8 in 30 Seconds",
        paragraphs: [
          "Before uploading `versionCode 1` to Play Console, run a deterministic shell check against your signed release `.aab`. Verify six non-negotiable 2026 requirements in a single pass: `targetSdkVersion >= 36`, safe `minSdkVersion`, `arm64-v8a` presence, `16384` (`0x4000`) ELF `LOAD` segment alignment on every native `.so` library (mandatory ahead of Google Play's 16 KB enforcement cutoffs), embedded R8 `proguard.map`, and zero unintended `uses-feature` locks."
        ],
        codeBlock: {
          language: "bash",
          filename: "preflight-2026-launch-audit.sh",
          code: `#!/usr/bin/env bash
set -euo pipefail

AAB="\${1:-app/build/outputs/bundle/release/app-release.aab}"
TMP="build/preflight-2026"
rm -rf "$TMP" && mkdir -p "$TMP"

echo "=== 1. SDK levels, ABIs & R8 mapping verification ==="
bundletool dump manifest --bundle="$AAB" | grep -E "minSdkVersion|targetSdkVersion|versionCode"
unzip -l "$AAB" | grep -E "base/lib/(arm64-v8a|armeabi-v7a|x86_64)/" | awk '{print $4}' | cut -d/ -f1-3 | sort -u
unzip -l "$AAB" | grep -q "proguard.map" && echo "OK: R8 mapping.txt bundled" || echo "WARN: proguard.map missing"

echo "=== 2. 16 KB ELF page-size alignment check (arm64-v8a / x86_64) ==="
unzip -q "$AAB" "base/lib/arm64-v8a/*.so" "base/lib/x86_64/*.so" -d "$TMP" 2>/dev/null || true
if find "$TMP" -name "*.so" | grep -q .; then
  while IFS= read -r sofile; do
    align=$(llvm-readelf -l "$sofile" 2>/dev/null | awk '/LOAD/ {print $NF}' | sort -u | tr '\n' ' ')
    echo "ELF $(basename "$sofile") -> LOAD align: $align (need 0x4000 / 16384)"
  done < <(find "$TMP" -name "*.so")
else
  echo "OK: Pure DEX/Kotlin bundle (no native .so libraries)"
fi

echo "=== 3. Check Play Billing Library version in Gradle dependencies ==="
./gradlew :app:dependencies --configuration releaseRuntimeClasspath | grep "com.android.billingclient:billing" || echo "No Play Billing dependency found"`
        }
      },
      {
        id: "days-1-to-14-execution-without-clock-resets",
        heading: "Days 1–14 Closed Testing Execution: Protecting Your Streak & Building Evidence",
        paragraphs: [
          "Once Phase 1 and Phase 2 clear without errors, your objective during Days 1–14 is simple: maintain **at least 12 continuously opted-in real human testers** across 14 unbroken days while generating genuine, demonstrable product improvements. Never launch a bare-minimum 12-tester peer swap if your release calendar cannot afford a Day-10 reset when a single tester clears storage or switches phones."
        ],
        numberedSteps: [
          {
            title: "Verify Track Reachability Before Starting the 14-Day Service Clock",
            detail: "Confirm your Closed Testing release shows `Available to testers`, `gootester-community@googlegroups.com` is saved under Google Groups, and **Publishing Overview** has zero unpublished changes. GOOtester starts your 14/16/24-day clock only after verifying track setup."
          },
          {
            title: "Select a Buffer Tier Matching Your Risk Tolerance",
            detail: "Choose `$6 Basic` (12 human testers / 14d) for flexible prototypes, `$12 Standard` (15 human testers / 16d + strictly separate physical-device ARM64 ADB QA) for standard indie launches, or `$20 Premium` (25 human testers / 24d + separate ARM64 ADB QA) for maximum attrition safety."
          },
          {
            title: "Ship a Real Mid-Cycle Update (versionCode + 1) Between Days 5 and 10",
            detail: "Review real tester feedback, Pre-Launch Report warnings, and separate ARM64 ADB QA findings. Ship a meaningful bug-fix or UX polish update (for example, fixing Android 16 edge-to-edge overlaps, cold-start jank, or onboarding clarity) and log exact release notes."
          },
          {
            title: "Keep Android Vitals Clean & Never Pause the Track Early",
            detail: "Monitor **Quality > Android vitals** to stay comfortably below Google's bad-behavior limits (`1.09%` user-perceived crash rate, `0.47%` ANR rate). Leave Closed Testing active continuously until your Production release is approved and live."
          }
        ]
      },
      {
        id: "day-15-production-access-and-staged-rollout",
        heading: "Day 15+: Production Access Submission, Staged Rollout & Post-Launch Guardrails",
        paragraphs: [
          "When Play Console unlocks the **Apply for production** button after 14 consecutive compliant days, treat the 3 mandatory questionnaire prompts like an engineering post-mortem—not marketing copy. Cite how testers were recruited, quote real usability or device bugs reported, name the exact `versionCode` fixes shipped mid-cycle, and explain concrete stability checks verifying production readiness.",
          "Once Google Play grants Production Access, resist the urge to blast v1.0 to 100% of users on minute one. Promote your verified build using **Staged Rollout** (`10% -> 25% -> 50% -> 100%`) over 3–5 days while watching real-user Android Vitals, live Play Billing RTDN webhooks, and live AdMob fill rates."
        ],
        callout: {
          tone: "info",
          title: "Independent Google Play Decision Reminder",
          body: "Executing every technical gate, App Content declaration, and 14-day closed testing milestone gives your app a rock-solid engineering foundation—yet **Google Play alone determines Production Access and app approvals independently** based on app quality, telemetry, and policy compliance."
        },
        bullets: [
          "Switch AdMob ad units from Google's official test IDs to production unit IDs only on the Production candidate build (never click live ads during closed testing).",
          "Verify Firebase/Google Cloud OAuth SHA-1 & SHA-256 fingerprints match **Play App Signing's** release key before promoting to Production.",
          "Back up your upload `.jks` keystore, alias, and passwords in two encrypted offline vaults—losing an upload key delays emergency hotfixes.",
          "Calendar Google Play's recurring annual August 31 Target API level and Play Billing Library deadlines so your live app never hits sudden update blocks in 2027."
        ]
      }
    ],
    checklist: [
      "Back up your unique `.jks` upload keystore offline and verify Play App Signing SHA-1/SHA-256 fingerprints in Firebase, Google Sign-In, and `assetlinks.json`.",
      "Verify `targetSdk = 36`, Android 16 edge-to-edge `WindowInsets`, 16 KB ELF page alignment, R8 `mapping.txt`, and Play Billing Library 8 (`billing-ktx:8.0.0`).",
      "Complete every **App content** declaration (Privacy Policy, Account Deletion URL, Data Safety, IARC, Ads, FGS/Location videos) and supply a non-OTP test login (`reviewer@example.com`).",
      "Configure one canonical Closed Testing track with All Countries enabled and `gootester-community@googlegroups.com`, verifying zero pending edits in Publishing Overview.",
      "Complete 14 consecutive days with 12–25 real consented human testers, strictly separate ARM64 ADB QA, and at least one real mid-cycle `versionCode + 1` update.",
      "Submit specific, evidence-backed Production Access answers, keep Closed Testing active during review, and launch Production via staged rollout (`10% -> 25% -> 50% -> 100%`)."
    ],
    faqs: [
      {
        question: "How many total calendar days should a solo indie developer budget from first upload to live Production?",
        answer: "Budget **21 to 28 calendar days** end-to-end: 1–5 days for initial Closed Testing review, 14 consecutive days of active closed testing (with a 15–25 tester buffer to avoid Day-10 resets), and 2–7 days for Google Play's Production Access and first Production release reviews."
      },
      {
        question: "Can I use live AdMob ads during the 14-day Closed Testing period?",
        answer: "No—always configure AdMob official test ad unit IDs or register test devices during Closed Testing. Real impressions and accidental clicks from a small closed-tester cohort routinely trigger AdMob Invalid Traffic (IVT) limits or account suspension before you even launch."
      },
      {
        question: "Does completing every item on this 2026 checklist guarantee Google Play Production Access?",
        answer: "No. Following these engineering, compliance, and testing steps eliminates the vast majority of preventable rejections, but Google Play evaluates every Production Access submission independently based on overall app quality, user value, Android Vitals, and policy compliance."
      },
      {
        question: "When is it safe to pause or deactivate my Closed Testing track?",
        answer: "Wait until your Production Access is approved **and** your promoted Production release is fully live (`Available on Google Play`) for public users. Pausing Closed Testing while Production Access is still pending review can interrupt track telemetry unnecessarily."
      }
    ],
    relatedSlugs: [
      "pre-flight-checklist-before-starting-14-day-google-play-closed-test",
      "google-play-production-access-questionnaire-winning-examples-2026",
      "google-play-staged-rollout-after-closed-testing"
    ]
  }
];
