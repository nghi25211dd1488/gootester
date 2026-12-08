/**
 * GOOtester V12 — SEO/GEO Blog Content Cluster 15:
 * No-Code / Low-Code / Game Engine / Firebase & AdMob Android Playbooks:
 * FlutterFlow, Thunkable/Kodular/MIT App Inventor, Bubble/Adalo/Median.co Wrappers,
 * Construct 3 & GDevelop HTML5 Games, Unreal Engine 5 (16 KB & PAD),
 * Firebase App Distribution vs. Play Closed Testing, and AdMob Invalid Traffic Protection (Articles 87–93)
 * Domain allowlist enforced: only @gootester.com and @example.com email examples.
 */

export const CLUSTER_15_NOCODE_BUILDERS_PLAYBOOKS_ARTICLES = [
  // ============================================================================
  // ARTICLE 87
  // ============================================================================
  {
    slug: "flutterflow-google-play-closed-testing-12-testers-guide",
    title: "Publish FlutterFlow Apps on Google Play: 12 Testers & AAB Guide",
    subtitle:
      "Fix FlutterFlow's Internal Testing deployment trap, bind Google Play App Signing SHA-1/SHA-256 keys to Firebase Auth and App Check, clear targetSdk 35/36 checks, and complete 14-day Closed Testing.",
    directAnswer:
      "FlutterFlow's one-click Play Store deploy uploads signed `.aab` bundles to the Internal Testing track, which never counts toward Google Play's 12-tester 14-day rule. To qualify for Production Access, promote that release to Closed Testing, bind Play App Signing SHA-1/SHA-256 keys in Firebase, target API 35/36, and keep 12+ opted-in testers active for 14 consecutive days.",
    metaTitle: "Publish FlutterFlow Apps on Google Play: 12 Testers Guide",
    metaDescription:
      "Deploy FlutterFlow apps to Google Play Closed Testing, fix Internal track traps, bind Play App Signing SHA-1 to Firebase, and pass 14-day testing.",
    category: "frameworks-vibe-coding",
    categoryLabel: "Indie Frameworks, Vibe Coding & CI/CD",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    readingTimeMinutes: 8,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "FlutterFlow & Low-Code Android Release Architecture"
    },
    tags: [
      "flutterflow google play closed testing",
      "flutterflow 12 testers 14 days",
      "flutterflow internal testing vs closed testing",
      "flutterflow firebase sha1 play app signing",
      "flutterflow target sdk 35 36 aab",
      "publish flutterflow app android"
    ],
    heroImage: {
      src: "/assets/blog/flutterflow-google-play-closed-testing-12-testers-guide.svg",
      alt: "Release pipeline showing FlutterFlow Codemagic AAB deployment promoted from Internal Testing to Google Play Closed Testing with Firebase SHA-1 verification",
      caption: "Moving a FlutterFlow build from automated Internal Testing into an active 14-day Google Play Closed Testing track."
    },
    diagramImage: {
      src: "/assets/blog/flutterflow-google-play-closed-testing-12-testers-guide-diagram.svg",
      alt: "Architecture diagram illustrating Play App Signing SHA-1 certificate sync with Firebase Auth, App Check Play Integrity, and Closed Testing promotion",
      caption: "Why FlutterFlow builds work in Test Mode yet break on Play Store installs—and how syncing Play App Signing SHA fingerprints fixes Firebase Auth."
    },
    keyTakeaways: [
      "FlutterFlow's built-in **Deploy to Play Store** button defaults to the **Internal Testing** track (`internal`), which never triggers or increments Google Play's 14-day Closed Testing requirement for Personal Developer Accounts.",
      "You do not need to abandon FlutterFlow's Codemagic pipeline: let FlutterFlow upload your signed `.aab` to Internal Testing, then click **Promote release > Closed testing** inside Play Console and submit changes for review.",
      "Google Play re-signs every uploaded `.aab` with its cloud **App Signing key**, breaking Firebase Google Sign-In, Phone OTP, Dynamic Links, and Play Integrity App Check until you register Play Console's SHA-1 and SHA-256 fingerprints in Firebase.",
      "Audit FlutterFlow custom pub.dev packages before Day 1 so third-party native plugins compile cleanly against `targetSdk = 36`, Android 15/16 edge-to-edge system insets, and 16 KB ELF page alignment.",
      "Pair your Closed Testing track with `gootester-community@googlegroups.com`, ship at least one version bump (`1.0.1+2`) during Days 1–14, and remember Google Play evaluates Production Access independently."
    ],
    sections: [
      {
        id: "why-flutterflow-one-click-deploy-misses-closed-testing",
        heading: "Why FlutterFlow's One-Click Play Deploy Never Starts Your 14-Day Clock",
        paragraphs: [
          "FlutterFlow's **Mobile Deployment** integration uses Codemagic and a Google Cloud Service Account key to compile and upload a release `.aab` to Google Play Console. By default, FlutterFlow targets **Internal testing** so builds skip full Play review and reach your test phone quickly.",
          "That default creates the #1 FlutterFlow launch stall: builders invite 12 friends to Internal Testing, wait two weeks, and find **Dashboard > Closed testing** stuck at `0 of 12 testers`. Google Play requires an approved **Closed testing** track (`Alpha` or custom) with continuous opt-ins across 14 consecutive days."
        ],
        table: {
          caption: "FlutterFlow Deployment Tracks vs. Google Play 12-Tester Eligibility",
          headers: ["Play Console Track", "FlutterFlow Default?", "Counts for 12-Tester Rule?", "Recommended Engineering Role"],
          rows: [
            ["Internal Testing (`internal`)", "Yes (default target)", "No — zero Production credit", "Fast solo smoke tests after Codemagic builds"],
            ["Closed Testing (`alpha` / custom)", "Optional / via Promote", "Yes — mandatory 14-day clock", "Run 12–25 real testers via Google Group"],
            ["Open Testing (`beta`)", "No (locked initially)", "No — unlocked after Production", "Post-approval public beta rollouts"],
            ["Production (`production`)", "Blocked on new Personal", "Target destination", "Public store release after Play approval"]
          ]
        }
      },
      {
        id: "fixing-firebase-auth-and-app-check-sha-1-mismatch",
        heading: "Fixing Broken Firebase Auth & App Check After Play App Signing",
        paragraphs: [
          "A FlutterFlow app often passes every login flow inside Run Mode, Local Run, and direct APK installs—only to fail with `PlatformException(sign_in_failed, ApiException: 10)` or `FirebaseAppCheck` token rejections the moment Closed Testers download it from Google Play.",
          "The culprit is **Google Play App Signing**. FlutterFlow's Codemagic pipeline signs the `.aab` with an **Upload Key**, whereas Google Play strips that signature and re-signs the distributed APKs with Google's **App Signing Key**. Until Firebase knows Google's cloud SHA-1 and SHA-256 certificates, Google OAuth and Play Integrity reject every Play-distributed install."
        ],
        numberedSteps: [
          {
            title: "Copy Play App Signing Fingerprints From Play Console",
            detail: "Open Play Console > **Test and release > Setup > App signing** and copy both the **SHA-1** and **SHA-256** values listed under **App signing key certificate** (keep the Upload key fingerprints registered too for local builds)."
          },
          {
            title: "Register Both Fingerprints in Firebase Project Settings",
            detail: "Open Firebase Console > **Project Settings > Your apps > Android app** (`com.example.myffapp`), click **Add fingerprint**, and paste both Play App Signing SHA-1 and SHA-256 hashes."
          },
          {
            title: "Enable Play Integrity API for Firebase App Check",
            detail: "If your FlutterFlow project enforces **Firebase App Check**, switch the Android attestation provider from legacy SafetyNet to **Play Integrity** in Firebase Console and link your Google Cloud project inside Play Console > **App integrity**."
          },
          {
            title: "Regenerate Config Files in FlutterFlow & Bump Build Number",
            detail: "Return to FlutterFlow > **Settings > Firebase > Regenerate Config Files** so the updated `google-services.json` is baked into the next build, increment Build Number (`+2`), deploy, and promote the new `.aab` to Closed Testing."
          }
        ],
        callout: {
          tone: "warning",
          title: "Never Ship Day 1 Without Testing Play-Signed Login First",
          body: "Before inviting 12+ testers to your Closed track, install the Play-signed build on one of your own Android devices from the Internal or Closed opt-in URL and sign in with a fresh test account (`reviewer@example.com`). If `ApiException: 10` appears, your Play App Signing SHA-1 is missing in Firebase."
        }
      },
      {
        id: "target-sdk-35-36-and-16kb-alignment-in-flutterflow",
        heading: "Verifying targetSdk 35/36, 16 KB Native Libraries & Custom Packages",
        paragraphs: [
          "Google Play enforces **API 35/36 (`targetSdk`)** compliance and **16 KB page-size alignment** for native `.so` libraries on Android 15 and 16. Standard FlutterFlow projects stay current automatically, yet custom `pubspec.yaml` plugins—barcode scanners, WebRTC SDKs, SQLite wrappers, or map packages—can pull unaligned `.so` binaries or stale `compileSdk` targets.",
          "If Play Console flags a target SDK or 16 KB error when promoting your `.aab`, sync your FlutterFlow project to GitHub, verify `android/app/build.gradle`, and audit every packaged `.so` binary before rebuilding."
        ],
        codeBlock: {
          language: "groovy",
          filename: "android/app/build.gradle (FlutterFlow GitHub Sync Check)",
          code: `android {
    namespace "com.example.myffapp"
    compileSdk 36

    defaultConfig {
        applicationId "com.example.myffapp"
        minSdkVersion 24
        targetSdkVersion 36
        versionCode flutterVersionCode.toInteger()
        versionName flutterVersionName
    }

    // Ensure uncompressed native libraries stay 16 KB aligned on Android 15/16
    packagingOptions {
        jniLibs {
            useLegacyPackaging false
        }
    }
}`
        },
        bullets: [
          "Wrap top and bottom FlutterFlow page templates in **Safe Area** enabled scaffolds so Android 15/16 edge-to-edge gesture bars never overlap bottom navigation tabs or Floating Action Buttons.",
          "Check **Settings > Permissions** inside FlutterFlow and remove unused `CAMERA`, `READ_MEDIA_IMAGES`, or `ACCESS_FINE_LOCATION` entries—Play Console rejects undeclared or unjustified sensitive permissions.",
          "Verify your **Data Safety** form covers Firebase Analytics, Crashlytics, FCM push tokens, and Firestore user identifiers injected automatically by FlutterFlow's Firebase integration."
        ]
      },
      {
        id: "promoting-and-running-14-day-closed-testing-cleanly",
        heading: "Promoting to Closed Testing & Running a Disciplined 14-Day Cycle",
        paragraphs: [
          "After FlutterFlow uploads your `.aab` to Internal Testing, open Play Console > **Internal testing**, click **Promote release > Closed testing**, bind `gootester-community@googlegroups.com` in **Testers > Google Groups**, enable all 170+ countries, and click **Send changes for review** in **Publishing overview**.",
          "GOOtester ($6 Basic: 12 human testers/14d, $12 Standard: 15 testers/16d, $20 Premium: 25 testers/24d) starts your clock only after Play Console Google Group verification. Standard and Premium plans also add strictly separate ARM64 physical-device ADB QA to catch layout or Firestore startup bugs early. Ship at least one mid-cycle FlutterFlow bump (`1.0.1+2`) before applying—Google Play decides Production Access independently."
        ],
        callout: {
          tone: "info",
          title: "Keep FlutterFlow Build Numbers Strictly Increasing",
          body: "If you manually switch between FlutterFlow's cloud deployment and local GitHub/Codemagic builds, confirm your `versionCode` (Build Number) strictly exceeds the highest code already in Play Console's App Bundle Explorer, or the upload will fail immediately."
        }
      }
    ],
    checklist: [
      "Promote your FlutterFlow `.aab` from Internal Testing to a Closed Testing track and send changes for review in Publishing Overview.",
      "Add Play Console's cloud App Signing SHA-1 and SHA-256 fingerprints to Firebase Project Settings and regenerate config files in FlutterFlow.",
      "Verify `targetSdkVersion` 35/36, Safe Area edge-to-edge layouts, and 16 KB `.so` compliance for any custom pub.dev packages.",
      "Provide a working `reviewer@example.com` demo login in Play Console App Access if Firebase Auth gates the first screen.",
      "Bind `gootester-community@googlegroups.com` on your Closed Testing track and enable all 170+ countries/regions.",
      "Ship at least one incremental FlutterFlow `.aab` update addressing real tester feedback before applying for Production Access."
    ],
    faqs: [
      {
        question: "Can FlutterFlow deploy directly to Google Play Closed Testing instead of Internal Testing?",
        answer: "Yes. In FlutterFlow's Mobile Deployment settings you can keep Internal Testing for quick personal checks and manually promote releases to Closed Testing inside Play Console, or configure a custom Codemagic workflow via GitHub sync targeting the `alpha` track directly."
      },
      {
        question: "Why does Google Sign-In work in FlutterFlow Test Mode but fail on my Closed Testing download?",
        answer: "Google Play re-signs your `.aab` with its cloud App Signing key. Copy the App Signing SHA-1 and SHA-256 from Play Console > Setup > App signing into Firebase Project Settings, click Regenerate Config Files in FlutterFlow, and deploy a new build number."
      },
      {
        question: "Do Internal Testing installs from FlutterFlow count toward the 12 testers for 14 days rule?",
        answer: "No. Google Play only counts opted-in testers on a Closed Testing track whose release has passed Play Console review and remained active for 14 consecutive days."
      },
      {
        question: "Does GOOtester require my FlutterFlow login or Play Console Service Account JSON?",
        answer: "Never. GOOtester operates with zero Play Console or FlutterFlow credentials—you simply add `gootester-community@googlegroups.com` to your Closed Testing track and share your public opt-in URL."
      }
    ],
    relatedSlugs: [
      "flutter-appbundle-google-play-closed-testing-12-testers-guide",
      "firebase-app-distribution-vs-google-play-closed-testing-rule",
      "google-play-12-testers-14-days-complete-guide"
    ]
  },

  // ============================================================================
  // ARTICLE 88
  // ============================================================================
  {
    slug: "thunkable-kodular-mit-app-inventor-google-play-closed-testing",
    title: "Thunkable, Kodular & MIT App Inventor: Pass 12-Tester Testing",
    subtitle:
      "Export signed Android App Bundles (.aab) from visual block builders, resolve targetSdk 35/36 and legacy .aix extension permission errors, declare Data Safety accurately, and complete 14-day closed testing.",
    directAnswer:
      "To publish a Thunkable, Kodular, or MIT App Inventor app on Google Play, export a signed `.aab` targeting API 35/36, audit the merged manifest for legacy `.aix` storage or `AD_ID` permissions, complete accurate Data Safety disclosures, and run a 14-consecutive-day Closed Testing track with at least 12 opted-in testers before requesting Production Access.",
    metaTitle: "Thunkable, Kodular & App Inventor: 12-Tester Play Guide",
    metaDescription:
      "Export signed .aab bundles from Thunkable, Kodular, and MIT App Inventor, fix API 35/36 and legacy extension permissions, and clear 14-day closed testing.",
    category: "frameworks-vibe-coding",
    categoryLabel: "Indie Frameworks, Vibe Coding & CI/CD",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    readingTimeMinutes: 8,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Visual Block Builders & Android Bundle Compliance"
    },
    tags: [
      "thunkable google play closed testing",
      "kodular publish play store 12 testers",
      "mit app inventor aab target sdk 35 36",
      "kodular aix extension permissions error",
      "thunkable signed aab keystore",
      "app inventor google play data safety"
    ],
    heroImage: {
      src: "/assets/blog/thunkable-kodular-mit-app-inventor-google-play-closed-testing.svg",
      alt: "Workflow converting Thunkable, Kodular, and MIT App Inventor visual block projects into compliant signed AAB files for Google Play Closed Testing",
      caption: "From visual drag-and-drop blocks to a manifest-audited, Play-compliant `.aab` ready for 14-day Closed Testing."
    },
    diagramImage: {
      src: "/assets/blog/thunkable-kodular-mit-app-inventor-google-play-closed-testing-diagram.svg",
      alt: "Diagnostic flow showing bundletool manifest inspection to remove legacy READ_EXTERNAL_STORAGE and undeclared AD_ID permissions from block-builder AAB exports",
      caption: "Auditing hidden permissions injected by legacy `.aix` extensions and visual components before Play Console rejects your bundle."
    },
    keyTakeaways: [
      "Google Play rejects `.apk` uploads for new apps—always export a signed **Android App Bundle (`.aab`)** from Thunkable, Kodular Creator, or MIT App Inventor 2 and securely back up your signing keystore (`.keystore` / `.jks`).",
      "Legacy third-party `.aix` extensions in Kodular and MIT App Inventor frequently inject banned or restricted permissions such as `READ_EXTERNAL_STORAGE`, `WRITE_EXTERNAL_STORAGE`, or `REQUEST_INSTALL_PACKAGES`.",
      "Always inspect your exported `.aab` with `bundletool dump manifest` before uploading so your Play Console **Data Safety** and **Advertising ID (`AD_ID`)** forms match every SDK compiled into the bundle.",
      "Set a unique custom package name (e.g., `com.example.studyflash`) instead of default `appinventor.ai_*` namespaces if you plan to migrate your codebase to Flutter or Kotlin later without losing your Play listing.",
      "Personal Developer Accounts using visual block builders still need 12+ opted-in Closed Testers across 14 consecutive days (`gootester-community@googlegroups.com`), with Production Access decided independently by Google Play."
    ],
    sections: [
      {
        id: "exporting-signed-aab-bundles-from-visual-block-builders",
        heading: "Exporting Signed `.aab` Bundles & Protecting Your Keystore",
        paragraphs: [
          "Visual builders like **Thunkable**, **Kodular Creator**, and **MIT App Inventor 2** remove the need to maintain a local Gradle toolchain, yet Play Console still enforces identical binary rules: every new app must be a signed **Android App Bundle (`.aab`)** targeting **API 35/36** with a strictly incrementing integer `VersionCode`.",
          "Before your first upload, verify your package identifier and immediately export a backup copy of your signing keystore. In MIT App Inventor, use **Projects > Export keystore** (`android.keystore`); in Kodular, download your account keystore under **Preferences > Export Keystore**; in Thunkable, download and archive the generated upload keystore when building your production `.aab`. Losing your upload key before enrolling in Play App Signing—or changing platforms without it—forces a Play Console key-reset ticket."
        ],
        table: {
          caption: "Google Play Release Readiness Across Thunkable, Kodular & MIT App Inventor",
          headers: ["Builder Platform", "AAB Export Path", "Package Name Control", "Primary Play Rejection Risk"],
          rows: [
            ["Thunkable", "Publish > Download Android App (`.aab`)", "Custom App Bundle ID in Settings", "Unused React Native / Expo module permissions & WebViewer links"],
            ["Kodular Creator", "Export > Android App Bundle (`.aab`)", "Screen1 > Advanced > Package Name", "Outdated `.aix` extensions, missing `AD_ID`, API target lag"],
            ["MIT App Inventor 2", "Build > Android App Bundle (`.aab`)", "Default `appinventor.ai_user.App`", "Legacy File/Storage blocks violating Scoped Storage on API 35/36"]
          ]
        }
      },
      {
        id: "fixing-target-api-35-36-and-legacy-extension-permissions",
        heading: "Fixing Target API 35/36 & Legacy `.aix` Extension Permission Traps",
        paragraphs: [
          "Block-builder developers rarely touch `AndroidManifest.xml` directly, which makes manifest inspection critical. A single 2021-era `.aix` extension dropped into Kodular or MIT App Inventor can silently inject `WRITE_EXTERNAL_STORAGE`, `READ_MEDIA_IMAGES`, `SCHEDULE_EXACT_ALARM`, or an exported `BroadcastReceiver` missing `android:exported`, causing immediate Play Console upload errors on API 35/36.",
          "Similarly, if you include AdMob, Kodular Monetize, or Firebase components without updating to the platform's latest SDK release, Play Console flags missing `com.google.android.gms.permission.AD_ID` declarations or legacy `targetSdkVersion` mismatches. Run Google's free `bundletool` CLI locally against your downloaded `.aab` to inspect the exact merged manifest Play Console sees."
        ],
        codeBlock: {
          language: "bash",
          filename: "inspect-block-builder-aab-manifest.sh",
          code: `# 1. Inspect targetSdkVersion, versionCode, and every injected permission in your .aab
java -jar bundletool-all.jar dump manifest \
  --bundle=my-builder-app.aab \
  --xpath=/manifest/uses-sdk

java -jar bundletool-all.jar dump manifest \
  --bundle=my-builder-app.aab \
  | grep -E "uses-permission|targetSdkVersion|AD_ID|exported="

# 2. Verify whether legacy native .so libraries exist (for 16 KB Android 15/16 checks)
unzip -l my-builder-app.aab | grep "\\.so$"`
        },
        callout: {
          tone: "warning",
          title: "Replace Legacy Storage Blocks With Scoped App Storage",
          body: "On Android 13–16, writing CSV logs or photos directly to `/sdcard/` fails silently or crashes. Switch MIT App Inventor and Kodular File components to **App-Specific (`App` / `Private`) scope** or `DefaultFileScope = App` so zero broad storage permissions are requested."
        }
      },
      {
        id: "accurate-data-safety-and-minimum-functionality-for-visual-apps",
        heading: "Completing Data Safety & Avoiding Minimum Functionality Rejections",
        paragraphs: [
          "Two non-code issues stall Thunkable, Kodular, and MIT App Inventor apps during Closed Testing and Production review: incomplete **Data Safety** forms and thin single-screen utility designs.",
          "Even if you never wrote a single analytics block, built-in components (Thunkable Firebase/Airtable connectors, AdMob components, Google Maps, or OneSignal Push) automatically collect Device IDs, Crash Diagnostics, or Approximate Location. Compare your `bundletool` permission dump against every component placed across all screens (including hidden screens you forgot to delete!) before submitting Data Safety."
        ],
        bullets: [
          "Delete unused test screens (`Screen2`, `TestScreen`) and detached extensions from your project—components on unreachable screens still compile permissions and SDKs into your `.aab`.",
          "Avoid pure WebViewer apps that load a single external website; add native offline caching (TinyDB / Stored Variables), responsive layouts for 6.1–6.8 inch OLED displays, and graceful error handling when Wi-Fi drops.",
          "Configure responsive sizing (`Fill Parent` / percentage widths instead of fixed pixel widths) so buttons never clip off-screen on high-DPI Samsung Galaxy or Pixel devices running 120% display scaling.",
          "If your app uses Firebase Realtime DB or Airtable, remove open public write rules (`\".write\": true`) and never hardcode paid API secrets in plain text blocks."
        ]
      },
      {
        id: "clearing-the-12-tester-14-day-closed-testing-gate",
        heading: "4-Step Closed Testing Launch for Visual-Builder Indie Apps",
        paragraphs: [
          "Once your `.aab` uploads cleanly with zero Play Console API or manifest errors, Personal Developer Accounts must still complete 14 consecutive days of Closed Testing with at least 12 opted-in human testers before the **Apply for production** button unlocks.",
          "Follow this sequence to avoid Day-1 setup loops and gather actionable multi-device feedback."
        ],
        numberedSteps: [
          {
            title: "Complete All App Content Declarations Before Publishing Closed Track",
            detail: "Finish Privacy Policy (`https://example.com/privacy`), App Access (`reviewer@example.com` if gated), Ads declaration, Content Rating (IARC), Target Audience, Data Safety, and Advertising ID."
          },
          {
            title: "Bind Google Group & Enable All Countries on Closed Testing",
            detail: "Under **Test and release > Testing > Closed testing**, attach `gootester-community@googlegroups.com` in the Testers tab, select all 170+ countries in Countries / regions, and click **Send changes for review**."
          },
          {
            title: "Run Real Human Closed Testing Plus Separate Device QA",
            detail: "Use GOOtester ($6 Basic for 12 testers/14d, $12 Standard for 15 testers/16d, $20 Premium for 25 testers/24d) so real consented human testers opt in across 14+ days; Standard and Premium tiers add strictly separate ARM64 physical-device ADB QA to verify cold starts and ANR stability."
          },
          {
            title: "Export & Upload One Polish Update Mid-Cycle",
            detail: "Fix real layout scaling, TinyDB persistence, or back-button glitches reported by testers, increment `VersionCode` (`2`), re-export your `.aab`, and roll it out to Closed Testing before Day 14. Google Play makes Production Access decisions independently."
          }
        ]
      }
    ],
    checklist: [
      "Export a signed `.aab` (never `.apk`) targeting API 35/36 and archive your `.keystore` / `.jks` backup safely.",
      "Run `bundletool dump manifest` to verify zero banned storage permissions or unmaintained `.aix` extension leaks.",
      "Remove unused test screens, detached extensions, and broad `/sdcard/` storage writes in favor of App-Specific scope.",
      "Match your Play Console Data Safety and `AD_ID` forms to every Firebase, AdMob, Airtable, or OneSignal component in your project.",
      "Attach `gootester-community@googlegroups.com` with all 170+ countries enabled and confirm Closed track review approval.",
      "Ship at least one incremental `VersionCode` `.aab` improvement during Days 1–14 based on real tester feedback."
    ],
    faqs: [
      {
        question: "Can MIT App Inventor apps pass Google Play's 12-tester Closed Testing rule?",
        answer: "Yes. Google Play evaluates runtime quality, target SDK compliance, policy adherence, and genuine testing evidence—not whether you used MIT App Inventor, Kodular, Thunkable, or Kotlin. Ensure you export a signed `.aab` on the latest API 35/36 build server and fix any layout or storage bugs."
      },
      {
        question: "Why did Play Console reject my Kodular app for Advertising ID even though I removed AdMob blocks?",
        answer: "Removing blocks from the Blocks editor does not remove the component from the Designer palette. Delete the AdMob or Kodular Monetize component from every screen in the Designer, re-export the `.aab`, and verify with `bundletool dump manifest`."
      },
      {
        question: "What happens if I lose my Thunkable or MIT App Inventor keystore before updating my app?",
        answer: "If Google Play App Signing is enabled (mandatory for all new `.aab` uploads), you can request an Upload Key Reset inside Play Console > Setup > App integrity. Without Play App Signing on legacy APKs, the package name cannot be updated."
      },
      {
        question: "How long does GOOtester take to start my 14-day Closed Testing clock?",
        answer: "GOOtester verifies your Play Console Google Group (`gootester-community@googlegroups.com`) and active Closed Testing opt-in URL first; your campaign clock starts only after verified setup so zero paid days are wasted on 404 or review-pending tracks."
      }
    ],
    relatedSlugs: [
      "google-play-12-testers-14-days-complete-guide",
      "flutterflow-google-play-closed-testing-12-testers-guide",
      "admob-test-ads-invalid-traffic-closed-testing-14-days-guide"
    ]
  },

  // ============================================================================
  // ARTICLE 89
  // ============================================================================
  {
    slug: "bubble-adalo-median-web-wrapper-google-play-12-testers-guide",
    title: "Publish Bubble, Adalo & Median.co Apps on Google Play Safely",
    subtitle:
      "Avoid WebView Spam and Minimum Functionality rejections for Bubble, Adalo, Median.co, and BDK Native apps by adding native offline fallbacks, compliant Play Billing, App Links, and 14-day closed testing.",
    directAnswer:
      "To publish a Bubble, Adalo, Median.co, or BDK Native app on Google Play without WebView Spam rejections, add native navigation, push notifications, and an offline fallback screen, replace external Stripe links for digital goods with Play Billing, switch Google OAuth to Chrome Custom Tabs, verify App Links, and complete 14-day Closed Testing.",
    metaTitle: "Publish Bubble, Adalo & Median.co Apps on Google Play",
    metaDescription:
      "Ship Bubble, Adalo, Median.co, and BDK apps on Google Play: avoid WebView spam rejections, fix Stripe billing rules, and clear 14-day closed testing.",
    category: "frameworks-vibe-coding",
    categoryLabel: "Indie Frameworks, Vibe Coding & CI/CD",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    readingTimeMinutes: 8,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Hybrid Wrapper Policy & Play Billing Engineering"
    },
    tags: [
      "publish bubble app to google play",
      "median co google play rejection webview",
      "adalo google play closed testing 12 testers",
      "bdk native bubble android aab",
      "google play webview minimum functionality",
      "bubble stripe vs google play billing"
    ],
    heroImage: {
      src: "/assets/blog/bubble-adalo-median-web-wrapper-google-play-12-testers-guide.svg",
      alt: "Architecture upgrading a Bubble, Adalo, or Median.co web wrapper with native tabs, offline fallback, Play Billing, and App Links for Google Play Closed Testing",
      caption: "Turning a Bubble, Adalo, or Median.co web app into a resilient hybrid Android client that survives Play policy review."
    },
    diagramImage: {
      src: "/assets/blog/bubble-adalo-median-web-wrapper-google-play-12-testers-guide-diagram.svg",
      alt: "Comparison diagram showing rejected thin WebView wrappers versus compliant hybrid shells using native offline cache, Chrome Custom Tabs OAuth, and Play Billing",
      caption: "The four architectural upgrades separating approved hybrid Bubble/Adalo/Median apps from instant WebView Spam rejections."
    },
    keyTakeaways: [
      "Google Play reviewers explicitly reject thin website wrappers under **Spam and Minimum Functionality** whenever an app merely frames a responsive website without native navigation, offline fallback handling, or mobile-first UX.",
      "Always configure a bundled local **Offline Fallback HTML/Native Screen** inside Median.co, BDK Native, or your Capacitor shell so Airplane Mode never exposes Chrome's raw `net::ERR_INTERNET_DISCONNECTED` page.",
      "Leaving Bubble or Adalo web **Stripe Checkout** buttons accessible inside Android builds for digital SaaS tiers, credits, or content unlocks triggers immediate **Payments Policy** rejection—route digital goods through **Google Play Billing**.",
      "Google blocks OAuth (`Error 403: disallowed_useragent`) inside standard Android WebViews; enable native Google Sign-In or **Chrome Custom Tabs** inside Median.co / BDK / Bubble Native instead of web-embedded login popups.",
      "Deploy Digital Asset Links (`/.well-known/assetlinks.json`) with your Play App Signing SHA-256 hash and run 14-day Closed Testing via `gootester-community@googlegroups.com`; Google Play decides Production Access independently."
    ],
    sections: [
      {
        id: "surviving-google-play-webview-spam-and-minimum-functionality",
        heading: "Surviving Google Play's WebView Spam & Minimum Functionality Review",
        paragraphs: [
          "Thousands of SaaS founders validate their product on **Bubble** or **Adalo**, then wrap the web app with **Median.co** (formerly GoNative), **BDK Native**, **Natively**, or Bubble's native mobile builder to launch on Android. Yet wrapped apps account for one of the highest **Minimum Functionality** and **Broken Functionality** rejection rates on Play Console.",
          "Google Play does not ban hybrid or WebView architectures outright—major banking, travel, and commerce apps rely on hybrid views. Reviewers reject apps that behave like unadapted desktop websites: showing browser URL bars, displaying `Webpage not available` when connectivity drops, trapping Android's hardware back gesture, or offering zero native capabilities beyond opening Chrome."
        ],
        table: {
          caption: "Comparing Bubble, Adalo & Median.co Packaging Approaches on Google Play",
          headers: ["Wrapper / Builder Stack", "Offline Cold-Start Risk", "Google Play Billing Path", "Key Android Review Watchout"],
          rows: [
            ["Bubble + Median.co / BDK Native", "High unless offline HTML bundled", "Median IAP / RevenueCat plugin", "Hide web Stripe links; use native tab bar + Custom Tabs OAuth"],
            ["Bubble Native Mobile (RN)", "Low (native screens compiled)", "Native Play Billing integration", "Verify `targetSdk` 35/36 & native gesture insets"],
            ["Adalo Native Android `.aab`", "Medium (API-dependent lists)", "Adalo Digital Purchases component", "Slow list hydration & missing loading skeletons on 4 GB phones"],
            ["Custom Capacitor + Bubble API", "Low (local shell bundled)", "Capacitor Play Billing / RevenueCat", "Proper CORS, deep-link routing & edge-to-edge CSS"]
          ]
        }
      },
      {
        id: "play-billing-vs-stripe-and-oauth-webview-traps",
        heading: "Payments Policy (Stripe vs. Play Billing) & OAuth WebView Traps",
        paragraphs: [
          "Two instant rejection triggers catch Bubble and Adalo builders off guard during Closed Testing review: **external Stripe payment links** and **blocked Google OAuth logins**.",
          "Under Google Play's **Payments Policy**, any in-app purchase of digital subscriptions, AI tokens, course unlocks, or premium features must use **Google Play Billing** (outside explicitly enrolled regional User Choice / External Offers programs). Physical goods, real-world bookings, and peer-to-peer marketplaces may continue using Stripe, but SaaS apps must either integrate Play Billing via Median's In-App Purchase plugin / RevenueCat / Adalo IAP or run as a pure companion reader app with zero in-app upgrade prompts or external checkout URLs."
        ],
        callout: {
          tone: "warning",
          title: "Fix Error 403 disallowed_useragent Before Submitting",
          body: "Google deliberately blocks Sign in with Google inside embedded Android WebViews. If your Bubble or Median.co app opens Google OAuth inside the main WebView, Play reviewers hit `Error 403: disallowed_useragent` and reject for Broken Functionality. Enable Median's Social Login plugin, Bubble's native OAuth flow, or Chrome Custom Tabs."
        },
        bullets: [
          "Detect your native wrapper via custom User-Agent or JS bridge (`navigator.userAgent.includes('median')` / `window.gonative`) to conditionally hide web Stripe upgrade buttons and trigger native Play Billing flows instead.",
          "Configure a native **Bottom Tab Bar** and **Pull-to-Refresh** inside Median.co or BDK Native, and hide redundant web header menus/footers (`Privacy | Terms | Cookie Banner`) when rendered inside the Android app.",
          "Provide a permanent, non-expiring demo credential (`reviewer@example.com`) inside Play Console > **App content > App access**—never force reviewers through SMS OTP or magic-link email loops they cannot receive.",
          "Bundle a clean offline state screen explaining 'You are offline — Retry' so Airplane Mode launches never show raw Chromium error text."
        ]
      },
      {
        id: "configuring-deep-links-assetlinks-and-safe-area-insets",
        heading: "Configuring Android App Links (`assetlinks.json`) & Safe-Area CSS",
        paragraphs: [
          "Magic links, password resets, and shared item URLs break inside Bubble and Median.co wrappers unless Android **App Links** are verified with your **Google Play App Signing SHA-256** fingerprint. Hosting `/.well-known/assetlinks.json` at the root of your Bubble custom domain (via Bubble Settings > SEO / metatags > Hosting files in root directory) allows Android to open your app cleanly without a chooser dialog.",
          "At the same time, Android 15 and 16 enforce edge-to-edge rendering by default. Add viewport-fit and safe-area padding inside your Bubble header CSS so floating action buttons and bottom navigation bars never collide with the system gesture pill."
        ],
        codeBlock: {
          language: "json",
          filename: "https://app.example.com/.well-known/assetlinks.json",
          code: `[
  {
    "relation": ["delegate_permission/common.handle_all_urls"],
    "target": {
      "namespace": "android_app",
      "package_name": "com.example.bubbleapp",
      "sha256_cert_fingerprints": [
        "AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB"
      ]
    }
  }
]`
        }
      },
      {
        id: "running-14-day-closed-testing-for-hybrid-no-code-apps",
        heading: "Executing 14-Day Closed Testing & Proving Real Mobile Value",
        paragraphs: [
          "Even with clean native navigation and compliant billing, Personal Developer Accounts must complete 14 consecutive days of Closed Testing with 12+ opted-in testers. Because Bubble and Adalo rely on live web APIs and WebView rendering, multi-OEM testing (Samsung One UI, Xiaomi HyperOS, Pixel Android 15/16) exposes keyboard-overlap, scroll-jank, and slow-network hydration bugs invisible on desktop Chrome.",
          "Bind `gootester-community@googlegroups.com` to Closed Testing across all 170+ countries. GOOtester ($6 Basic: 12 testers/14d, $12 Standard: 15 testers/16d, $20 Premium: 25 testers/24d) starts your clock only after setup verification, and Standard/Premium plans add separate ARM64 physical-device ADB QA for crash and ANR detection. Push one `.aab` shell update before applying—Google Play decides Production Access independently."
        ],
        numberedSteps: [
          {
            title: "Audit Offline Fallback, Keyboard Scroll & Back-Button Handling",
            detail: "Test Airplane Mode cold launch, form input keyboard resizing, and Android swipe-back behavior across nested Bubble/Adalo views before uploading `versionCode = 1`."
          },
          {
            title: "Verify App Access Login & Hide Unapproved Web Checkout Links",
            detail: "Confirm `reviewer@example.com` signs in smoothly without OAuth WebView errors and verify zero external Stripe digital-subscription links appear inside the Android user agent."
          },
          {
            title: "Launch 14-Day Closed Testing via Google Group",
            detail: "Add `gootester-community@googlegroups.com`, enable all countries, click **Send changes for review**, and wait for active opt-in verification before starting your 14-day countdown."
          },
          {
            title: "Ship a Documented Mid-Cycle Update Before Production Application",
            detail: "Improve mobile loading skeletons, fix font-scaling overflows, upload `versionCode = 2`, and summarize concrete tester-driven changes in Google's three Production Access prompts."
          }
        ]
      }
    ],
    checklist: [
      "Add native navigation tabs, push notifications, and a bundled offline fallback screen to clear Minimum Functionality review.",
      "Replace or hide web Stripe checkout links for digital goods/SaaS inside Android builds to satisfy Google Play Payments Policy.",
      "Route Google Sign-In through Chrome Custom Tabs or native Social Login plugins to avoid `Error 403: disallowed_useragent`.",
      "Host `/.well-known/assetlinks.json` using Play Console's cloud App Signing SHA-256 fingerprint for reliable deep links.",
      "Test form keyboard focus, swipe-back navigation, and Android 15/16 safe-area insets on physical Android handsets.",
      "Attach `gootester-community@googlegroups.com`, enable all 170+ countries, and ship at least one mid-cycle `.aab` update during Days 1–14."
    ],
    faqs: [
      {
        question: "Does Google Play automatically ban Bubble, Adalo, or Median.co apps?",
        answer: "No. Google Play bans low-effort website wrappers that lack mobile UX, crash offline, or violate Payments Policy. Hybrid apps built with Bubble, Adalo, or Median.co routinely pass review when engineered with native navigation, offline states, compliant Play Billing, and real Closed Testing polish."
      },
      {
        question: "Can I update my Bubble web UI during the 14-day Closed Testing period without uploading a new AAB?",
        answer: "While live Bubble deployments update web views immediately, you should still upload at least one incremented `.aab` (`versionCode = 2`) to Play Console during Days 1–14 so Google's Production Access review sees tangible release iteration inside Play Console telemetry."
      },
      {
        question: "Why did my Bubble OAuth button fail inside Median.co during review?",
        answer: "Google's OAuth servers block logins initiated inside embedded WebViews (`disallowed_useragent`). Configure Median's Social Login native plugin or open OAuth flows in Android Chrome Custom Tabs with a verified deep-link callback."
      },
      {
        question: "Can I keep Stripe inside my Adalo or Bubble app if I sell physical products or local services?",
        answer: "Yes. Google Play Payments Policy allows Stripe for physical goods, real-world bookings, and offline services. Only digital goods, SaaS feature unlocks, and in-app digital subscriptions require Google Play Billing."
      }
    ],
    relatedSlugs: [
      "avoiding-google-play-webview-spam-minimum-functionality-rejection",
      "publishing-vibe-coded-bolt-lovable-replit-apps-to-google-play",
      "google-play-12-testers-14-days-complete-guide"
    ]
  },

  // ============================================================================
  // ARTICLE 90
  // ============================================================================
  {
    slug: "construct-3-gdevelop-html5-game-google-play-closed-testing",
    title: "Export Construct 3 & GDevelop Games to Google Play Closed Test",
    subtitle:
      "Package Construct 3 and GDevelop HTML5 games as signed Android App Bundles targeting API 35/36, optimize WebGL memory and AudioContext pause behavior, configure AdMob test IDs, and pass 14-day closed testing.",
    directAnswer:
      "To publish a Construct 3 or GDevelop game on Google Play, export a signed Android App Bundle (`.aab`) targeting API 35/36 with your own backed-up keystore, optimize WebGL textures and background audio pausing, switch AdMob to test unit IDs during Closed Testing, sync Play Games SHA-1, and complete 14 consecutive days with 12+ testers.",
    metaTitle: "Construct 3 & GDevelop Games: Google Play Closed Test",
    metaDescription:
      "Export Construct 3 and GDevelop games as signed Android .aab bundles, tune WebGL frame rates, set AdMob test IDs, and clear 14-day closed testing.",
    category: "frameworks-vibe-coding",
    categoryLabel: "Indie Frameworks, Vibe Coding & CI/CD",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    readingTimeMinutes: 8,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "HTML5 & 2D Indie Game Android Release Engineering"
    },
    tags: [
      "construct 3 google play closed testing",
      "gdevelop android aab export play store",
      "html5 game 12 testers 14 days",
      "construct 3 admob test ids android",
      "gdevelop cordova target sdk 35 36",
      "webgl android vitals fps memory"
    ],
    heroImage: {
      src: "/assets/blog/construct-3-gdevelop-html5-game-google-play-closed-testing.svg",
      alt: "Build workflow exporting Construct 3 and GDevelop 2D games via Cordova/Capacitor into signed Android App Bundles for 14-day Google Play Closed Testing",
      caption: "Packaging Construct 3 and GDevelop HTML5 games into smooth, Play-compliant `.aab` builds for 14-day Closed Testing."
    },
    diagramImage: {
      src: "/assets/blog/construct-3-gdevelop-html5-game-google-play-closed-testing-diagram.svg",
      alt: "Optimization checklist showing WebGL sprite atlas memory control, onPause audio suspension, GPGS Play App Signing SHA-1, and AdMob test IDs",
      caption: "Preventing Android Vitals crashes, WebGL OOM kills, and invalid AdMob traffic across your 14-day indie game closed test."
    },
    keyTakeaways: [
      "Export signed **Android App Bundles (`.aab`)** targeting **API 35/36** from Construct 3's Build Service (or Cordova CLI) and GDevelop's Cloud Build—and always generate and back up your own `.jks` upload keystore.",
      "Uncompressed 4K sprite sheets and unpaused WebAudio loops are the top causes of WebView OOM crashes and ANRs on 4 GB budget Android phones; cap sprite atlases at `2048x2048` and suspend gameplay cleanly on `pause` / `visibilitychange`.",
      "Never ship live production **AdMob** unit IDs inside your 14-day Closed Testing build; use Google's official test ad unit IDs so 12–25 repeated testers never trigger invalid-traffic ad-serving limits.",
      "If your game integrates **Google Play Games Services (GPGS v2)** leaderboards or achievements, register Google Play Console's **App Signing SHA-1** (not your local keystore SHA-1) in Google Cloud OAuth credentials.",
      "Run 14 consecutive days of Closed Testing with real players (`gootester-community@googlegroups.com`), ship at least one difficulty/touch-control patch before Day 14, and note Google Play determines Production Access independently."
    ],
    sections: [
      {
        id: "exporting-construct-3-and-gdevelop-signed-aabs",
        heading: "Exporting Signed `.aab` Bundles Targeting API 35/36",
        paragraphs: [
          "**Construct 3** and **GDevelop** package HTML5/WebGL games inside a Cordova Android shell backed by Android System WebView. Skip `.apk` exports for Play Console and build a signed **Android App Bundle (`.aab`)** targeting **API 35/36** (`minSdk` 24+).",
          "In Construct 3's Build Service or local Cordova CLI, generate and back up your own `.jks` upload keystore outside your repo. GDevelop's one-click `.aab` cloud build signs automatically for fast MVP launches, though migrating to local Cordova builds later requires a Play Console Upload Key Reset if you do not hold the original keystore."
        ],
        table: {
          caption: "Construct 3 vs. GDevelop Android Release Configuration Matrix",
          headers: ["Release Parameter", "Construct 3 Recommendation", "GDevelop Recommendation"],
          rows: [
            ["Export Format", "Android App Bundle (`.aab`) via Build Service / Cordova CLI", "Mobile > Android App Bundle (`.aab`) Cloud or Cordova export"],
            ["Target Android SDK", "API 35/36 (`cordova-android` 13+/14+)", "Latest GDevelop Cloud Build (`targetSdk` 35/36)"],
            ["Signing Strategy", "Own `.jks` upload keystore + Play App Signing", "Cloud signing for fast launch, or local Cordova + own `.jks`"],
            ["Orientation & Cutouts", "Viewport fit: Cover + safe-area HUD margins", "Lock Landscape/Portrait + extend background behind notch"]
          ]
        }
      },
      {
        id: "webgl-frame-rate-memory-and-audio-lifecycle-tuning",
        heading: "Preventing WebGL Memory Crashes, ANRs & Background Audio Leaks",
        paragraphs: [
          "Desktop browsers have gigabytes of VRAM and mask memory leaks effortlessly. Inside Android System WebView on a 4 GB mid-range device, loading dozens of uncompressed PNG animation frames into a single scene triggers sudden `LowMemoryKiller` termination—which Play Console's **Android Vitals** logs as user-perceived crashes.",
          "Equally critical is the **Android pause lifecycle**. Google Play reviewers and testers frequently press the Home button, lock the screen, or receive a notification mid-level. If your Construct 3 or GDevelop game keeps playing background music or spinning a `requestAnimationFrame` physics loop while backgrounded, testers experience battery drain, audio bleed, or ANR freezes upon resuming."
        ],
        codeBlock: {
          language: "xml",
          filename: "config.xml (Cordova Export Hardening for Construct 3 / GDevelop)",
          code: `<platform name="android">
    <preference name="android-minSdkVersion" value="24" />
    <preference name="android-targetSdkVersion" value="36" />
    <preference name="Fullscreen" value="true" />
    <preference name="Orientation" value="landscape" />
    <preference name="AndroidWindowSplashScreenBackground" value="#0F172A" />
    <preference name="KeepRunning" value="false" />
    <edit-config file="app/src/main/AndroidManifest.xml" mode="merge" target="/manifest">
        <manifest xmlns:android="http://schemas.android.com/apk/res/android" />
    </edit-config>
</platform>`
        },
        bullets: [
          "Keep maximum spritesheet size at `2048x2048` (or `1024x1024` for pixel-art games) and enable WebP/lossless compression inside Construct 3 export settings or GDevelop's resource compressor.",
          "Encode music tracks as `.ogg` / `.webm` (Opus) at 96–128 kbps instead of huge `.wav` files to cut `.aab` size and prevent WebAudio decoding freezes on level start.",
          "Set `KeepRunning` to `false` in Cordova `config.xml` and handle `On suspended` (Construct 3) / `Game has focus` (GDevelop) events so timers, enemies, and audio pause cleanly on app switch.",
          "Add safe HUD padding (at least 48 dp from left/right edges in landscape) so virtual joysticks and pause icons are never blocked by punch-hole cameras or Android 15/16 back-swipe gesture zones."
        ]
      },
      {
        id: "play-games-services-and-admob-test-ids-for-closed-testing",
        heading: "Configuring Play Games Services & AdMob Test IDs Safely",
        paragraphs: [
          "Indie 2D games rely heavily on **AdMob** (interstitials between levels, rewarded video retries) and **Google Play Games Services (GPGS v2)** for cloud saves and leaderboards. Both integrations fail predictably during Closed Testing if configured like a live production app.",
          "For AdMob, always switch your Construct 3 Mobile Advert plugin or GDevelop AdMob extension to **Test Mode / Google Demo Ad Unit IDs** during the entire 14-day Closed Testing window. When 12–25 testers replay Level 1 repeatedly and click ads to test rewards, live ad units trigger AdMob Invalid Traffic limits. For GPGS, make sure you add Play Console's **App Signing SHA-1** to your OAuth 2.0 Android Client ID AND add your Closed Testing track inside Play Console > **Play Games Services > Setup and management > Testers**."
        ],
        callout: {
          tone: "info",
          title: "Do Not Forget Play Games Services Tester Sync",
          body: "Until your GPGS configuration is published, sign-in only succeeds for explicitly authorized testers. Inside Play Console > **Play Games Services > Testers > Release tracks**, enable your Closed Testing track so every human tester who opts in can sign into leaderboards seamlessly."
        }
      },
      {
        id: "gathering-gameplay-feedback-across-14-days",
        heading: "Running 14-Day Closed Testing With Real Gameplay Polish",
        paragraphs: [
          "Games benefit hugely from real human playtesting across varied aspect ratios (`19.5:9` to `21:9`), 60/120 Hz screens, and touch displays. Before Day 1, finish **IARC Content Rating**, **Target Audience** (avoid selecting under-13 unless compliant with Google Play **Families Policy**), and **Advertising ID** disclosures.",
          "Bind `gootester-community@googlegroups.com` to Closed Testing across all 170+ countries. GOOtester ($6 Basic: 12 testers/14d, $12 Standard: 15 testers/16d, $20 Premium: 25 testers/24d) starts your clock after verified setup, while Standard/Premium plans add separate ARM64 physical-device ADB QA for startup and ANR checks. Push a mid-test `versionCode = 2` touch/balance patch before applying—Google Play decides Production Access independently."
        ],
        numberedSteps: [
          {
            title: "Audit Target Audience & Families Policy Compliance",
            detail: "If your cartoon graphics could appeal to kids, either configure strict Families-compliant AdMob settings or ensure your store listing and age targeting align cleanly with Google Play Families rules."
          },
          {
            title: "Enable Test Ads & Link GPGS Closed Track Testers",
            detail: "Verify Google test banners/rewarded ads render with the `Test Ad` badge and confirm Play Games sign-in works on a Play-signed install."
          },
          {
            title: "Launch 14-Day Closed Testing via Google Group",
            detail: "Attach `gootester-community@googlegroups.com`, select all 170+ countries, click **Send changes for review**, and track opt-ins once Play Console approves the Closed release."
          },
          {
            title: "Ship a Mid-Cycle Balance & Touch-Control Patch",
            detail: "Collect player feedback during Week 1, deploy an incremented `.aab` (`versionCode = 2`) with documented gameplay improvements, and document your fixes when applying for Production."
          }
        ]
      }
    ],
    checklist: [
      "Export a signed `.aab` (targetSdk 35/36) from Construct 3 or GDevelop and archive your upload `.jks` keystore safely.",
      "Cap WebGL sprite atlases at `2048x2048`, compress audio to Opus/Ogg, and verify clean pause/resume audio suspension.",
      "Set HUD safe-area margins so Android 15/16 punch-hole cameras and back-swipe zones never block game controls.",
      "Use Google Test Ad Unit IDs (or Test Mode) across Days 1–14 to protect your AdMob account from invalid-traffic limits.",
      "Link Play App Signing SHA-1 and authorize your Closed Testing track inside Play Games Services if using leaderboards.",
      "Attach `gootester-community@googlegroups.com`, enable all 170+ countries, and push at least one gameplay-polish `.aab` update mid-test."
    ],
    faqs: [
      {
        question: "Why does my Construct 3 or GDevelop game feel laggy on Android phones compared to desktop preview?",
        answer: "Android System WebView shares system RAM with the OS and has tighter GPU texture upload budgets than desktop browsers. Shrink oversized sprite sheets to `2048x2048`, disable excessive WebGL shader effects on every object, and profile heap usage on a 4 GB Android handset."
      },
      {
        question: "Should I enable live AdMob ads during the 14-day Closed Testing period?",
        answer: "No. Keep AdMob in Test Mode or use Google's official Demo Ad Unit IDs throughout Closed Testing. Swap to live production Ad Unit IDs only when you prepare your Production release after Google Play grants Production Access."
      },
      {
        question: "Does GDevelop Cloud Build support Android API 35/36 automatically?",
        answer: "Yes, GDevelop regularly updates its Cordova cloud builder to meet Play Console's annual `targetSdk` mandate. Always rebuild your `.aab` with the latest GDevelop release before starting a new Closed Testing campaign."
      },
      {
        question: "Why did Play Console flag my cartoon 2D game under Families Policy even though I selected 13+?",
        answer: "Google Play reviewers inspect store artwork and characters for child appeal. If reviewers judge your game appeals to children under 13, you must either update store presentation or include under-13 in Target Audience and follow Families Ads & Data Safety policies."
      }
    ],
    relatedSlugs: [
      "admob-test-ads-invalid-traffic-closed-testing-14-days-guide",
      "unreal-engine-5-android-aab-16kb-google-play-closed-testing",
      "google-play-12-testers-14-days-complete-guide"
    ]
  },

  // ============================================================================
  // ARTICLE 91
  // ============================================================================
  {
    slug: "unreal-engine-5-android-aab-16kb-google-play-closed-testing",
    title: "Unreal Engine 5 Android AAB, 16 KB Pages & 14-Day Closed Test",
    subtitle:
      "Configure Unreal Engine 5 Android NDK r27/r28 for 16 KB ELF page alignment, split >200 MB games with Play Asset Delivery, package ASTC + Vulkan/GLES3 builds cleanly, and complete 14-day closed testing.",
    directAnswer:
      "To ship an Unreal Engine 5 Android game on Google Play, build with NDK r27/r28 and AGP 8.5.1+ so `libUnreal.so` passes 16 KB page alignment, split assets above 200 MB via Play Asset Delivery, package ASTC textures with Vulkan and OpenGL ES 3.2 fallback, upload native debug symbols, and complete 14-day Closed Testing with 12+ testers.",
    metaTitle: "Unreal Engine 5 Android AAB, 16 KB Pages & Closed Test",
    metaDescription:
      "Package Unreal Engine 5 Android .aab games with NDK r27/r28 16 KB alignment, Play Asset Delivery, ASTC textures, and 14-day Play closed testing.",
    category: "frameworks-vibe-coding",
    categoryLabel: "Indie Frameworks, Vibe Coding & CI/CD",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    readingTimeMinutes: 8,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Unreal Engine 5 Mobile & Native NDK Release Architecture"
    },
    tags: [
      "unreal engine 5 android aab 16kb page size",
      "ue5 google play closed testing 12 testers",
      "unreal engine play asset delivery pad",
      "ue5 android ndk r27 r28 libunreal so",
      "unreal engine astc vulkan gles3 android",
      "ue5 native debug symbols play console"
    ],
    heroImage: {
      src: "/assets/blog/unreal-engine-5-android-aab-16kb-google-play-closed-testing.svg",
      alt: "Unreal Engine 5 Android build pipeline compiling 16 KB aligned ARM64 native libraries, ASTC Play Asset Delivery packs, and symbols for Play Closed Testing",
      caption: "Packaging large Unreal Engine 5 Android games for 16 KB page compliance, Play Asset Delivery, and 14-day Closed Testing."
    },
    diagramImage: {
      src: "/assets/blog/unreal-engine-5-android-aab-16kb-google-play-closed-testing-diagram.svg",
      alt: "Architecture diagram illustrating UE5 base AAB under 200 MB paired with install-time and fast-follow PAD asset packs plus Vulkan/GLES3 fallback",
      caption: "Keeping the base `.aab` module lean while delivering multi-hundred-megabyte UE5 `.pak` assets cleanly via Play Asset Delivery."
    },
    keyTakeaways: [
      "Google Play enforces **16 KB memory page-size compatibility** on Android 15/16 devices; upgrade Unreal Engine 5 builds to **NDK r27c/r28**, **AGP 8.5.1+**, and verify `libUnreal.so` plus every third-party plugin `.so` reports `align 0x4000` (16,384 bytes).",
      "Google Play caps the base `.aab` download module at **200 MB**; enable **Generate bundle (AAB)** and **Play Asset Delivery (PAD)** in UE5 instead of deprecated `.obb` expansion files to distribute large `.pak` chunks reliably.",
      "Target **ARM64 (`arm64-v8a`)** with **ASTC** texture compression and enable both **Mobile Vulkan** and **OpenGL ES 3.2** fallback so testers on Adreno, Mali, and Xclipse GPUs do not hit black-screen driver crashes.",
      "Pre-compile **PSO (Pipeline State Object) caches** and upload your `symbols.zip` native debug archive alongside every Closed Testing `.aab` so Play Console Android Vitals symbolicates C++ crashes accurately.",
      "Personal Developer Accounts shipping UE5 titles still require 12+ opted-in Closed Testers over 14 consecutive days (`gootester-community@googlegroups.com`), with Production Access determined independently by Google Play."
    ],
    sections: [
      {
        id: "fixing-16kb-elf-page-alignment-for-ue5-ndk-builds",
        heading: "Passing the 16 KB Page-Size Mandate With UE5 & NDK r27/r28",
        paragraphs: [
          "On Android 15 and 16 hardware, Google Play requires ARM64 native libraries (`.so`) to support **16 KB memory pages** rather than legacy 4 KB alignment. Unreal Engine 5.3/5.4 projects built with NDK r25b link `libUnreal.so` and middleware plugins (FMOD, Wwise, EOS, Ad SDKs) at `0x1000` (4,096 bytes), failing Play Console's 16 KB alignment validation.",
          "Upgrade to **UE 5.5/5.6+** (or backport 16 KB linker flags), install **Android NDK r27c or r28**, bump AGP to `8.5.1+`, set `useLegacyPackaging = false`, and verify every packaged `.so` inside your `.aab` before uploading."
        ],
        codeBlock: {
          language: "bash",
          filename: "verify-ue5-16kb-alignment.sh",
          code: `# 1. Extract ARM64 shared libraries from your packaged Unreal Engine 5 AAB
mkdir -p /tmp/ue5_aab_check
unzip -o MyUE5Game-Android-Shipping-arm64.aab "base/lib/arm64-v8a/*.so" -d /tmp/ue5_aab_check

# 2. Verify every .so LOAD segment reports 0x4000 (2**14 = 16384 bytes) alignment
NDK_READELF="$ANDROID_NDK_HOME/toolchains/llvm/prebuilt/darwin-x86_64/bin/llvm-readelf"
for lib in /tmp/ue5_aab_check/base/lib/arm64-v8a/*.so; do
  echo "=== $(basename "$lib") ==="
  "$NDK_READELF" -lW "$lib" | grep "LOAD"
done

# 3. Ensure DefaultEngine.ini passes linker flags when building custom C++ plugins
# AdditionalLinkerFlags=-Wl,-z,max-page-size=16384`
        },
        callout: {
          tone: "warning",
          title: "One Unaligned Third-Party Plugin Fails the Entire AAB",
          body: "Even when `libUnreal.so` compiles with 16 KB alignment under NDK r27/r28, a single prebuilt `.so` from an outdated marketplace plugin (audio, analytics, or controller SDK) aligned at `0x1000` causes Play Console to flag the entire bundle. Audit every file in `base/lib/arm64-v8a/`."
        }
      },
      {
        id: "play-asset-delivery-and-astc-packaging-for-large-ue5-games",
        heading: "Play Asset Delivery (PAD) & ASTC Packaging for >200 MB Games",
        paragraphs: [
          "Most Unreal Engine 5 Android builds quickly surpass Play Console's **200 MB base-module limit**. Legacy `.obb` files are deprecated for new apps; instead, configure **Google Play Asset Delivery (PAD)** inside UE5 (`Project Settings > Platforms > Android > App Bundles`) using `Generate Chunks` and Primary Asset Labels so your base APK stays compact while `.pak` content downloads through Play Store CDN.",
          "For textures, standardize on **ASTC** (Adaptive Scalable Texture Compression) rather than packaging bloated multi-format ETC2 + DXT + ASTC bundles. Modern 64-bit Android devices running API 24–36 universally support ASTC, slashing `.aab` download weight and improving Closed Tester install completion rates over mobile networks."
        ],
        table: {
          caption: "Unreal Engine 5 Play Asset Delivery (PAD) Chunking Strategy",
          headers: ["PAD Delivery Mode", "Size Allowance", "Best UE5 Content Type", "Closed Testing UX Requirement"],
          rows: [
            ["Base Module (`base`)", "Up to 200 MB", "`libUnreal.so`, splash UI, main menu, shaders", "Must cold-start fast (<3s) with zero ANR"],
            ["Install-Time Pack", "Up to 1 GB–2 GB", "Core Tutorial / Level 1 `.pak` chunks", "Installed automatically by Play Store before launch"],
            ["Fast-Follow Pack", "Up to 512 MB/pack", "Chapters 2–4 & high-res audio banks", "Show clean download progress bar on menu"],
            ["On-Demand Pack", "Up to 512 MB/pack", "DLC maps, optional 4K textures", "Handle cellular pause/resume gracefully"]
          ]
        }
      },
      {
        id: "vulkan-gles3-pso-caching-and-native-crash-symbolication",
        heading: "Vulkan vs. OpenGL ES 3.2 Stability, PSO Caches & Native Symbols",
        paragraphs: [
          "Android phones span Qualcomm Adreno, ARM Mali, PowerVR, and Samsung Xclipse GPUs with uneven Vulkan driver quality. Enabling **Support Vulkan** alongside **Support OpenGL ES 3.2** (with `DeviceProfiles.ini` fallback rules) prevents black-screen driver crashes during Closed Testing.",
          "Equally vital is **PSO (Pipeline State Object) precaching**. Runtime shader compilation on the main thread can freeze first-level startup for 5+ seconds, triggering ANRs past Android Vitals' `0.47%` threshold. Bundle your PSO cache and upload unstripped `symbols.zip` to Play Console so C++ crash traces symbolicate cleanly."
        ],
        bullets: [
          "Enable **Package game data inside .apk? = False** when using Play Asset Delivery chunks so UE5 emits clean install-time asset packs rather than exceeding the 200 MB base limit.",
          "Set **Android SDK API Level** to `latest` and **Target SDK Version** to `35` or `36` inside `Project Settings > Platforms > Android`, and disable **Support armv7** (`arm64` only) to cut build time and bundle bloat.",
          "Upload your Shipping build's native debug symbols zip (`App Bundle Explorer > Downloads > Native debug symbols`) immediately after uploading each Closed Testing `.aab`.",
          "Cap default mobile frame rate (`t.MaxFPS 60` or `30` on low-tier profiles) and lower `r.MobileContentScaleFactor` on 4 GB RAM devices to prevent thermal throttling and OOM terminations."
        ]
      },
      {
        id: "testing-large-ue5-builds-across-14-day-closed-testing",
        heading: "Running 14-Day Closed Testing on Real ARM64 Devices",
        paragraphs: [
          "Shipping a 400 MB–1.2 GB UE5 game through Closed Testing requires crisp loading feedback so human testers never mistake PAD downloads or shader warmup for a freeze.",
          "Bind `gootester-community@googlegroups.com` across all 170+ countries. GOOtester ($6 Basic: 12 testers/14d, $12 Standard: 15 testers/16d, $20 Premium: 25 testers/24d) starts your clock after Play Console setup verification, while Standard/Premium plans add separate ARM64 physical-device ADB QA to catch native `SIGSEGV`/`SIGABRT` crashes and RAM PSS spikes. Push one Shipping `.aab` patch (`versionCode = 2`) before applying—Google Play determines Production Access independently."
        ],
        numberedSteps: [
          {
            title: "Verify 16 KB Alignment & Base Module Size Locally",
            detail: "Confirm `llvm-readelf` shows `0x4000` alignment across every `.so` file and test local `.aab` installation via `bundletool build-apks --local-testing` to validate PAD chunk mounting."
          },
          {
            title: "Upload Shipping AAB + Native Debug Symbols to Closed Track",
            detail: "Upload your signed `.aab` and matching `symbols.zip` to Closed Testing, complete IARC Content Rating and Data Safety, and enable all 170+ countries."
          },
          {
            title: "Bind Google Group & Verify Clean Real-Device Startup",
            detail: "Attach `gootester-community@googlegroups.com`, click **Send changes for review**, and verify your opt-in URL resolves cleanly once Play Console publishes the Closed track."
          },
          {
            title: "Patch Vitals Findings & Push Version 2 Before Day 14",
            detail: "Review symbolized crashes, PSO stutter reports, and UI scaling notes across Week 1, deploy an incremented `.aab` (`versionCode = 2`), and detail those engineering fixes in your Production Access form."
          }
        ]
      }
    ],
    checklist: [
      "Build UE5 Shipping `.aab` with Android NDK r27c/r28 and AGP 8.5.1+ targeting API 35/36 (`arm64-v8a` only).",
      "Verify `libUnreal.so` and every third-party plugin `.so` reports 16 KB (`0x4000`) ELF alignment using `llvm-readelf`.",
      "Split content over 200 MB into Play Asset Delivery (PAD) chunks and package textures exclusively in ASTC.",
      "Enable Vulkan + OpenGL ES 3.2 fallback, bundle PSO precaching, and upload native debug symbols (`symbols.zip`).",
      "Test local PAD mounting with `bundletool --local-testing` and confirm zero startup ANRs on a 4 GB ARM64 phone.",
      "Bind `gootester-community@googlegroups.com` with all 170+ countries enabled and push a mid-cycle optimization `.aab` during Days 1–14."
    ],
    faqs: [
      {
        question: "Do I still need 32-bit armeabi-v7a support for an Unreal Engine 5 Android game?",
        answer: "No. Google Play has required 64-bit (`arm64-v8a`) support for years, and modern UE5 mobile features (Vulkan, Lumen/high-end lighting, 16 KB pages) target ARM64 exclusively. Dropping `armv7` significantly shrinks your `.aab` and eliminates legacy NDK build errors."
      },
      {
        question: "Why did Play Console reject my UE5 AAB saying the base module exceeds 200 MB?",
        answer: "You likely left 'Package game data inside .apk' enabled without configuring Play Asset Delivery chunks. Enable `Generate bundle (AAB)` and Play Asset Delivery in UE5 Android settings so large `.pak` files move into install-time or fast-follow asset packs."
      },
      {
        question: "How do I test Play Asset Delivery before uploading to Google Play Closed Testing?",
        answer: "Run `bundletool build-apks --bundle=game.aab --output=game.apks --local-testing` followed by `bundletool install-apks --apks=game.apks`. The `--local-testing` flag simulates Play Store PAD delivery directly on a USB-connected Android device."
      },
      {
        question: "Will 12 Closed Testers install a large 600 MB Unreal Engine 5 game reliably?",
        answer: "Large games experience slightly higher drop-off on slow networks if download progress or first-run shader screens look frozen. Choosing a buffer tier (15 or 25 consented testers) and displaying clear asset/shader loading progress keeps active opt-ins comfortably above 12 across all 14 days."
      }
    ],
    relatedSlugs: [
      "android-15-target-sdk-35-16kb-page-size-closed-testing-checklist",
      "construct-3-gdevelop-html5-game-google-play-closed-testing",
      "google-play-12-testers-14-days-complete-guide"
    ]
  },

  // ============================================================================
  // ARTICLE 92
  // ============================================================================
  {
    slug: "firebase-app-distribution-vs-google-play-closed-testing-rule",
    title: "Why Firebase App Distribution Doesn't Count for 12 Testers Rule",
    subtitle:
      "Understand the exact architectural boundary between Firebase App Distribution and Google Play Console Closed Testing—and how to run Firebase for rapid internal QA alongside your mandatory 14-day Play track.",
    directAnswer:
      "Firebase App Distribution installs never count toward Google Play's 12-tester 14-day rule because Firebase distributes binaries outside Google Play Store's opt-in telemetry ledger. Even after linking Firebase to Play Console, Personal Developer Accounts must still run an approved Play Console Closed Testing track with 12+ opted-in testers for 14 consecutive days.",
    metaTitle: "Firebase App Distribution vs Google Play 12 Testers Rule",
    metaDescription:
      "Learn why Firebase App Distribution installs never count toward Google Play's 12-tester 14-day rule, and how to pair Firebase QA with Closed Testing.",
    category: "policy-compliance",
    categoryLabel: "Play Console Policy & Compliance",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    readingTimeMinutes: 8,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Play Console Policy & Release Pipeline Architecture"
    },
    tags: [
      "firebase app distribution vs google play closed testing",
      "does firebase app distribution count 12 testers",
      "google play 14 day closed testing rule",
      "firebase play console integration aab",
      "internal testing vs closed testing vs firebase",
      "android release pipeline firebase play console"
    ],
    heroImage: {
      src: "/assets/blog/firebase-app-distribution-vs-google-play-closed-testing-rule.svg",
      alt: "Architectural split diagram showing Firebase App Distribution outside Play Store opt-in telemetry versus Google Play Closed Testing unlocking Production Access",
      caption: "Why Firebase App Distribution builds stay invisible to Play Console's 14-day Production Access counter."
    },
    diagramImage: {
      src: "/assets/blog/firebase-app-distribution-vs-google-play-closed-testing-rule-diagram.svg",
      alt: "Dual-lane CI/CD workflow routing daily debug APKs to Firebase App Distribution while promoting verified release AABs to Play Console Closed Testing",
      caption: "The clean dual-lane pipeline: rapid daily QA in Firebase App Distribution plus a verified 14-day Play Closed Testing track."
    },
    keyTakeaways: [
      "Even when your Firebase project is linked to Google Play Console so Firebase can process `.aab` bundles, **Firebase App Distribution** tracks tester invitations inside Firebase—NOT inside Play Console's Closed Testing opt-in ledger.",
      "Google Play's 12-tester / 14-consecutive-day counter ONLY increments when real Google accounts opt in via your Play Console Closed Testing URL (`play.google.com/apps/testing/<package>`) after Play review approval.",
      "Do not throw Firebase App Distribution away: it remains the fastest channel for daily unreviewed teammate QA, pull-request builds, and Crashlytics smoke testing before promoting a release candidate.",
      "Watch for two classic migration bugs when moving from Firebase builds to Play Closed Testing: mismatched `applicationIdSuffix` (`.staging` vs. production package ID) and unregistered **Play App Signing SHA-1** keys.",
      "Run your mandatory 14-day Play Closed Testing track cleanly via `gootester-community@googlegroups.com`; Google Play evaluates and grants Production Access independently."
    ],
    sections: [
      {
        id: "architectural-reason-firebase-testers-never-count",
        heading: "The Architectural Reason Firebase Testers Never Count for Production Access",
        paragraphs: [
          "One of the most frustrating traps for Android teams migrating from Firebase-first workflows (Flutter, React Native, Kotlin, or FlutterFlow) is inviting 20 testers through **Firebase App Distribution**, verifying two weeks of Crashlytics sessions, and returning to Play Console only to see **0 of 12 testers opted in**.",
          "The confusion deepens because Firebase App Distribution explicitly lets you link your Google Play account to distribute `.aab` files. Under the hood, that integration merely invokes Google Play's **Internal App Sharing** signing pipeline to generate device-specific APKs for Firebase's App Tester client. It never writes opt-in state to Play Console's **Closed Testing** track, never passes Google Play's Closed Track policy review, and never triggers the 14-consecutive-day Production Access eligibility timer."
        ],
        table: {
          caption: "Comparing All 4 Android Pre-Release Distribution Channels",
          headers: ["Distribution Channel", "Requires Play Review?", "Counts Toward 12 Testers / 14 Days?", "Delivery Mechanism", "Ideal Engineering Use"],
          rows: [
            ["Firebase App Distribution", "No (instant)", "No — zero credit", "Firebase App Tester app / sideload", "Hourly PR builds & internal teammate QA"],
            ["Play Internal Testing", "No (minutes)", "No — zero credit", "Google Play Store (Internal link)", "Verifying Play App Signing & Play Billing"],
            ["Play Closed Testing (Alpha)", "Yes (initial review)", "Yes — mandatory gate", "Play Store opt-in URL + Google Group", "14-day rule & real multi-OEM feedback"],
            ["Play Open Testing (Beta)", "Yes", "No (locked until Production)", "Public Play Store early-access listing", "Large-scale public beta post-approval"]
          ]
        }
      },
      {
        id: "dual-lane-ci-cd-architecture-firebase-plus-play-closed-testing",
        heading: "How to Pair Firebase App Distribution With Play Closed Testing",
        paragraphs: [
          "The right engineering architecture is not choosing Firebase or Google Play Closed Testing—it is assigning each tool to its lane. Keep **Firebase App Distribution** for fast, unreviewed internal loops (where 24–72 hour Play reviews on tiny fixes slow teams down), and promote verified release candidates to **Play Console Closed Testing** so your 14-day clock advances cleanly.",
          "In GitHub Actions, separate your `develop` Firebase distribution job from your tagged release Play Closed Testing upload so version codes never collide."
        ],
        codeBlock: {
          language: "yaml",
          filename: ".github/workflows/dual-lane-android-release.yml",
          code: `name: Dual-Lane Android QA (Firebase) & Play Closed Testing

on:
  push:
    branches: [develop]
    tags: ["v*"]

jobs:
  firebase_internal_qa:
    if: github.ref == 'refs/heads/develop'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: ./gradlew assembleRelease
      # Fast unreviewed QA for internal devs (does NOT count for 12-tester rule)
      - uses: wzieba/Firebase-Distribution-Github-Action@v1
        with:
          appId: \${{ secrets.FIREBASE_ANDROID_APP_ID }}
          serviceCredentialsFileContent: \${{ secrets.FIREBASE_SA_JSON }}
          groups: internal-devs
          file: app/build/outputs/apk/release/app-release.apk

  play_closed_testing_release:
    if: startsWith(github.ref, 'refs/tags/v')
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: ./gradlew bundleRelease
      # Counts toward 12 testers / 14 consecutive days once reviewed & active
      - uses: r0adkll/upload-google-play@v1
        with:
          serviceAccountJsonPlainText: \${{ secrets.PLAY_CONSOLE_SA_JSON }}
          packageName: com.example.myandroidapp
          releaseFiles: app/build/outputs/bundle/release/app-release.aab
          track: alpha
          status: completed`
        }
      },
      {
        id: "four-gotchas-when-migrating-from-firebase-to-play-closed-testing",
        heading: "4 Gotchas When Moving Testers From Firebase to Play Closed Testing",
        paragraphs: [
          "Developers who spent weeks testing inside Firebase App Distribution routinely hit four subtle breakage points the day they publish their first Play Console Closed Testing `.aab`.",
          "Check every item below before Day 1 so your first Play-signed release does not fail silently on tester handsets."
        ],
        numberedSteps: [
          {
            title: "Remove `.staging` / `.debug` `applicationIdSuffix` on Closed Builds",
            detail: "If your Firebase build used `com.example.app.staging` while your Play listing is `com.example.app`, double-check `google-services.json` includes a matching client entry for the exact production `applicationId`."
          },
          {
            title: "Add Play Console App Signing SHA-1/SHA-256 to Firebase",
            detail: "Firebase App Distribution APKs carry your local upload signature, whereas Play Closed Testing APKs carry Google's cloud App Signing signature. Register Play Console's cloud SHA-1 & SHA-256 in Firebase so Auth, Dynamic Links, and Play Integrity work."
          },
          {
            title: "Clear Play Console Publishing Overview & Country Locks",
            detail: "Uploading an `.aab` via CI/CD or web UI does not always publish it immediately if Managed Publishing is on. Click **Send changes for review** in **Publishing overview** and enable all 170+ countries on your Closed track."
          },
          {
            title: "Instruct Internal Testers to Uninstall Sideloaded Firebase APKs First",
            detail: "If you or a teammate already installed a Firebase-distributed APK with the same package name signed by a different upload key, Google Play Store throws a signature conflict until the sideloaded APK is uninstalled."
          }
        ],
        callout: {
          tone: "warning",
          title: "Firebase Crashlytics Still Works Inside Play Closed Testing!",
          body: "Switching distribution from Firebase App Distribution to Google Play Closed Testing does NOT mean losing Firebase Crashlytics, Analytics, or Remote Config. Keep the Firebase SDK inside your Closed Testing `.aab` so every crash from your 12–25 Play testers streams straight into Crashlytics."
        }
      },
      {
        id: "starting-your-verified-14-day-play-closed-testing-clock",
        heading: "Starting Your Verified 14-Day Play Closed Testing Clock Cleanly",
        paragraphs: [
          "Once Play Console approves your Closed Testing `.aab`, bind `gootester-community@googlegroups.com` under **Closed testing > Testers > Google Groups** instead of fragile per-email CSV lists.",
          "GOOtester ($6 Basic: 12 testers/14d, $12 Standard: 15 testers/16d, $20 Premium: 25 testers/24d) starts your service clock only after Google Group and opt-in URL verification, while Standard/Premium tiers add strictly separate ARM64 physical-device ADB QA to catch crashes before your application. Google Play determines Production Access independently."
        ],
        bullets: [
          "Keep Firebase App Distribution for fast feature-branch QA (`develop` branch) and use Play Closed Testing (`alpha` track) for tagged release candidates (`v1.0.0`, `v1.0.1`).",
          "Never expect Internal App Sharing links or Firebase tester groups to populate Play Console's **Dashboard > Closed testing** progress bar.",
          "Ship 1–2 meaningful `.aab` updates to your Closed Testing track across Days 1–14 rather than silently fixing everything only inside Firebase.",
          "Export Crashlytics crash-free session rates and Closed Tester feedback notes to write concrete, verifiable Production Access answers."
        ]
      }
    ],
    checklist: [
      "Confirm your release `.aab` is published on a Play Console **Closed testing** track (not Internal Testing or Firebase App Distribution).",
      "Verify `google-services.json` matches your exact Play Console `applicationId` and includes Play App Signing SHA-1/SHA-256 hashes.",
      "Keep Firebase Crashlytics enabled in your Closed Testing `.aab` and upload R8/ProGuard mapping files for readable stack traces.",
      "Bind `gootester-community@googlegroups.com` to your Closed Testing track and enable all 170+ countries/regions.",
      "Click **Send changes for review** in Publishing Overview and verify the opt-in URL loads cleanly before starting Day 1.",
      "Uninstall any conflicting locally signed Firebase APKs on your own phone before testing the Play Store Closed opt-in install."
    ],
    faqs: [
      {
        question: "If I link Firebase App Distribution to Google Play Console to distribute AABs, do those testers count toward the 12-tester rule?",
        answer: "No. Linking Firebase to Play Console only uses Google Play's Internal App Sharing infrastructure to generate APKs from your `.aab` for Firebase App Tester. Those installs never register as Play Console Closed Testing opt-ins."
      },
      {
        question: "Does Play Console Internal Testing count if I invite 12+ testers there instead of Firebase?",
        answer: "No. Neither Firebase App Distribution nor Google Play Internal Testing counts toward the 12-tester / 14-day mandate. Only an approved Google Play **Closed testing** track counts."
      },
      {
        question: "Can I run Firebase App Distribution and Google Play Closed Testing at the same time?",
        answer: "Yes, and most production teams do. Use Firebase App Distribution for rapid daily teammate builds (ideally with an `.internal` or `.staging` `applicationIdSuffix` so both apps install side-by-side) while running your Play Closed Testing track for the 14-day release cycle."
      },
      {
        question: "Why did Play Store say 'App not installed as package conflicts with an existing package' when switching from Firebase?",
        answer: "Because your Firebase APK was signed with your local upload/debug key while Play Store distributes APKs signed with Google's Play App Signing key. Uninstall the Firebase build first, then install cleanly from your Play Closed Testing opt-in URL."
      }
    ],
    relatedSlugs: [
      "google-play-12-testers-14-days-complete-guide",
      "flutterflow-google-play-closed-testing-12-testers-guide",
      "admob-test-ads-invalid-traffic-closed-testing-14-days-guide"
    ]
  },

  // ============================================================================
  // ARTICLE 93
  // ============================================================================
  {
    slug: "admob-test-ads-invalid-traffic-closed-testing-14-days-guide",
    title: "AdMob During 14-Day Closed Testing: Avoid Invalid Traffic Limits",
    subtitle:
      "Protect your Google AdMob account during 14-day Closed Testing by configuring official test ad unit IDs, setTestDeviceIds, UMP GDPR consent, app-ads.txt, and AD_ID manifest declarations cleanly.",
    directAnswer:
      "Shipping live production AdMob unit IDs during 14-day Closed Testing frequently triggers Invalid Traffic ad-serving limits because 12–25 testers generate repetitive impressions and high click-through spikes. Protect your account by shipping Google's official test ad unit IDs across Days 1–14, declaring `AD_ID`, integrating UMP consent, hosting `app-ads.txt`, and swapping to live units for Production.",
    metaTitle: "AdMob in 14-Day Closed Testing: Avoid Invalid Traffic",
    metaDescription:
      "Protect AdMob during Google Play 14-day closed testing: configure Google test ad unit IDs, setTestDeviceIds, UMP GDPR consent, app-ads.txt, and AD_ID.",
    category: "android-vitals-qa",
    categoryLabel: "Physical-Device QA & Android Vitals",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    readingTimeMinutes: 8,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Ad Monetization Safety & Android Vitals Engineering"
    },
    tags: [
      "admob invalid traffic closed testing 14 days",
      "admob test ad unit ids google play",
      "settestdeviceids admob closed testing",
      "admob ad serving is limited indie dev",
      "ump gdpr consent android admob",
      "app-ads.txt google play ad_id manifest"
    ],
    heroImage: {
      src: "/assets/blog/admob-test-ads-invalid-traffic-closed-testing-14-days-guide.svg",
      alt: "Safe AdMob rollout pipeline using Google demo test ad units during 14-day Closed Testing before switching to live units on Production release",
      caption: "Eliminating AdMob Invalid Traffic risk during 14-day Closed Testing without breaking layout or UMP consent verification."
    },
    diagramImage: {
      src: "/assets/blog/admob-test-ads-invalid-traffic-closed-testing-14-days-guide-diagram.svg",
      alt: "Architecture diagram contrasting risky live Ad Units during Closed Testing against flavor-switched Google Demo Ad Unit IDs, UMP GDPR SDK, and app-ads.txt",
      caption: "Why flavor-switched Google Demo Ad Unit IDs beat manual `setTestDeviceIds` when testing with 12–25 external human testers."
    },
    keyTakeaways: [
      "Shipping live production **AdMob Ad Unit IDs** inside a 14-day Closed Testing build is the fastest way to trigger **Ad serving is limited (Invalid Traffic)**—a small cohort of 12–25 active testers generates abnormal impression clustering and accidental CTR spikes.",
      "Do NOT rely solely on `setTestDeviceIds()` during Closed Testing: you cannot collect private hashed device IDs from 12–25 external human testers. Instead, compile Google's official **Demo/Test Ad Unit IDs** into your Closed Testing build flavor.",
      "Keep your real AdMob **Application ID** (`ca-app-pub-xxxxxxxxxxxxxxxx~yyyyyyyyyy`) in `AndroidManifest.xml` (or use Google's sample App ID if AdMob isn't linked yet) and declare `com.google.android.gms.permission.AD_ID` for API 33–36 compliance.",
      "Integrate Google's **UMP (User Messaging Platform) SDK** before launch if your Closed Testing or Production tracks include EEA, UK, or Switzerland, and host `https://example.com/app-ads.txt` matching your Play Developer Website.",
      "Run Days 1–14 on `gootester-community@googlegroups.com` with Test Ads enabled to verify layout spacing, close-button reachability, and zero ad-WebView ANRs, then switch to live Ad Unit IDs only after Google Play independently grants Production Access."
    ],
    sections: [
      {
        id: "why-closed-testing-triggers-admob-invalid-traffic-limits",
        heading: "Why 14-Day Closed Testing Triggers AdMob Invalid Traffic Limits",
        paragraphs: [
          "Every week, indie Android developers complete their 14-day Closed Testing run, receive Production Access from Google Play, and open AdMob to find a red banner: **\"Ad serving is limited — Invalid traffic concerns.\"** Even worse, repeated clicks from a tight test group can suspend a new AdMob publisher account for 30 days or permanently.",
          "The root cause is purely statistical. During Closed Testing, your entire user base consists of 12 to 25 people (plus yourself and any automated pre-launch crawler) opening every screen repeatedly across 14 days. If just three testers tap a banner or rewarded video twice to check whether the ad works, your app records a 15%–30% click-through rate from a handful of devices—which Google's automated Invalid Traffic (IVT) filters immediately flag as artificial engagement."
        ],
        table: {
          caption: "Google Official Android Demo / Test Ad Unit IDs (Safe for Closed Testing)",
          headers: ["Ad Format", "Official Google Test Ad Unit ID", "Safe for 12–25 External Testers?"],
          rows: [
            ["Adaptive / Standard Banner", "`ca-app-pub-3940256099942544/9214589741`", "Yes — renders Test Ad label, zero IVT"],
            ["Interstitial", "`ca-app-pub-3940256099942544/1033173712`", "Yes — full-screen close-button QA safe"],
            ["Rewarded Video", "`ca-app-pub-3940256099942544/5224354917`", "Yes — safely tests reward callback logic"],
            ["App Open Ad", "`ca-app-pub-3940256099942544/9257395921`", "Yes — verifies cold/warm resume UX"],
            ["Native Advanced", "`ca-app-pub-3940256099942544/2247696110`", "Yes — verifies dark-mode card styling"]
          ]
        }
      },
      {
        id: "flavor-switched-test-ad-units-vs-settestdeviceids",
        heading: "Test Ad Unit IDs vs. `setTestDeviceIds()`: Exact Gradle & Kotlin Setup",
        paragraphs: [
          "Google provides two mechanisms for safe ad testing: **Demo Ad Unit IDs** and **`RequestConfiguration.Builder().setTestDeviceIds()`**. Use `setTestDeviceIds()` for your own desk phones during local development, where you can read your hashed device ID directly from `logcat`.",
          "For Google Play Closed Testing, however, external human testers never send you their hardware IDs. The rock-solid engineering pattern is adding a Gradle product flavor (`closedTest` vs. `prod`) that injects Google's Demo Ad Unit IDs via `BuildConfig` during Days 1–14, then compiles your real AdMob unit IDs cleanly when you assemble your first Production `.aab`."
        ],
        codeBlock: {
          language: "kotlin",
          filename: "app/build.gradle.kts & AdMobInit.kt",
          code: `// 1. app/build.gradle.kts — isolate Closed Testing test units from Production units
flavorDimensions += "releaseStage"
productFlavors {
    create("closedTest") {
        dimension = "releaseStage"
        buildConfigField("String", "ADMOB_BANNER_ID", "\\"ca-app-pub-3940256099942544/9214589741\\"")
        buildConfigField("String", "ADMOB_INTERSTITIAL_ID", "\\"ca-app-pub-3940256099942544/1033173712\\"")
    }
    create("prod") {
        dimension = "releaseStage"
        buildConfigField("String", "ADMOB_BANNER_ID", "\\"ca-app-pub-XXXXXXXXXXXXXXXX/1111111111\\"")
        buildConfigField("String", "ADMOB_INTERSTITIAL_ID", "\\"ca-app-pub-XXXXXXXXXXXXXXXX/2222222222\\"")
    }
}

// 2. AdMobInit.kt — optional desk-device protection + background SDK init (prevents ANRs)
val requestConfig = RequestConfiguration.Builder()
    .setTestDeviceIds(listOf("33BE2250B43518CCDA7DE426D04EE231")) // Your own QA phone only
    .build()
MobileAds.setRequestConfiguration(requestConfig)
CoroutineScope(Dispatchers.IO).launch {
    MobileAds.initialize(applicationContext)
}`
        },
        callout: {
          tone: "warning",
          title: "Initialize MobileAds Off the Main Thread to Prevent ANRs",
          body: "Calling `MobileAds.initialize()` synchronously inside `Application.onCreate()` alongside WebView inflation frequently triggers cold-start ANRs on budget Android devices. Wrap initialization in a background coroutine and enable `OPTIMIZE_INITIALIZATION` / `OPTIMIZE_AD_LOADING` manifest flags in Google Mobile Ads SDK 23+."
        }
      },
      {
        id: "ad-id-manifest-ump-gdpr-consent-and-app-ads-txt",
        heading: "AD_ID Manifest, UMP GDPR Consent & `app-ads.txt` Checklist",
        paragraphs: [
          "Even when serving Test Ads during Closed Testing, your Play Console declarations and privacy plumbing must be accurate on Day 1. Apps targeting **API 33–36** that include the Google Mobile Ads SDK automatically merge `com.google.android.gms.permission.AD_ID`—meaning you MUST answer **Yes** on Play Console's **App content > Advertising ID** declaration (and check **Advertising or marketing**), or Play Console blocks your `.aab` rollout.",
          "Next, integrate Google's **User Messaging Platform (UMP) SDK** before initializing ads so testers in the EEA, UK, and Switzerland see a compliant GDPR consent form. Finally, publish a plain-text `app-ads.txt` file at the root of the exact Developer Website domain listed on your Play Console **Store settings** page (`https://example.com/app-ads.txt`), containing your exact AdMob publisher line (`google.com, pub-0000000000000000, DIRECT, f08c47fec0942fa0`)."
        ],
        codeBlock: {
          language: "xml",
          filename: "AndroidManifest.xml (AD_ID + Non-Blocking AdMob Optimization Flags)",
          code: `<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <!-- Required for Android 13–16 (API 33–36) when bundling Google Mobile Ads SDK -->
    <uses-permission android:name="com.google.android.gms.permission.AD_ID" />

    <application>
        <meta-data
            android:name="com.google.android.gms.ads.APPLICATION_ID"
            android:value="ca-app-pub-3940256099942544~3347511713" />
        <meta-data
            android:name="com.google.android.gms.ads.flag.OPTIMIZE_INITIALIZATION"
            android:value="true" />
        <meta-data
            android:name="com.google.android.gms.ads.flag.OPTIMIZE_AD_LOADING"
            android:value="true" />
    </application>
</manifest>`
        }
      },
      {
        id: "safe-closed-testing-to-production-ad-transition-plan",
        heading: "Safe Day-1 to Production Transition Plan With Zero Account Risk",
        paragraphs: [
          "Running Google's Demo Ad Units throughout your 14-day Closed Testing cycle gives you the best of both worlds: your UI, banner safe-area spacing, rewarded-ad callbacks, UMP consent modal, and ANR metrics are verified under real conditions, while your AdMob account records zero invalid live impressions.",
          "Bind `gootester-community@googlegroups.com` to your Closed Testing track across all 170+ countries. GOOtester's one-time tiers ($6 Basic for 12 real consented human testers/14d, $12 Standard for 15 testers/16d, $20 Premium for 25 testers/24d) start their clock only after Play Console setup verification, and Standard/Premium plans also run strictly separate ARM64 physical-device ADB QA so ad-SDK crashes or banner overlaps over Android 15/16 gesture bars are caught immediately. Once Google Play independently grants Production Access, compile your `prod` flavor `.aab` with live Ad Unit IDs and verify your app status in AdMob > Apps > App settings."
        ],
        numberedSteps: [
          {
            title: "Days 1–14 Closed Testing: Ship `closedTest` Flavor With Demo Ad Units",
            detail: "Verify every banner, interstitial, and rewarded slot displays Google's **Test Ad** badge and never overlaps bottom navigation controls or back buttons."
          },
          {
            title: "Declare Ads, AD_ID & Data Safety Accurately in Play Console",
            detail: "Mark **Yes, my app contains ads**, declare `AD_ID` usage for Advertising/Analytics, and include Device IDs + App interactions in Data Safety."
          },
          {
            title: "Publish `app-ads.txt` & Test UMP Consent Flow",
            detail: "Host `app-ads.txt` on your Play Store Developer Website domain and verify UMP consent dialog triggering using `ConsentDebugSettings` on a test handset."
          },
          {
            title: "Post-Approval Production Release: Flip to Live Ad Unit IDs",
            detail: "After Google Play approves Production Access, build your `prod` `.aab` with live Ad Unit IDs, link your live Play Store app inside AdMob Console, and wait for AdMob's quick app-readiness approval."
          }
        ]
      }
    ],
    checklist: [
      "Compile Google's official Demo/Test Ad Unit IDs into your Closed Testing `.aab` across Days 1–14 to prevent Invalid Traffic limits.",
      "Initialize `MobileAds` off the main thread and enable `OPTIMIZE_INITIALIZATION` and `OPTIMIZE_AD_LOADING` manifest flags.",
      "Declare `com.google.android.gms.permission.AD_ID` in `AndroidManifest.xml` and match Play Console's Advertising ID + Data Safety forms.",
      "Integrate Google's UMP SDK for EEA/UK/Switzerland GDPR consent and confirm banners sit cleanly above Android 15/16 safe-area insets.",
      "Host a verified `app-ads.txt` at your Play Store Developer Website root matching your AdMob publisher ID.",
      "Switch to live production Ad Unit IDs only when building your Production track `.aab` after Google Play grants Production Access."
    ],
    faqs: [
      {
        question: "Will Google Play reject my Closed Testing build if it displays Google's Test Ad badge?",
        answer: "No. Google Play reviewers and AdMob policy both explicitly recommend using test ads during development and Closed Testing so neither testers nor Google's Pre-Launch Report bots generate invalid live clicks."
      },
      {
        question: "Can I add my Closed Testing app to AdMob Console before it is live on Production?",
        answer: "You can create your app entry in AdMob early as 'Not yet listed on a supported app store', then link it to your official Google Play listing once Production goes live so AdMob verifies `app-ads.txt` and approves live ad serving."
      },
      {
        question: "Why isn't `setTestDeviceIds()` enough for 14-day Closed Testing?",
        answer: "`setTestDeviceIds()` only marks specifically listed device hashes as test devices. Because you do not know the advertising hashes of 12–25 external human Closed Testers, any unlisted device would receive live production ads unless you use Google's official Test Ad Unit IDs."
      },
      {
        question: "What happens if Google's Pre-Launch Report robo-crawler clicks my live AdMob banner?",
        answer: "Google's Firebase Test Lab Pre-Launch crawlers run in test environments designed to minimize live billing, but shipping Test Ad Unit IDs on your Closed Testing track eliminates every residual risk from both automated crawlers and enthusiastic human testers."
      }
    ],
    relatedSlugs: [
      "advertising-id-admob-families-policy-closed-testing",
      "construct-3-gdevelop-html5-game-google-play-closed-testing",
      "google-play-12-testers-14-days-complete-guide"
    ]
  }
];
