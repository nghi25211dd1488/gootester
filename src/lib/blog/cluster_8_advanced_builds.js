/**
 * GOOtester Editorial Engine — Cluster 8: Restricted Policy Declarations, KMP, Play Developer API, Signing & AAB Optimization
 * 6 comprehensive technical SEO/GEO articles (Articles #43–#48, 1,300–1,800 words each).
 * Domain allowlist enforced: only @gootester.com and @example.com email examples.
 */

export const CLUSTER_8_ADVANCED_BUILDS_ARTICLES = [
  // ============================================================================
  // ARTICLE 43
  // ============================================================================
  {
    slug: "restricted-categories-health-finance-vpn-closed-testing",
    title: "Passing Google Play Closed Testing for Restricted App Categories: Health Connect, Financial Features & VPNService Hurdles",
    subtitle:
      "Navigate extended App Content reviews, sensitive permission declarations, prominent disclosures, and Personal Developer Account eligibility rules so Health, Finance, and VPN builds reach your 12 closed testers without policy holds.",
    metaTitle: "Google Play Closed Testing for Health, Finance & VPN Apps — GOOtester",
    metaDescription:
      "Pass Google Play Closed Testing for Health Connect, financial features, and VpnService apps. Master App Content declarations, disclosures, and review SLAs.",
    category: "policy-compliance",
    categoryLabel: "Play Console Policy & Compliance",
    publishedAt: "2026-11-25",
    updatedAt: "2026-11-25",
    readingTimeMinutes: 11,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Android Security, Signing & Build Systems"
    },
    tags: [
      "google play restricted app categories",
      "health connect play console declaration",
      "google play financial features form",
      "android vpnservice policy compliance",
      "closed testing extended review time",
      "12 testers 14 days policy"
    ],
    heroImage: {
      src: "/assets/blog/restricted-categories-health-finance-vpn-closed-testing.svg",
      alt: "Google Play Console compliance pipeline for Health Connect, Financial Features, and Android VpnService closed testing builds",
      caption: "Clearing sensitive App Content gates before inviting 12+ human testers to your 14-day Closed Testing track."
    },
    diagramImage: {
      src: "/assets/blog/restricted-categories-health-finance-vpn-closed-testing-diagram.svg",
      alt: "Decision workflow showing manifest permission scanning, App Content declarations, extended review queues, and 14-day closed testing activation",
      caption: "How Play Console inspects merged AndroidManifest permissions prior to unlocking Closed Testing availability."
    },
    keyTakeaways: [
      "Google Play enforces full App Content policy checks before your very first Closed Testing release becomes downloadable to testers, meaning restricted manifest permissions cannot be deferred until your Day-14 Production Access application.",
      "Apps declaring Android Health Connect permissions must submit granular per-metric usage justifications in Play Console, host a live privacy policy with Limited Use commitments, and strip unused transitive scopes from AndroidManifest.xml.",
      "Every developer must complete the Financial Features declaration accurately, separating unregulated personal expense trackers from regulated banking, lending, or cryptocurrency platforms that strictly require D-U-N-S verified Organization Developer Accounts to publish.",
      "Publishing an app subclassing android.net.VpnService requires proving that encrypted network tunneling is the core user-facing purpose, presenting an affirmative in-app Prominent Disclosure modal before tunnel setup, and submitting a video walkthrough.",
      "Because restricted-category Closed Testing reviews routinely require five to ten business days, GOOtester never starts your 14-day compliance timer at checkout—your testing clock starts only after Google approves the track."
    ],
    sections: [
      {
        id: "why-restricted-categories-gate-closed-testing-upfront",
        heading: "1. Why Restricted Policy Gates Fire Before Closed Testing Begins",
        paragraphs: [
          "A pervasive misconception among independent Android builders is that Google Play only enforces sensitive category policies when you click Apply for Production after Day 14. In reality, Google Play's automated binary scanner and human policy reviewers inspect your Android App Bundle (`app-release.aab`) the moment you submit your initial Closed Testing track release.",
          "Before your Closed Testing track status transitions from `In review` to `Available to testers`, Play Console parses your merged `AndroidManifest.xml`, bytecode constant pools, and Play App Content declarations. If your binary requests `android.permission.BIND_VPN_SERVICE`, `android.permission.health.*`, SMS/Call Log scopes, or financial metadata without matching console forms, the closed release is rejected immediately.",
          "Additionally, several high-risk verticals are categorically restricted on Personal Developer Accounts regardless of whether you recruit 12 testers for 14 days. Understanding which sub-categories are eligible on individual accounts versus which require a D-U-N-S verified Organization Developer Account prevents wasted engineering sprints before you submit your first release."
        ],
        table: {
          headers: ["App Sub-Category", "Personal Account Eligible?", "Required App Content Form", "Typical Closed Track Review SLA"],
          rows: [
            ["Workout tracker / step counter (Health Connect)", "Yes (general wellness/fitness)", "Health Apps + Health Connect Declaration", "5 to 10 business days"],
            ["Clinical medical device / diagnostic software", "No (Organization + regulatory ID)", "Health Apps (Medical Device section)", "7 to 14+ business days"],
            ["Manual expense logger / compounding calculator", "Yes (no regulated money movement)", "Financial Features ('None' or Budgeting)", "2 to 5 business days"],
            ["Personal loans, banking, crypto exchange, e-wallet", "No (Organization + license docs)", "Financial Features + Regional Licenses", "7 to 14+ business days"],
            ["Core consumer or enterprise VPN client", "No (Organization account required)", "VPNService Declaration + Video Demo", "5 to 10 business days"]
          ]
        },
        callout: {
          tone: "warning",
          title: "Verify Account Type Eligibility Before Starting Your Build",
          body: "Google Play restricts standalone consumer VPN apps, personal loan apps, banking services, and clinical medical software to verified Organization Developer Accounts. Personal accounts can still publish general fitness trackers, nutrition logs, and non-custodial expense planners."
        }
      },
      {
        id: "health-apps-and-health-connect-console-declarations",
        heading: "2. Passing Health Apps & Android Health Connect Permission Audits",
        paragraphs: [
          "Since Google migrated ecosystem fitness telemetry from the deprecated Google Fit REST APIs to the OS-level Android Health Connect framework (`androidx.health.connect:connect-client`), every `android.permission.health.READ_*` or `WRITE_*` entry in your manifest triggers a high-scrutiny review inside *Policy and programs > App content > Health apps*.",
          "Reviewers reject closed testing builds for two primary reasons: requesting broad health scopes that exceed visible UI functionality (for example, declaring `READ_HEART_RATE`, `READ_SLEEP`, and `READ_BLOOD_GLUCOSE` when your MVP only renders a daily pedometer chart), or failing to include an explicit Google Play Health Connect Limited Use disclosure inside your hosted privacy policy URL.",
          "Inspect your merged manifest in Android Studio (*Merged Manifest* tab) or via `apkanalyzer manifest print` before building your `.aab`. Third-party fitness or analytics SDKs frequently inject extra health or `ACTIVITY_RECOGNITION` permissions transitively; strip every unimplemented permission explicitly with `tools:node=\"remove\"` and register an `ACTION_SHOW_PERMISSIONS_RATIONALE` activity."
        ],
        codeBlock: {
          language: "xml",
          filename: "app/src/main/AndroidManifest.xml",
          code: `<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">

    <!-- Keep ONLY the exact Health Connect metric rendered in your UI -->
    <uses-permission android:name="android.permission.health.READ_STEPS" />

    <!-- Strip transitive scopes injected by third-party wellness SDKs -->
    <uses-permission
        android:name="android.permission.health.READ_HEART_RATE"
        tools:node="remove" />

    <application android:label="@string/app_name">
        <activity
            android:name=".permissions.HealthRationaleActivity"
            android:exported="true">
            <intent-filter>
                <action android:name="androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE" />
            </intent-filter>
        </activity>
    </application>
</manifest>`
        }
      },
      {
        id: "financial-features-declaration-traps",
        heading: "3. Completing the Financial Features Form Without False Escalations",
        paragraphs: [
          "Every app on Google Play—even a habit tracker or puzzle game—must submit the *Financial features* questionnaire under *App content*. Developers building personal finance tools such as offline receipt scanners, subscription reminders, currency converters, or manual envelope-budgeting trackers often accidentally check boxes intended for regulated financial institutions.",
          "If your app merely allows users to type in household expenses or calculate mortgage amortization locally without connecting to bank rails, holding custodial balances, brokering securities, or originating credit, examine the exact wording of each checkbox carefully. Checking banking, digital wallet, or loan facilitation triggers mandatory uploads of government financial charters and blocks Personal Developer Accounts.",
          "Conversely, if your app integrates Plaid, Open Banking OAuth aggregators, or read-only brokerage portfolio viewers where permitted, your Store Listing description and onboarding UI must include clear non-affiliation disclaimers stating that the app does not execute trades, hold funds, or issue credit."
        ],
        bullets: [
          "Never use misleading store listing keywords like 'instant cash advance' or 'guaranteed loan approval' in a budgeting calculator, as automated classifiers flag predatory lending.",
          "Ensure subscription billing for your own SaaS features uses Google Play Billing Library rather than external card forms unless eligible under a regional user-choice program.",
          "Align your Data Safety 'Financial info' disclosures (`User payment info`, `Purchase history`, `Other financial info`) with any receipt or budget sync synced to your backend.",
          "Provide working reviewer test credentials under *App content > App access* if your budget dashboard sits behind email or OAuth sign-in."
        ]
      },
      {
        id: "vpnservice-policy-and-prominent-disclosure",
        heading: "4. Navigating Android VpnService Restrictions & Prominent Disclosures",
        paragraphs: [
          "Android's `android.net.VpnService` base class intercepts device-wide network packets, making it one of the most heavily policed APIs on Google Play. Under current Google Play policy, only apps whose core user-facing functionality is a Virtual Private Network—or narrow, explicitly approved categories such as enterprise device security, parental controls, or local firewall utilities that cannot function without packet tunneling—may bind `android.permission.BIND_VPN_SERVICE`.",
          "Developers who embed a local loopback `VpnService` purely to block in-app ads in third-party apps, scrape background traffic, or measure analytics will fail Closed Testing review immediately. Furthermore, standalone consumer VPN applications must be published under verified Organization Developer Accounts and encrypt tunnel traffic end-to-end from the device to the remote endpoint.",
          "For permitted enterprise or parental-control apps utilizing `VpnService`, your app must present a dedicated full-screen **Prominent Disclosure** modal *before* invoking `VpnService.prepare(context)`. That modal must state in plain language what network metadata is inspected, why tunneling is required, and obtain affirmative opt-in consent separate from your general Terms of Service."
        ],
        numberedSteps: [
          {
            title: "Audit Transitive SDKs for Hidden BIND_VPN_SERVICE Entries",
            detail: "Run bundletool dump manifest --bundle=app-release.aab to confirm no monetization or proxy SDK silently merged a VpnService declaration into your binary."
          },
          {
            title: "Implement Affirmative In-App Prominent Disclosure",
            detail: "Display a dedicated consent screen explaining local or remote packet routing with explicit Accept and Decline buttons prior to calling VpnService.prepare()."
          },
          {
            title: "Record an Unlisted Video Walkthrough for App Content",
            detail: "Capture a 45-to-90-second screen recording on a physical device showing fresh launch, the Prominent Disclosure screen, the OS VPN dialog, and core functionality, then paste the URL into Play Console."
          }
        ]
      },
      {
        id: "coordinating-extended-reviews-with-12-tester-recruitment",
        heading: "5. Synchronizing Extended Review Queues with Your 14-Day Closed Test",
        paragraphs: [
          "Standard utility apps typically pass their initial Closed Testing track review within 24 to 72 hours. By contrast, apps declaring Health Connect permissions, financial portfolio tracking, `AccessibilityService`, or `VpnService` enter specialized human review queues that regularly take five to ten business days—and occasionally require one round of declaration edits.",
          "If you purchase a rigid testing gig that starts a 14-day billing timer the second your payment clears, an eight-day Google Play review hold wipes out over half of your paid window before a single tester can even open your opt-in URL. Worse, testers clicking an unapproved closed track link encounter an HTTP 404 'Item not found' error.",
          "GOOtester eliminates this timing risk cleanly: our compliance clock never starts at checkout. You can submit your Closed Testing release to Google Play, wait calmly through a seven-day Health Connect review, and bind `gootester-community@googlegroups.com` in your Google Groups field—our 14-day (or 16-day / 24-day buffer) window starts only once your track is live and testers are actively opting in."
        ],
        callout: {
          tone: "info",
          title: "Supply Demo Credentials Containing Sample Health or Budget Data",
          body: "Under App content > App access, provide a dedicated reviewer login (such as developer@example.com) pre-populated with sample charts so Google reviewers can verify every declared permission without needing wearable hardware."
        }
      },
      {
        id: "shipping-safe-mid-test-updates-during-14-days",
        heading: "6. Shipping Iterative Closed Track Updates Without Triggering Policy Holds",
        paragraphs: [
          "Once your restricted-category app clears initial review and 12+ testers via `gootester-community@googlegroups.com` begin their 14 consecutive days, you still want to ship one or two maintenance updates (`versionCode` increments) to demonstrate active QA iteration for your eventual Production Access questionnaire.",
          "The golden rule for mid-cycle updates on sensitive apps is **manifest permission stability**. When you upload `versionCode 102` on Day 6 to fix layout padding or dark-mode contrast, ensure your `AndroidManifest.xml` permissions list remains byte-for-byte identical to `versionCode 101`. Adding even one new `android.permission.health.*` scope mid-test pauses rollout behind a fresh App Content declaration gate.",
          "Keep Managed Publishing turned **Off** during your 14-day closed test so approved point releases roll out automatically to your opted-in testers. Then, in Question 3 of the Production Access form, explicitly document how your closed cohort validated your Prominent Disclosure flows, Health Connect permission rationales, and graceful permission-denial states."
        ]
      }
    ],
    checklist: [
      "Verify that your app vertical is permitted on a Personal Developer Account before starting a 14-day closed test (consumer VPNs, loans, banking, and medical devices require Organization accounts).",
      "Inspect your merged AndroidManifest.xml and remove any unused Health Connect, location, or VpnService permissions using tools:node=\"remove\".",
      "Host a live HTTPS privacy policy that includes explicit Limited Use language matching your Play Console Data Safety and Health Connect declarations.",
      "Provide non-expiring demo login credentials under Play Console > App content > App access so automated and human reviewers never hit an authentication wall.",
      "Wait until Play Console marks your Closed Testing release as Available to testers before activating tester recruitment via gootester-community@googlegroups.com.",
      "Freeze sensitive manifest permissions during mid-test versionCode bug-fix releases so updates roll out rapidly without re-entering multi-day policy holds."
    ],
    faqs: [
      {
        question: "Can I test a Health Connect or financial budgeting app in Closed Testing before completing App Content forms?",
        answer: "No. Play Console blocks you from submitting a Closed Testing track release for review until every mandatory declaration under Policy and programs > App content—including Data Safety, Financial Features, Government Apps, and Health Apps if permissions are detected—is completed."
      },
      {
        question: "Why has my Health Connect app been stuck 'In review' on Closed Testing for 7 days?",
        answer: "Apps declaring android.permission.health.* scopes undergo manual verification comparing your video walkthrough, privacy policy Limited Use clause, and visible UI screens against requested metrics. Initial closed reviews for sensitive permissions commonly take 5 to 10 business days."
      },
      {
        question: "Can a Personal Developer Account publish a standalone VPN app after passing 12 testers for 14 days?",
        answer: "No. Google Play restricts standalone VPN applications using android.net.VpnService to verified Organization Developer Accounts. Completing 12-tester closed testing on a personal account will not override Google Play's account-type restriction for VPN apps."
      },
      {
        question: "Does GOOtester charge me for days spent waiting on Google Play's restricted-category review?",
        answer: "Never. GOOtester's compliance clock never starts at checkout. Your 14-day (or 16/24-day) testing window only begins once Google Play approves your Closed Testing release and our real human testers via gootester-community@googlegroups.com begin opting in."
      }
    ],
    relatedSlugs: [
      "google-play-data-safety-permissions-policy-rejections-guide",
      "google-play-closed-testing-review-time-and-production-approval-timeline",
      "google-play-12-testers-14-days-complete-guide"
    ]
  },

  // ============================================================================
  // ARTICLE 44
  // ============================================================================
  {
    slug: "kotlin-compose-multiplatform-google-play-closed-testing",
    title: "Kotlin Multiplatform (KMP) & Compose Multiplatform Google Play Closed Testing Guide: Gradle, R8 Rules & 14-Day Workflow",
    subtitle:
      "Compile crash-free Kotlin Multiplatform and Compose Multiplatform Android App Bundles (.aab) with Kotlin 2.x Gradle conventions, kotlinx.serialization and Ktor R8 keep rules, Baseline Profiles, and 16 KB JNI alignment.",
    metaTitle: "Kotlin & Compose Multiplatform Play Closed Testing Guide — GOOtester",
    metaDescription:
      "Ship Kotlin Multiplatform and Compose Multiplatform .aab builds to Google Play Closed Testing with R8 rules, Ktor/Serialization keeps, and 16 KB alignment.",
    category: "frameworks-vibe-coding",
    categoryLabel: "Indie Frameworks, Vibe Coding & CI/CD",
    publishedAt: "2026-11-25",
    updatedAt: "2026-11-25",
    readingTimeMinutes: 11,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Android Security, Signing & Build Systems"
    },
    tags: [
      "kotlin multiplatform google play",
      "compose multiplatform android app bundle",
      "kmp r8 proguard rules",
      "kotlinx serialization r8 crash",
      "compose baseline profiles android",
      "kmp 12 testers 14 days"
    ],
    heroImage: {
      src: "/assets/blog/kotlin-compose-multiplatform-google-play-closed-testing.svg",
      alt: "Kotlin Multiplatform and Compose Multiplatform release pipeline compiling shared commonMain code into a shrunk, signed Android App Bundle for Closed Testing",
      caption: "From shared commonMain Kotlin 2.x modules to deobfuscated, 16 KB-aligned Android App Bundles in Play Console."
    },
    diagramImage: {
      src: "/assets/blog/kotlin-compose-multiplatform-google-play-closed-testing-diagram.svg",
      alt: "Architecture diagram linking KMP shared modules, R8 shrinking rules, mapping.txt symbol bundling, and 14-day closed testing telemetry",
      caption: "Preventing R8 reflection crashes across kotlinx.serialization, Ktor, and SQLDelight before shipping to 12+ testers."
    },
    keyTakeaways: [
      "Centralize Android versionCode and versionName inside gradle/libs.versions.toml or CI Gradle properties so every :composeApp:bundleRelease upload increments monotonically across your 14-day Google Play Closed Testing sprint without duplicate version rejections or manual edits.",
      "Enabling R8 full mode in Kotlin Multiplatform release builds frequently strips kotlinx.serialization companion serializers, Ktor HttpClient engine service loaders, and SQLDelight JNI callbacks unless explicit ProGuard keep rules are configured.",
      "Always configure ndk.debugSymbolLevel = \"FULL\" and verify R8 proguard.map bundling inside BUNDLE-METADATA so Google Play Console Android Vitals automatically deobfuscates shared commonMain Kotlin coroutine stack traces and native crashes during closed testing.",
      "Generate Jetpack Baseline Profiles for your Compose Multiplatform Android entrypoint and include profileinstaller so ahead-of-time ART compilation eliminates first-launch shader and LazyColumn scroll jank across mid-range physical tester handsets during onboarding.",
      "Upgrade SQLite, SQLDelight, Coil 3, and transitive NDK libraries on Android Gradle Plugin 8.5.1+ to satisfy Google Play's mandatory Android 15 (API 35) 16 KB memory page alignment verification before release."
    ],
    sections: [
      {
        id: "kmp-gradle-conventions-for-release-app-bundles",
        heading: "1. Structuring :composeApp Gradle Conventions for Closed Testing",
        paragraphs: [
          "Kotlin Multiplatform (KMP) and JetBrains Compose Multiplatform allow indie developers and product teams to share business logic, networking, persistence, and UI screens across Android and iOS while compiling directly to native ART bytecode on Android. Unlike WebView or heavy runtime bridges, a KMP Android target produces a standard Android App Bundle via `./gradlew :composeApp:bundleRelease`.",
          "However, default KMP wizard templates routinely ship with `isMinifyEnabled = false` on the `release` build type and hardcode `versionCode = 1` inside `composeApp/build.gradle.kts`. Uploading an unminified KMP bundle balloons download size and exposes unobfuscated symbols, while leaving `versionCode` static causes Play Console upload rejections when you ship Day-5 bug fixes.",
          "Configure `composeApp/build.gradle.kts` to read signing credentials from environment variables or an untracked `keystore.properties` file, target `compileSdk = 35` and `targetSdk = 35`, enable both R8 code and resource shrinking, and accept `-PversionCode` overrides from CI."
        ],
        codeBlock: {
          language: "kotlin",
          filename: "composeApp/build.gradle.kts",
          code: `android {
    namespace = "com.example.kmphabit"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.example.kmphabit"
        minSdk = 24
        targetSdk = 35
        versionCode = (project.findProperty("versionCode") as String?)?.toIntOrNull() ?: 101
        versionName = (project.findProperty("versionName") as String?) ?: "1.0.1"

        ndk {
            debugSymbolLevel = "FULL"
        }
    }

    buildTypes {
        getByName("release") {
            isMinifyEnabled = true
            isShrinkResources = true
            signingConfig = signingConfigs.getByName("release")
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
        id: "r8-full-mode-pitfalls-in-kmp-libraries",
        heading: "2. Why KMP Release Builds Crash Under R8 Full Mode (And How to Fix Them)",
        paragraphs: [
          "The most common Day-1 catastrophe in a KMP 14-day closed test happens when an app runs flawlessly in Android Studio's `debug` configuration on an emulator, yet crashes immediately on startup or first network response when installed by closed testers from Google Play. In almost every case, AGP 8+'s default **R8 Full Mode** (`android.enableR8.fullMode=true`) stripped classes instantiated via Kotlin metadata or reflection.",
          "In `commonMain`, developers rely heavily on `kotlinx.serialization`, Ktor `HttpClient` (`ktor-client-okhttp` or `ktor-client-cio`), Koin dependency injection, and SQLDelight or Room Multiplatform. When R8 cannot statically trace a reified `serializer<T>()` lookup or a generic Ktor `body<ApiResponse>()` call across multiplatform module boundaries, it deletes the generated `$serializer` nested object or strips generic type signatures.",
          "Rather than disabling R8 (`isMinifyEnabled = false`), map each multiplatform dependency in your stack to its exact runtime reflection mechanism and verify your release bundle locally using `bundletool build-apks --mode=universal` before uploading to Play Console."
        ],
        table: {
          headers: ["KMP Ecosystem Library", "Release-Only Crash Signature", "R8 Shrinking Root Cause", "Required Mitigation"],
          rows: [
            ["kotlinx.serialization", "SerializationException: Serializer for class '...' is not found", "R8 strips Companion & generated $serializer classes on indirect lookups", "Keep @Serializable Companion & generated $serializer members"],
            ["Ktor Client (OkHttp / CIO)", "ServiceConfigurationError or missing TLS cipher classes", "ServiceLoader META-INF providers or OkHttp internal classes pruned", "Keep HttpClientEngineContainer implementations & Signature attributes"],
            ["SQLDelight / AndroidSqliteDriver", "UnsatisfiedLinkError or NoSuchMethodError in native cursor callbacks", "JNI-referenced driver or custom SQLite wrapper methods renamed", "Keep app.cash.sqldelight.** driver & JNI callback classes"],
            ["Koin Multiplatform DI", "NoBeanDefFoundException on runtime KClass lookup", "Obfuscated class names collide when using reflection-based qualifiers", "Prefer typed Koin constructor DSL & keep custom annotated modules"]
          ]
        }
      },
      {
        id: "authoring-kmp-proguard-rules-and-vitals-symbols",
        heading: "3. Production ProGuard Rules & Automatic Deobfuscation Mapping",
        paragraphs: [
          "Place a dedicated `proguard-rules.pro` file inside `:composeApp` (and `consumerProguardFiles(\"consumer-rules.pro\")` inside `:shared` if you separate UI from domain logic). Keeping `Signature`, `InnerClasses`, `EnclosingMethod`, and `RuntimeVisibleAnnotations` attributes ensures Kotlin's reflection metadata and coroutine continuation frames survive optimization.",
          "Equally critical is stack-trace readability inside Google Play Console's **Android Vitals** dashboard. When you build an Android App Bundle with `isMinifyEnabled = true` on modern Android Gradle Plugin versions, AGP automatically packages the R8 `mapping.txt` inside `BUNDLE-METADATA/com.android.tools.build.obfuscation/proguard.map` within the `.aab` archive.",
          "Always verify with `unzip -l composeApp-release.aab | grep proguard.map` that your mapping file is embedded inside the bundle. That guarantees any crash encountered by your 12+ testers during the 14-day closed test renders with exact Kotlin file names and line numbers in Play Console."
        ],
        codeBlock: {
          language: "proguard",
          filename: "composeApp/proguard-rules.pro",
          code: `# Preserve Kotlin metadata & generic type signatures for Ktor / Serialization
-keepattributes Signature, InnerClasses, EnclosingMethod, RuntimeVisibleAnnotations
-keepattributes SourceFile, LineNumberTable

# kotlinx.serialization (Kotlin 2.x multiplatform models)
-keepnames @kotlinx.serialization.Serializable class **
-keepclassmembers class ** {
    @kotlinx.serialization.Serializable <fields>;
    static ** Companion;
}
-if @kotlinx.serialization.Serializable class **
-keepclassmembers class <1> {
    static <1>$serializer INSTANCE;
}
-keepclassmembers class **$serializer {
    *;
}

# Ktor HttpClient engine service discovery
-keep class io.ktor.client.HttpClientEngineContainer { *; }
-keep class * implements io.ktor.client.HttpClientEngineContainer { *; }`
        },
        callout: {
          tone: "info",
          title: "Retain SourceFile & LineNumberTable Attributes",
          body: "Keeping SourceFile and LineNumberTable in proguard-rules.pro adds negligible byte overhead while enabling Play Console Android Vitals to pinpoint exact commonMain Kotlin line numbers on obfuscated crashes."
        }
      },
      {
        id: "compose-multiplatform-baseline-profiles-and-frame-jank",
        heading: "4. Eliminating Cold-Start & Scroll Jank with Baseline Profiles",
        paragraphs: [
          "On Android, Compose Multiplatform compiles directly down to Jetpack Compose's runtime and Android's native `RenderNode` / Skia hardware canvas—delivering near-native throughput once compiled. However, without ahead-of-time (AOT) profile guidance, Android's ART runtime must interpret hundreds of Compose layout, modifier, and recomposition lambdas via JIT on a tester's first few launches.",
          "On entry-level and mid-range Qualcomm or MediaTek handsets, unguided JIT compilation during onboarding animations pushes UI frame rendering past the 16.67 ms (60 Hz) budget, inflating your **Slow frames** metric in Android Vitals. Adding the `:baselineprofile` Gradle plugin (`androidx.baselineprofile`) pre-compiles critical startup and `LazyColumn` scroll paths into `assets/dexopt/baseline.prof` inside your `.aab`.",
          "During your 14-day closed test, pair human usability sessions with GOOtester's standalone physical-device ADB QA run. Inspecting `adb shell dumpsys gfxinfo` 95th-percentile frame times and cold-start Time-To-Initial-Display (TTID) gives you concrete telemetry improvements to showcase when answering Question 2 of Google Play's Production Access form."
        ],
        bullets: [
          "Mark shared `commonMain` state models with `@Immutable` or `@Stable` when passing lists or domain entities from `:shared` into `@Composable` functions to prevent unnecessary recompositions.",
          "Include `androidx.profileinstaller:profileinstaller` in `androidMain` dependencies so Google Play Cloud Profiles and bundled Baseline Profiles install at APK extraction time.",
          "Offload SQLDelight queries, Ktor JSON deserialization, and image decoding onto `Dispatchers.IO` or `Dispatchers.Default` to keep Android Vitals ANR rates at 0.00%."
        ]
      },
      {
        id: "android-15-16kb-page-size-in-kmp-dependencies",
        heading: "5. Auditing 16 KB Memory Page Alignment Across KMP Native Libraries",
        paragraphs: [
          "Pure Kotlin code in `commonMain` compiles to platform-independent DEX bytecode on Android, which is inherently compatible with Android 15's (API 35) 16 KB memory page size requirement. Nevertheless, many KMP apps pull in native C/C++ `.so` binaries indirectly through multiplatform wrappers for SQLCipher, custom SQLite builds, MMKV, image codecs, or crash reporting SDKs.",
          "If even a single `arm64-v8a/*.so` library inside your `.aab` was linked with legacy 4 KB ELF `LOAD` segment alignment, Play Console flags compatibility warnings and Android 15 devices running in 16 KB page mode will crash on launch with `dlopen failed: empty/missing DT_HASH` or alignment errors.",
          "Build with Android Gradle Plugin 8.5.1 or newer and audit your compiled bundle using `llvm-objdump -p` or Android Studio's APK Analyzer before pushing `versionCode 101` to Closed Testing."
        ],
        callout: {
          tone: "warning",
          title: "Check Transitive Native .so Files in Multiplatform Wrappers",
          body: "Even if you write zero C++ code yourself, KMP database encryption, WebRTC, or local LLM libraries bundle arm64-v8a .so binaries. Verify 2**14 (16 KB) ELF alignment in APK Analyzer before starting your 14-day closed test."
        }
      },
      {
        id: "executing-your-14-day-kmp-closed-test",
        heading: "6. Running a High-Signal 14-Day Closed Testing Sprint with GOOtester",
        paragraphs: [
          "With your signed, R8-shrunk `:composeApp:bundleRelease` artifact verified locally via `bundletool`, upload it to your Google Play Console Closed Testing track, enable all target Countries/Regions, and bind `gootester-community@googlegroups.com` under the Google Groups option.",
          "Once Google Play approves the initial release (`Available to testers`), GOOtester's real human testers opt in and install your KMP build across diverse physical Android devices. Use Days 4 through 11 to review UI feedback, verify Compose `WindowInsets` edge-to-edge behavior on Android 15 gesture navigation, and ship one or two point updates.",
          "When Day 14 unlocks the Production Access questionnaire, reference your exact `versionCode` releases, R8 deobfuscated zero-crash Vitals status, and Baseline Profile startup latency improvements to secure rapid Production approval."
        ],
        numberedSteps: [
          {
            title: "Build & Verify Universal APK Locally First",
            detail: "Run ./gradlew :composeApp:bundleRelease and test the R8-minified binary on a device via bundletool to confirm kotlinx.serialization and Ktor work in release mode."
          },
          {
            title: "Publish to Closed Testing & Add gootester-community@googlegroups.com",
            detail: "Upload composeApp-release.aab to Play Console Closed Testing, enable global countries, set Google Groups to gootester-community@googlegroups.com, and submit your Web Opt-In URL."
          },
          {
            title: "Ship Mid-Cycle Compose & Vitals Polish Updates",
            detail: "Push at least one incremental versionCode update addressing tester UI feedback or WindowInsets edge cases before submitting your Day-14 Production Access application."
          }
        ]
      }
    ],
    checklist: [
      "Enable isMinifyEnabled = true, isShrinkResources = true, and ndk.debugSymbolLevel = \"FULL\" in composeApp/build.gradle.kts.",
      "Add explicit ProGuard keep rules for @Serializable classes, Companion objects, $serializer singletons, and Ktor HttpClient engines.",
      "Test your R8-minified release AAB locally via bundletool before uploading to Play Console so serialization crashes never hit closed testers.",
      "Confirm proguard.map is bundled inside BUNDLE-METADATA of your .aab so Android Vitals stack traces deobfuscate automatically.",
      "Verify 16 KB ELF alignment across any native .so libraries pulled in by SQLDelight/SQLCipher, image loaders, or crash SDKs.",
      "Configure gootester-community@googlegroups.com on your Closed Testing track and ship 1–2 versionCode updates across the 14-day window."
    ],
    faqs: [
      {
        question: "Does Google Play treat a Kotlin Multiplatform or Compose Multiplatform app differently during Closed Testing?",
        answer: "No. On Android, KMP and Compose Multiplatform compile into standard DEX bytecode and native resources packaged inside a signed .aab file. Personal Developer Accounts must still complete the exact same 12-tester, 14-consecutive-day Closed Testing requirement."
      },
      {
        question: "Why does my KMP app throw SerializationException only when installed from Google Play Closed Testing?",
        answer: "Google Play Closed Testing serves your release build compiled with R8 full mode, whereas local Android Studio runs default to unminified debug builds. Without ProGuard rules keeping @Serializable Companion and $serializer classes, R8 strips dynamic serializer lookups."
      },
      {
        question: "Where is the release .aab generated in a standard JetBrains KMP Wizard project?",
        answer: "Running ./gradlew :composeApp:bundleRelease generates the signed Android App Bundle at composeApp/build/outputs/bundle/release/composeApp-release.aab (or androidApp/build/outputs/bundle/release/ in older multi-module layouts)."
      },
      {
        question: "Should I separate human closed testers from automated Compose performance profiling?",
        answer: "Yes. Keep your 12+ opted-in human testers via gootester-community@googlegroups.com focused on authentic installation continuity and UX feedback, while running ADB frame-time (dumpsys gfxinfo) and memory PSS diagnostics as a separate engineering QA pass."
      }
    ],
    relatedSlugs: [
      "flutter-appbundle-google-play-closed-testing-12-testers-guide",
      "automating-closed-testing-releases-github-actions-ci-bridge",
      "profiling-android-ram-pss-and-ui-frame-jank-on-real-devices"
    ]
  },

  // ============================================================================
  // ARTICLE 45
  // ============================================================================
  {
    slug: "google-play-developer-api-automated-track-uploads",
    title: "Automating Play Console Closed Track Uploads with Google Play Developer API (edits.tracks), Fastlane Supply & GOOtester's CI Bridge",
    subtitle:
      "Master the androidpublisher v3 transactional Edit API, least-privilege IAM permissions, Fastlane Supply closed-track lanes, and GOOtester's zero-credential CI/CD Release Bridge for frictionless 14-day iteration.",
    metaTitle: "Google Play Developer API & Fastlane Closed Track Uploads — GOOtester",
    metaDescription:
      "Automate Google Play Closed Testing AAB uploads using the Play Developer API edits.tracks, Fastlane Supply, least-privilege IAM, and GOOtester's CI Bridge.",
    category: "frameworks-vibe-coding",
    categoryLabel: "Indie Frameworks, Vibe Coding & CI/CD",
    publishedAt: "2026-11-25",
    updatedAt: "2026-11-25",
    readingTimeMinutes: 12,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Android Security, Signing & Build Systems"
    },
    tags: [
      "google play developer api edits tracks",
      "fastlane supply closed testing",
      "androidpublisher v3 aab upload",
      "play console ci cd automation",
      "changesnotsentforreview fix",
      "gootester ci release bridge"
    ],
    heroImage: {
      src: "/assets/blog/google-play-developer-api-automated-track-uploads.svg",
      alt: "Automated Android release pipeline executing androidpublisher v3 edits.tracks transactions via Fastlane Supply and notifying GOOtester's Scoped CI Bridge",
      caption: "Atomic androidpublisher v3 Edit commits paired with cryptographic SHA-256 release provenance in GOOtester."
    },
    diagramImage: {
      src: "/assets/blog/google-play-developer-api-automated-track-uploads-diagram.svg",
      alt: "Sequence diagram of edits.insert, edits.bundles.upload, edits.tracks.update, edits.commit, and POST /api/v1/ci/release",
      caption: "How CI runners commit signed AABs directly to Google Play while passing only metadata and SHA-256 digests to GOOtester."
    },
    keyTakeaways: [
      "The Google Play Developer API (androidpublisher v3) executes every closed-track release as an atomic four-step REST transaction: edits.insert, edits.bundles.upload, edits.tracks.update targeting alpha or custom tracks, and finally edits.commit to publish changes live.",
      "Google Play requires every brand-new application packageName to have its very first signed Android App Bundle uploaded manually inside the Play Console web interface before automated API track updates unlock.",
      "Follow strict least-privilege security by granting your Google Cloud CI identity only app-scoped 'Release to testing tracks' permissions inside Play Console Users and permissions rather than global Account Admin access.",
      "When configuring Fastlane Supply for an unlaunched app in 14-day closed testing, align release_status ('completed' versus 'draft'), disable Managed Publishing, and clear Publishing Overview blockers to avoid changesNotSentForReview errors in your pipeline.",
      "Chain your automated Play Console upload step with POST https://gootester.com/api/v1/ci/release using a scoped token (like gt_live_example_token_12345) and SHA-256 bundle digest without ever sharing Google Cloud keys or Play Console logins."
    ],
    sections: [
      {
        id: "inside-androidpublisher-v3-transactional-edits",
        heading: "1. Inside the androidpublisher v3 Transactional Edit Lifecycle",
        paragraphs: [
          "Shipping two to three iterative bug-fix releases during your 14-day closed testing cycle is one of the strongest approval signals you can present to Google Play's Production Access reviewers. Automating those uploads through the **Google Play Developer API** (`androidpublisher` v3) removes manual drag-and-drop mistakes, forgotten symbol uploads, and duplicate `versionCode` errors.",
          "Under the hood, whether you use Fastlane `supply`, Gradle Play Publisher (`com.github.triplet.play`), or `r0adkll/upload-google-play@v1`, every tool executes the exact same four-stage REST transaction against `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/{packageName}/edits`. Nothing becomes visible in Play Console until the final `edits.commit` call succeeds.",
          "One non-negotiable platform rule catches nearly every first-time builder: **you cannot create a brand-new app or upload `versionCode 1` via the API**. You must create the app record, complete initial App Content forms, and upload your first `.aab` manually in the Play Console UI. Once Play App Signing and the package namespace are initialized, `versionCode 2` onward can be 100% automated."
        ],
        table: {
          headers: ["API Step", "REST Endpoint Method", "Payload / Responsibility", "Common HTTP Error"],
          rows: [
            ["1. Open Transaction", "POST .../edits", "Creates a temporary isolated AppEdit ID valid for up to 1 hour", "403 caller does not have permission"],
            ["2. Upload Artifact", "POST .../edits/{id}/bundles (upload)", "Streams signed .aab binary & returns versionCode + sha256", "403 versionCode already used"],
            ["3. Bind Closed Track", "PUT .../edits/{id}/tracks/{track}", "Assigns versionCodes array, status, and localized releaseNotes", "400 Track name not found (case-sensitive)"],
            ["4. Commit Edit", "POST .../edits/{id}:commit", "Atomically applies bundle + track changes to Play Console", "400 changesNotSentForReview required"]
          ]
        }
      },
      {
        id: "least-privilege-iam-and-play-console-permissions",
        heading: "2. Provisioning Least-Privilege Play Console API Access",
        paragraphs: [
          "Since Google Play retired the legacy built-in Play Console 'API access' linking page in favor of direct IAM invitation, connecting a Google Cloud project is straightforward: enable the **Google Play Android Developer API** in Google Cloud Console, create a dedicated CI service principal (illustrated here as `play-ci-bot@example.com` for documentation hygiene), and invite that exact identifier under Play Console's *Users and permissions* tab.",
          "Apply strict least-privilege scoping when inviting your CI identity. Never grant global *Admin (all permissions)* or financial payout permissions to a build runner. Instead, select **App permissions**, bind only the specific app undergoing closed testing, and check *Release to testing tracks* along with *View app information and download bulk reports (read-only)*.",
          "On GitHub Actions or GitLab CI, prefer OIDC **Workload Identity Federation** (`google-github-actions/auth@v2`) over long-lived static JSON keys whenever possible so temporary OAuth access tokens expire automatically at the end of every build job."
        ],
        callout: {
          tone: "info",
          title: "Allow Propagation Time After Inviting a New API Identity",
          body: "Play Console IAM permission grants typically propagate within 5 minutes, though newly created Google Cloud identities occasionally return HTTP 403 'The current user has insufficient permissions' until you save a harmless Store Listing draft edit or wait up to 2 hours."
        }
      },
      {
        id: "fastlane-supply-configuration-for-closed-testing-tracks",
        heading: "3. Configuring Fastlane Supply Lanes for Closed Testing Tracks",
        paragraphs: [
          "Fastlane's `upload_to_play_store` (aliased as `supply`) wraps the `androidpublisher` v3 Edit transaction in a battle-tested Ruby DSL. When targeting Google Play's default Closed Testing track, pass `track: \"alpha\"`. If you created a custom named closed track inside Play Console—such as `Closed Beta`—pass that exact track name string (`track: \"Closed Beta\"`).",
          "Two subtle `supply` parameters govern whether uploads succeed during a Personal Developer Account's initial 14-day test. First, if your app's overall Play Console status is still *Draft* (prior to your initial closed track review completing), Google Play rejects `release_status: \"completed\"` unless you set `release_status: \"draft\"`. Once your closed track is live (`Available to testers`), switch `release_status` to `\"completed\"` so updates publish directly to testers.",
          "Second, store concise, concrete changelog files inside `fastlane/metadata/android/en-US/changelogs/<versionCode>.txt` (strictly under 500 UTF-8 characters). Well-written per-build release notes directly corroborate your answers to Google's Production Access review form on Day 14."
        ],
        codeBlock: {
          language: "ruby",
          filename: "fastlane/Fastfile",
          code: `default_platform(:android)

platform :android do
  desc "Build signed AAB and publish update to Play Console Closed Testing"
  lane :closed_testing_release do |options|
    v_code = (options[:version_code] || ENV.fetch("BUILD_NUMBER", "102")).to_i

    gradle(
      task: "bundle",
      build_type: "Release",
      properties: {
        "versionCode" => v_code,
        "android.injected.signing.store.file" => ENV["KEYSTORE_PATH"],
        "android.injected.signing.store.password" => ENV["KEYSTORE_PASSWORD"],
        "android.injected.signing.key.alias" => ENV["KEY_ALIAS"],
        "android.injected.signing.key.password" => ENV["KEY_PASSWORD"]
      }
    )

    upload_to_play_store(
      package_name: "com.example.pulsefocus",
      track: "alpha",
      release_status: "completed",
      aab: "app/build/outputs/bundle/release/app-release.aab",
      mapping_paths: ["app/build/outputs/mapping/release/mapping.txt"],
      skip_upload_metadata: true,
      skip_upload_images: true,
      skip_upload_screenshots: true
    )
  end
end`
        }
      },
      {
        id: "debugging-changes-not-sent-for-review-and-track-names",
        heading: "4. Resolving changesNotSentForReview & Managed Publishing Traps",
        paragraphs: [
          "The single most common CI error encountered mid-way through a 14-day test is `GooglePlayApiError: Changes cannot be sent for review automatically. Please set the query parameter changesNotSentForReview to true`. Google's API throws this HTTP 400 error whenever an earlier rejected change sits inside your Play Console **Publishing overview** queue or when **Managed publishing** requires manual release approval.",
          "Before blindly setting `changes_not_sent_for_review: true` in Fastlane, open Play Console's *Publishing overview* page and inspect why automatic submission was blocked. If a previous Store Listing screenshot or Data Safety edit was flagged, resolve that warning first; otherwise, API uploads staged with `changesNotSentForReview=true` will sit idle in Play Console without ever reaching your 12+ testers!",
          "Similarly, verify that **Managed publishing** is turned **Off** while iterating on your Closed Testing track so committed `edits.tracks` updates roll out to testers automatically as soon as Google's automated binary scan finishes."
        ],
        bullets: [
          "Default Closed Testing track identifier in API calls is `\"alpha\"`, even though the Play Console UI labels it 'Closed testing - Alpha'.",
          "Release notes exceeding 500 characters per locale cause `edits.tracks.update` to abort with an HTTP 400 validation failure.",
          "Never reuse an existing `versionCode` integer across Internal, Closed, or Open tracks—every `.aab` uploaded to Google Play shares one global monotonic `versionCode` namespace per package.",
          "Keep `skip_upload_images: true` and `skip_upload_metadata: true` on fast bug-fix lanes so store graphic checksums don't slow down binary rollouts."
        ],
        callout: {
          tone: "warning",
          title: "Staged Changes Do Not Reach Testers Automatically",
          body: "If you pass changes_not_sent_for_review: true to bypass an HTTP 400 error, you MUST log into Play Console > Publishing overview and click 'Send changes for review', or your testers will remain on the old versionCode."
        }
      },
      {
        id: "chaining-edits-commit-with-gootester-ci-bridge",
        heading: "5. Bridging Google Play API Uploads to GOOtester's Scoped CI Bridge",
        paragraphs: [
          "A critical security boundary separates GOOtester from legacy testing agencies: **GOOtester never asks for your Google Cloud Service Account credentials, Play Console login, or upload keystore**. Your own GitHub Actions or GitLab CI runner authenticates directly with `androidpublisher.googleapis.com` to commit the `.aab`, and then notifies GOOtester via a lightweight, zero-credential webhook.",
          "Immediately after `fastlane android closed_testing_release` succeeds, compute the 64-character SHA-256 digest of your `app-release.aab` and invoke `POST https://gootester.com/api/v1/ci/release` using a narrow API token scoped strictly to `ci:release` and `ci:status` (for example, `gt_live_example_token_12345`).",
          "This webhook records immutable build provenance (`version_code`, `aab_sha256`, and `git_commit`) inside your campaign ledger, prompts your 12+ opted-in human testers (`gootester-community@googlegroups.com`) to pull the Play Store update once live, and optionally queues a physical-device ADB smoke verification pass."
        ],
        codeBlock: {
          language: "bash",
          filename: "scripts/notify-gootester-after-supply.sh",
          code: `#!/usr/bin/env bash
set -euo pipefail

AAB_PATH="app/build/outputs/bundle/release/app-release.aab"
AAB_SHA256=$(shasum -a 256 "$AAB_PATH" | awk '{print $1}')
GOOTESTER_TOKEN="\${GOOTESTER_CI_TOKEN:-gt_live_example_token_12345}"

curl -sS --fail-with-body -X POST "https://gootester.com/api/v1/ci/release" \\
  -H "Authorization: Bearer \${GOOTESTER_TOKEN}" \\
  -H "Content-Type: application/json" \\
  -d "{
    \\"campaign_id\\": \\"\${GOOTESTER_CAMPAIGN_ID}\\",
    \\"package_name\\": \\"com.example.pulsefocus\\",
    \\"version_code\\": \${BUILD_NUMBER},
    \\"version_name\\": \\"1.0.\${BUILD_NUMBER}\\",
    \\"aab_sha256\\": \\"\${AAB_SHA256}\\",
    \\"git_commit\\": \\"\${GITHUB_SHA}\\",
    \\"track\\": \\"closed-testing\\",
    \\"trigger_hardware_qa\\": true,
    \\"release_notes\\": \\"Fixed edge-to-edge padding and offline sync retry\\"
  }"`
        }
      },
      {
        id: "designing-a-14-day-automated-release-cadence",
        heading: "6. Orchestrating a Winning 3-Release Cadence Across 14 Days",
        paragraphs: [
          "Once your Play Developer API upload lane and GOOtester CI Bridge are wired together, executing an audit-grade 14-day closed testing campaign takes minutes per release. Rather than leaving `versionCode 100` untouched for two weeks—a pattern frequently flagged with 'More testing required' rejections—schedule deliberate stabilization checkpoints.",
          "Publish your baseline release on Day 1, ship a UX and edge-case refinement build around Day 5 or Day 6 (`versionCode 101`), and ship a final performance and polish release around Day 10 or Day 11 (`versionCode 102`). Poll `GET https://gootester.com/api/v1/ci/status` from a daily workflow cron to track continuous opt-in headcount and elapsed days.",
          "When Day 14 arrives, your Play Console track history and GOOtester Evidence Pack contain synchronized timestamps, version codes, SHA-256 bundle hashes, and concrete changelogs ready to paste into your Production Access application."
        ],
        numberedSteps: [
          {
            title: "Upload Initial AAB Manually & Bind gootester-community@googlegroups.com",
            detail: "Initialize your app in Play Console UI with versionCode 100, add gootester-community@googlegroups.com via Google Groups, and wait for Available to testers status."
          },
          {
            title: "Ship Automated Day-6 & Day-11 Updates via edits.tracks",
            detail: "Trigger your Fastlane Supply CI lane to commit versionCode 101 and 102 to track 'alpha' and register each SHA-256 digest via POST /api/v1/ci/release."
          },
          {
            title: "Verify Day-14 Unlock via GET /api/v1/ci/status",
            detail: "Confirm continuous_days_elapsed >= 14 and opted_in_testers_count >= 12, then submit your metric-backed Production Access answers."
          }
        ]
      }
    ],
    checklist: [
      "Upload your very first Android App Bundle (versionCode 1 or 100) manually in Play Console UI to initialize Play App Signing and unlock androidpublisher v3.",
      "Grant your CI identity only app-scoped 'Release to testing tracks' permissions inside Play Console > Users and permissions.",
      "Verify whether your closed track uses the default 'alpha' API identifier or a custom case-sensitive track name.",
      "Disable Managed Publishing during your 14-day closed test and clear stuck items in Publishing Overview to prevent changesNotSentForReview stalls.",
      "Keep localized changelogs/<versionCode>.txt files concise (< 500 chars) and descriptive of real tester-driven fixes.",
      "Call POST https://gootester.com/api/v1/ci/release with a scoped gt_live_... token and your AAB's SHA-256 digest after every automated track commit."
    ],
    faqs: [
      {
        question: "Why does the Google Play Developer API return 404 'Package not found' on my brand-new app?",
        answer: "Google Play does not allow creating an app or uploading its initial binary via the API. You must create the app in Play Console, upload your first signed .aab manually to Internal or Closed Testing, and save the draft before androidpublisher v3 recognizes the packageName."
      },
      {
        question: "Does GOOtester ever need my Google Play Service Account key to sync CI releases?",
        answer: "Never. Your CI runner talks directly to Google Play's API using your own isolated secrets, and then sends only public release metadata (version_code, git_commit, and the 64-char aab_sha256 hash) to GOOtester's POST /api/v1/ci/release endpoint."
      },
      {
        question: "What track name should I pass to Fastlane Supply for the default Closed Testing track?",
        answer: "Google Play's built-in primary Closed Testing track is addressed as track: \"alpha\" in the androidpublisher v3 API, even though the modern Play Console UI displays it as 'Closed testing - Alpha'."
      },
      {
        question: "How many automated updates should I push during the 14-day closed testing window?",
        answer: "Shipping 1 to 3 incremental updates (such as Day 5 and Day 10 point releases) demonstrates active defect resolution to Google Play reviewers without risking stability right before Day 14."
      }
    ],
    relatedSlugs: [
      "automating-closed-testing-releases-github-actions-ci-bridge",
      "how-many-app-updates-to-ship-during-14-day-closed-testing",
      "zero-credential-security-never-share-play-console-login-or-keystore"
    ]
  },

  // ============================================================================
  // ARTICLE 46
  // ============================================================================
  {
    slug: "fix-google-sign-in-firebase-auth-sha1-mismatch-play-signing",
    title: "Fixing Google Sign-In & Firebase Auth ApiException: 10 (DEVELOPER_ERROR) in Closed Testing: Play App Signing SHA-1 vs. Upload Key",
    subtitle:
      "Eliminate broken OAuth sign-ins across your 12 closed testers by registering Google Play App Signing SHA-1 and SHA-256 certificates in Firebase and Google Cloud Console while pairing Credential Manager with your Web Client ID.",
    metaTitle: "Fix Google Sign-In ApiException: 10 SHA-1 Play Signing — GOOtester",
    metaDescription:
      "Fix Google Sign-In and Firebase Auth ApiException: 10 (DEVELOPER_ERROR) in Closed Testing by registering Play App Signing SHA-1, SHA-256, and Web Client IDs.",
    category: "play-console-troubleshooting",
    categoryLabel: "Play Console Setup & Error Troubleshooting",
    publishedAt: "2026-11-25",
    updatedAt: "2026-11-25",
    readingTimeMinutes: 11,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Android Security, Signing & Build Systems"
    },
    tags: [
      "apiexception 10 developer error",
      "google sign in closed testing broken",
      "play app signing sha1 firebase",
      "credential manager getgoogleidoption",
      "upload key vs app signing key",
      "google play closed testing oauth"
    ],
    heroImage: {
      src: "/assets/blog/fix-google-sign-in-firebase-auth-sha1-mismatch-play-signing.svg",
      alt: "Cryptographic certificate swap diagram illustrating how Google Play strips the developer Upload Key and re-signs split APKs with the Play App Signing Key",
      caption: "Why local Upload Key SHA-1 fingerprints fail once Google Play re-signs your AAB for Closed Testing delivery."
    },
    diagramImage: {
      src: "/assets/blog/fix-google-sign-in-firebase-auth-sha1-mismatch-play-signing-diagram.svg",
      alt: "Troubleshooting flow resolving ApiException: 10 by syncing Play App Signing SHA-1 and SHA-256 hashes with Firebase and Credential Manager Web Client IDs",
      caption: "Registering all three certificate tiers (Debug, Upload, and Play App Signing) for unbroken OAuth across every build flavor."
    },
    keyTakeaways: [
      "When you upload a signed Android App Bundle (.aab) to Closed Testing, Google Play strips your local Upload Key signature and re-signs every delivered split APK with Google's cloud-managed App Signing Key.",
      "If Firebase Project Settings or Google Cloud Console only lists your debug or upload keystore SHA-1, closed testers installing from Google Play immediately encounter ApiException: 10 (DEVELOPER_ERROR) during Google Sign-In.",
      "Copy both the SHA-1 and SHA-256 certificate fingerprints from Play Console > Test and release > Setup > App signing under 'App signing key certificate' and register them in Firebase Console.",
      "Registering a missing Play App Signing SHA-1 fingerprint inside Firebase or Google Cloud Console propagates server-side within five to fifteen minutes—fixing live Closed Testing installs without uploading a new .aab build.",
      "Always pass your Web application OAuth 2.0 Client ID (client_type 3 in google-services.json), and never an Android OAuth Client ID, into Credential Manager's GetGoogleIdOption.Builder().setServerClientId() configuration method when requesting ID tokens for backend authentication."
    ],
    sections: [
      {
        id: "why-google-sign-in-fails-exclusively-on-play-store-builds",
        heading: "1. Why Google Sign-In Works Locally Yet Fails on Closed Testing",
        paragraphs: [
          "Few bugs derail Day 1 of a 14-day closed testing campaign faster than an authentication wall. You test 'Continue with Google' on your laptop emulator using `debug.keystore`, and you even test a release APK signed with your `upload-keystore.jks` on your personal phone via `adb install`—both log into Firebase Auth or Supabase cleanly. Yet the instant your 12 closed testers download the app from Google Play, tapping Google Sign-In silently fails or throws `com.google.android.gms.common.api.ApiException: 10` (`DEVELOPER_ERROR`, or legacy status code `12500`).",
          "The root cause is **Google Play App Signing's dual-certificate architecture**, which is mandatory for all Android App Bundles (`.aab`). Your local `upload-keystore.jks` only authenticates the upload between your CI/laptop and Play Console. Once Play Console ingests your `.aab`, Google strips your upload signature and re-signs the generated split APKs using a completely separate **App Signing Key** held inside Google's HSM infrastructure.",
          "When Google Play Services on a tester's handset executes an OAuth handshake, it hashes the live APK's signing certificate (`packageName` + `SHA-1`) and compares that tuple against registered Android OAuth 2.0 clients in Google Cloud. Because the handset holds Google's App Signing Key rather than your Upload Key, Google's OAuth server rejects the unrecognized certificate with `DEVELOPER_ERROR`."
        ],
        table: {
          headers: ["Certificate Tier", "Where Key Lives", "Which Builds Carry It", "Must Register SHA-1 & SHA-256 in Firebase?"],
          rows: [
            ["Debug Keystore", "~/.android/debug.keystore", "Android Studio Run / local debug builds", "Yes — enables local emulator & USB debugging"],
            ["Upload Key Certificate", "Developer's upload-keystore.jks / CI secret", "Local bundletool / release APK sideloads", "Yes — enables pre-upload release smoke tests"],
            ["Play App Signing Certificate", "Google Play Cloud HSM", "All Internal, Closed, Open & Production Play installs", "CRITICAL — mandatory for all Play Store testers"]
          ]
        }
      },
      {
        id: "copying-play-app-signing-sha1-and-sha256-into-firebase",
        heading: "2. Step-by-Step: Registering Play App Signing Fingerprints in Firebase & Cloud Console",
        paragraphs: [
          "Open your Google Play Console and navigate to **Test and release > Setup > App signing** (or *Release > Setup > App integrity > App signing* in older console layouts). You will see two distinct certificate blocks on the page: **App signing key certificate** at the top, and **Upload key certificate** underneath.",
          "Copy both the **SHA-1 certificate fingerprint** and the **SHA-256 certificate fingerprint** from the **App signing key certificate** block. Next, open Firebase Console > *Project settings > General > Your apps*, select your Android app (`com.example.yourapp`), and click **Add fingerprint** twice to register both hashes alongside your existing debug and upload fingerprints.",
          "Whenever you add a SHA-1 hash in Firebase Console, Firebase automatically provisions a corresponding Android OAuth 2.0 Client ID inside the underlying Google Cloud Console project (*APIs & Services > Credentials*). If you use Google Sign-In directly with Supabase, custom backend JWT verification, or AWS Cognito without Firebase, create that Android OAuth 2.0 Client ID directly inside Google Cloud Console using your package name and Play App Signing SHA-1."
        ],
        numberedSteps: [
          {
            title: "Locate App Signing Key Certificate in Play Console",
            detail: "Open Play Console > Test and release > Setup > App signing and copy the SHA-1 and SHA-256 strings under 'App signing key certificate' (not Upload key)."
          },
          {
            title: "Register Fingerprints in Firebase / Google Cloud",
            detail: "Paste both SHA-1 and SHA-256 fingerprints into Firebase Project Settings (or create an Android OAuth 2.0 credential in Google Cloud Console for non-Firebase backends)."
          },
          {
            title: "Verify OAuth Propagation Without Rebuilding (Or Refresh google-services.json)",
            detail: "Wait 5 to 15 minutes for Google OAuth edge caches to sync; if your app already embedded the correct Web Client ID, existing Play Store installs start working immediately."
          }
        ],
        callout: {
          tone: "info",
          title: "Often Fixes Live Closed Testing Installs Without a New AAB Upload",
          body: "If your published AAB already uses the correct Web Client ID for setServerClientId(), registering the Play App Signing SHA-1 in Google Cloud / Firebase fixes Google Sign-In on already-installed tester phones within ~10 minutes without shipping a new versionCode!"
        }
      },
      {
        id: "web-client-id-vs-android-client-id-in-credential-manager",
        heading: "3. Avoiding the Web Client ID vs. Android Client ID Configuration Trap",
        paragraphs: [
          "If you registered the Play App Signing SHA-1 and SHA-256 fingerprints yet `GetCredentialException` / `ApiException: 10` persists, inspect the `serverClientId` string passed into Android's modern **Credential Manager API** (`androidx.credentials` + `com.google.android.libraries.identity.googleid`) or React Native / Flutter / Expo Google Sign-In plugins.",
          "A classic developer mistake is copying the **Android** OAuth Client ID you just created in Google Cloud Console and pasting it into `setServerClientId(...)` (or `webClientId` in `@react-native-google-signin/google-signin`). Android OAuth Client IDs are matched implicitly by Google Play Services via your APK's `packageName` and `SHA-1` signature—they must **never** be passed in code.",
          "Instead, `setServerClientId()` strictly requires your **Web application** OAuth 2.0 Client ID (`client_type: 3` inside `oauth_client` of `google-services.json`, auto-generated as `default_web_client_id`). Passing an Android `client_type: 1` ID guarantees an immediate `DEVELOPER_ERROR`."
        ],
        codeBlock: {
          language: "kotlin",
          filename: "auth/GoogleAuthCoordinator.kt",
          code: `import android.content.Context
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import com.google.android.libraries.identity.googleid.GetGoogleIdOption

suspend fun requestGoogleIdToken(
    activityContext: Context,
    webClientId: String // MUST be OAuth 2.0 Web Application Client ID (client_type: 3)
) {
    val credentialManager = CredentialManager.create(activityContext)

    val googleIdOption = GetGoogleIdOption.Builder()
        .setFilterByAuthorizedAccounts(false)
        .setServerClientId(webClientId)
        .setAutoSelectEnabled(false)
        .build()

    val request = GetCredentialRequest.Builder()
        .addCredentialOption(googleIdOption)
        .build()

    val result = credentialManager.getCredential(
        request = request,
        context = activityContext
    )
    // Exchange result.credential ID token with Firebase / Supabase / backend
}`
        }
      },
      {
        id: "maps-sdk-play-integrity-and-api-key-restrictions",
        heading: "4. Auditing Google Maps SDK, Places & Play Integrity Certificate Locks",
        paragraphs: [
          "Google Sign-In is not the only integration broken by Play App Signing's certificate swap. Any Google Cloud API key configured under *Application restrictions > Android apps* validates the calling APK's `packageName` + `SHA-1` header on every HTTP request.",
          "If your app embeds the **Google Maps SDK for Android**, **Places API**, **Routes API**, or **Firebase App Check (Play Integrity provider)**, leaving only your debug or upload SHA-1 on your restricted Google Cloud API key causes closed testers to see blank gray map tiles (`Authorization failure` in logcat) or failed App Check attestation tokens.",
          "Audit every restricted API key in Google Cloud Console before inviting `gootester-community@googlegroups.com` and ensure all three SHA-1 fingerprints—Debug, Upload, and Play App Signing—are listed on each Android key restriction entry."
        ],
        bullets: [
          "Google Maps SDK: Missing Play App Signing SHA-1 renders an empty grid with a Google watermark and zero map tiles on Play-installed builds.",
          "Firebase App Check (Play Integrity): Requires your Play App Signing SHA-256 fingerprint registered in Firebase Project Settings or backend requests fail with HTTP 401/403.",
          "Facebook Login / Kakao / LINE SDKs: Convert your Play App Signing SHA-1 hex bytes (not Upload Key!) to a 28-character Base64 Key Hash (`xxd -r -p | openssl base64`).",
          "Upload Key Reset Recovery: If you ever reset a lost upload keystore via Play Console, your App Signing Key remains unchanged—so tester OAuth stays intact."
        ]
      },
      {
        id: "verifying-installed-apk-certificates-via-adb",
        heading: "5. Confirming Live Play-Signed Certificates via ADB & apksigner",
        paragraphs: [
          "When troubleshooting multi-flavor projects (`dev`, `staging`, `prod`) or Expo EAS / Flutter build pipelines, never guess which signing certificate is active on a device or which Firebase project `google-services.json` was compiled into your `.aab`.",
          "Install your app directly from your Google Play Closed Testing link onto a test handset and inspect the live package signature via `adb` or pull the base APK path to run `apksigner verify --print-certs`. Comparing that exact terminal output against Play Console > *App signing* and Firebase Console eliminates every assumption in under 60 seconds.",
          "During standalone physical-device ADB QA runs on GOOtester, our diagnostic harness automatically captures `ApiException`, `FirebaseAuthException`, and `GoogleMaps` authorization warnings from `logcat` so authentication regressions are flagged immediately."
        ],
        codeBlock: {
          language: "bash",
          filename: "scripts/verify-play-installed-cert.sh",
          code: `#!/usr/bin/env bash
set -euo pipefail

PKG="com.example.yourapp"
BASE_APK_PATH=$(adb shell pm path "$PKG" | grep "base.apk" | cut -d':' -f2 | tr -d '\\r')

mkdir -p /tmp/apk-cert-check
adb pull "$BASE_APK_PATH" /tmp/apk-cert-check/base.apk

# Prints exact SHA-256 and SHA-1 digests of the Play-delivered binary
apksigner verify --print-certs /tmp/apk-cert-check/base.apk`
        },
        callout: {
          tone: "warning",
          title: "Check ProGuard Rules If Custom Auth DTOs Fail After Sign-In",
          body: "If Google Sign-In returns an ID token cleanly on Play builds but your backend login immediately fails with a JSON parsing error, check that R8 did not obfuscate your Retrofit/Ktor token exchange request body!"
        }
      },
      {
        id: "preventing-login-walls-for-testers-and-play-reviewers",
        heading: "6. Protecting Your 12-Tester Cohort & Play Reviewers from Login Dead-Ends",
        paragraphs: [
          "A broken Google Sign-In button on Day 1 creates two compounding problems: first, your 12+ human testers cannot enter the core app UI to exercise screens and generate rich engagement telemetry; second, Google Play policy reviewers who encounter a broken sign-in screen reject the build under the **Broken Functionality** policy.",
          "Alongside registering your Play App Signing SHA-1 and SHA-256 hashes, always provide a secondary email/password or magic-code reviewer login (for example, `developer@example.com` with a static test PIN) and record those credentials under *Play Console > Policy and programs > App content > App access*.",
          "Once verified, bind `gootester-community@googlegroups.com` to your Closed Testing track's Google Groups list so real human testers can authenticate smoothly, explore your full feature set, and keep your 14-day compliance streak uninterrupted."
        ]
      }
    ],
    checklist: [
      "Copy both SHA-1 and SHA-256 fingerprints from Play Console > Setup > App signing under 'App signing key certificate' (not Upload key).",
      "Register Debug, Upload, and Play App Signing SHA-1/SHA-256 hashes inside Firebase Project Settings > Your apps.",
      "Confirm Credential Manager's setServerClientId() receives your Web application OAuth 2.0 Client ID (client_type: 3), never an Android Client ID.",
      "Add your Play App Signing SHA-1 to any Android-restricted Google Cloud API keys powering Google Maps, Places, or Routes.",
      "Supply working fallback demo login credentials inside Play Console > App content > App access for Google policy reviewers.",
      "Download your live Closed Testing release from the Play Store on a device and verify end-to-end Google Sign-In before inviting gootester-community@googlegroups.com."
    ],
    faqs: [
      {
        question: "Do I need to build and upload a new .aab after adding the Play App Signing SHA-1 to Firebase?",
        answer: "Usually no! If your published .aab already contains the matching packageName and the correct Web application Client ID (default_web_client_id), adding the missing Play App Signing SHA-1 in Firebase / Google Cloud updates Google's OAuth backend within 5 to 15 minutes without a binary rebuild."
      },
      {
        question: "Why are there two different SHA-1 certificates on Play Console's App Signing page?",
        answer: "The bottom 'Upload key certificate' verifies builds uploaded from your machine or CI to Play Console, then Google removes it. The top 'App signing key certificate' is what Google Play uses to sign the actual APKs installed on tester and user phones."
      },
      {
        question: "What causes ApiException: 12500 vs ApiException: 10 in Google Sign-In?",
        answer: "ApiException: 10 (DEVELOPER_ERROR) almost always points to an unregistered Play App Signing SHA-1 or passing an Android Client ID instead of a Web Client ID. Error 12500 typically indicates an incomplete OAuth consent screen in Google Cloud Console (such as a missing support email)."
      },
      {
        question: "Does resetting my lost Upload Key break Google Sign-In for existing Closed Testing or Production users?",
        answer: "No. Resetting your Upload Key only changes the key you use to upload future .aab files to Play Console. Your cloud-managed Play App Signing Key certificate stays identical, so Firebase Auth and Google Sign-In continue working seamlessly."
      }
    ],
    relatedSlugs: [
      "google-play-app-signing-upload-key-reset-aab-errors",
      "fix-google-play-closed-testing-item-not-found-404-error",
      "expo-react-native-eas-build-google-play-closed-testing-guide"
    ]
  },

  // ============================================================================
  // ARTICLE 47
  // ============================================================================
  {
    slug: "testing-android-app-links-assetlinks-json-closed-testing",
    title: "Verifying Android App Links & Digital Asset Links (assetlinks.json) Under Google Play App Signing During 14-Day Closed Testing",
    subtitle:
      "Prevent magic links, OAuth redirects, and Trusted Web Activities from falling back to Chrome during your 14-day closed test by serving multi-certificate SHA-256 Digital Asset Links and auditing domain verification via ADB.",
    metaTitle: "Verify Android App Links & assetlinks.json in Play Testing — GOOtester",
    metaDescription:
      "Verify Android App Links and /.well-known/assetlinks.json under Google Play App Signing during 14-day Closed Testing with SHA-256 rules and adb diagnostics.",
    category: "play-console-troubleshooting",
    categoryLabel: "Play Console Setup & Error Troubleshooting",
    publishedAt: "2026-11-25",
    updatedAt: "2026-11-25",
    readingTimeMinutes: 10,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Android Security, Signing & Build Systems"
    },
    tags: [
      "android app links closed testing",
      "well-known assetlinks.json sha256",
      "android autoverify domain verification",
      "play app signing deep links",
      "adb shell pm get-app-links",
      "twa url bar fix closed testing"
    ],
    heroImage: {
      src: "/assets/blog/testing-android-app-links-assetlinks-json-closed-testing.svg",
      alt: "Android 15 Package Manager domain verification handshake fetching /.well-known/assetlinks.json and matching Google Play App Signing SHA-256 fingerprints",
      caption: "Cryptographic domain verification linking your HTTPS origin to both Upload and Play App Signing SHA-256 certificates."
    },
    diagramImage: {
      src: "/assets/blog/testing-android-app-links-assetlinks-json-closed-testing-diagram.svg",
      alt: "Diagnostic flowchart resolving 1024 legacy_failure, HTTP 301 redirects, and missing Play App Signing SHA-256 entries in assetlinks.json",
      caption: "Why Android 12+ silently sends unverified App Links to the browser instead of opening your Closed Testing build."
    },
    keyTakeaways: [
      "On Android 12 through Android 15, failed android:autoVerify=\"true\" domain checks no longer display an app-disambiguation dialog—unverified HTTPS deep links silently fall back to Chrome instead of waking your installed app.",
      "Your hosted https://<domain>/.well-known/assetlinks.json file must include Google Play App Signing's uppercase colon-separated SHA-256 certificate fingerprint alongside your local debug and upload SHA-256 hashes for seamless verification across all environments and build types.",
      "Android's DomainVerificationManager strictly rejects /.well-known/assetlinks.json endpoints that return HTTP 301 or 302 redirects (such as apex-to-www hops), non-JSON Content-Type headers, TLS certificate warnings, or WAF bot-fight challenges against Google's association proxy service.",
      "If your release AndroidManifest.xml declares multiple hosts inside autoVerify intent-filters, strip unreachable localhost or staging subdomains via Gradle build variants so every production host verifies cleanly inside Play Console Deep Links.",
      "Deploying an updated /.well-known/assetlinks.json file on your web server and running adb shell pm verify-app-links --re-verify fixes Closed Testing magic links and TWA fullscreen mode without rebuilding your .aab or bumping versionCode."
    ],
    sections: [
      {
        id: "how-android-12-to-15-enforces-strict-app-link-verification",
        heading: "1. Why Android 12+ Silently Sends Broken App Links to Chrome",
        paragraphs: [
          "Passwordless magic-link emails, Stripe checkout return URLs, OAuth PKCE callbacks, and Trusted Web Activity (TWA) fullscreen shells all depend on **Android App Links**—verified `http`/`https` intent filters marked with `android:autoVerify=\"true\"`. Prior to Android 12 (API 31), an unverified HTTPS intent filter still popped up an OS disambiguation sheet asking 'Open with YourApp or Chrome?'.",
          "Modern Android (Android 12 through Android 15) abolished that fallback dialog. At install time, Android's `DomainVerificationManager` queries `https://<your-domain>/.well-known/assetlinks.json` via Google's Digital Asset Links proxy or direct HTTPS. If your installed APK's **SHA-256** signing certificate does not appear in that JSON array, Android routes every `https://<your-domain>/...` tap straight into Chrome—leaving your closed testers stranded on a mobile webpage after clicking a sign-in link.",
          "For PWA builders using Bubblewrap or PWABuilder (Trusted Web Activities), a missing Play App Signing `SHA-256` entry in `assetlinks.json` triggers an equally jarring symptom: Chrome displays a persistent top URL address bar across every screen of your Closed Testing build, prompting Google Play reviewers to reject the app as a generic WebView wrapper."
        ],
        table: {
          headers: ["Symptom Seen by Closed Testers", "Underlying Verification State", "Primary Root Cause"],
          rows: [
            ["Magic-link email opens website in Chrome instead of app", "Domain state: 1024 (legacy_failure) or none", "Play App Signing SHA-256 missing from assetlinks.json"],
            ["TWA app displays visible Chrome URL bar at top of screen", "Digital Asset Links origin check failed", "Upload Key SHA-256 used instead of Play App Signing SHA-256"],
            ["Works on www.example.com but fails on example.com", "HTTP 301/308 redirect on /.well-known path", "Apex domain redirects assetlinks.json instead of serving 200 OK"],
            ["adb get-app-links shows HTTP/TLS fetch failure", "CDN / WAF blocked Google-Association-Service", "Bot fight rule or missing Content-Type: application/json"]
          ]
        }
      },
      {
        id: "serving-multi-certificate-assetlinks-json-correctly",
        heading: "2. Authoring a Multi-Fingerprint /.well-known/assetlinks.json",
        paragraphs: [
          "Just like Firebase OAuth requires SHA-1 registration, Digital Asset Links relies on uppercase colon-delimited **SHA-256** certificate fingerprints (`sha256_cert_fingerprints`). Fortunately, `sha256_cert_fingerprints` accepts an array of multiple strings within a single statement object—allowing local debug builds, sideloaded upload-key builds, and Google Play Closed Testing builds to verify against the exact same production file.",
          "Open **Play Console > Test and release > Setup > App signing** (or **Grow > Deep links**), copy the 32-byte colon-separated **SHA-256 certificate fingerprint** under *App signing key certificate*, and append it to the `sha256_cert_fingerprints` array on your web host at `https://example.com/.well-known/assetlinks.json`.",
          "Enforce strict HTTP transport rules on that endpoint: serve `200 OK` directly over TLS 1.2+ with `Content-Type: application/json; charset=utf-8`, zero `301`/`302`/`307`/`308` redirects (if your manifest lists both `example.com` and `www.example.com`, both hosts must return `200 OK` directly without redirecting `/.well-known/*`), and ensure Cloudflare or WAF bot rules allow `Google-Association-Service` unchallenged."
        ],
        codeBlock: {
          language: "json",
          filename: "public/.well-known/assetlinks.json",
          code: `[
  {
    "relation": [
      "delegate_permission/common.handle_all_urls",
      "delegate_permission/common.get_login_creds"
    ],
    "target": {
      "namespace": "android_app",
      "package_name": "com.example.pulsefocus",
      "sha256_cert_fingerprints": [
        "14:6D:E9:83:C5:73:06:50:D8:EE:B9:95:2F:34:FC:64:16:A0:83:42:E6:1D:BE:A8:8A:04:96:B2:3F:CF:44:E5",
        "FA:C6:17:45:DC:09:03:78:6F:B9:ED:E6:2A:96:2B:39:9F:73:48:F0:BB:6F:89:9B:83:32:66:75:91:03:3B:9C"
      ]
    }
  }
]`
        },
        callout: {
          tone: "warning",
          title: "Never Redirect /.well-known/assetlinks.json Between Apex and www",
          body: "Android's verifier treats any 301 or 302 redirect on /.well-known/assetlinks.json as an untrusted cross-origin hop and aborts verification immediately. Add a page rule or edge route serving 200 OK directly on every declared host."
        }
      },
      {
        id: "manifest-intent-filters-and-play-console-deep-links-page",
        heading: "3. Hardening AndroidManifest Intent Filters & Play Console Deep Links",
        paragraphs: [
          "Inside `AndroidManifest.xml`, every App Link `<intent-filter android:autoVerify=\"true\">` must include all three required elements: `android.intent.action.VIEW`, `android.intent.category.DEFAULT`, and `android.intent.category.BROWSABLE`, paired with explicit `http` and `https` `<data>` schemes.",
          "Remove unreachable `staging.example.com` or `localhost` hosts from your `release` build manifest using Gradle `manifestPlaceholders` or build-type overlays. Leaving internal development domains inside an `autoVerify` block pollutes domain verification reports and creates confusing failure alerts inside Play Console.",
          "After uploading your `.aab` to Closed Testing, inspect **Play Console > Grow > Deep links**. Google Play automatically crawls your declared manifest domains, validates `assetlinks.json` against your live Play App Signing certificate, and even generates a one-click copyable JSON patch if your Play SHA-256 is missing!"
        ],
        codeBlock: {
          language: "xml",
          filename: "app/src/main/AndroidManifest.xml",
          code: `<activity
    android:name=".MainActivity"
    android:exported="true"
    android:launchMode="singleTask">

    <intent-filter android:autoVerify="true">
        <action android:name="android.intent.action.VIEW" />
        <category android:name="android.intent.category.DEFAULT" />
        <category android:name="android.intent.category.BROWSABLE" />

        <data android:scheme="https" />
        <data android:scheme="http" />
        <data android:host="app.example.com" />
        <data android:pathPrefix="/auth/callback" />
        <data android:pathPrefix="/invite" />
    </intent-filter>
</activity>`
        }
      },
      {
        id: "debugging-app-links-deterministically-with-adb",
        heading: "4. Auditing Domain Verification State on Physical Devices via ADB",
        paragraphs: [
          "Because Android caches domain verification results at package installation time, deploying a fixed `assetlinks.json` to your web server will not immediately flip an already-installed phone from `1024` (`legacy_failure`) to `verified` until the background re-verifier runs—unless you trigger re-verification explicitly via `adb`.",
          "Connect a physical Android 12–15 device that installed your Closed Testing build from Google Play and run `adb shell pm verify-app-links --re-verify <package>` followed by `adb shell pm get-app-links <package>`. Within five seconds, the Domain Verification service fetches your live JSON and prints the authoritative status for every host.",
          "Once every production host reports `verified`, fire a synthetic `VIEW` intent over `adb` (`adb shell am start -W -a android.intent.action.VIEW -d \"https://app.example.com/invite/test\"`) to confirm your activity wakes in `singleTask` mode without launching Chrome."
        ],
        codeBlock: {
          language: "bash",
          filename: "scripts/verify-app-links-adb.sh",
          code: `#!/usr/bin/env bash
set -euo pipefail

PKG="com.example.pulsefocus"

# 1. Force Android Package Manager to re-fetch /.well-known/assetlinks.json
adb shell pm verify-app-links --re-verify "$PKG"
sleep 4

# 2. Inspect per-domain verification state (expect: app.example.com: verified)
adb shell pm get-app-links "$PKG"

# 3. Dispatch real deep-link intent without specifying package name
adb shell am start -W -a android.intent.action.VIEW \\
  -c android.intent.category.BROWSABLE \\
  -d "https://app.example.com/auth/callback?code=smoke_check"`
        },
        numberedSteps: [
          {
            title: "Validate Live HTTPS Headers with curl -I",
            detail: "Run curl -i https://app.example.com/.well-known/assetlinks.json to confirm HTTP/2 200 and Content-Type: application/json with zero 3xx Location headers."
          },
          {
            title: "Trigger pm verify-app-links --re-verify",
            detail: "Force Android's DomainVerificationManager to re-evaluate your Play-signed APK against the updated SHA-256 list."
          },
          {
            title: "Confirm 'verified' State & Cold-Start Deep Link Routing",
            detail: "Kill the app process first, then run am start -a VIEW to confirm cold-boot deep link routing works just as reliably as warm-state routing."
          }
        ]
      },
      {
        id: "twa-expo-router-and-capacitor-framework-nuances",
        heading: "5. Framework Traps Across TWA, Expo Router & Capacitor",
        paragraphs: [
          "Cross-platform frameworks add one extra layer between Android's `Intent` delivery and your UI router. Setting `android:launchMode=\"singleTask\"` (or `singleTop` with `onNewIntent` forwarding) is critical; otherwise, clicking a magic link opens a duplicate second task stack on top of your existing app instance.",
          "In **Expo (React Native)**, verify that `android.intentFilters` inside `app.json` sets `\"autoVerify\": true`, and test cold-start URL retrieval via `Linking.useURL()` from `expo-linking`. In **Capacitor**, ensure `App.addListener('appUrlOpen', ...)` is registered early at root initialization so cold-boot auth tokens are never dropped before the WebView finishes hydrating.",
          "In **Bubblewrap / Trusted Web Activities**, also run `./gradlew bundleRelease` after updating `twa-manifest.json` `fingerprints` if your local asset descriptor cache references stale hashes, and verify zero URL bar visibility across physical devices."
        ],
        bullets: [
          "TWA / Bubblewrap: Missing Play App Signing SHA-256 causes Chrome Custom Tabs fallback with a visible top address bar.",
          "Expo Router: Adding `intentFilters` to `app.json` modifies native `AndroidManifest.xml`—requiring a full `eas build` `.aab`, not just an OTA `eas update`.",
          "Capacitor: Override `onNewIntent` properly (handled in modern `BridgeActivity`) and test both cold-terminated and backgrounded deep-link resumption.",
          "Credential Manager Passkeys: Including `delegate_permission/common.get_login_creds` in the same `assetlinks.json` unlocks seamless Android passkey autofill."
        ]
      },
      {
        id: "pre-verifying-assetlinks-before-12-tester-onboarding",
        heading: "6. Verifying Asset Links Before Inviting Your 12 Closed Testers",
        paragraphs: [
          "Because updating `/.well-known/assetlinks.json` is purely a web-server deployment, you can publish your Play App Signing `SHA-256` fingerprint to production the moment Play Console initializes your app—even while your initial Closed Testing release is still `In review`!",
          "That proactive sequence guarantees that when your Closed Testing track flips to `Available to testers` and you add `gootester-community@googlegroups.com` via Google Groups, every single tester's device verifies your domain cleanly at first install (`verified` on Day 1).",
          "Seamless magic-link login and deep-link navigation mean higher multi-screen tester retention, cleaner Android Vitals session logs, and zero 'Broken Functionality' surprises when you submit for Production Access after Day 14."
        ],
        callout: {
          tone: "info",
          title: "Deploy assetlinks.json Before Testers Install Your App",
          body: "Android runs automatic domain verification right when the Play Store finishes installing your app. Publishing your Play App Signing SHA-256 to /.well-known/assetlinks.json ahead of tester onboarding ensures 100% Day-1 deep-link reliability."
        }
      }
    ],
    checklist: [
      "Copy the uppercase colon-separated SHA-256 fingerprint under 'App signing key certificate' in Play Console > Setup > App signing.",
      "Publish /.well-known/assetlinks.json containing Debug, Upload, and Play App Signing SHA-256 fingerprints on every manifest host.",
      "Confirm curl -i https://<domain>/.well-known/assetlinks.json returns HTTP 200 OK directly with Content-Type: application/json and zero redirects.",
      "Remove staging or localhost host entries from release AndroidManifest.xml autoVerify intent-filters.",
      "Verify Play Console > Grow > Deep links reports zero domain verification or manifest configuration errors.",
      "Run adb shell pm get-app-links <package> on a Play-installed physical device to confirm 'verified' status before inviting gootester-community@googlegroups.com."
    ],
    faqs: [
      {
        question: "Does assetlinks.json use SHA-1 or SHA-256 from Google Play App Signing?",
        answer: "Android Digital Asset Links strictly uses uppercase colon-separated SHA-256 certificate fingerprints (sha256_cert_fingerprints). Putting a shorter 20-byte SHA-1 fingerprint into assetlinks.json causes domain verification to fail silently."
      },
      {
        question: "Do I have to upload a new .aab if I forgot to add the Play App Signing SHA-256 to my website's assetlinks.json?",
        answer: "No—as long as your AndroidManifest.xml already includes android:autoVerify=\"true\" and the correct https host, deploying the updated /.well-known/assetlinks.json to your web server fixes domain verification for all new installs (and periodic background re-checks) without rebuilding your app."
      },
      {
        question: "Why does adb shell pm get-app-links show status code 1024 on my Closed Testing build?",
        answer: "Status code 1024 (legacy_failure) means Android fetched your /.well-known/assetlinks.json or encountered an HTTP redirect/error and could not match the installed APK's SHA-256 signature. Check for apex-to-www 301 redirects, WAF bot blocks, or using your Upload Key instead of your Play App Signing Key."
      },
      {
        question: "Why is my PWA / Trusted Web Activity showing a Chrome address bar in Closed Testing?",
        answer: "Trusted Web Activities hide the browser UI only when bidirectional Digital Asset Links verification succeeds. Add your Play App Signing SHA-256 fingerprint to /.well-known/assetlinks.json on the exact startUrl origin so Chrome validates ownership and enters fullscreen mode."
      }
    ],
    relatedSlugs: [
      "fix-google-sign-in-firebase-auth-sha1-mismatch-play-signing",
      "twa-bubblewrap-pwa-google-play-closed-testing",
      "capacitor-ionic-web-to-android-google-play-closed-testing"
    ]
  },

  // ============================================================================
  // ARTICLE 48
  // ============================================================================
  {
    slug: "android-app-bundle-size-r8-shrinking-play-feature-delivery",
    title: "Shrinking Android App Bundles (.aab) Under Google Play's 200 MB Limit Using R8 Full Mode, Resource Shrinking, WebP & Play Feature Delivery",
    subtitle:
      "Measure real per-device compressed split APK download sizes with bundletool, strip dead code and 80+ unused SDK locales with R8, convert raster bloat to WebP, and offload heavy assets via Play Feature and Asset Delivery.",
    metaTitle: "Shrink Android App Bundles (.aab) Under 200 MB Limit — GOOtester",
    metaDescription:
      "Shrink Android App Bundles (.aab) below Google Play's 200 MB download limit using R8 full mode, resource shrinking, WebP assets, and Play Feature Delivery.",
    category: "android-vitals-qa",
    categoryLabel: "Physical-Device QA & Android Vitals",
    publishedAt: "2026-11-25",
    updatedAt: "2026-11-25",
    readingTimeMinutes: 11,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Android Security, Signing & Build Systems"
    },
    tags: [
      "android app bundle 200mb limit",
      "shrink aab size r8 full mode",
      "bundletool get-size download size",
      "isshrinkresources localeFilters android",
      "play feature delivery dynamic module",
      "play asset delivery closed testing"
    ],
    heroImage: {
      src: "/assets/blog/android-app-bundle-size-r8-shrinking-play-feature-delivery.svg",
      alt: "Android App Bundle size optimization pipeline showing R8 DEX shrinking, locale filtering, WebP compression, and Play Asset Delivery split modules",
      caption: "Cutting user-facing split APK download sizes below 200 MB while accelerating Closed Testing installs on mobile networks."
    },
    diagramImage: {
      src: "/assets/blog/android-app-bundle-size-r8-shrinking-play-feature-delivery-diagram.svg",
      alt: "Breakdown of raw .aab archive size versus per-device compressed base + ABI + density split APKs and Play Asset Delivery packs",
      caption: "How Google Play evaluates the 200 MB compressed download ceiling per device configuration rather than raw .aab file size."
    },
    keyTakeaways: [
      "Google Play enforces a 200 MB maximum compressed download size for the base split APKs delivered to any single device configuration, rather than capping the raw .aab archive upload size directly.",
      "Always benchmark exact per-device user download sizes locally in your terminal or CI pipeline before uploading to Closed Testing by pairing bundletool build-apks with bundletool get-size total across ABI and density dimensions.",
      "Combining R8 full mode (isMinifyEnabled = true), strict resource shrinking (isShrinkResources = true), and androidResources.localeFilters to prune 80+ transitive SDK locales routinely cuts 25% to 55% off release bundles without breaking functionality.",
      "Converting uncompressed PNG and JPEG artwork to WebP at quality 80, adopting resolution-independent XML VectorDrawables, and filtering out unused x86_64 emulator native libraries eliminate unnecessary multi-density and ABI binary bloat.",
      "When offline AI model weights, audio banks, or 3D levels exceed 200 MB, partition them into Play Feature Delivery or Play Asset Delivery modules and validate real CDN downloads on Closed Testing."
    ],
    sections: [
      {
        id: "how-google-play-enforces-the-200mb-download-limit",
        heading: "1. Raw .aab Size vs. Google Play's 200 MB Compressed Download Ceiling",
        paragraphs: [
          "Uploading a hefty Android App Bundle to your Closed Testing track and seeing `Your App Bundle contains the following configurations where the initial install would exceed the maximum size of 200 MB` is a rite of passage for apps bundling local ML models, onboarding videos, rich audio, or multi-ABI native engines.",
          "To fix the error systematically, distinguish **raw `.aab` file size** from **per-device compressed download size**. Your `.aab` archive contains *every* CPU architecture (`arm64-v8a`, `armeabi-v7a`, `x86_64`), *every* screen density (`mdpi` through `xxxhdpi`), and *every* language pack combined—so a 310 MB `.aab` might still pass Play Console validation if each individual handset only downloads 135 MB of split APKs (`base-master.apk + base-arm64_v8a.apk + base-xxhdpi.apk`).",
          "Conversely, files placed inside `src/main/assets/` or `res/raw/` without configuration qualifiers land inside `base-master.apk`, meaning *every* device downloads 100% of them. Even well below 200 MB, trimming bloated binaries dramatically improves install completion rates across your 12+ closed testers on cellular connections."
        ],
        table: {
          headers: ["Google Play Delivery Mechanism", "Max Compressed Download Ceiling", "When Installed on Tester Device", "Best Fit For"],
          rows: [
            ["Base Module Split APKs", "200 MB per device configuration", "Initial Play Store install", "Core app code, UI resources & essential startup assets"],
            ["Play Feature Delivery (Dynamic Feature)", "200 MB base cap (up to 50 modules)", "Install-time, conditional, or on-demand", "Heavy optional features (AR camera, PDF editor, admin tools)"],
            ["Play Asset Delivery (install-time)", "Up to 1 GB per asset pack", "Bundled automatically with initial install", "Game textures, offline dictionaries, core audio banks"],
            ["Play Asset Delivery (fast-follow / on-demand)", "Up to 2 GB per asset pack", "Background post-install or runtime trigger", "On-device LLM/Whisper weights, extra levels, HD video packs"]
          ]
        }
      },
      {
        id: "measuring-compressed-split-sizes-with-bundletool",
        heading: "2. Profiling Exact Device Download Sizes with bundletool get-size",
        paragraphs: [
          "Never iterate blindly by uploading 200 MB bundles to Play Console and waiting ten minutes for validation errors. Google's official `bundletool` CLI runs the exact same split-APK generation and Brotli/GZIP compression estimation locally on your workstation or CI runner in seconds.",
          "First, generate an `.apks` archive from your signed release `.aab`, then invoke `bundletool get-size total --apks=app.apks --dimensions=ABI,SCREEN_DENSITY`. The CSV table output shows the `MIN` and `MAX` compressed download bytes for every hardware combination—instantly pinpointing whether `arm64-v8a` native `.so` files or universal `base-master.apk` assets pushed you past 200 MB.",
          "Next, drag your `.aab` directly into **Android Studio > Build > Analyze APK...** to inspect the exact byte contribution of `classes*.dex`, `lib/`, `res/`, and `assets/` sorted largest-first."
        ],
        codeBlock: {
          language: "bash",
          filename: "scripts/measure-aab-download-size.sh",
          code: `#!/usr/bin/env bash
set -euo pipefail

AAB="app/build/outputs/bundle/release/app-release.aab"
APKS="/tmp/release-splits.apks"
rm -f "$APKS"

bundletool build-apks \\
  --bundle="$AAB" \\
  --output="$APKS" \\
  --mode=default

# Output MIN/MAX compressed Play Store download bytes per ABI and screen density
bundletool get-size total \\
  --apks="$APKS" \\
  --dimensions=ABI,SCREEN_DENSITY`
        }
      },
      {
        id: "r8-full-mode-resource-shrinking-and-locale-filters",
        heading: "3. Activating R8 Full Mode, Strict Resource Shrinking & Locale Filters",
        paragraphs: [
          "In modern Android Gradle Plugin (AGP 8.x+), **R8 Full Mode** is active by default once you set `isMinifyEnabled = true`, performing whole-program tree shaking, class merging, enum unboxing, and Kotlin lambda deduplication across DEX files. Pairing it with `isShrinkResources = true` instructs AGP's resource shrinker to zero out or eliminate unreferenced drawables, layouts, and raw files after R8 prunes dead code.",
          "One hidden source of `resources.arsc` bloat comes from Google Play Services, Material Components, and AndroidX libraries, which bundle translated strings for **over 80 global locales**. Even if your app UI only supports English and Spanish, `resources.arsc` retains every library translation unless you declare `androidResources.localeFilters`.",
          "Restricting `localeFilters` and filtering out unused `x86` / `x86_64` emulator native libraries from release bundles routinely shaves 8 MB to 35 MB off apps pulling in CameraX, ML Kit, WebRTC, or PDF rendering engines."
        ],
        codeBlock: {
          language: "kotlin",
          filename: "app/build.gradle.kts",
          code: `android {
    defaultConfig {
        ndk {
            // Ship real physical handset ABIs; omit x86/x86_64 unless targeting ChromeOS natively
            abiFilters += listOf("arm64-v8a", "armeabi-v7a")
        }
    }

    androidResources {
        // Strip 80+ transitive AndroidX / Play Services translations down to supported locales
        localeFilters += listOf("en", "es", "de", "ja")
    }

    buildTypes {
        getByName("release") {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }
}`
        },
        callout: {
          tone: "info",
          title: "Protect Dynamically Resolved Resources via res/raw/keep.xml",
          body: "If your app resolves drawable or raw audio IDs dynamically at runtime via resources.getIdentifier(), declare tools:keep=\"@drawable/icon_*\" inside res/raw/keep.xml so strict resource shrinking never strips dynamic assets."
        }
      },
      {
        id: "webp-conversion-vector-drawables-and-symbol-stripping",
        heading: "4. WebP Media Compression, VectorDrawables & Native Symbol Hygiene",
        paragraphs: [
          "After R8 finishes pruning DEX code, image, video, and native `.so` binaries dominate remaining bundle weight. Audit `res/drawable-*` and `assets/` for uncompressed 24-bit PNGs and full-resolution JPEGs exported straight from Figma. Converting photographic illustrations and onboarding backdrops to **WebP** at quality 78–82 (`cwebp -q 80` or Android Studio's right-click *Convert to WebP...*) typically reduces bitmap size by 60% to 75% with zero perceptible fidelity loss.",
          "Replace multi-density raster UI icons (`mdpi`, `hdpi`, `xhdpi`, `xxhdpi`, `xxxhdpi`) with a single resolution-independent XML `VectorDrawable`. Not only does a 1.5 KB vector replace five PNG files, it scales crisply across high-DPI foldables and tablets during closed testing.",
          "Finally, ensure native C/C++ libraries inside `lib/arm64-v8a/*.so` do not retain embedded DWARF debug sections inside the delivered APK. Setting `ndk.debugSymbolLevel = \"FULL\"` lets AGP strip `.so` binaries for end-user APKs while packaging symbol tables separately inside `BUNDLE-METADATA` solely for Play Console Android Vitals."
        ],
        bullets: [
          "Re-encode onboarding MP4 loops in `res/raw/` with H.265/HEVC or VP9 at 720p (`-crf 28`) instead of shipping 40 MB 4K studio exports.",
          "Subset custom `.ttf` / `.otf` variable fonts with `pyftsubset` (`fonttools`) or load Google Fonts dynamically via `androidx.core.provider.FontsContractCompat`.",
          "Quantize bundled TensorFlow Lite / ONNX models from `FP32` to `INT8` or `FP16` to cut ML weight files by 50%–75% while accelerating NPU inference."
        ]
      },
      {
        id: "modularizing-beyond-200mb-with-play-feature-and-asset-delivery",
        heading: "5. Breaking Past 200 MB with Play Feature & Play Asset Delivery",
        paragraphs: [
          "What if your app legitimately requires a 350 MB offline speech-recognition model, high-resolution anatomical atlas, or 3D game asset pack? Rather than hosting brittle external S3 downloads that inflate CDN bills and fail behind corporate firewalls, use **Play Asset Delivery (PAD)** (`com.android.asset-pack`) or **Play Feature Delivery** (`com.android.dynamic-feature`).",
          "Creating an `:offline_models` module configured with `deliveryType = \"install-time\"` allows up to **1 GB** of assets to download seamlessly alongside your base app directly from Google Play's edge CDN at zero bandwidth cost to you. For optional capabilities used by only a subset of users, `fast-follow` or `on-demand` packs scale up to **2 GB** per pack.",
          "Crucially, `AssetPackManager` and `SplitInstallManager` **cannot be fully tested via plain `adb install`**. While `bundletool install-apks --local-testing` mocks local file extraction, real Play Store download progress bars, cellular confirmation prompts (>200 MB), and delta patching only run when installed from an active Google Play track—making your 14-day Closed Testing track the essential proving ground."
        ],
        numberedSteps: [
          {
            title: "Extract Heavy Assets into an Asset Pack Gradle Module",
            detail: "Create a dedicated Gradle module applying id(\"com.android.asset-pack\"), configure deliveryType = \"install-time\" or \"fast-follow\", and register assetPacks += listOf(\":offline_models\") in app/build.gradle.kts."
          },
          {
            title: "Smoke Test Extraction Locally with --local-testing",
            detail: "Run bundletool build-apks --local-testing and bundletool install-apks to confirm AssetPackManager locates asset paths cleanly."
          },
          {
            title: "Validate Real CDN Delivery via Closed Testing",
            detail: "Upload the multi-module .aab to Play Console Closed Testing so your 12+ testers exercise genuine Google Play CDN split and asset pack installation."
          }
        ],
        callout: {
          tone: "warning",
          title: "Test Dynamic Feature Reflection & ClassLoaders on Play Builds",
          body: "On-demand dynamic feature modules load under split ClassLoaders unless SplitCompat.install(this) is initialized in attachBaseContext() and Activity.onCreate(). Always verify dynamic module launches from a real Closed Testing install."
        }
      },
      {
        id: "verifying-shrunk-bundles-across-12-testers-and-adb-qa",
        heading: "6. Catching Shrinking Regressions During Your 14-Day Closed Test",
        paragraphs: [
          "Aggressive code and resource shrinking significantly boosts install conversion and cold-start speed, yet it also introduces two release-only failure modes: `ClassNotFoundException` from over-pruned reflection classes and `Resources$NotFoundException` from stripped dynamic drawables across specific screen densities or locales.",
          "Running your shrunk `.aab` through a 14-day closed test with `gootester-community@googlegroups.com` exercises real device-specific split APK combinations (`mdpi`/`xhdpi`/`xxhdpi`/`xxxhdpi` across diverse OEM skins) that single-device `adb` sideloading misses.",
          "Pair your human tester cohort with a physical-device ADB QA diagnostic pass to verify zero `Resources$NotFoundException` crashes, lower RAM Proportional Set Size (PSS) from WebP decoding, and crisp startup metrics—giving you compelling quantitative optimization wins to cite in Question 2 of your Production Access application."
        ]
      }
    ],
    checklist: [
      "Run bundletool build-apks and bundletool get-size total locally to confirm every device configuration falls cleanly under Google Play's 200 MB ceiling.",
      "Enable isMinifyEnabled = true, isShrinkResources = true, and proguard-android-optimize.txt on your release build type.",
      "Configure androidResources.localeFilters to strip unused transitive library translations and restrict abiFilters to needed device architectures.",
      "Convert bulky PNG/JPEG graphics to WebP, adopt VectorDrawables for UI icons, and set ndk.debugSymbolLevel = \"FULL\".",
      "Add res/raw/keep.xml rules for any assets looked up dynamically via resources.getIdentifier() so resource shrinking never causes runtime crashes.",
      "Offload datasets or game packs exceeding 200 MB into Play Asset Delivery modules and validate real Play CDN installs with gootester-community@googlegroups.com."
    ],
    faqs: [
      {
        question: "Is Google Play's App Bundle size limit 150 MB or 200 MB in 2026?",
        answer: "Google Play increased the compressed base install download ceiling for Android App Bundles from 150 MB to 200 MB per device configuration. Furthermore, apps needing larger payloads can attach up to 1 GB via install-time Play Asset Delivery packs and up to 2 GB per fast-follow or on-demand pack."
      },
      {
        question: "My .aab file is 240 MB on disk—will Google Play automatically reject it?",
        answer: "Not necessarily! Google Play enforces the 200 MB limit against the compressed split APKs downloaded by an individual device (for example, arm64-v8a + xxhdpi + en), not the raw multi-ABI .aab file size. Check exact per-device MAX bytes with bundletool get-size total."
      },
      {
        question: "Why did turning on isShrinkResources = true cause a Resources$NotFoundException in Closed Testing?",
        answer: "AGP's resource shrinker removes resources that lack direct R.drawable.* bytecode references. If your code or a third-party SDK constructs resource names dynamically as strings and calls getIdentifier(), list those patterns in res/raw/keep.xml using tools:keep."
      },
      {
        question: "Why should I test Play Feature Delivery and Play Asset Delivery on Closed Testing instead of just adb install?",
        answer: "Plain adb install cannot simulate Google Play's cloud split delivery, deferred fast-follow queues, or cellular download consent dialogs. Publishing to a Closed Testing track with gootester-community@googlegroups.com tests genuine Play Store CDN delivery end-to-end before public launch."
      }
    ],
    relatedSlugs: [
      "unity-godot-indie-mobile-games-google-play-closed-testing",
      "install-aab-locally-bundletool-android-testing",
      "profiling-android-ram-pss-and-ui-frame-jank-on-real-devices"
    ]
  }
];

export default CLUSTER_8_ADVANCED_BUILDS_ARTICLES;
