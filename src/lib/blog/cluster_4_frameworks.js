/**
 * GOOtester Technical Blog Content — Cluster 4: Indie Frameworks, Vibe Coding & CI/CD
 * Articles 19–24 (6 comprehensive engineering guides, 1,150–1,650 words each).
 * Strictly compliant with static security scanner & email domain allowlist rules.
 */

export const CLUSTER_4_FRAMEWORKS_ARTICLES = [
  // ============================================================================
  // ARTICLE 19
  // ============================================================================
  {
    slug: "shipping-google-ai-studio-cursor-claude-code-apps-to-google-play",
    title: "From Vibe-Coded Web App to Google Play Store: Packaging Google AI Studio, Cursor & Claude Code Projects into Compliant AABs",
    subtitle: "An end-to-end release engineering blueprint for wrapping AI-generated Vite, React, Next.js, and HTML projects into signed Android App Bundles that pass Google Play's 12-tester, 14-day closed testing gate.",
    metaTitle: "Shipping AI Studio, Cursor & Claude Code Apps to Google Play — GOOtester",
    metaDescription: "Package Google AI Studio, Cursor, and Claude Code apps into signed Android AAB bundles, configure unique package IDs, and pass 12-tester closed testing easily.",
    category: "frameworks-vibe-coding",
    categoryLabel: "Indie Frameworks, Vibe Coding & CI/CD",
    publishedAt: "2026-11-25",
    updatedAt: "2026-11-25",
    readingTimeMinutes: 10,
    featured: true,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Cross-Platform Build & CI/CD Architecture"
    },
    tags: [
      "vibe coding android",
      "google ai studio to google play",
      "cursor android app bundle",
      "claude code mobile release",
      "12 testers 14 days",
      "capacitor expo aab"
    ],
    heroImage: {
      src: "/assets/blog/shipping-google-ai-studio-cursor-claude-code-apps-to-google-play.svg",
      alt: "Architecture pipeline moving an AI-generated web application from Cursor and Google AI Studio into a signed Android App Bundle for Google Play Closed Testing",
      caption: "Converting AI-assisted web prototypes into policy-compliant Android App Bundles (.aab) for 14-day Google Play Closed Testing."
    },
    diagramImage: {
      src: "/assets/blog/shipping-google-ai-studio-cursor-claude-code-apps-to-google-play-diagram.svg",
      alt: "Flowchart of Capacitor and Expo wrapping, JKS upload keystore generation, Smart Config Importer parsing, and 12-tester closed testing loop",
      caption: "End-to-end release pipeline from AI IDE output to Play Console Production Access approval."
    },
    keyTakeaways: [
      "AI-generated web apps from Google AI Studio, Cursor, or Claude Code cannot be uploaded directly as raw URLs or PWA wrappers without offline assets, native lifecycle hooks, and strict API key isolation.",
      "Choose Capacitor when wrapping an existing Vite, React, or static Next.js DOM tree rapidly, or migrate to Expo and React Native when your prompt-engineered app requires deep native rendering and animations.",
      "Always replace default AI placeholder identifiers like com.example.app with a permanent reverse-DNS applicationId before uploading your first Android App Bundle (.aab) to Google Play Console.",
      "Generate a dedicated 2048-bit RSA upload keystore (.jks) and enroll in Play App Signing immediately so future vibe-coded iterations can increment versionCode values without signature mismatches.",
      "Use GOOtester's Smart Config Importer to validate your package.json, capacitor.config.json, or build.gradle.kts before starting the mandatory 12-tester, 14-day continuous closed test."
    ],
    sections: [
      {
        id: "choosing-native-runtime-wrapper",
        heading: "1. Translating Vibe-Coded Web Repositories into Native Android Projects",
        paragraphs: [
          "Modern AI coding workflows inside Google AI Studio, Cursor, and Claude Code excel at producing functional TypeScript, React, Vite, and Tailwind applications in hours. However, Google Play Console rejects bare URL bookmarks and unbundled webviews under its Minimum Functionality Policy. To turn a browser prototype into an installable Android product, you must compile static frontend assets directly into a native Android runtime container that boots offline and integrates with platform APIs.",
          "Before generating your Android directory, audit the code produced by your AI assistant for browser-only assumptions. Replace hardcoded window.location redirects with hash or memory routing, remove exposed client-side secret tokens, and configure your bundler to emit a self-contained static distribution folder such as dist or out. Bundling all JavaScript, CSS, and font assets locally ensures instant cold-start rendering on physical test devices.",
          "Indie builders typically select between two proven packaging paths depending on how much UI refactoring they want their AI assistant to perform. Capacitor wraps your existing DOM application inside a native bridge with minimal component rewrites, while Expo with React Native translates HTML tags into native Android View primitives for maximum frame pacing stability."
        ],
        table: {
          headers: ["Packaging Stack", "Best For AI Source Project", "Native Bridge Mechanism", "Closed Testing Risk Profile"],
          rows: [
            ["Capacitor 6 + Vite/React", "Google AI Studio & Cursor React/HTML apps", "Bundled local WebView + Capacitor Plugins", "Medium — requires offline state & native polish"],
            ["Expo SDK 52 (EAS Build)", "Claude Code React Native / TypeScript apps", "Hermes JSI + Native Android Views", "Low — native UI passes minimum functionality easily"],
            ["Next.js Static Export + Capacitor", "Next.js App Router with output: 'export'", "Static asset bundle inside Android assets/public", "Medium — must strip Node SSR server dependencies"],
            ["Trusted Web Activity (TWA)", "Hosted SaaS PWA with Digital Asset Links", "Chrome Custom Tabs full-screen binding", "High — frequent Play reviewer pushback for new accounts"]
          ]
        }
      },
      {
        id: "sanitizing-application-id-and-gradle",
        heading: "2. Locking Down a Unique applicationId and Target SDK 35",
        paragraphs: [
          "One of the most frequent mistakes in vibe-coded repositories is leaving the AI assistant's default package identifier untouched. LLM prompts routinely scaffold projects using reserved namespaces such as com.example.myapp, com.cursor.demo, or io.ionic.starter. Google Play Console permanently binds the applicationId of your first uploaded Android App Bundle to your app listing; once uploaded, it can never be changed without deleting the entire app entry.",
          "Open your Android configuration and define a unique three-segment reverse-domain identifier such as com.studio.habitforge. Verify that this exact string matches across capacitor.config.json, app.json, and android/app/build.gradle.kts. At the same time, ensure your build targets Android 15 (compileSdk 35 and targetSdk 35), which is strictly enforced by Google Play for all new app submissions and closed testing tracks.",
          "You must also decouple your user-visible semantic version (versionName) from your monotonically increasing integer build number (versionCode). Every time you prompt Cursor or Claude Code to fix a bug during your 14-day closed test, you must increment versionCode by at least one before building a new .aab artifact."
        ],
        codeBlock: {
          language: "kotlin",
          filename: "android/app/build.gradle.kts",
          code: `plugins {
    id("com.android.application")
}

android {
    namespace = "com.indieforge.vibeplanner"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.indieforge.vibeplanner"
        minSdk = 24
        targetSdk = 35
        versionCode = 101
        versionName = "1.0.1"
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }
}`
        }
      },
      {
        id: "generating-upload-keystore-and-aab",
        heading: "3. Generating Your Upload Keystore and Compiling the Signed AAB",
        paragraphs: [
          "Google Play no longer accepts raw APK uploads for new applications. Instead, you must compile an Android App Bundle (.aab) signed with a cryptographic upload key. When you enroll in Play App Signing, Google validates your upload certificate, strips it, and re-signs device-specific APK splits using a hardware-backed production key managed inside Google's infrastructure.",
          "Never ask an AI cloud sandbox to generate and commit your production keystore into a public Git repository. Generate your 2048-bit RSA JKS keystore locally using the JDK keytool utility, store it outside your web bundle path, and reference credentials via an untracked key.properties file or encrypted GitHub Actions secrets.",
          "Once your upload signing config is wired into Gradle, run the release bundle task from your terminal. Inspect the generated bundle inside android/app/build/outputs/bundle/release/app-release.aab to confirm that your web assets, native bridge libraries, and resource tables are packaged cleanly without debuggable flags enabled."
        ],
        numberedSteps: [
          {
            title: "Generate a 2048-bit RSA Upload Keystore",
            detail: "Run keytool -genkey -v -keystore upload-keystore.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload in a secure local directory outside git tracking."
          },
          {
            title: "Sync Static AI Web Output into Android Assets",
            detail: "Execute npm run build followed by npx cap sync android so the latest Vite or React bundle is copied into android/app/src/main/assets/public."
          },
          {
            title: "Compile the Release Android App Bundle",
            detail: "Run cd android && ./gradlew bundleRelease to produce a minified, R8-optimized app-release.aab signed with your upload certificate."
          }
        ]
      },
      {
        id: "securing-ai-api-keys-and-manifests",
        heading: "4. Eliminating Hardcoded Gemini & OpenAI Keys Before Play Console Upload",
        paragraphs: [
          "Projects exported directly from Google AI Studio or rapid Cursor sessions frequently embed VITE_GEMINI_API_KEY or NEXT_PUBLIC_OPENAI_KEY inside client-side JavaScript bundles. Because an Android App Bundle is simply a structured ZIP archive, automated credential scanners and Google Play security checks can extract plaintext keys from assets/public/index.js in seconds.",
          "Before uploading your first closed testing build, move all LLM inference calls behind an authenticated Cloudflare Worker or backend proxy endpoint. Your Android client should authenticate requests using short-lived session tokens or Play Integrity API verdict tokens rather than shipping raw billing-linked provider credentials on user devices.",
          "Additionally, inspect your merged AndroidManifest.xml file. AI coding assistants often add broad permissions like READ_EXTERNAL_STORAGE, RECORD_AUDIO, or FOREGROUND_SERVICE while experimenting with features. Strip every unused permission declaration so you do not trigger high-risk policy review forms inside Google Play Console."
        ],
        callout: {
          tone: "warning",
          title: "Never Ship Client-Side AI Provider Keys in AAB Assets",
          body: "Any environment variable prefixed with VITE_, NEXT_PUBLIC_, or EXPO_PUBLIC_ is compiled directly into readable static bundle strings. Route AI Studio or LLM calls through a rate-limited server endpoint before distributing builds to closed testers."
        }
      },
      {
        id: "gootester-smart-config-importer",
        heading: "5. Validating Package Metadata with GOOtester's Smart Config Importer",
        paragraphs: [
          "Mismatched package identifiers and misconfigured opt-in URLs are the leading cause of stalled closed testing campaigns for first-time indie developers. When your Play Console track expects com.indieforge.vibeplanner but your uploaded onboarding form references a staging package ID, tester installations fail to register against your 14-day eligibility counter.",
          "GOOtester's Smart Config Importer eliminates manual copy-paste errors during campaign onboarding. You can paste your project's app.json, capacitor.config.json, package.json, or android/app/build.gradle.kts directly into the onboarding wizard. The parser deterministically extracts your canonical applicationId, display title, versionName, and framework type in real time.",
          "After parsing your build file, the importer cross-checks your Google Play web opt-in link (https://play.google.com/apps/testing/<package>) and Play Store listing link. If your Closed Testing track has not yet been approved by Google's initial automated review or if your Testing Group email is missing, the pre-flight check alerts you immediately."
        ],
        bullets: [
          "Automatically detects Capacitor, Expo/React Native, Flutter, and native Gradle configurations from raw config text.",
          "Flags reserved or non-routable package identifiers (such as com.example.* or localhost debug suffixes) before campaign launch.",
          "Constructs verified Play Store and Web Opt-In URLs bound to your exact production applicationId.",
          "Generates pre-flight instructions for linking gootester-community@googlegroups.com to your Google Play Closed Testing track."
        ]
      },
      {
        id: "executing-14-day-vibe-coding-feedback-loop",
        heading: "6. Running the 12-Tester, 14-Day Closed Test with Iterative AI Fixes",
        paragraphs: [
          "Under Google Play's personal developer account verification policy, you must maintain at least 12 opted-in testers continuously for 14 consecutive days before the Production Access application button unlocks. However, merely waiting 14 days on an untouched v1.0.0 build is risky; Google reviewers explicitly look for evidence that testers exercised your app and that you fixed reported defects.",
          "Vibe coding gives you an enormous speed advantage during this 14-day window. When GOOtester's human QA cohort and physical Android device checks report UI clipping, touch-target overlaps, or Android 15 edge-to-edge inset bugs, you can feed those structured bug reports directly back into Cursor or Claude Code to generate a targeted patch.",
          "Compile a bumped versionCode release (for example, moving from 101 to 102 on Day 5 and 103 on Day 11) and publish it to the same Closed Testing track. Documenting two or three iterative AAB releases alongside structured tester feedback creates an undeniable audit trail when submitting your Google Play Production Access questionnaire."
        ],
        subsections: [
          {
            subheading: "Structuring Your 14-Day Vibe-Coded Iteration Cadence",
            paragraphs: [
              "Treat the 14-day closed test as a three-sprint stabilization cycle. Ship your initial baseline AAB on Day 1, ship a UI/UX and edge-to-edge layout update on Day 6 based on tester feedback, and ship a final performance and crash-hardening build on Day 11 without ever removing testers from your active track."
            ],
            bullets: [
              "Days 1–3: Verify all 12+ testers opt in, install from Google Play, and complete initial cold-boot telemetry.",
              "Days 4–8: Triage UI layout, keyboard overlap, and offline handling feedback in Cursor/Claude Code and ship versionCode +1.",
              "Days 9–14: Confirm 0% crash rate and 0% ANR rate in Android Vitals before exporting your GOOtester Production Readiness Report."
            ]
          }
        ]
      }
    ],
    checklist: [
      "Replace all AI placeholder package names (com.example.*) with a permanent reverse-DNS applicationId across Gradle and wrapper configs.",
      "Move all Gemini, OpenAI, or Claude API keys out of VITE_ or EXPO_PUBLIC_ frontend bundles into a backend proxy.",
      "Confirm compileSdk and targetSdk are set to 35 (Android 15) and verify edge-to-edge safe-area padding on mobile screens.",
      "Generate a backed-up 2048-bit RSA upload-keystore.jks and compile a signed release .aab via bundleRelease or EAS Build.",
      "Validate your capacitor.config.json or build.gradle.kts in GOOtester's Smart Config Importer to verify opt-in URLs.",
      "Ship at least two incremented versionCode updates during the 14-day closed testing window in response to structured QA feedback."
    ],
    faqs: [
      {
        question: "Will Google Play reject an app built with Google AI Studio, Cursor, or Claude Code?",
        answer: "Google Play does not penalize or restrict apps written with AI coding assistants. Rejections happen only when developers upload thin webview wrappers that lack offline error handling, expose API keys, violate targetSdkVersion 35 rules, or fail to demonstrate genuine tester engagement during the mandatory 14-day closed testing phase."
      },
      {
        question: "Should I use Capacitor or Expo to package a vibe-coded web app for Google Play?",
        answer: "If your AI assistant already built a complete Vite, React, or static HTML/Tailwind web app, Capacitor is the fastest path because it wraps your existing DOM bundle into a native Android project in minutes. If you are starting fresh or need native gestures and lists, prompt Cursor or Claude Code to target Expo SDK 52."
      },
      {
        question: "Why did my vibe-coded app crash immediately on tester devices after installing from Google Play?",
        answer: "Immediate startup crashes on release AAB builds usually occur because R8 code shrinking stripped reflective bridge classes or because the app attempted to fetch localhost:5173 instead of bundled assets. Always run npx cap sync android after building production web assets and test your release bundle locally via bundletool."
      },
      {
        question: "Can I update my app inside Cursor during the 14-day closed test without resetting the clock?",
        answer: "Yes. Uploading a new Android App Bundle with a higher versionCode to the same Closed Testing track does not reset your 14-day continuous opt-in timer. In fact, shipping bug-fix updates during the test period strengthens your Production Access application by proving active developer maintenance."
      }
    ],
    relatedSlugs: [
      "capacitor-ionic-web-to-android-google-play-closed-testing",
      "expo-react-native-eas-build-google-play-closed-testing-guide",
      "google-play-12-testers-14-days-complete-guide"
    ]
  },

  // ============================================================================
  // ARTICLE 20
  // ============================================================================
  {
    slug: "expo-react-native-eas-build-google-play-closed-testing-guide",
    title: "Expo & React Native (EAS Build) Google Play Closed Testing Guide: app.json Package IDs, Version Codes & 14-Day Release Loops",
    subtitle: "Configure app.json and eas.json for Android 15 (targetSdk 35), automate versionCode increments, prevent Hermes and R8 production crashes, and sync iterative EAS builds with your 12-tester closed testing cohort.",
    metaTitle: "Expo & React Native EAS Build Google Play Closed Testing Guide — GOOtester",
    metaDescription: "Master Expo and React Native EAS Build for Google Play Closed Testing: configure app.json package IDs, autoIncrement versionCode, targetSdk 35, and R8 rules.",
    category: "frameworks-vibe-coding",
    categoryLabel: "Indie Frameworks, Vibe Coding & CI/CD",
    publishedAt: "2026-11-25",
    updatedAt: "2026-11-25",
    readingTimeMinutes: 9,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Cross-Platform Build & CI/CD Architecture"
    },
    tags: [
      "expo eas build closed testing",
      "react native google play 12 testers",
      "app.json android package",
      "eas.json autoincrement versioncode",
      "expo targetSdkVersion 35",
      "hermes proguard crash"
    ],
    heroImage: {
      src: "/assets/blog/expo-react-native-eas-build-google-play-closed-testing-guide.svg",
      alt: "Expo EAS Build pipeline compiling React Native TypeScript and Hermes bytecode into a signed Android App Bundle for Google Play Closed Testing",
      caption: "Orchestrating Expo EAS Build profiles, remote versionCode auto-incrementing, and Play Console Closed Testing releases."
    },
    diagramImage: {
      src: "/assets/blog/expo-react-native-eas-build-google-play-closed-testing-guide-diagram.svg",
      alt: "Diagram showing app.json and eas.json configuration flowing into EAS Build cloud workers, Play Console Closed Testing track, and GOOtester verification",
      caption: "Declarative Expo Continuous Native Generation (CNG) workflow for 14-day Google Play Closed Testing compliance."
    },
    keyTakeaways: [
      "In Expo Continuous Native Generation (CNG), app.json or app.config.ts is the single source of truth for expo.android.package, adaptive icons, permissions, and Android 15 targetSdkVersion 35.",
      "Enabling autoIncrement: true combined with appVersionSource: 'remote' in eas.json prevents duplicate versionCode upload rejections when shipping iterative fixes during your 14-day closed test.",
      "Always remove unnecessary android.permissions entries infused by third-party libraries using the blockedPermissions property in app.json so Google Play does not block your closed testing release.",
      "Hermes bytecode compilation paired with R8 minification requires explicit ProGuard keep rules for Reanimated, Gesture Handler, and custom JSI modules to avoid release-only startup crashes.",
      "Use EAS Submit to push signed .aab artifacts directly to your Google Play Closed Testing track while notifying your 12+ GOOtester testers to verify each update."
    ],
    sections: [
      {
        id: "configuring-app-json-for-play-console",
        heading: "1. Hardening app.json for Google Play Closed Testing and Android 15",
        paragraphs: [
          "Expo's Managed Workflow and Continuous Native Generation (CNG) generate the native android/ directory dynamically during cloud compilation. That means every Google Play policy requirement—from your immutable package identifier to your target API level and permission manifest—must be declared explicitly inside app.json or app.config.ts before triggering an EAS build.",
          "Start by defining expo.android.package using a unique reverse-DNS format such as com.acme.focusflow. Next, install and configure the official expo-build-properties plugin to enforce compileSdkVersion 35, targetSdkVersion 35, and buildToolsVersion 35.0.0. Meeting Android 15 target API requirements upfront prevents Play Console from blocking your closed testing track release.",
          "Finally, audit the permissions your Expo modules inject automatically. Many media and filesystem packages add READ_MEDIA_IMAGES or RECORD_AUDIO by default. Use the expo.android.blockedPermissions array in app.json to strip any permission your core user flow does not actively invoke."
        ],
        codeBlock: {
          language: "json",
          filename: "app.json",
          code: `{
  "expo": {
    "name": "FocusFlow Planner",
    "slug": "focusflow-planner",
    "version": "1.0.2",
    "orientation": "portrait",
    "android": {
      "package": "com.acme.focusflow",
      "versionCode": 3,
      "blockedPermissions": [
        "android.permission.RECORD_AUDIO",
        "android.permission.SYSTEM_ALERT_WINDOW"
      ]
    },
    "plugins": [
      [
        "expo-build-properties",
        {
          "android": {
            "compileSdkVersion": 35,
            "targetSdkVersion": 35,
            "enableProguardInReleaseBuilds": true,
            "enableShrinkResourcesInReleaseBuilds": true
          }
        }
      ]
    ]
  }
}`
        }
      },
      {
        id: "eas-json-versioncode-autoincrement",
        heading: "2. Automating versionCode Increments in eas.json Across 14-Day Sprints",
        paragraphs: [
          "During a 14-day closed testing campaign, you should ship at least two or three maintenance releases to prove active iteration to Google Play reviewers. If you forget to bump expo.android.versionCode manually before running eas build, the build will succeed after 12 minutes in the cloud only for Google Play Console to reject the AAB with a duplicate version code error.",
          "You can eliminate version collision errors permanently by setting cli.appVersionSource to 'remote' and enabling autoIncrement: true on your production or closed-test profile inside eas.json. With remote version management enabled, Expo's build servers atomically increment the integer versionCode on every build independently of your git working tree.",
          "Ensure that your build profile also outputs an app-bundle (.aab) rather than an APK. While internal development client builds use APK format for rapid emulator side-loading, Google Play's Closed Testing track requires a signed Android App Bundle."
        ],
        codeBlock: {
          language: "json",
          filename: "eas.json",
          code: `{
  "cli": {
    "version": ">= 12.5.0",
    "appVersionSource": "remote"
  },
  "build": {
    "development": {
      "developmentClient": true,
      "distribution": "internal"
    },
    "closed-testing": {
      "android": {
        "buildType": "app-bundle"
      },
      "autoIncrement": true,
      "channel": "closed-testing"
    },
    "production": {
      "android": {
        "buildType": "app-bundle"
      },
      "autoIncrement": true,
      "channel": "production"
    }
  }
}`
        }
      },
      {
        id: "hermes-r8-and-native-crash-prevention",
        heading: "3. Preventing Hermes, JSI, and R8 Release-Only Startup Crashes",
        paragraphs: [
          "A classic failure mode for React Native developers entering Google Play Closed Testing is an app that runs flawlessly in Expo Go or a debug development build but crashes immediately on the splash screen when installed as a release AAB from Google Play. These release-only crashes significantly degrade your Android Vitals crash-free session metric during the 14-day test.",
          "Three root causes account for over 90% of Expo release crashes: missing environment variables in EAS Secrets, unguarded R8 class stripping on native JSI modules, and missing react-native-gesture-handler or react-native-reanimated Babel plugin initialization at the top of your entry file.",
          "Because EAS cloud workers do not read your local untracked .env.local file, any EXPO_PUBLIC_API_URL variable that is undefined in EAS Secrets can cause an unhandled TypeError during module initialization before your root React ErrorBoundary even mounts. Always define production fallback defaults and validate your release bundle before publishing to testers."
        ],
        table: {
          headers: ["Crash Signature in Android Vitals", "Underlying Expo / RN Root Cause", "Permanent Engineering Fix"],
          rows: [
            ["com.facebook.jni.CppException: JSFatalError", "Undefined EXPO_PUBLIC_* variable at bundle boot", "Configure EAS Secrets & add Zod runtime fallback defaults"],
            ["java.lang.ClassNotFoundException on TurboModule", "R8 / ProGuard stripped reflective native classes", "Add extraProguardRules via expo-build-properties plugin"],
            ["libhermes.so SIGSEGV on cold launch", "Mismatched Reanimated worklet plugin version", "Clear Metro cache & align package versions via npx expo install --fix"],
            ["ANR Input dispatching timed out (5000ms)", "Heavy synchronous JSON parse on JS/UI thread", "Offload storage hydration & use FlashList for large lists"]
          ]
        }
      },
      {
        id: "managing-play-app-signing-with-eas-credentials",
        heading: "4. Managing Upload Keystores and Play App Signing with EAS Credentials",
        paragraphs: [
          "When you run eas build --platform android for the first time, EAS CLI prompts to generate and store an Android upload keystore on Expo's encrypted credential servers. While managed credentials simplify cloud builds, you should immediately download an offline backup via eas credentials so you never lose signing continuity if you migrate to self-hosted GitHub Actions later.",
          "Remember that your first Android App Bundle must often be uploaded manually through the Google Play Console web interface to initialize Play App Signing and bind your upload key SHA-1 fingerprint. Once the first release is live on your Closed Testing track, subsequent builds can be pushed automatically via the Google Play Developer API.",
          "If you ever encounter an upload signature mismatch because an older local keystore was used on a previous build, verify the expected SHA-1 certificate fingerprint inside Play Console under Setup -> App Signing and synchronize that exact JKS file into EAS Credentials."
        ],
        callout: {
          tone: "info",
          title: "Coordinate EAS Update (OTA) vs. Full EAS Build Releases",
          body: "While EAS Update lets you push JavaScript bundle hotfixes over the air, Google Play Console reviewers inspect the AAB release history in your Closed Testing track. Always push at least two full EAS Build .aab versionCode increments to Play Console during your 14-day test."
        }
      },
      {
        id: "testing-edge-to-edge-and-16kb-alignment",
        heading: "5. Verifying Android 15 Edge-to-Edge Layouts and 16 KB Native Libraries",
        paragraphs: [
          "Targeting SDK 35 on Android 15 enforces default edge-to-edge window rendering. In React Native apps that rely on legacy StatusBar translucent props or fixed header heights, system navigation bars and camera cutouts frequently overlap bottom tab bars or top navigation actions on modern Pixel and Samsung hardware.",
          "Wrap your root navigator inside SafeAreaProvider from react-native-safe-area-context and use the useSafeAreaInsets hook or react-native-edge-to-edge plugin to apply dynamic padding. When GOOtester's physical device testers inspect your app across varied screen aspect ratios, clean inset handling prevents UI defect flags.",
          "Furthermore, ensure your Expo SDK version (SDK 52+) and third-party native modules compile shared C++ libraries (.so files) with 16 KB ELF segment alignment. Unaligned legacy native dependencies can fail to load on Android 15 devices configured with 16 KB memory pages."
        ],
        bullets: [
          "Run npx expo-doctor before every closed testing release to catch incompatible native peer dependencies.",
          "Use react-native-safe-area-context instead of deprecated SafeAreaView from core react-native.",
          "Test both light and dark system themes on Android 15 to ensure status bar icons remain legible against edge-to-edge backgrounds.",
          "Verify that keyboard avoidance (KeyboardAvoidingView or react-native-keyboard-controller) does not obscure primary submit buttons."
        ]
      },
      {
        id: "syncing-eas-submit-with-gootester",
        heading: "6. Syncing EAS Submit Releases with GOOtester's 12-Tester Cohort",
        paragraphs: [
          "Once your signed .aab finishes compiling on EAS Build, you can automate delivery to your Closed Testing track using eas submit --platform android --profile closed-testing. Configure your eas.json submit profile with track: 'alpha' (or your custom closed track name) and releaseStatus: 'completed' soopted-in testers receive the update immediately via the Play Store.",
          "Inside GOOtester, import your app.json using the Smart Config Importer to bind your campaign to your exact expo.android.package value. Add gootester-community@googlegroups.com to your Google Play Closed Testing email group and save the changes in Play Console so all 12+ assigned testers can opt in without friction.",
          "Whenever you ship a new EAS Build during the 14-day window, trigger GOOtester's CI Release Bridge or log the new versionCode in your dashboard. Our testing cohort and physical device verification harness will pull the updated bundle from Google Play, verify cold-boot stability, and append fresh verification evidence to your Production Readiness Report."
        ],
        numberedSteps: [
          {
            title: "Build Signed AAB in the Cloud",
            detail: "Run eas build --platform android --profile closed-testing to compile an R8-minified bundle with an auto-incremented versionCode."
          },
          {
            title: "Publish to Google Play Closed Track",
            detail: "Upload the .aab to your Closed Testing track via Play Console or eas submit and submit the change in Publishing Overview if Managed Publishing is active."
          },
          {
            title: "Verify Opt-In & Telemetry in GOOtester",
            detail: "Confirm 12+ active testers install the updated versionCode and maintain zero crashes in Android Vitals through Day 14."
          }
        ]
      }
    ],
    checklist: [
      "Set a permanent reverse-DNS expo.android.package in app.json and lock targetSdkVersion to 35 via expo-build-properties.",
      "Configure appVersionSource: 'remote' and autoIncrement: true in eas.json to prevent duplicate versionCode rejections.",
      "Audit and block unnecessary Android permissions using expo.android.blockedPermissions in app.json.",
      "Verify all EXPO_PUBLIC_* environment variables are configured in EAS Secrets with safe runtime fallbacks.",
      "Export and back up your EAS Android upload keystore offline using eas credentials before launching your closed test.",
      "Ship at least two full EAS Build .aab updates to your Closed Testing track during the 14-day GOOtester campaign."
    ],
    faqs: [
      {
        question: "Do EAS Update over-the-air (OTA) patches count as app updates for Google Play Closed Testing?",
        answer: "No. Google Play Console tracks release activity solely through signed Android App Bundle (.aab) uploads that increment your integer versionCode. While EAS Update is useful for quick JavaScript tweaks, you should publish at least two full EAS Build .aab updates to your Closed Testing track during the 14-day period."
      },
      {
        question: "How do I fix 'Version code 1 has already been used' when uploading an Expo EAS build?",
        answer: "Google Play requires every uploaded AAB across all tracks (Internal, Closed, Open, and Production) to have a strictly higher integer versionCode than any previously uploaded bundle. Set cli.appVersionSource to 'remote' and build.<profile>.autoIncrement to true in eas.json so EAS increments versionCode automatically."
      },
      {
        question: "Why does my Expo app ask for microphone or storage permissions I never added?",
        answer: "Several Expo and React Native multimedia packages merge default Android permissions into AndroidManifest.xml during prebuild. Add an expo.android.blockedPermissions array in app.json listing the unwanted android.permission.* strings so the manifest merger strips them before compiling your AAB."
      },
      {
        question: "Can I use GOOtester's Smart Config Importer with my Expo app.json file?",
        answer: "Yes. Paste your app.json contents directly into GOOtester's Smart Config Importer during campaign setup. The parser automatically extracts expo.android.package, expo.name, and expo.version to configure your Play Store and Web Opt-In links accurately."
      }
    ],
    relatedSlugs: [
      "shipping-google-ai-studio-cursor-claude-code-apps-to-google-play",
      "automating-closed-testing-releases-github-actions-ci-bridge",
      "google-play-app-signing-upload-key-reset-aab-errors"
    ]
  },

  // ============================================================================
  // ARTICLE 21
  // ============================================================================
  {
    slug: "flutter-appbundle-google-play-closed-testing-12-testers-guide",
    title: "Flutter Android App Bundle (.aab) Guide for Google Play Closed Testing: pubspec.yaml Versioning, Impeller QA & ProGuard Rules",
    subtitle: "Build release-grade Flutter Android App Bundles with clean pubspec.yaml versioning, key.properties signing, Impeller frame-pacing verification on physical devices, and deobfuscated Android Vitals symbols.",
    metaTitle: "Flutter Android App Bundle (.aab) Google Play Closed Testing Guide — GOOtester",
    metaDescription: "Build and ship Flutter .aab bundles for Google Play Closed Testing: master pubspec.yaml versioning, key.properties signing, Impeller QA, and R8 rules.",
    category: "frameworks-vibe-coding",
    categoryLabel: "Indie Frameworks, Vibe Coding & CI/CD",
    publishedAt: "2026-11-25",
    updatedAt: "2026-11-25",
    readingTimeMinutes: 10,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Cross-Platform Build & CI/CD Architecture"
    },
    tags: [
      "flutter build appbundle",
      "flutter google play closed testing",
      "pubspec.yaml version code",
      "flutter impeller android qa",
      "flutter proguard rules",
      "12 testers 14 days flutter"
    ],
    heroImage: {
      src: "/assets/blog/flutter-appbundle-google-play-closed-testing-12-testers-guide.svg",
      alt: "Flutter release engineering architecture showing pubspec.yaml, Gradle signing, Impeller GPU pipeline, and symbol upload to Google Play Closed Testing",
      caption: "Compiling ahead-of-time (AOT) Flutter ARM64 App Bundles with debug symbols and R8 shrinking for 14-day closed testing."
    },
    diagramImage: {
      src: "/assets/blog/flutter-appbundle-google-play-closed-testing-12-testers-guide-diagram.svg",
      alt: "Workflow diagram of flutter build appbundle --release --obfuscate --split-debug-info feeding into Play Console Closed Testing and physical device Impeller QA",
      caption: "From pubspec.yaml build numbers to readable Android Vitals stack traces and Impeller frame-time telemetry."
    },
    keyTakeaways: [
      "Flutter maps the pubspec.yaml version field (version: 1.2.0+14) directly to Android's versionName (1.2.0) and integer versionCode (14), which you can override in CI via --build-number.",
      "Always decouple signing secrets from android/app/build.gradle.kts by reading storeFile, storePassword, keyAlias, and keyPassword from an untracked android/key.properties file.",
      "Test your release AAB on physical Android hardware to verify how the Impeller rendering engine handles Vulkan and OpenGL ES shaders across Qualcomm, Tensor, and MediaTek GPUs.",
      "Add explicit ProGuard keep rules for Flutter platform channels, Gson/Jackson models, and Firebase plugins so R8 shrinking does not break runtime reflection in release mode.",
      "Compile with --obfuscate and --split-debug-info and upload native and Dart symbol files so Google Play Android Vitals crash logs are human-readable during your 14-day closed test."
    ],
    sections: [
      {
        id: "pubspec-versioning-and-build-numbers",
        heading: "1. Mastering pubspec.yaml Versioning and CI Build Number Overrides",
        paragraphs: [
          "In a Flutter repository, Android versioning is driven by a single line inside pubspec.yaml using the syntax version: <major>.<minor>.<patch>+<build_number>. The semantic string before the plus sign becomes Android's versionName, while the positive integer after the plus sign is injected into Gradle as flutter.versionCode.",
          "When running a 14-day closed testing campaign on Google Play, every Android App Bundle you upload must carry a strictly larger integer after the plus sign than any prior build in Play Console. If you upload 1.0.0+1 on Day 1 and later bump your semantic version to 1.0.1+1 on Day 5, Google Play will reject the upload because the integer versionCode remained at 1.",
          "For automated builds or rapid bug-fix loops, you can also override both values directly at the CLI using flutter build appbundle --release --build-name=1.0.2 --build-number=105 without dirtying your git commit history."
        ],
        codeBlock: {
          language: "yaml",
          filename: "pubspec.yaml",
          code: `name: pulse_habit_tracker
description: "Offline-first Flutter habit tracker for Google Play Closed Testing."
publish_to: "none"

# Format: versionName+versionCode
# Increment the integer after '+' on every Google Play Closed Testing upload
version: 1.0.4+104

environment:
  sdk: ">=3.5.0 <4.0.0"

dependencies:
  flutter:
    sdk: flutter
  shared_preferences: ^2.3.2
  sqflite: ^2.3.3+1`
        }
      },
      {
        id: "gradle-kts-and-key-properties-signing",
        heading: "2. Configuring android/app/build.gradle.kts and key.properties Signing",
        paragraphs: [
          "By default, newly created Flutter projects configure the release build type in android/app/build.gradle.kts to use signingConfigs.getByName(\"debug\") so developers can run flutter run --release locally without a certificate. However, Google Play Console immediately rejects any .aab signed with the Android debug key.",
          "Create an untracked android/key.properties file containing your upload keystore credentials and load it dynamically inside android/app/build.gradle.kts. At the same time, verify that your applicationId is unique and that compileSdk is set to 35 (Android 15) to satisfy current Play Store submission requirements.",
          "Ensure android/key.properties and *.jks are listed in your root .gitignore file. When onboarding your project into GOOtester, you can paste your pubspec.yaml or android/app/build.gradle.kts into the Smart Config Importer to auto-populate your release metadata."
        ],
        codeBlock: {
          language: "kotlin",
          filename: "android/app/build.gradle.kts",
          code: `import java.util.Properties
import java.io.FileInputStream

plugins {
    id("com.android.application")
    id("kotlin-android")
    id("dev.flutter.flutter-gradle-plugin")
}

val keystoreProperties = Properties()
val keystorePropertiesFile = rootProject.file("key.properties")
if (keystorePropertiesFile.exists()) {
    keystoreProperties.load(FileInputStream(keystorePropertiesFile))
}

android {
    namespace = "com.indielabs.pulsehabit"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.indielabs.pulsehabit"
        minSdk = 24
        targetSdk = 35
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        create("release") {
            keyAlias = keystoreProperties.getProperty("keyAlias")
            keyPassword = keystoreProperties.getProperty("keyPassword")
            storeFile = keystoreProperties.getProperty("storeFile")?.let { file(it) }
            storePassword = keystoreProperties.getProperty("storePassword")
        }
    }

    buildTypes {
        getByName("release") {
            signingConfig = signingConfigs.getByName("release")
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
        }
    }
}`
        }
      },
      {
        id: "impeller-rendering-and-physical-device-jank",
        heading: "3. Validating Impeller Rendering and Frame Jank on Physical Android Hardware",
        paragraphs: [
          "Modern Flutter releases enable the Impeller rendering engine by default on Android, replacing the legacy Skia runtime to eliminate shader compilation jank through precompiled Vulkan pipelines. While Impeller delivers smooth 120Hz animations on flagship devices, Vulkan driver quirks on diverse mid-range Android SoCs can occasionally trigger visual glitches or elevated frame times.",
          "Desktop emulators run atop host translation layers (SwiftShader or angle) that cannot replicate real mobile GPU thermal throttling or Vulkan driver behavior. Running your Flutter release build across real physical Android devices during your 14-day closed test is essential to catch device-specific rendering regressions before public launch.",
          "When GOOtester executes automated physical device ADB checks alongside human tester sessions, we capture dumpsys gfxinfo frame-time histograms and Proportional Set Size (PSS) memory footprints. If a specific device exhibits Vulkan driver instability, you can selectively test OpenGL fallback behavior or optimize overdraw in complex CustomPainter widgets."
        ],
        table: {
          headers: ["Flutter Android Telemetry Metric", "Healthy Closed Testing Target", "Common Flutter Bottleneck", "Engineering Remediation"],
          rows: [
            ["Janky Frames (>16.67ms @ 60Hz)", "< 3.0% of total rendered frames", "Unbounded ListView or synchronous BackdropFilter blur", "Use ListView.builder & cache costly layer effects"],
            ["RAM Total PSS Footprint", "< 220 MB on mid-range devices", "Decoding uncompressed 4K assets into ImageCache", "Pass cacheWidth / cacheHeight to Image.asset & Image.network"],
            ["Cold Startup Time (TTID)", "< 1,200 ms on physical hardware", "Awaiting multiple network/Firebase calls before runApp()", "Render lightweight skeleton shell immediately & defer init"],
            ["ANR Rate in Android Vitals", "0.00% (Strict threshold < 0.47%)", "Heavy JSON/SQLite work on main Dart isolate or platform thread", "Use Isolate.run() for parsing & async platform channels"]
          ]
        }
      },
      {
        id: "r8-proguard-rules-for-flutter-plugins",
        heading: "4. Preventing R8 and ProGuard Reflection Crashes in Flutter Release Builds",
        paragraphs: [
          "Flutter debug and profile builds compile with JIT or unminified native wrappers, meaning every Java and Kotlin class inside your third-party plugins remains intact. When you run flutter build appbundle --release, Gradle activates R8 code shrinking and resource stripping, which aggressively removes unused classes and renames methods.",
          "If your Flutter app uses plugins that rely on Java reflection—such as flutter_local_notifications, gson-backed network clients, in_app_purchase, or custom MethodChannel data classes—R8 can strip fields that appear unreferenced at compile time. This causes features to fail silently or crash with NoSuchMethodError only on Play Store builds.",
          "Create an android/app/proguard-rules.pro file and explicitly retain your Flutter wrapper classes, model annotations, and native JNI boundaries. Always test your shrunk release AAB on a physical device using bundletool build-apks before rolling it out to your 12-tester closed track."
        ],
        callout: {
          tone: "warning",
          title: "Verify Release Resource Shrinking on Dynamic Icons",
          body: "R8 resource shrinking (isShrinkResources = true) can strip notification icons or raw sound files referenced dynamically by string name in Flutter plugins. Add a res/raw/keep.xml file listing tools:keep=\"@drawable/ic_stat_*\" for notification assets."
        }
      },
      {
        id: "obfuscation-and-split-debug-info-symbols",
        heading: "5. Compiling with --split-debug-info for Readable Android Vitals Stack Traces",
        paragraphs: [
          "Compiling Dart code ahead-of-time (AOT) into native ARM64 machine code (libapp.so) provides great runtime speed, but obfuscated release builds produce unreadable hexadecimal memory offsets when a crash occurs in the field. If a tester hits an unhandled exception on Day 4 of your closed test, a raw stack trace inside Google Play Console's Android Vitals is difficult to diagnose without symbol files.",
          "Always build your production app bundle with Dart obfuscation and split debug symbols enabled: flutter build appbundle --release --obfuscate --split-debug-info=build/app/outputs/symbols. This command reduces your downloadable AAB size while saving dwarf debug symbol maps for each target architecture (arm64-v8a, armeabi-v7a, x86_64).",
          "Archive those symbol files matching each versionCode release. You can upload native debug symbols directly inside Google Play Console's App Bundle Explorer and use the flutter symbolize command to translate obfuscated Dart stack frames back into exact file and line numbers."
        ],
        bullets: [
          "Run flutter build appbundle --release --obfuscate --split-debug-info=build/symbols on every release.",
          "Bundle native debug symbols automatically by setting ndk { debugSymbolLevel = \"FULL\" } in android/app/build.gradle.kts.",
          "Retain your build/symbols directory as a versioned CI artifact matching every uploaded versionCode.",
          "Use flutter symbolize -i stacktrace.txt -d build/symbols/app.android-arm64.symbols to decode tester crash reports instantly."
        ]
      },
      {
        id: "completing-14-day-flutter-closed-testing",
        heading: "6. Executing the 14-Day Closed Testing Loop and Production Readiness Review",
        paragraphs: [
          "With your signed app-release.aab uploaded to Google Play Console's Closed Testing track, assign your testing group (including gootester-community@googlegroups.com) and publish the release for review. Once Google approves the track, GOOtester distributes your opt-in URL to 12+ real testers across distinct devices and networks.",
          "Monitor both Google Play Console's Android Vitals dashboard and GOOtester's structured feedback portal throughout the 14-day window. When testers report layout overflows on small viewports (RenderFlex overflowed by X pixels) or localization issues, patch the widget tree, increment the +build_number in pubspec.yaml, and push an updated AAB.",
          "At the end of the 14 consecutive days, export your GOOtester Evidence Pack containing version-by-version release logs, physical device ADB telemetry (RAM PSS, frame jank, cold startup timing), and tester feedback resolutions to support your Production Access submission."
        ],
        numberedSteps: [
          {
            title: "Compile Signed & Obfuscated AAB",
            detail: "Run flutter build appbundle --release --obfuscate --split-debug-info=build/symbols and verify the bundle signature."
          },
          {
            title: "Onboard Campaign via Smart Config Importer",
            detail: "Paste pubspec.yaml and android/app/build.gradle.kts into GOOtester to verify your applicationId and Play Store opt-in links."
          },
          {
            title: "Ship Iterative +versionCode Fixes",
            detail: "Resolve any UI or Impeller rendering issues reported during the 14-day test by publishing at least two incremented build numbers."
          }
        ]
      }
    ],
    checklist: [
      "Verify pubspec.yaml version follows x.y.z+N format and increment the integer N on every Play Console upload.",
      "Replace debug signing in android/app/build.gradle.kts with a release signingConfig loaded from an untracked key.properties file.",
      "Set compileSdk = 35 and targetSdk = 35 and confirm all Flutter plugins support Android 15 16 KB page alignment.",
      "Add android/app/proguard-rules.pro keep rules and res/raw/keep.xml declarations for notification and reflective plugins.",
      "Build with --obfuscate --split-debug-info and include ndk debugSymbolLevel = \"FULL\" for readable Android Vitals stack traces.",
      "Validate Impeller frame pacing (<3% janky frames) and RAM PSS on physical Android devices during your 14-day closed test."
    ],
    faqs: [
      {
        question: "Why did Google Play Console reject my Flutter AAB with 'You uploaded an APK or Android App Bundle that was signed in debug mode'?",
        answer: "Flutter templates default to signing release builds with the debug key so flutter run --release works out of the box. You must create an upload keystore with keytool, reference it in android/key.properties, and update buildTypes.release.signingConfig in android/app/build.gradle.kts to use signingConfigs.getByName(\"release\")."
      },
      {
        question: "How does pubspec.yaml version map to Google Play versionCode and versionName?",
        answer: "In pubspec.yaml, a declaration like version: 2.1.0+18 splits at the plus sign. The semantic prefix 2.1.0 becomes android.defaultConfig.versionName (shown to users on the store listing), while the integer 18 becomes android.defaultConfig.versionCode (used by Google Play to enforce upgrade ordering)."
      },
      {
        question: "Should I disable Impeller on Android for my Flutter closed testing build?",
        answer: "In almost all cases, keep Impeller enabled because it eliminates first-run shader compilation stutter on modern Android devices. Only consider testing the legacy Skia fallback if physical device telemetry during your closed test reveals a specific Vulkan driver defect on an older GPU family."
      },
      {
        question: "How do I fix missing native debug symbols warnings in Google Play Console for Flutter?",
        answer: "Open android/app/build.gradle.kts and add ndk { debugSymbolLevel = \"FULL\" } inside defaultConfig or buildTypes.release. When you run flutter build appbundle --release, Gradle will automatically package native C/C++ symbol tables (.so.dbg) inside the .aab archive for Play Console."
      }
    ],
    relatedSlugs: [
      "profiling-android-ram-pss-and-ui-frame-jank-on-real-devices",
      "android-15-target-sdk-35-16kb-page-size-closed-testing-checklist",
      "automating-closed-testing-releases-github-actions-ci-bridge"
    ]
  },

  // ============================================================================
  // ARTICLE 22
  // ============================================================================
  {
    slug: "capacitor-ionic-web-to-android-google-play-closed-testing",
    title: "Capacitor & Web-to-Android Apps on Google Play: Avoiding WebView Rejection Policies & Passing 14-Day Closed Testing",
    subtitle: "How to engineer Capacitor, Ionic, and wrapped web applications with bundled offline assets, native deep linking, Android 15 edge-to-edge insets, and human UX verification so Google Play approves Production Access.",
    metaTitle: "Capacitor & Web-to-Android Google Play Closed Testing Guide — GOOtester",
    metaDescription: "Avoid Google Play WebView spam rejections on Capacitor & Ionic apps: configure capacitor.config.json, offline states, edge-to-edge UI, and 14-day closed tests.",
    category: "frameworks-vibe-coding",
    categoryLabel: "Indie Frameworks, Vibe Coding & CI/CD",
    publishedAt: "2026-11-25",
    updatedAt: "2026-11-25",
    readingTimeMinutes: 9,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Cross-Platform Build & CI/CD Architecture"
    },
    tags: [
      "capacitor google play closed testing",
      "ionic android app bundle",
      "google play webview rejection policy",
      "capacitor.config.json android",
      "minimum functionality policy android",
      "web to android 12 testers"
    ],
    heroImage: {
      src: "/assets/blog/capacitor-ionic-web-to-android-google-play-closed-testing.svg",
      alt: "Capacitor Android architecture showing bundled local web assets, native Capacitor plugins, offline state fallbacks, and Google Play policy verification",
      caption: "Transforming a web codebase into a policy-compliant native Capacitor Android App Bundle with offline resilience and native UX."
    },
    diagramImage: {
      src: "/assets/blog/capacitor-ionic-web-to-android-google-play-closed-testing-diagram.svg",
      alt: "Decision diagram showing how Google Play reviewers evaluate WebView wrappers versus locally bundled Capacitor apps during Closed Testing",
      caption: "Key architectural boundaries separating rejected WebView bookmarks from approved Capacitor Android apps."
    },
    keyTakeaways: [
      "Google Play's Minimum Functionality and WebView Spam policies prohibit apps that merely load a remote server.url in a container without bundled local assets and native mobile UX.",
      "Always remove server.url from capacitor.config.json before running npx cap sync android for release builds so your HTML, JS, and CSS ship inside assets/public.",
      "Implement deterministic offline detection, native hardware back-button handling (@capacitor/app), and native splash screen dismissal to eliminate white-screen boot delays.",
      "Configure Android 15 (targetSdk 35) status bar and navigation bar insets properly so web fixed headers and bottom navigation bars do not collide with system gestures.",
      "Use human tester feedback during your 14-day GOOtester closed test to uncover desktop-centric web UI patterns—such as hover tooltips, tiny tap targets, and accidental text selection—before Production review."
    ],
    sections: [
      {
        id: "understanding-google-play-webview-policies",
        heading: "1. Why Google Play Rejects Naive WebView Wrappers Under Minimum Functionality",
        paragraphs: [
          "Google Play explicitly permits hybrid frameworks like Capacitor and Ionic, yet thousands of web-to-Android submissions are rejected every month under the Minimum Functionality and Broken Functionality policies. The distinction lies in how the application delivers its user interface and whether it behaves like a reliable mobile citizen when network conditions degrade.",
          "If your Android app simply points a WebView at a live remote website (for example, leaving server.url set in capacitor.config.json) and displays a default Android Chromium error screen (ERR_INTERNET_DISCONNECTED) when airplane mode is toggled, Google Play reviewers will reject your Production Access request.",
          "To pass review on the first attempt, your Capacitor application must bundle all frontend shell assets locally inside the Android App Bundle, verify your domain ownership or Intellectual Property rights if mirroring an existing web SaaS, and integrate native mobile capabilities such as push notifications, haptics, biometrics, or offline local caching."
        ],
        table: {
          headers: ["Architecture Attribute", "Rejected WebView Wrapper Pattern", "Approved Capacitor Release Pattern"],
          rows: [
            ["Asset Delivery", "Loads remote https:// URL via server.url", "Bundles compiled dist/ inside android/app/src/main/assets/public"],
            ["Offline Behavior", "Shows native Android WebView dinosaur/error page", "Renders branded offline UI shell & cached IndexedDB/SQLite state"],
            ["Hardware Back Button", "Exits app immediately from any nested screen", "Hooks @capacitor/app backButton listener to pop router history"],
            ["Touch & Selection UX", "Accidental text highlight & 300ms tap outlines", "Sets user-select: none on UI controls & 48x48dp minimum touch targets"]
          ]
        }
      },
      {
        id: "production-capacitor-config-json",
        heading: "2. Hardening capacitor.config.json and androidScheme for Release AABs",
        paragraphs: [
          "During local development, developers often add a server.url property pointing to http://192.168.1.10:5173 in capacitor.config.json to enjoy hot module replacement on a plugged-in phone. If you accidentally run npx cap sync android and ./gradlew bundleRelease with that property still present, your Play Store bundle will attempt to connect to your local LAN IP and hang indefinitely on tester devices.",
          "Ensure your release capacitor.config.json omits server.url entirely and sets server.androidScheme to 'https'. Serving local bundled assets over the https://localhost virtual origin ensures that Web Crypto APIs, secure cookies, and strict CORS headers on your backend API function identically to production browsers.",
          "Furthermore, disable webContentsDebuggingEnabled in production builds. Leaving Chromium DevTools inspection open inside a release AAB creates a security vulnerability and is flagged by automated pre-launch security scanners."
        ],
        codeBlock: {
          language: "json",
          filename: "capacitor.config.json",
          code: `{
  "appId": "com.velocitylabs.fieldnotes",
  "appName": "FieldNotes Pro",
  "webDir": "dist",
  "server": {
    "androidScheme": "https",
    "cleartext": false
  },
  "android": {
    "allowMixedContent": false,
    "captureInput": true,
    "webContentsDebuggingEnabled": false
  },
  "plugins": {
    "SplashScreen": {
      "launchShowDuration": 1500,
      "launchAutoHide": false,
      "backgroundColor": "#0F172A"
    }
  }
}`
        }
      },
      {
        id: "native-lifecycle-and-offline-resilience",
        heading: "3. Implementing Native Back-Button Routing, Splash Handshake & Offline States",
        paragraphs: [
          "Google Play reviewers and automated robo-crawlers test Android apps by pressing the system back gesture repeatedly and toggling network connectivity during onboarding. In a raw web application wrapped in Capacitor, pressing the Android hardware back button at any route exits the activity immediately unless you bind the @capacitor/app plugin.",
          "Register an App.addListener('backButton') handler in your root component that inspects canGoBack. When the user is on a nested route, call window.history.back(); when they are on the home screen, either show a confirmation toast or invoke App.minimizeApp(). This single integration prevents one of the most common UX complaints during closed testing.",
          "Similarly, set launchAutoHide: false on @capacitor/splash-screen and call SplashScreen.hide() only after your initial React or Vue route has hydrated. Holding the native Android 12+ splash screen until the DOM is painted eliminates the jarring 400ms white WebView flash on cold boot."
        ],
        callout: {
          tone: "success",
          title: "Pass the Airplane-Mode Reviewer Test",
          body: "Before uploading your Capacitor AAB to Google Play Closed Testing, enable Airplane Mode on a physical Android phone and cold-boot your app. It must boot cleanly into a functional offline view or branded retry screen without ever showing an unhandled WebView error page."
        }
      },
      {
        id: "android-15-edge-to-edge-insets-for-webviews",
        heading: "4. Solving Android 15 (targetSdk 35) Edge-to-Edge Inset Collisions in WebViews",
        paragraphs: [
          "When your Capacitor project targets Android 15 (targetSdk 35), Android enforces edge-to-edge window drawing by default. Unlike older Android versions where the WebView viewport started automatically below the status bar and ended above the navigation bar, Android 15 extends the WebView canvas behind both system bars.",
          "Without explicit inset management, fixed top toolbars in Ionic, Tailwind, or React apps render directly underneath the Android clock and battery icons, while bottom tab bars become unclickable behind the gesture navigation pill. Standard CSS env(safe-area-inset-top) values sometimes report 0px inside Android WebViews unless native window insets are forwarded.",
          "Use the @capacitor/status-bar plugin or a dedicated edge-to-edge Android inset plugin to inject exact system bar pixel heights as CSS custom properties (--safe-area-inset-top and --safe-area-inset-bottom), and verify the layout across gesture and 3-button navigation modes during closed testing."
        ],
        bullets: [
          "Test both Android gesture navigation (thin bottom bar) and legacy 3-button navigation (48dp bottom bar) on physical devices.",
          "Configure windowSoftInputMode=\"adjustResize\" in AndroidManifest.xml so virtual keyboards do not cover bottom chat or form inputs.",
          "Disable browser overscroll glow effects or pull-to-refresh where they conflict with native scrolling containers.",
          "Ensure all interactive buttons meet Google Play's 48x48dp accessibility touch target recommendation."
        ]
      },
      {
        id: "building-signed-capacitor-aab",
        heading: "5. Compiling the Signed Android App Bundle via Gradle bundleRelease",
        paragraphs: [
          "Capacitor follows a deterministic three-stage build pipeline: compile your web bundle (npm run build), synchronize web assets and plugin manifests into the native Android project (npx cap sync android), and compile the signed Android App Bundle using the Gradle wrapper (./gradlew bundleRelease).",
          "Never edit files inside android/app/src/main/assets/public manually, as every subsequent npx cap sync wipes and recreates that folder from your webDir (dist or build). Keep all native Android configuration changes inside android/app/build.gradle, AndroidManifest.xml, and capacitor.config.json.",
          "Before starting your 14-day closed test, paste your capacitor.config.json and package.json into GOOtester's Smart Config Importer. It verifies that your appId matches your Google Play package identifier and generates the exact opt-in URLs for your 12-tester cohort."
        ],
        numberedSteps: [
          {
            title: "Build Production Web Bundle",
            detail: "Run npm run build to generate minified, tree-shaken static HTML/CSS/JS assets with no localhost dev-server references."
          },
          {
            title: "Synchronize Capacitor Native Bridge",
            detail: "Run npx cap sync android to copy dist/ into assets/public and register all Capacitor Android plugins in Gradle."
          },
          {
            title: "Compile Signed Release AAB",
            detail: "Execute cd android && ./gradlew bundleRelease using your upload keystore to produce app-release.aab for Google Play."
          }
        ]
      },
      {
        id: "collecting-human-ux-feedback-in-closed-testing",
        heading: "6. Using 14-Day Human Tester Feedback to Eliminate Web-Like Rough Edges",
        paragraphs: [
          "Automated static scanners cannot tell whether a Capacitor app feels like a responsive native utility or an awkward desktop website squeezed onto a 6-inch screen. Human testers participating in your 14-day GOOtester campaign immediately notice horizontal scroll leaks, unstyled HTML select dropdowns, slow tap feedback, and missing loading skeletons.",
          "Review the structured UX bug reports collected during Days 1 through 7 of your closed test. When testers highlight layout shifts or back-navigation surprises, patch your frontend components, bump versionCode in android/app/build.gradle, run npx cap sync android, and upload a fresh AAB to your Closed Testing track.",
          "By the time your 14-day eligibility counter completes, your app will have real physical device crash-free telemetry, multiple versionCode iterations, and a polished mobile experience that passes Google Play's manual Production Access review."
        ],
        subsections: [
          {
            subheading: "Top 3 Web-to-Android UX Fixes Shipped During Closed Testing",
            paragraphs: [
              "Across hundreds of Capacitor campaigns on GOOtester, developers who implement these three polish updates during their 14-day test achieve significantly higher first-attempt Production Access approval rates."
            ],
            bullets: [
              "Apply -webkit-tap-highlight-color: transparent and user-select: none to navigation bars, cards, and buttons.",
              "Add native haptic micro-feedback (@capacitor/haptics) on primary actions and toggle switches.",
              "Replace browser alert() and confirm() dialogs with @capacitor/dialog or custom mobile bottom sheets."
            ]
          }
        ]
      }
    ],
    checklist: [
      "Remove any development server.url property from capacitor.config.json and verify webContentsDebuggingEnabled is false.",
      "Confirm all HTML, CSS, JS, and font assets are bundled locally inside android/app/src/main/assets/public via npx cap sync android.",
      "Test cold-booting your release AAB in Airplane Mode to guarantee a clean offline UI state without WebView error screens.",
      "Bind @capacitor/app backButton listener so the Android system back gesture navigates in-app routes before exiting.",
      "Verify Android 15 (targetSdk 35) status bar and gesture bar insets do not overlap fixed top headers or bottom tab bars.",
      "Ship at least two versionCode updates during your 14-day GOOtester closed test addressing human UX and device feedback."
    ],
    faqs: [
      {
        question: "Are Capacitor and Ionic apps allowed on Google Play Store in 2026?",
        answer: "Yes. Google Play welcomes Capacitor and Ionic applications provided they bundle their core frontend assets locally, deliver genuine mobile functionality beyond a static website mirror, handle offline states gracefully without crashing or displaying default browser error screens, and comply with Android 15 (targetSdk 35) requirements."
      },
      {
        question: "Why does my Capacitor app show a blank white screen on tester phones after installing from Google Play?",
        answer: "A blank white screen in a release Capacitor AAB is almost always caused by either leaving a development server.url inside capacitor.config.json, using absolute asset paths instead of relative paths (base: './' in vite.config.ts), or failing to run npm run build before npx cap sync android."
      },
      {
        question: "Do I need to increment version in package.json or build.gradle when updating my Capacitor closed test?",
        answer: "Google Play Console only reads versionCode and versionName from android/app/build.gradle (or build.gradle.kts), not from your root package.json. Always increment integer versionCode inside android/app/build.gradle before running ./gradlew bundleRelease for a new closed testing upload."
      },
      {
        question: "How do I prove domain ownership if my Capacitor app complements my existing web SaaS?",
        answer: "If your Capacitor app wraps or connects to an existing branded web service, verify your domain in Google Search Console using the same Google account or upload verifiable ownership documentation via Google Play Console's Advance Notice form so reviewers confirm you hold authorized rights."
      }
    ],
    relatedSlugs: [
      "shipping-google-ai-studio-cursor-claude-code-apps-to-google-play",
      "fix-google-play-production-access-rejected-more-testing-required",
      "android-15-target-sdk-35-16kb-page-size-closed-testing-checklist"
    ]
  },

  // ============================================================================
  // ARTICLE 23
  // ============================================================================
  {
    slug: "unity-godot-indie-mobile-games-google-play-closed-testing",
    title: "Unity & Godot Indie Android Games: Passing Google Play's 12-Tester Closed Testing with IL2CPP, 64-Bit & Frame-Jank Profiling",
    subtitle: "A technical release guide for indie Unity and Godot mobile game developers covering ARM64 IL2CPP builds, Android 15 16 KB memory page alignment, Play Asset Delivery (PAD), and physical device thermal and frame-jank QA.",
    metaTitle: "Unity & Godot Android Games Google Play Closed Testing Guide — GOOtester",
    metaDescription: "Ship Unity and Godot Android games through Google Play Closed Testing: configure IL2CPP ARM64, 16 KB page alignment, Play Asset Delivery, and frame-jank QA.",
    category: "frameworks-vibe-coding",
    categoryLabel: "Indie Frameworks, Vibe Coding & CI/CD",
    publishedAt: "2026-11-25",
    updatedAt: "2026-11-25",
    readingTimeMinutes: 10,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Cross-Platform Build & CI/CD Architecture"
    },
    tags: [
      "unity android closed testing",
      "godot android app bundle",
      "il2cpp arm64 16kb page size",
      "play asset delivery unity",
      "mobile game frame jank profiling",
      "indie game 12 testers 14 days"
    ],
    heroImage: {
      src: "/assets/blog/unity-godot-indie-mobile-games-google-play-closed-testing.svg",
      alt: "Unity IL2CPP and Godot Android export pipeline compiling arm64-v8a native libraries, Play Asset Delivery packs, and debug symbols for Google Play Closed Testing",
      caption: "Engineering Unity and Godot Android App Bundles (.aab) for 16 KB page alignment, low thermal jank, and 14-day closed testing."
    },
    diagramImage: {
      src: "/assets/blog/unity-godot-indie-mobile-games-google-play-closed-testing-diagram.svg",
      alt: "Diagram showing Unity and Godot native .so compilation, Play Asset Delivery split packs, physical device GPU/PSS profiling, and 12-tester feedback loop",
      caption: "From engine export settings to physical device frame-time telemetry and Play Console Production approval."
    },
    keyTakeaways: [
      "Indie games exported from Unity or Godot under personal Google Play developer accounts must complete the exact same 12-tester, 14-day closed testing requirement as utility apps.",
      "Unity games must switch from Mono to the IL2CPP scripting backend with ARM64 (arm64-v8a) enabled and use updated LTS patch releases that support Android 15 16 KB ELF page alignment.",
      "When your compiled game exceeds Google Play's 200 MB base module download limit, enable Split Application Binary (Play Asset Delivery) to package textures and audio as install-time asset packs.",
      "Always export and attach native debug symbols (.so.sym / symbols.zip) alongside your game AAB so libil2cpp.so and libgodot_android.so crashes in Android Vitals are deobfuscated.",
      "Combine automated physical device RAM PSS and GPU frame-time profiling with human gameplay testers during the 14-day window to eliminate thermal throttling and ANR spikes."
    ],
    sections: [
      {
        id: "il2cpp-arm64-and-16kb-alignment",
        heading: "1. Configuring Unity IL2CPP & Godot Templates for ARM64 and 16 KB Page Alignment",
        paragraphs: [
          "Unlike web wrappers that run primarily in JavaScript, Unity and Godot games execute heavy native C++ binaries (libunity.so, libil2cpp.so, and libgodot_android.so). Google Play strictly requires 64-bit native architecture support (arm64-v8a) inside every Android App Bundle. In Unity Player Settings, you must switch the Scripting Backend from Mono to IL2CPP and check ARM64 under Target Architectures.",
          "With Android 15 (targetSdk 35), Google also introduced mandatory preparation for 16 KB memory page sizes on modern ARM64 chipsets. Older Unity 2021/2022 builds and legacy Godot 3/4.1 export templates linked native shared libraries with 4 KB ELF segment alignment, causing immediate dlopen crashes on 16 KB-configured Android 15 hardware.",
          "Upgrade to a patched Unity LTS release (Unity 2022.3.50f1+, Unity 6000.0.23f1+) or Godot 4.3+ stable Android export templates compiled with NDK r27+ (-Wl,-z,max-page-size=16384). Audit every third-party native plugin (.aar or prebuilt .so for FMOD, Wwise, or AdMob) inside your project to ensure no 4 KB-aligned binaries remain."
        ],
        table: {
          headers: ["Game Engine Requirement", "Unity Player Settings Configuration", "Godot 4 Android Export Configuration"],
          rows: [
            ["Output Artifact Format", "Build App Bundle (Google Play) = Checked (.aab)", "Export Format = Export AAB (Gradle Build enabled)"],
            ["64-Bit Native Architecture", "Scripting Backend: IL2CPP; Target: ARM64 (+ARMv7)", "Architectures: arm64-v8a checked (x86_64 optional)"],
            ["Target API Level", "Target API Level = API Level 35 (Android 15)", "Target SDK = 35 in Gradle Build settings"],
            ["Native Debug Symbols", "Create symbols.zip = Debugging or Public", "Include Debug Symbols = Checked in Export Preset"]
          ]
        }
      },
      {
        id: "play-asset-delivery-and-texture-compression",
        heading: "2. Handling Games Over 200 MB with Play Asset Delivery (PAD) and ASTC",
        paragraphs: [
          "Google Play enforces a 200 MB compressed download size limit on the base application module generated from an Android App Bundle. High-resolution 2D sprites, 3D meshes, and uncompressed WAV audio tracks in indie games routinely push raw build outputs past this threshold, resulting in an immediate Play Console upload rejection.",
          "In Unity, enable Split Application Binary under Publishing Settings to package streaming assets and scene data into Play Asset Delivery (PAD) install-time or fast-follow asset packs (supporting up to 1 GB per pack). In Godot, enable Gradle Build with asset pack partitioning or compress high-density resource pck files appropriately.",
          "Additionally, configure ASTC (Adaptive Scalable Texture Compression) as your primary Android texture format rather than legacy ETC2 or uncompressed RGBA32. ASTC 6x6 or 8x8 drastically reduces VRAM consumption on physical tester devices while preserving crisp visual fidelity across modern mobile GPUs."
        ],
        codeBlock: {
          language: "bash",
          filename: "verify-game-aab-alignment.sh",
          code: `#!/usr/bin/env bash
set -euo pipefail

AAB_PATH="\${1:-build/Android/game-release.aab}"
TMP_DIR="\$(mktemp -d)"
trap 'rm -rf "\$TMP_DIR"' EXIT

unzip -q "\$AAB_PATH" "base/lib/arm64-v8a/*.so" -d "\$TMP_DIR"

for so_file in "\$TMP_DIR"/base/lib/arm64-v8a/*.so; do
  align=\$(llvm-objdump -p "\$so_file" | awk '/LOAD/ {print \$NF}' | head -n 1)
  echo "\$(basename "\$so_file") -> ELF LOAD alignment: \$align"
done`
        }
      },
      {
        id: "preventing-game-anrs-and-audio-focus-bugs",
        heading: "3. Eliminating Game-Specific ANRs: Synchronous Scene Loads & Audio Lifecycle",
        paragraphs: [
          "Mobile games fail Google Play's Android Vitals thresholds differently than standard CRUD apps. The number-one rejection trigger for indie games during 14-day closed testing is an Application Not Responding (ANR) spike caused by synchronous asset loading or shader warmup blocking the Android main UI thread for more than 5 seconds.",
          "Never call synchronous SceneManager.LoadScene() on large level files or run heavy procedural generation on the main thread without yielding frames. Use SceneManager.LoadSceneAsync() in Unity or ResourceLoader.load_threaded_request() in Godot while rendering an responsive animated loading screen so Android's input watchdog remains satisfied.",
          "Pay equally close attention to Android lifecycle pause and resume events. When a tester locks their screen or switches to a messaging app during your closed test, your game must pause audio playback and release frame-loop wake locks immediately. Continuing to play background music after OnApplicationPause(true) is an instant Google Play review failure."
        ],
        callout: {
          tone: "warning",
          title: "Watch Out for Ad SDK & Billing Main-Thread Deadlocks",
          body: "Many Unity and Godot ANRs originate inside third-party mediation SDKs (AdMob, Unity Ads, AppLovin) initializing synchronously on startup. Defer ad SDK initialization until after your first interactive title screen frame renders."
        }
      },
      {
        id: "uploading-il2cpp-and-ndk-debug-symbols",
        heading: "4. Generating and Uploading Native C++ Debug Symbols for Android Vitals",
        paragraphs: [
          "When an IL2CPP Unity game or Godot native binary crashes on a tester's phone without symbol tables, Google Play Console displays an unreadable memory backtrace inside libil2cpp.so or libunity.so. Furthermore, Play Console flags a yellow warning on every release AAB that lacks native debug symbols.",
          "In Unity's Build Settings (or Build Profiles in Unity 6), set Create symbols.zip to 'Debugging' or 'Public'. Unity will output a companion .symbols.zip archive alongside your .aab file containing the unstripped symbol maps for libunity.so and libil2cpp.so. Upload this ZIP file directly to your release inside Play Console's App Bundle Explorer.",
          "With symbol files attached, Google Play automatically symbolicates every native SIGSEGV or SIGABRT crash back to exact C# class and method names, enabling you to fix device-specific memory corruption rapidly during your 14-day closed test."
        ],
        bullets: [
          "Always archive the exact .symbols.zip file matching every uploaded versionCode.",
          "In Unity 2022.3+ and Unity 6, symbols can also be embedded directly inside the AAB depending on size limits.",
          "Verify in Play Console -> App Bundle Explorer -> Downloads that 'Native debug symbols' shows as Uploaded.",
          "Inspect Android Vitals daily during your 14-day test for native crash clusters on specific GPU vendors (Adreno, Mali, Xclipse)."
        ]
      },
      {
        id: "profiling-ram-pss-and-thermal-jank-on-hardware",
        heading: "5. Profiling RAM PSS, Low-Memory Kills, and Frame Jank on Physical Hardware",
        paragraphs: [
          "A desktop workstation running an Android emulator with 16 GB of allocated host RAM will never trigger Android's Low Memory Killer Daemon (lmkd). However, on a physical 4 GB or 6 GB Android handset, a game whose Total PSS memory footprint climbs above 850 MB due to uncompressed textures or leaked RenderTextures will be terminated silently by the OS.",
          "During a GOOtester campaign, our automated physical device ADB harness installs your signed game AAB on real hardware and records dumpsys meminfo (Total PSS, Native Heap, GL mtrack) alongside dumpsys gfxinfo frame-time percentiles. This hardware telemetry exposes memory leaks and thermal frame drops that emulators completely miss.",
          "Combine this deterministic telemetry with our 12+ human closed testers, who evaluate touch joystick responsiveness, UI scaling across aspect ratios (20:9 vs 16:9), tutorial clarity, and battery heat over real gameplay sessions."
        ],
        numberedSteps: [
          {
            title: "Baseline Cold Boot & Title Screen PSS",
            detail: "Measure Total PSS and Native Heap immediately after title screen load on physical Android hardware via adb shell dumpsys meminfo."
          },
          {
            title: "Capture Gameplay Frame-Time Histograms",
            detail: "Record 90th, 95th, and 99th percentile frame render times via dumpsys gfxinfo framestats to ensure jank remains well below Play Vitals thresholds."
          },
          {
            title: "Verify Lifecycle Pause/Resume Stability",
            detail: "Background and foreground the game repeatedly during active gameplay to confirm Vulkan/OpenGL contexts restore without black textures or ANRs."
          }
        ]
      },
      {
        id: "structuring-14-day-game-testing-updates",
        heading: "6. Running the 14-Day Indie Game Closed Test and Shipping Balance/Bug Updates",
        paragraphs: [
          "Indie game developers often ask whether they should wait until their entire 50-level campaign is content-complete before starting Google Play's 14-day closed test. Starting your closed test as soon as your core gameplay loop, first world, settings menu, and monetization/save systems are stable is a smart release strategy—provided the build is crash-free and polished.",
          "During the 14-day window with GOOtester, use tester feedback to tune early-level difficulty spikes, fix UI aspect-ratio clipping on notched screens, and resolve any device-specific audio or shader issues. Increment your Bundle Version Code in Unity Player Settings or Godot Export settings and upload at least two updated AAB builds.",
          "When applying for Production Access on Day 15, reference your GOOtester Evidence Pack showing 12+ opted-in testers, two or more iterative versionCode releases, verified physical device PSS and frame-pacing metrics, and concrete gameplay adjustments made from tester feedback."
        ],
        subsections: [
          {
            subheading: "What to Highlight in Your Game's Production Access Questionnaire",
            paragraphs: [
              "Google Play reviewers evaluate your Production Access response for specific engineering and gameplay improvements achieved during closed testing."
            ],
            bullets: [
              "Cite specific versionCode increments where you optimized async scene loading or texture memory footprint.",
              "Detail UI touch-target and safe-area adjustments made for ultra-wide 20:9 Android displays.",
              "Confirm 0% ANR rate and crash-free Android Vitals metrics across your 12+ opted-in testers."
            ]
          }
        ]
      }
    ],
    checklist: [
      "Enable IL2CPP and ARM64 (arm64-v8a) in Unity or Godot 4.3+ and verify 16 KB ELF page alignment on all native .so files.",
      "Target Android 15 (API Level 35) and configure ASTC texture compression plus Play Asset Delivery if >200 MB.",
      "Export and upload your native debug symbols (.symbols.zip) to Google Play Console's App Bundle Explorer.",
      "Replace synchronous scene and asset loads with async loading coroutines to keep main-thread block times under 5 seconds.",
      "Verify audio pauses cleanly and GPU contexts restore properly when the Android screen locks or the app is backgrounded.",
      "Ship at least two incremented Bundle Version Code AAB updates during your 14-day GOOtester closed test."
    ],
    faqs: [
      {
        question: "Do Unity and Godot mobile games have to pass the 12-tester, 14-day closed test on Google Play?",
        answer: "Yes. Google Play applies the mandatory 12-tester, 14-day continuous closed testing requirement to all newly created personal developer accounts regardless of whether you are publishing a SaaS utility app or an indie Unity/Godot mobile game."
      },
      {
        question: "How do I fix Google Play's 16 KB page size warning on my Unity Android game?",
        answer: "Upgrade your project to a Unity LTS patch that links native libraries with 16 KB page alignment (such as Unity 2022.3.50f1+ or Unity 6000.0.23f1+) and update any third-party native Android plugins (.aar / .so files like FMOD, Firebase, or AdMob) to versions compiled with Android NDK r27 or newer."
      },
      {
        question: "Why does my Unity or Godot game show a high ANR rate in Google Play Android Vitals?",
        answer: "Game ANRs on Android are most frequently triggered by synchronous SceneManager.LoadScene calls on large levels, synchronous initialization of ad mediation SDKs on the main UI thread, or deadlocks when pausing/resuming the native audio and rendering engine during activity lifecycle transitions."
      },
      {
        question: "Where do I upload the Unity .symbols.zip file in Google Play Console?",
        answer: "In Google Play Console, open App Bundle Explorer, select your uploaded versionCode release, switch to the Downloads tab, and click the upload icon next to 'Native debug symbols' to attach your .symbols.zip archive."
      }
    ],
    relatedSlugs: [
      "android-15-target-sdk-35-16kb-page-size-closed-testing-checklist",
      "profiling-android-ram-pss-and-ui-frame-jank-on-real-devices",
      "human-closed-testers-vs-automated-physical-device-adb-qa"
    ]
  },

  // ============================================================================
  // ARTICLE 24
  // ============================================================================
  {
    slug: "automating-closed-testing-releases-github-actions-ci-bridge",
    title: "Automating Google Play Closed Testing Releases with GitHub Actions & GOOtester's Scoped CI/CD Release Bridge",
    subtitle: "Build a zero-touch Android release pipeline in GitHub Actions that compiles signed .aab bundles, computes SHA-256 artifact digests, triggers GOOtester's scoped CI/CD Release Bridge, and queries live 14-day opt-in status.",
    metaTitle: "Automate Closed Testing with GitHub Actions & CI/CD Bridge — GOOtester",
    metaDescription: "Automate Google Play Closed Testing releases with GitHub Actions and GOOtester's Scoped CI/CD Release Bridge using SHA-256 AAB digests and ci:release tokens.",
    category: "frameworks-vibe-coding",
    categoryLabel: "Indie Frameworks, Vibe Coding & CI/CD",
    publishedAt: "2026-11-25",
    updatedAt: "2026-11-25",
    readingTimeMinutes: 11,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Cross-Platform Build & CI/CD Architecture"
    },
    tags: [
      "github actions android closed testing",
      "gootester ci cd release bridge",
      "automate google play aab upload",
      "sha256 aab artifact digest",
      "scoped ci release api key",
      "android continuous delivery"
    ],
    heroImage: {
      src: "/assets/blog/automating-closed-testing-releases-github-actions-ci-bridge.svg",
      alt: "GitHub Actions CI/CD workflow compiling a signed Android App Bundle, calculating its SHA-256 digest, publishing to Google Play Closed Testing, and syncing with GOOtester API",
      caption: "Zero-touch CI/CD release orchestration connecting GitHub Actions, Google Play Closed Testing tracks, and GOOtester's verification fleet."
    },
    diagramImage: {
      src: "/assets/blog/automating-closed-testing-releases-github-actions-ci-bridge-diagram.svg",
      alt: "Sequence diagram of GitHub Actions runner calling POST /api/v1/ci/release and GET /api/v1/ci/status with a scoped ci:release Bearer token",
      caption: "Cryptographically verified CI/CD webhook handshake using scoped ci:release tokens and SHA-256 artifact digests."
    },
    keyTakeaways: [
      "Automating your closed testing builds in GitHub Actions eliminates manual versionCode collisions and ensures every bug fix during your 14-day window is reproducibly signed and logged.",
      "Always use a narrow, least-privilege GOOtester API key restricted to the ci:release and ci:status scopes (such as gt_live_example_token_12345) rather than embedding full account credentials in CI.",
      "Compute the deterministic SHA-256 digest of your compiled app-release.aab on the CI runner and pass it to POST https://gootester.com/api/v1/ci/release to create a cryptographic audit trail.",
      "Every CI release webhook automatically triggers re-verification across your 12+ opted-in human testers and queues an optional physical device ADB smoke and telemetry run.",
      "Poll GET https://gootester.com/api/v1/ci/status inside scheduled workflows to monitor active tester count, continuous 14-day clock progression, and readiness gate completion."
    ],
    sections: [
      {
        id: "why-automate-14-day-closed-testing-releases",
        heading: "1. Why CI/CD Automation Is a Force Multiplier for 14-Day Closed Testing",
        paragraphs: [
          "Passing Google Play's 12-tester, 14-day closed testing requirement is not a passive waiting game. Google Play reviewers inspect your release track history to verify that you shipped iterative Android App Bundle (.aab) updates addressing tester bug reports, UI defects, and Android Vitals warnings before applying for Production Access.",
          "When developers compile and sign AABs manually on a laptop, release friction quickly slows iteration: forgotten versionCode increments, uncommitted untracked changes, lost symbol files, and out-of-sync notifications to testers. By wiring your repository to GitHub Actions and GOOtester's Scoped CI/CD Release Bridge, every tagged commit automatically compiles, signs, publishes, and notifies your testing cohort.",
          "Even better, automated CI builds generate an immutable provenance trail linking your Git commit SHA, integer versionCode, and the exact SHA-256 cryptographic digest of your .aab artifact—evidence that attaches directly to your GOOtester Production Readiness Report."
        ],
        table: {
          headers: ["Release Stage", "Manual Laptop Workflow", "Automated GitHub Actions + GOOtester CI Bridge"],
          rows: [
            ["versionCode Increment", "Manual edit in build.gradle; prone to duplicate errors", "Derived deterministically from github.run_number + offset"],
            ["Keystore & Signing", "Local JKS file on one developer machine", "Base64-decoded in ephemeral runner memory & wiped post-job"],
            ["Tester Re-Verification", "Manually message testers after Play Console rollout", "POST /api/v1/ci/release auto-notifies cohort & queues ADB check"],
            ["Evidence Provenance", "Ad-hoc screenshots at Day 14", "Cryptographic SHA-256 AAB digest & commit SHA logged per release"]
          ]
        }
      },
      {
        id: "provisioning-scoped-ci-release-api-keys",
        heading: "2. Provisioning Scoped ci:release API Keys with Least-Privilege Security",
        paragraphs: [
          "Security best practices dictate that continuous integration runners should never hold master session cookies or billing-capable account credentials. GOOtester's API architecture enforces strict scope separation so you can issue dedicated CI tokens restricted solely to release registration and campaign status queries.",
          "In your GOOtester developer dashboard, navigate to Settings -> CI/CD Release Bridge and generate a scoped key carrying only the ci:release and ci:status permissions. The platform displays the plaintext token once (formatted like gt_live_example_token_12345) and stores only its irreversible SHA-256 digest in the database.",
          "Store this token inside your GitHub repository under Settings -> Secrets and variables -> Actions as GOOTESTER_CI_TOKEN, alongside your base64-encoded upload keystore (ANDROID_KEYSTORE_BASE64) and signing passwords. You can revoke or rotate a scoped CI key at any time with a single click without disrupting your active 14-day test."
        ],
        callout: {
          tone: "info",
          title: "Zero Plaintext Secrets at Rest",
          body: "GOOtester hashes all scoped CI API tokens with SHA-256 immediately upon creation and validates incoming Authorization: Bearer gt_live_... headers in constant time. Never hardcode tokens inside workflow YAML files; always reference ${{ secrets.GOOTESTER_CI_TOKEN }}."
        }
      },
      {
        id: "github-actions-workflow-yaml",
        heading: "3. Production-Ready GitHub Actions Workflow (.github/workflows/android-closed-test.yml)",
        paragraphs: [
          "The complete GitHub Actions workflow below runs on every push to the release/closed-test branch or on manual workflow_dispatch triggers. It sets up JDK 17, decodes your upload keystore into an ephemeral runner path, compiles the signed release Android App Bundle with an auto-incremented versionCode, and computes the artifact's SHA-256 hash.",
          "After uploading the signed AAB to your Google Play Console Closed Testing track, the final step invokes GOOtester's POST /api/v1/ci/release endpoint. It passes the campaign ID, package name, versionCode, versionName, Git commit SHA, and SHA-256 bundle digest.",
          "Notice that the workflow cleans up the temporary decoded keystore file in an if: always() step so signing material never lingers on self-hosted or ephemeral runners."
        ],
        codeBlock: {
          language: "yaml",
          filename: ".github/workflows/android-closed-test.yml",
          code: `name: Android Closed Testing Release & GOOtester Sync

on:
  push:
    branches: [ "release/closed-test" ]
  workflow_dispatch:
    inputs:
      release_notes:
        description: "Summary of fixes for 12-tester cohort"
        required: true
        default: "Resolved UI inset alignment and hardened offline caching"

jobs:
  build-and-sync-closed-test:
    runs-on: ubuntu-latest
    timeout-minutes: 25
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up JDK 17
        uses: actions/setup-java@v4
        with:
          distribution: "temurin"
          java-version: "17"

      - name: Decode Android Upload Keystore
        env:
          KEYSTORE_B64: \${{ secrets.ANDROID_KEYSTORE_BASE64 }}
        run: |
          echo "\$KEYSTORE_B64" | base64 --decode > "\$RUNNER_TEMP/upload-keystore.jks"

      - name: Build Signed Release AAB
        env:
          VERSION_CODE: \${{ github.run_number }}
          KEYSTORE_PATH: "\${{ runner.temp }}/upload-keystore.jks"
          KEYSTORE_PASS: \${{ secrets.ANDROID_KEYSTORE_PASSWORD }}
          KEY_ALIAS: \${{ secrets.ANDROID_KEY_ALIAS }}
          KEY_PASS: \${{ secrets.ANDROID_KEY_PASSWORD }}
        run: |
          cd android
          ./gradlew bundleRelease \\
            -PversionCode=\$((100 + VERSION_CODE)) \\
            -Pandroid.injected.signing.store.file="\$KEYSTORE_PATH" \\
            -Pandroid.injected.signing.store.password="\$KEYSTORE_PASS" \\
            -Pandroid.injected.signing.key.alias="\$KEY_ALIAS" \\
            -Pandroid.injected.signing.key.password="\$KEY_PASS"

      - name: Notify GOOtester CI/CD Release Bridge
        env:
          GOOTESTER_TOKEN: \${{ secrets.GOOTESTER_CI_TOKEN }}
          CAMPAIGN_ID: \${{ vars.GOOTESTER_CAMPAIGN_ID }}
          PACKAGE_NAME: "com.indielabs.pulsehabit"
        run: |
          AAB_FILE="android/app/build/outputs/bundle/release/app-release.aab"
          AAB_SHA256=\$(sha256sum "\$AAB_FILE" | awk '{print \$1}')
          V_CODE=\$((100 + \${{ github.run_number }}))

          curl -sS --fail-with-body -X POST "https://gootester.com/api/v1/ci/release" \\
            -H "Authorization: Bearer \$GOOTESTER_TOKEN" \\
            -H "Content-Type: application/json" \\
            -d "{
              \\"campaign_id\\": \\"\$CAMPAIGN_ID\\",
              \\"package_name\\": \\"\$PACKAGE_NAME\\",
              \\"version_code\\": \$V_CODE,
              \\"version_name\\": \\"1.0.\${{ github.run_number }}\\",
              \\"aab_sha256\\": \\"\$AAB_SHA256\\",
              \\"git_commit\\": \\"\${{ github.sha }}\\",
              \\"track\\": \\"closed-testing\\",
              \\"trigger_hardware_qa\\": true,
              \\"release_notes\\": \\"Automated CI closed testing release #\$V_CODE\\"
            }"

      - name: Wipe Ephemeral Keystore
        if: always()
        run: rm -f "\$RUNNER_TEMP/upload-keystore.jks"`
        }
      },
      {
        id: "calling-post-api-v1-ci-release",
        heading: "4. Anatomy of POST /api/v1/ci/release & Artifact SHA-256 Verification",
        paragraphs: [
          "When your GitHub Actions runner calls POST https://gootester.com/api/v1/ci/release, GOOtester validates five strict invariants before recording the release: the Bearer token must carry the ci:release scope, the campaign_id must belong to the authenticated developer account, the package_name must match the locked campaign package identifier, the integer version_code must exceed the previous release, and aab_sha256 must be a valid 64-character hex digest.",
          "Upon acceptance, the API appends a cryptographically timestamped entry to your campaign's release ledger and returns an HTTP 201 JSON payload containing your release_id, updated version history count, and queued verification tasks.",
          "If trigger_hardware_qa is set to true, the bridge also notifies our physical Android hardware queue to pull the updated build once live on Google Play and execute an automated cold-boot, RAM PSS, and UI frame-jank verification pass."
        ],
        bullets: [
          "Enforces monotonically increasing version_code integers to mirror Google Play Console's upload rules.",
          "Records the 64-character SHA-256 digest of your app-release.aab and git_commit SHA for your Day-14 Evidence Pack.",
          "Dispatches immediate update prompts to your 12+ opted-in human testers so installs roll forward smoothly.",
          "Supports idempotent retries when the same (campaign_id, version_code, aab_sha256) tuple is re-sent by a retried CI job."
        ]
      },
      {
        id: "polling-get-api-v1-ci-status",
        heading: "5. Querying Campaign Opt-In & 14-Day Clock Status via GET /api/v1/ci/status",
        paragraphs: [
          "In addition to pushing new builds, engineering teams can monitor their 14-day closed testing progression programmatically using GET https://gootester.com/api/v1/ci/status?campaign_id=<id>. Authenticate using the same scoped key (for example, Authorization: Bearer gt_live_example_token_12345) granted the ci:status scope.",
          "The JSON response reports your real-time opted_in_testers_count (verifying >= 12 active testers), continuous_days_elapsed (0 through 14), releases_shipped_count, latest_version_code, hardware_qa_status, and production_readiness_unlocked boolean.",
          "You can run a lightweight daily GitHub Actions cron schedule that queries GET /api/v1/ci/status and posts a summary directly to your team's Slack, Discord, or GitHub Job Summary page, alerting you when your campaign hits Day 6 (time to ship a midpoint maintenance release) and Day 14 (ready to apply for Production Access)."
        ],
        codeBlock: {
          language: "bash",
          filename: "check-closed-test-status.sh",
          code: `#!/usr/bin/env bash
set -euo pipefail

# Example status query using a scoped ci:status token
GOOTESTER_TOKEN="\${GOOTESTER_CI_TOKEN:-gt_live_example_token_12345}"
CAMPAIGN_ID="\${GOOTESTER_CAMPAIGN_ID:-cmp_v12_9f8a7b6c}"

curl -sS --fail-with-body \\
  -H "Authorization: Bearer \${GOOTESTER_TOKEN}" \\
  -H "Accept: application/json" \\
  "https://gootester.com/api/v1/ci/status?campaign_id=\${CAMPAIGN_ID}" | jq .`
        }
      },
      {
        id: "handling-managed-publishing-and-rollout-delays",
        heading: "6. Coordinating Managed Publishing and Play Store Propagation Windows",
        paragraphs: [
          "One important operational detail when automating Google Play Closed Testing releases is Google's propagation delay between uploading an AAB via the Google Play Developer API and the update becoming downloadable on tester devices. Furthermore, if Managed Publishing is turned on in Google Play Console, API uploads sit in the 'Ready to send for review' queue until manually approved.",
          "For seamless CI/CD automation during your 14-day closed test, either disable Managed Publishing while iterating on your Closed Testing track or check Publishing Overview immediately after your GitHub Actions workflow completes so Google processes the update without delay.",
          "GOOtester's release bridge accounts for Play Store CDN propagation automatically—staggering tester update notifications and physical device verification checks so your 12+ testers always pull the newly published versionCode cleanly."
        ],
        numberedSteps: [
          {
            title: "Generate Scoped CI Key in GOOtester",
            detail: "Create a token restricted to ci:release and ci:status scopes and save it as GOOTESTER_CI_TOKEN in GitHub Actions Secrets."
          },
          {
            title: "Trigger Closed Testing Release Workflow",
            detail: "Push to release/closed-test to compile your signed .aab, upload to Google Play, and register the SHA-256 digest via POST /api/v1/ci/release."
          },
          {
            title: "Export Day-14 Production Evidence Pack",
            detail: "Once GET /api/v1/ci/status reports continuous_days_elapsed: 14 and production_readiness_unlocked: true, export your audit report for Google Play."
          }
        ]
      }
    ],
    checklist: [
      "Generate a least-privilege GOOtester API token restricted to ci:release and ci:status scopes (never commit plaintext tokens).",
      "Store ANDROID_KEYSTORE_BASE64, signing passwords, and GOOTESTER_CI_TOKEN inside encrypted GitHub Actions repository secrets.",
      "Derive versionCode deterministically in CI (for example, base offset + github.run_number) so every build increments strictly.",
      "Compute the 64-character SHA-256 digest of app-release.aab on the runner and send it to POST https://gootester.com/api/v1/ci/release.",
      "Wipe the decoded upload-keystore.jks file in an if: always() cleanup step at the end of every GitHub Actions job.",
      "Query GET https://gootester.com/api/v1/ci/status to verify >= 12 opted-in testers, >= 2 shipped releases, and 14 continuous days."
    ],
    faqs: [
      {
        question: "Does GOOtester's CI/CD Release Bridge require my Google Play Service Account JSON key?",
        answer: "No. You never need to upload your Google Cloud Service Account key or upload keystore (.jks) to GOOtester. Your own GitHub Actions runner builds, signs, and publishes the AAB directly to Google Play, and then calls GOOtester's POST /api/v1/ci/release endpoint with only metadata and the artifact's SHA-256 digest."
      },
      {
        question: "What permissions does a scoped GOOtester CI token have?",
        answer: "A scoped CI token (formatted like gt_live_example_token_12345) equipped with ci:release and ci:status permissions can only register new closed testing versionCode releases and read campaign opt-in status. It cannot access billing settings, modify account ownership, or export unrelated workspace data."
      },
      {
        question: "Why should I include the SHA-256 digest of my .aab file in POST /api/v1/ci/release?",
        answer: "Recording the exact SHA-256 cryptographic hash of every compiled Android App Bundle alongside your Git commit SHA and versionCode establishes verifiable build provenance in your Day-14 Production Readiness Report, proving to stakeholders and reviewers that distinct binary updates were shipped."
      },
      {
        question: "Can I use GOOtester's CI Release Bridge with GitLab CI, Bitrise, Codemagic, or EAS Workflows?",
        answer: "Yes. Because POST https://gootester.com/api/v1/ci/release and GET https://gootester.com/api/v1/ci/status are standard JSON REST endpoints authenticated via an Authorization: Bearer header, you can invoke them with a single curl command from any CI/CD provider."
      }
    ],
    relatedSlugs: [
      "how-many-app-updates-to-ship-during-14-day-closed-testing",
      "expo-react-native-eas-build-google-play-closed-testing-guide",
      "flutter-appbundle-google-play-closed-testing-12-testers-guide"
    ]
  }
];

export default CLUSTER_4_FRAMEWORKS_ARTICLES;
