/**
 * GOOtester V12 — SEO/GEO Blog Content Cluster 16:
 * 2026–2027 High-Urgency Google Play Console Policies, SDK Deadlines & Account-Safety Fixes:
 * Play Billing Library 8, Android 16 API 36 Edge-to-Edge Enforcement, Play Age Signals API,
 * Standard Play Integrity API, Credential Manager vs. READ_SMS/READ_CALL_LOG,
 * Associated Account / High-Risk Ban Prevention & 16 KB Page Size Feb 2027 Hard Block (Articles 94–100)
 * Domain allowlist enforced: only @gootester.com, @example.com, and gootester-community@googlegroups.com.
 */

export const CLUSTER_16_2026_2027_PLAY_POLICY_FIXES_ARTICLES = [
  // ============================================================================
  // ARTICLE 94
  // ============================================================================
  {
    slug: "google-play-billing-library-8-migration-guide-2026-deadline",
    title: "Google Play Billing Library 8 Migration & Closed Testing Guide",
    subtitle:
      "Upgrade from Play Billing Library 6 or 7 to billing-ktx:8.0.0 before Google Play blocks uploads: remove SkuDetails, refactor QueryProductDetailsResult callbacks, update cross-platform plugins, and verify license testers.",
    directAnswer:
      "To migrate to Google Play Billing Library 8 (`com.android.billingclient:billing-ktx:8.0.0`) before Play Console blocks uploads, remove legacy `SkuDetails` and `queryPurchaseHistoryAsync` calls, refactor `queryProductDetailsAsync` to read `QueryProductDetailsResult`, configure `PendingPurchasesParams`, upgrade RevenueCat, Flutter, or Expo billing wrappers, and validate license-tester purchases on a Play-signed Closed Testing track before Production Access.",
    metaTitle: "Google Play Billing Library 8 Migration Guide — GOOtester",
    metaDescription:
      "Migrate from Play Billing Library 6/7 to billing-ktx:8.0.0: replace SkuDetails, adopt QueryProductDetailsResult, upgrade SDKs, and test closed tracks.",
    category: "play-console-troubleshooting",
    categoryLabel: "Play Console Setup & Error Troubleshooting",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    readingTimeMinutes: 7,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Play Billing SDK & Monetization Release Architecture"
    },
    tags: [
      "google play billing library 8 migration",
      "billing-ktx 8.0.0 queryproductdetailsresult",
      "play billing deadline 2026 2027",
      "remove skudetails google play billing",
      "revenuecat flutter expo billing v8",
      "closed testing license testers play billing"
    ],
    heroImage: {
      src: "/assets/blog/google-play-billing-library-8-migration-guide-2026-deadline.svg",
      alt: "Migration workflow upgrading Android Gradle dependencies from Play Billing Library 6/7 to billing-ktx:8.0.0 and validating sandbox purchases on a Closed Testing track",
      caption: "Upgrading Play Billing to `8.0.0` before Google Play's SDK enforcement window blocks new `.aab` uploads."
    },
    diagramImage: {
      src: "/assets/blog/google-play-billing-library-8-migration-guide-2026-deadline-diagram.svg",
      alt: "Architecture diagram comparing Play Billing Library 7 ProductDetails list callbacks with Play Billing Library 8 QueryProductDetailsResult, unfetched product diagnostics, and auto-reconnection",
      caption: "Key API changes in Play Billing Library 8: `QueryProductDetailsResult`, mandatory `PendingPurchasesParams`, and `enableAutoServiceReconnection()`."
    },
    keyTakeaways: [
      "Google Play enforces rolling Play Billing Library deadlines every August 31 (with Policy Status extensions capped at November 1), blocking `.aab` uploads that still bundle deprecated PBL 6 or PBL 7 binaries.",
      "Play Billing Library 8 (`com.android.billingclient:billing-ktx:8.0.0`) removes legacy `SkuDetails`, `querySkuDetailsAsync`, `queryPurchaseHistoryAsync`, and deprecated subscription proration setters.",
      "The `ProductDetailsResponseListener` callback now passes a `QueryProductDetailsResult` wrapper exposing both `productDetailsList` and `unfetchedProductList` so you can diagnose misconfigured SKUs immediately.",
      "Cross-platform apps using RevenueCat, Flutter `in_app_purchase`, Expo/React Native IAP, or Unity IAP must audit `./gradlew :app:dependencies` to confirm no stale transitive billing AAR remains.",
      "Verify accelerated subscription renewals, pending cash payments, and server-side purchase acknowledgement with license testers on a live Closed Testing track before applying for Production Access."
    ],
    sections: [
      {
        id: "play-billing-library-8-deadlines-and-breaking-changes",
        heading: "Why Play Billing Library 8 Breaks PBL 6/7 Builds (And What Changed)",
        paragraphs: [
          "Google Play enforces a strict two-year lifecycle on every major Play Billing Library release. New app submissions and updates relying on deprecated PBL 6 or PBL 7 hit Play Console's August 31 baseline cutoff—and even teams that request a temporary Policy Status extension face a hard November 1 stop-ship date. Upgrading directly to `com.android.billingclient:billing-ktx:8.0.0` clears both the current upload gate and keeps your monetization stack compliant well into 2027.",
          "Unlike minor patch bumps, PBL 8 deletes long-deprecated surfaces cleanly and reshapes product queries. Any code still importing `SkuDetails`, calling `queryPurchaseHistoryAsync`, or passing a raw `List<ProductDetails>` lambda into `queryProductDetailsAsync` will fail compilation immediately."
        ],
        table: {
          caption: "Play Billing Library 6/7 to 8.0.0 Breaking API Changes",
          headers: ["Removed or Changed API", "PBL 8.0.0 Replacement", "Why It Matters in Production"],
          rows: [
            ["`SkuDetails` & `querySkuDetailsAsync()`", "`ProductDetails` & `queryProductDetailsAsync()`", "Required for multi-base-plan subscriptions and prepaid offers"],
            ["`onProductDetailsResponse(BillingResult, List<ProductDetails>)`", "`onProductDetailsResponse(BillingResult, QueryProductDetailsResult)`", "Surfaces `unfetchedProductList` status codes instead of silent drops"],
            ["`queryPurchaseHistoryAsync()`", "Track historical entitlements via RTDN + Play Developer API backend", "Eliminates stale local Play Store cache discrepancies"],
            ["`enablePendingPurchases()` (no-arg)", "`enablePendingPurchases(PendingPurchasesParams)`", "Explicitly declares one-time and prepaid pending-payment support"],
            ["`setOldSkuPurchaseToken` / `setReplaceProrationMode`", "`SubscriptionUpdateParams.ReplacementMode`", "Standardizes upgrade/downgrade proration across subscription tiers"]
          ]
        }
      },
      {
        id: "kotlin-billing-ktx-8-queryproductdetailsresult-refactor",
        heading: "Refactoring `BillingClient` & `QueryProductDetailsResult` in Kotlin",
        paragraphs: [
          "PBL 8 introduces `enableAutoServiceReconnection()` on `BillingClient.Builder`, letting the SDK automatically re-establish dropped binder sessions after a `SERVICE_DISCONNECTED` event instead of forcing fragile custom retry loops. If you turn it on, remove any legacy manual reconnect backoff so the two state machines never race.",
          "In your product loader, switch to `QueryProductDetailsResult` and log every item in `unfetchedProductList`. During Closed Testing, an item landing in `unfetchedProductList` almost always reveals an unactivated base plan, wrong product type (`SUBS` vs. `INAPP`), or mismatched package signing certificate."
        ],
        codeBlock: {
          language: "kotlin",
          filename: "PlayBillingV8Repository.kt",
          code: `// build.gradle.kts -> implementation("com.android.billingclient:billing-ktx:8.0.0")
val pendingParams = PendingPurchasesParams.newBuilder()
    .enableOneTimeProducts()
    .enablePrepaidPlans()
    .build()

val billingClient = BillingClient.newBuilder(context)
    .setListener(purchasesUpdatedListener)
    .enablePendingPurchases(pendingParams)
    .enableAutoServiceReconnection()
    .build()

fun fetchSubscriptions(productIds: List<String>, onLoaded: (List<ProductDetails>) -> Unit) {
    val productList = productIds.map { id ->
        QueryProductDetailsParams.Product.newBuilder()
            .setProductId(id)
            .setProductType(BillingClient.ProductType.SUBS)
            .build()
    }
    val params = QueryProductDetailsParams.newBuilder()
        .setProductList(productList)
        .build()

    billingClient.queryProductDetailsAsync(params) { billingResult, queryResult ->
        if (billingResult.responseCode != BillingClient.BillingResponseCode.OK) {
            return@queryProductDetailsAsync
        }
        // Diagnose misconfigured or unactivated Play Console SKUs in Closed Testing
        queryResult.unfetchedProductList.forEach { unfetched ->
            Log.w("BillingV8", "Unfetched SKU=\${unfetched.productId} code=\${unfetched.statusCode}")
        }
        onLoaded(queryResult.productDetailsList)
    }
}`
        }
      },
      {
        id: "upgrading-revenuecat-flutter-expo-and-unity-plugins",
        heading: "Upgrading RevenueCat, Flutter, Expo & Unity Billing Plugins",
        paragraphs: [
          "Indie developers rarely fail PBL 8 migration in hand-written Kotlin—they fail because a cross-platform wrapper or ad mediation SDK quietly pulls an older `com.android.billingclient:billing:6.x` or `7.x` transitive dependency into the final `.aab`. Play Console inspects the compiled bytecode inside your bundle, so even one transitive reference triggers a compliance blocker.",
          "Follow this deterministic four-step dependency upgrade sequence before generating your release bundle."
        ],
        numberedSteps: [
          {
            title: "Bump Your Primary Billing SDK Wrapper to a PBL 8 Release",
            detail: "Upgrade RevenueCat (`purchases-android` 9.x+ / latest `react-native-purchases` or `purchases_flutter`), Flutter `in_app_purchase_android`, Expo/React Native `react-native-iap` / `expo-iap`, or Unity In-App Purchasing to a release explicitly targeting PBL 8."
          },
          {
            title: "Audit the Resolved Gradle Dependency Graph",
            detail: "Run `./gradlew :app:dependencies --configuration releaseRuntimeClasspath | grep billingclient` and confirm only `8.0.0` (or newer) appears across every subproject."
          },
          {
            title: "Remove Deprecated Custom Reconnection & History Wrappers",
            detail: "Delete legacy `queryPurchaseHistoryAsync` restore buttons and rely on `queryPurchasesAsync` for active entitlements plus your backend Real-Time Developer Notifications (RTDN) ledger."
          },
          {
            title: "Test Pending & Slow-Card Flows Before Track Promotion",
            detail: "Enable the Play Billing license-tester card menu (`Test card, always approves`, `Slow test card`, `Test card, always declines`) to confirm your UI never unlocks premium features before `PurchaseState.PURCHASED`."
          }
        ]
      },
      {
        id: "closed-testing-license-tester-verification-without-paywall-traps",
        heading: "Verifying PBL 8 in Closed Testing Without Triggering Review Traps",
        paragraphs: [
          "Google Play only allows end-to-end Play Billing purchases on builds signed with your Play App Signing key and distributed through an active Play Console track (Internal, Closed, or Open). Local unsigned APKs or mismatched `applicationId` builds return `ITEM_UNAVAILABLE` and hide real paywall crashes.",
          "During your mandatory 14-day Closed Testing window on a Personal Play Console account, configure your own QA email (`qa@example.com`) under **Play Console > Setup > License testing** so sandbox renewals finish in 5 minutes without charging real cards, while keeping regular testers able to evaluate free core features without hitting a hard paywall wall. With GOOtester ($6 Basic for 12 human testers/14d, $12 Standard for 15 testers/16d, $20 Premium for 25 testers/24d), consenting human testers opt in via `gootester-community@googlegroups.com` on your live Play-signed Closed Testing track, and Standard/Premium plans add strictly separate ARM64 physical-device ADB QA to verify zero `BillingClient` binder crashes or ANRs. Google Play makes all Production Access and policy decisions independently, and GOOtester starts your testing clock only after verifying your Closed Testing track is live."
        ],
        callout: {
          tone: "warning",
          title: "Acknowledge Every Purchase Within 3 Days—Even in Sandbox",
          body: "Unacknowledged one-time purchases and subscriptions auto-refund after 3 days (and within minutes in license-tester sandbox mode). Always verify server-side acknowledgement (`acknowledgePurchase` or `consumeAsync`) via Play Developer API before closing out Closed Testing."
        },
        bullets: [
          "Display billing period, trial end date, and exact local currency price returned by `ProductDetails.subscriptionOfferDetails`—never hardcode `$4.99` strings.",
          "Verify `unfetchedProductList` is empty across multiple countries by enabling All Countries on your Closed Testing track.",
          "Provide working reviewer credentials (`reviewer@example.com`) in App Access if core screens sit behind authentication.",
          "Ship at least one incremental `versionCode` update during Closed Testing if telemetry reveals paywall rendering or restore-purchase friction."
        ]
      }
    ],
    checklist: [
      "Upgrade `com.android.billingclient:billing-ktx` (or RevenueCat/Flutter/Expo/Unity SDK wrapper) to Play Billing Library `8.0.0+`.",
      "Run `./gradlew :app:dependencies --configuration releaseRuntimeClasspath` to confirm zero transitive PBL 6 or PBL 7 modules remain.",
      "Replace all `SkuDetails` and `queryPurchaseHistoryAsync` usages and parse `QueryProductDetailsResult` + `unfetchedProductList`.",
      "Pass explicit `PendingPurchasesParams` and remove conflicting manual reconnect loops if enabling `enableAutoServiceReconnection()`.",
      "Verify accelerated license-tester sandbox renewals, pending purchases, and backend purchase acknowledgement on a Play-signed Closed Testing track.",
      "Bind `gootester-community@googlegroups.com` with All Countries enabled so 12+ real testers can validate your PBL 8 release across 14 consecutive days."
    ],
    faqs: [
      {
        question: "Will Google Play remove my already-published production app if I miss the Play Billing Library 8 deadline?",
        answer: "Existing production builds remain installed for current users, but Google Play blocks you from publishing any new app update—including critical bug fixes or security patches—until your release `.aab` upgrades to a supported Play Billing Library version."
      },
      {
        question: "Why does `QueryProductDetailsResult.productDetailsList` return empty during Closed Testing?",
        answer: "Inspect `queryResult.unfetchedProductList` first. The most common causes are testing an unsigned local APK instead of a Play-signed Closed Testing download, forgetting to activate the subscription base plan in Play Console, or querying `INAPP` instead of `SUBS`."
      },
      {
        question: "Do I need to add every Closed Testing user to Play Console License Testing?",
        answer: "No. Only add your own QA and internal test accounts (e.g., `qa@example.com`) to Setup > License testing to simulate free sandbox charges. Regular human Closed Testing participants should explore your free onboarding and core flows without being forced to pay."
      },
      {
        question: "Does upgrading to Play Billing Library 8 guarantee Google Play Production Access approval?",
        answer: "No. Upgrading to PBL 8 satisfies Google Play's billing SDK policy requirement and prevents upload blocks, while Google Play evaluates overall app stability, engagement, and Production Access applications independently."
      }
    ],
    relatedSlugs: [
      "play-billing-v7-v8-license-testing-closed-track-guide",
      "play-integrity-api-standard-requests-migration-closed-testing",
      "target-api-36-android-16-google-play-closed-testing"
    ]
  },

  // ============================================================================
  // ARTICLE 95
  // ============================================================================
  {
    slug: "android-16-api-36-edge-to-edge-windowinsets-migration-guide",
    title: "Android 16 API 36 Edge-to-Edge Enforcement: Fix Inset Overlap",
    subtitle:
      "Android 16 removes the edge-to-edge opt-out flag completely. Fix clipped toolbars, bottom navigation bars, display cutouts, and IME keyboards across Jetpack Compose, XML Views, Flutter, and Capacitor.",
    directAnswer:
      "When your app targets Android 16 (API 36), `android:windowOptOutEdgeToEdgeEnforcement` is ignored and every activity renders behind system bars. Eliminate overlapped headers, bottom tabs, and keyboards by migrating to `enableEdgeToEdge()`, Compose `Modifier.safeDrawingPadding()` and `imePadding()`, XML `ViewCompat.setOnApplyWindowInsetsListener`, Flutter `SafeArea`, or Capacitor CSS safe-area insets verified on real handsets.",
    metaTitle: "Android 16 API 36 Edge-to-Edge Inset Fix Guide — GOOtester",
    metaDescription:
      "Fix overlapped navigation bars and IME keyboards on Android 16 (API 36) where edge-to-edge opt-out is removed across Compose, XML, Flutter & Capacitor.",
    category: "android-vitals-qa",
    categoryLabel: "Physical-Device QA & Android Vitals",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    readingTimeMinutes: 7,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Android 16 UI Systems & Multi-OEM Physical QA"
    },
    tags: [
      "android 16 api 36 edge to edge",
      "windowoptoutedgetoedgeenforcement removed",
      "jetpack compose safedrawingpadding imepadding",
      "viewcompat setonapplywindowinsetslistener xml",
      "flutter capacitor android 16 system bars",
      "physical device ui qa closed testing"
    ],
    heroImage: {
      src: "/assets/blog/android-16-api-36-edge-to-edge-windowinsets-migration-guide.svg",
      alt: "Side-by-side Android 16 phone wireframe showing clipped bottom navigation buttons before inset migration versus clean safeDrawingPadding layout after fixing WindowInsets",
      caption: "Android 16 (API 36) ignores theme opt-out flags—every screen must consume `WindowInsets` cleanly."
    },
    diagramImage: {
      src: "/assets/blog/android-16-api-36-edge-to-edge-windowinsets-migration-guide-diagram.svg",
      alt: "Android 16 WindowInsets anatomy mapping statusBars, displayCutout, ime keyboard, and navigationBars regions across Compose, XML Views, Flutter, and Capacitor WebViews",
      caption: "Mapping the four Android 16 inset zones (`statusBars`, `displayCutout`, `ime`, and `navigationBars`) to framework-safe padding APIs."
    },
    keyTakeaways: [
      "Android 15 (API 35) allowed a temporary theme escape hatch (`android:windowOptOutEdgeToEdgeEnforcement`), but targeting Android 16 (API 36) disables that attribute entirely on Android 16 devices.",
      "Unmigrated screens suffer untappable bottom CTAs trapped under the 3-button or gesture navigation bar, top AppBars colliding with punch-hole cameras, and text inputs hidden behind the soft keyboard.",
      "In Jetpack Compose, combine `enableEdgeToEdge()` with `Scaffold` `contentWindowInsets`, `Modifier.safeDrawingPadding()`, and `Modifier.imePadding()` without double-consuming insets.",
      "In XML Views, replace legacy `fitsSystemWindows` guesses with `ViewCompat.setOnApplyWindowInsetsListener` consuming `systemBars()`, `displayCutout()`, and `ime()` masks explicitly.",
      "Validating layouts across real multi-OEM Android 15/16 hardware during Closed Testing catches Samsung 3-button nav, Xiaomi cutout offsets, and 130% font-scale overlaps that emulators miss."
    ],
    sections: [
      {
        id: "why-android-16-api-36-removes-edge-to-edge-opt-out",
        heading: "Why API 36 Breaks Apps That Relied on the Android 15 Opt-Out Flag",
        paragraphs: [
          "When Android 15 (API 35) first introduced edge-to-edge enforcement, thousands of engineering teams bought time by adding `<item name=\"android:windowOptOutEdgeToEdgeEnforcement\">true</item>` to `themes.xml`. On **Android 16 (API 36)**, that escape hatch is deprecated and completely ignored for any app targeting `targetSdk = 36`.",
          "The failure mode is brutal during Google Play review and Closed Testing: your root layout stretches from pixel `y = 0` to the bottom physical screen edge, sliding primary submit buttons behind the Android 3-button navigation bar (`48dp` tall) and shoving back arrows directly underneath the clock or camera cutout. Reviewers flag untappable controls under Broken Functionality."
        ],
        table: {
          caption: "Framework-by-Framework Android 16 Edge-to-Edge Inset Fix Matrix",
          headers: ["UI Framework", "Root Cause on API 36", "Correct Android 16 Inset Implementation"],
          rows: [
            ["Jetpack Compose", "Custom top/bottom rows ignore `WindowInsets`", "Call `enableEdgeToEdge()`; use `Scaffold` padding + `Modifier.safeDrawingPadding()` + `imePadding()`"],
            ["Android XML Views", "Static margins collide with translucent system bars", "Use `ViewCompat.setOnApplyWindowInsetsListener` with `systemBars() or displayCutout() or ime()`"],
            ["Flutter", "Custom `Stack` headers or `resizeToAvoidBottomInset: false`", "Wrap content in `SafeArea`, read `MediaQuery.viewInsetsOf(context)`, set `SystemUiMode.edgeToEdge`"],
            ["Capacitor / Ionic", "Fixed `100vh` shell lacks Android inset injection", "Set `viewport-fit=cover`, use `100dvh` + `env(safe-area-inset-*)`, update Android WebView inset plugin"]
          ]
        }
      },
      {
        id: "jetpack-compose-and-xml-windowinsets-implementation",
        heading: "Clean Inset Handling in Jetpack Compose and Android XML Views",
        paragraphs: [
          "The golden rule of edge-to-edge engineering is **draw backgrounds behind system bars, pad interactive foreground content inside safe insets**. Scrollable `LazyColumn` or `RecyclerView` lists should set `clipToPadding = false` (or `contentPadding`) so items scroll smoothly underneath the translucent gesture bar while the final list item rests cleanly above it.",
          "Avoid the two classic bugs: (1) adding inset padding twice (once on a parent `Scaffold` and again on a child `Column`), which creates ugly double whitespace, and (2) forgetting `android:windowSoftInputMode=\"adjustResize\"` in `AndroidManifest.xml`, which prevents `WindowInsetsCompat.Type.ime()` from pushing chat composers or login fields above the keyboard."
        ],
        codeBlock: {
          language: "kotlin",
          filename: "EdgeToEdgeApi36Migration.kt",
          code: `// 1. Activity setup: call before super.onCreate / setContent
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        enableEdgeToEdge() // Works consistently from Android 10 through Android 16 (API 36)
        super.onCreate(savedInstanceState)
        setContent { AppRootScreen() }
    }
}

// 2. Jetpack Compose: safeDrawingPadding handles status + nav + cutout + IME safely
@Composable
fun CheckoutFormScreen(onSubmit: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .safeDrawingPadding() // Protects top cutout, bottom nav bar, and IME keyboard
            .padding(horizontal = 16.dp)
    ) {
        Text("Confirm Order", style = MaterialTheme.typography.headlineSmall)
        Spacer(modifier = Modifier.weight(1f))
        Button(onClick = onSubmit, modifier = Modifier.fillMaxWidth()) {
            Text("Continue")
        }
    }
}

// 3. XML Views: preserve original padding and apply systemBars + cutout + IME once
fun bindEdgeToEdgeInsets(rootView: View) {
    val initialTop = rootView.paddingTop
    val initialBottom = rootView.paddingBottom
    val initialLeft = rootView.paddingLeft
    val initialRight = rootView.paddingRight

    ViewCompat.setOnApplyWindowInsetsListener(rootView) { view, windowInsets ->
        val mask = WindowInsetsCompat.Type.systemBars() or
            WindowInsetsCompat.Type.displayCutout() or
            WindowInsetsCompat.Type.ime()
        val insets = windowInsets.getInsets(mask)
        view.setPadding(
            initialLeft + insets.left,
            initialTop + insets.top,
            initialRight + insets.right,
            initialBottom + insets.bottom
        )
        WindowInsetsCompat.CONSUMED
    }
}`
        }
      },
      {
        id: "flutter-capacitor-and-cross-platform-api-36-fixes",
        heading: "Fixing Flutter, React Native & Capacitor Layouts for API 36",
        paragraphs: [
          "Cross-platform runtimes need one extra verification pass because their native Android `MainActivity` wrapper controls whether system bar insets even reach Dart or JavaScript. Upgrading `compileSdk` and `targetSdk` to `36` without updating your framework shell leaves `env(safe-area-inset-bottom)` stuck at `0px` on Android WebViews.",
          "Execute these four checks before shipping an API 36 release candidate to your Closed Testing track."
        ],
        numberedSteps: [
          {
            title: "Delete `windowOptOutEdgeToEdgeEnforcement` From All Theme Files",
            detail: "Search `res/values*/themes.xml` and `styles.xml` for `windowOptOutEdgeToEdgeEnforcement` and remove it so Android 15 and Android 16 behave identically during local QA."
          },
          {
            title: "Audit Dark/Light Status Bar Icon Contrast",
            detail: "Call `WindowInsetsControllerCompat(window, window.decorView).isAppearanceLightStatusBars` (or `SystemBarStyle.auto` in `enableEdgeToEdge()`) so dark status icons never vanish on dark headers."
          },
          {
            title: "Upgrade Flutter / React Native / Capacitor Edge-to-Edge Plugins",
            detail: "Use `react-native-safe-area-context` with edge-to-edge enabled, Flutter's `SafeArea` + `SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge)`, or Capacitor's Android 15/16 edge-to-edge system-bar plugin."
          },
          {
            title: "Verify Dialogs, BottomSheets, and WebView Modals Separately",
            detail: "Modal bottom sheets and custom `DialogFragment` windows have independent `Window` instances—confirm their bottom confirm buttons clear 3-button navigation bars in portrait and landscape."
          }
        ]
      },
      {
        id: "physical-device-visual-qa-checks-for-closed-testing",
        heading: "Multi-OEM Physical-Device Visual QA During Closed Testing",
        paragraphs: [
          "Desktop previews and stock Pixel emulators default to gesture navigation (`24dp` bottom pill), which hides bugs that explode immediately on Samsung Galaxy or Motorola phones configured with classic **3-button navigation** (`48dp` opaque/translucent bar). Likewise, landscape mode with a left-side camera cutout shifts `insets.left` to `80px–120px`, clipping horizontal sidebars if you only read top and bottom insets.",
          "Running your 14-day Closed Testing window via GOOtester ($6 Basic = 12 human testers/14d, $12 Standard = 15 testers/16d, $20 Premium = 25 testers/24d) exposes your Play-signed API 36 `.aab` to real consenting humans via `gootester-community@googlegroups.com` across diverse screen sizes and OEM skins, while Standard and Premium plans run strictly separate ARM64 physical-device ADB QA to verify cold-start UI rendering, crash logs, and zero layout ANRs. Google Play makes all Production Access decisions independently, and GOOtester begins your clock only after verifying your Closed Testing track is live."
        ],
        callout: {
          tone: "info",
          title: "Test Both Navigation Modes With One ADB Toggle",
          body: "Before uploading your `.aab`, switch any physical Android 15/16 test handset between gesture and 3-button navigation using `adb shell cmd overlay enable com.android.internal.systemui.navbar.threebutton` and inspect every screen containing a sticky footer or text input."
        },
        bullets: [
          "Inspect every scrollable list at its final item to confirm the last row scrolls completely clear of the 3-button nav bar.",
          "Open the software keyboard on every authentication, search, and checkout screen to confirm the submit CTA stays visible.",
          "Rotate key screens into landscape to verify `displayCutout()` left/right horizontal insets protect side buttons.",
          "Bump Android system font size to `130%` and confirm fixed-height headers do not clip titles into the status bar."
        ]
      }
    ],
    checklist: [
      "Remove deprecated `android:windowOptOutEdgeToEdgeEnforcement` from all `themes.xml` and `styles.xml` resources.",
      "Invoke `enableEdgeToEdge()` in every Activity (or equivalent Flutter/RN/Capacitor shell hook) before `setContent` / `setContentView`.",
      "Apply `Modifier.safeDrawingPadding()` / `imePadding()` in Compose or `ViewCompat.setOnApplyWindowInsetsListener` in XML Views without double-padding.",
      "Set `android:windowSoftInputMode=\"adjustResize\"` and verify software keyboard behavior on every form screen.",
      "Test portrait, landscape cutout, dark mode, 130% font scale, and 3-button navigation mode on a physical Android 15/16 device.",
      "Validate your API 36 release across real multi-OEM testers via `gootester-community@googlegroups.com` and push an inset polish release if feedback surfaces any overlap."
    ],
    faqs: [
      {
        question: "Does `android:windowOptOutEdgeToEdgeEnforcement` still work if I target API 36 and run on Android 15?",
        answer: "Android 15 devices may still honor the legacy attribute temporarily, but Android 16 devices ignore it completely whenever `targetSdk = 36`. Because Google Play requires targeting API 36 for new submissions and updates on its annual API schedule, removing the opt-out and fixing insets is mandatory."
      },
      {
        question: "Why is my Jetpack Compose screen showing double padding at the bottom after enabling edge-to-edge?",
        answer: "Double padding happens when a parent `Scaffold` already consumes `navigationBars` via `innerPadding` and a child composable also adds `Modifier.navigationBarsPadding()` or `Modifier.safeDrawingPadding()`. Apply `Modifier.consumeWindowInsets(innerPadding)` on the child container so insets are consumed exactly once."
      },
      {
        question: "Why does `env(safe-area-inset-bottom)` stay `0px` inside my Capacitor Android 16 app?",
        answer: "Android System WebView does not always populate CSS `env(safe-area-inset-*)` automatically unless your native Activity forwards `WindowInsetsCompat` or uses an updated Capacitor Android edge-to-edge plugin alongside `viewport-fit=cover` in `index.html`."
      },
      {
        question: "Can edge-to-edge overlap cause a Google Play rejection during Closed Testing or Production review?",
        answer: "Yes. If Google Play's human reviewer or Pre-Launch crawler cannot tap a login, consent, or bottom navigation button because it sits underneath the 3-button navigation bar, your update can be rejected under Broken Functionality—and Google Play evaluates every review independently."
      }
    ],
    relatedSlugs: [
      "target-api-36-android-16-google-play-closed-testing",
      "android-16kb-page-size-february-2027-hard-block-ndk-migration",
      "android-15-target-sdk-35-16kb-page-size-closed-testing-checklist"
    ]
  },

  // ============================================================================
  // ARTICLE 96
  // ============================================================================
  {
    slug: "google-play-age-signals-api-significant-changes-compliance-2026",
    title: "Google Play Age Signals API & Minor Compliance Guide (2026)",
    subtitle:
      "Integrate com.google.android.play:age-signals for 2026 regional youth-safety laws: read privacy-preserving age brackets, enforce Play Console Significant Changes guardian approvals, and obey data-use limits.",
    directAnswer:
      "The Google Play Age Signals API (`com.google.android.play:age-signals`) lets Android apps comply with 2026 regional youth-safety laws without collecting raw birthdates or IDs. Call `AgeSignalsManager.checkAgeSignals()` to read coarse age ranges and `significantChangeStatus`, gate restricted features when guardian approval is pending or declined, report Significant Changes in Play Console, and never repurpose signals for advertising.",
    metaTitle: "Google Play Age Signals API & Minor Compliance — GOOtester",
    metaDescription:
      "Integrate Google Play Age Signals API for 2026 youth-safety laws: handle age brackets, Significant Changes approvals, and data limits in closed tests.",
    category: "policy-compliance",
    categoryLabel: "Play Console Policy & Compliance",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    readingTimeMinutes: 7,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Play Policy Compliance & Youth-Safety Architecture"
    },
    tags: [
      "google play age signals api",
      "com google android play age-signals",
      "significant changes play console minor compliance",
      "agesignalsmanager kotlin implementation",
      "family link guardian approval android",
      "youth safety age verification 2026"
    ],
    heroImage: {
      src: "/assets/blog/google-play-age-signals-api-significant-changes-compliance-2026.svg",
      alt: "Privacy-preserving Google Play Age Signals API flow returning coarse age brackets and Family Link guardian approval states without exposing raw user birthdates",
      caption: "Compliance without identity-document hoarding: handling coarse Play Age Signals brackets and guardian approvals."
    },
    diagramImage: {
      src: "/assets/blog/google-play-age-signals-api-significant-changes-compliance-2026-diagram.svg",
      alt: "State machine diagram showing VERIFIED, SUPERVISED, SUPERVISED_APPROVAL_PENDING, and SUPERVISED_APPROVAL_DENIED outcomes mapped to app feature gates and Play Console Significant Changes",
      caption: "Mapping `AgeSignalsVerificationStatus` and `SignificantChangeStatus` states to safe runtime feature gates."
    },
    keyTakeaways: [
      "Regional youth-safety and app-store accountability laws taking effect across 2026 require age-appropriate experiences and guardian consent for supervised minors—without forcing indie developers to store government IDs.",
      "Querying `AgeSignalsManagerFactory.create(context).checkAgeSignals(...)` returns coarse `ageLower()` / `ageUpper()` ranges, supervision status, and `significantChangeStatus` rather than exact birthdates.",
      "Whenever you add social chat, user-generated content, raised content ratings, or expanded data collection, you must report a **Significant Change** in Play Console so Google Play prompts guardians via Family Link.",
      "Google Play's Age Signals API Terms strictly prohibit using age-tier responses for ad targeting, behavioral profiling, cross-app tracking, or reselling user demographics.",
      "Always unit-test every approval state with `FakeAgeSignalsManager` locally and verify adult onboarding flows cleanly during 14-day Closed Testing via `gootester-community@googlegroups.com`."
    ],
    sections: [
      {
        id: "how-google-play-age-signals-api-works-in-2026",
        heading: "How the Play Age Signals API Replaces Raw Birthdate Collection",
        paragraphs: [
          "A wave of 2026 regional youth-safety statutes (including US state app-store accountability frameworks and international minor-protection mandates) requires apps offering social interaction, mature content, or commerce to verify age tiers and honor parental consent. Building your own ID-upload pipeline creates massive breach liability and conflicts with Google Play's Data Minimization principles.",
          "Google Play's **Age Signals API** (`com.google.android.play:age-signals`) offloads verification to the store layer. At runtime, your app receives an `AgeSignalsResult` containing a coarse age range (`ageLower()` to `ageUpper()`), an account status (`userStatus()`), an anonymous `installId()` for auditing re-approvals, and—when applicable—the guardian's `significantChangeStatus` (`APPROVED`, `PENDING`, or `DECLINED`). For users outside regulated jurisdictions or with unsupervised accounts where signals do not apply, fields return `null` safely."
        ],
        table: {
          caption: "Runtime Decision Matrix for Play Age Signals API Responses",
          headers: ["`userStatus()` / `significantChangeStatus`", "What It Means", "Required App Runtime Behavior"],
          rows: [
            ["`VERIFIED` (`ageLower >= 18`, `ageUpper == null`)", "Account verified as adult in a regulated region", "Unlock standard adult experience; do not store raw age in analytics"],
            ["`SUPERVISED` + `APPROVED`", "Minor account supervised via Family Link; changes approved", "Apply age-tier defaults for `ageLower..ageUpper`; restrict mature/chat features"],
            ["`SUPERVISED_APPROVAL_PENDING` / `PENDING`", "Guardian has not yet approved a Play Console Significant Change", "Gate the new or restricted features; show a calm waiting-for-parent screen"],
            ["`SUPERVISED_APPROVAL_DENIED` / `DECLINED`", "Guardian explicitly declined the app or significant change", "Keep restricted features locked; offer safe read-only mode or exit cleanly"],
            ["`UNKNOWN` or `null` fields", "Jurisdiction outside scope or user not verified yet", "Fall back to standard Play Console target-audience & neutral age gate rules"]
          ]
        }
      },
      {
        id: "kotlin-implementation-and-fakeagesignalsmanager-testing",
        heading: "Integrating `AgeSignalsManager` and Testing With `FakeAgeSignalsManager`",
        paragraphs: [
          "Never cache an `AgeSignalsResult` permanently across months—minors age into new tiers, and guardians can approve or revoke pending Significant Changes at any time via Family Link. Refresh signals at app cold start and whenever entering a gated social, messaging, or purchase flow, failing closed on restricted capabilities if a supervised user's approval is pending or denied.",
          "Because live responses depend on real regional Family Link accounts, Google ships `FakeAgeSignalsManager` inside the SDK so your CI tests and staging builds can deterministically exercise every status branch before you upload an `.aab`."
        ],
        codeBlock: {
          language: "kotlin",
          filename: "AgeComplianceGate.kt",
          code: `// build.gradle.kts -> implementation("com.google.android.play:age-signals:0.0.2") // use latest stable
import com.google.android.play.agesignals.AgeSignalsManagerFactory
import com.google.android.play.agesignals.AgeSignalsRequest
import com.google.android.play.agesignals.model.AgeSignalsVerificationStatus

enum class AccessTier { ADULT_FULL, MINOR_SAFE_MODE, AWAITING_GUARDIAN, RESTRICTED }

fun evaluateAgeCompliance(context: Context, onDecision: (AccessTier) -> Unit) {
    val manager = AgeSignalsManagerFactory.create(context.applicationContext)
    val request = AgeSignalsRequest.builder().build()

    manager.checkAgeSignals(request)
        .addOnSuccessListener { result ->
            val decision = when (result.userStatus()) {
                AgeSignalsVerificationStatus.SUPERVISED_APPROVAL_PENDING ->
                    AccessTier.AWAITING_GUARDIAN
                AgeSignalsVerificationStatus.SUPERVISED_APPROVAL_DENIED ->
                    AccessTier.RESTRICTED
                AgeSignalsVerificationStatus.SUPERVISED ->
                    AccessTier.MINOR_SAFE_MODE
                AgeSignalsVerificationStatus.VERIFIED -> {
                    val lower = result.ageLower() ?: 0
                    if (lower >= 18) AccessTier.ADULT_FULL else AccessTier.MINOR_SAFE_MODE
                }
                else -> AccessTier.MINOR_SAFE_MODE // Fail safe when status is UNKNOWN
            }
            onDecision(decision)
        }
        .addOnFailureListener {
            // Transient Play Services failure: apply conservative default, retry next foreground
            onDecision(AccessTier.MINOR_SAFE_MODE)
        }
}`
        }
      },
      {
        id: "reporting-significant-changes-in-play-console",
        heading: "Reporting 'Significant Changes' in Play Console Without Breaking Users",
        paragraphs: [
          "Under Google Play's youth-safety architecture, **Significant Changes** are cumulative milestones declared in Play Console whenever an update materially alters risk for supervised minors—such as adding open user-to-user messaging, introducing generative AI companions, raising your IARC age rating, or expanding personal-data collection.",
          "Follow this four-step compliance workflow whenever shipping material feature expansions."
        ],
        numberedSteps: [
          {
            title: "Classify Whether Your Release Introduces a Significant Change",
            detail: "Audit every release diff for new social/UGC surfaces, monetization loops, AI generation, or data-sharing changes that alter what a parent originally approved."
          },
          {
            title: "Submit the Significant Change Notice in Play Console",
            detail: "Declare the change clearly in Play Console's Age Signals / App Content section alongside updated Data Safety and IARC questionnaires so Family Link can notify guardians accurately."
          },
          {
            title: "Gate New Features Behind `significantChangeStatus` & Approval Dates",
            detail: "Check `significantChangeStatus` (and `mostRecentApprovalDate()` when comparing against your feature's launch timestamp) so supervised minors never access unapproved features while status is `PENDING` or `DECLINED`."
          },
          {
            title: "Enforce Strict Purpose Limitation Across Your Backend",
            detail: "Log only ephemeral compliance enforcement decisions—never join `ageLower()` / `ageUpper()` with advertising IDs, analytics cohorts, CRM profiles, or third-party data brokers."
          }
        ]
      },
      {
        id: "data-use-limits-and-closed-testing-verification",
        heading: "Strict Data-Use Limits & Validating Age Gates During Closed Testing",
        paragraphs: [
          "A common compliance trap is forwarding `ageLower()` and `ageUpper()` into Firebase Analytics user properties, Mixpanel segments, or ad-mediation bid requests. Google Play's Age Signals API Terms strictly limit usage to **providing age-appropriate experiences and legal minor-protection compliance**. Repurposing those signals for marketing or ad optimization violates policy and puts your developer account at risk.",
          "During your 14-day Closed Testing cycle, verify that adult testers outside regulated test states do not get trapped on an infinite spinner when `userStatus()` returns `null`, and document demo test behavior cleanly in App Access (`reviewer@example.com`). With GOOtester ($6 Basic = 12 human testers/14d, $12 Standard = 15 testers/16d, $20 Premium = 25 testers/24d), consenting adult human testers validate your live Play-signed build via `gootester-community@googlegroups.com`, while Standard and Premium tiers run strictly separate ARM64 physical-device ADB QA to verify zero Play Services IPC exceptions or startup crashes. Google Play makes all compliance and Production Access decisions independently, and GOOtester starts your clock only after verifying your Closed Testing track is live."
        ],
        callout: {
          tone: "warning",
          title: "Never Log or Monetize Play Age Signals Values",
          body: "Strip `ageLower`, `ageUpper`, and `userStatus` from Crashlytics custom keys, analytics payloads, and ad-SDK targeting parameters. Treat them strictly as in-memory compliance flags."
        },
        bullets: [
          "Handle `null` / `UNKNOWN` fields gracefully so users in non-regulated jurisdictions experience zero onboarding friction.",
          "Include an in-app explanation screen for `SUPERVISED_APPROVAL_PENDING` explaining how a guardian approves access in Google Family Link.",
          "Align your Play Console Target Audience & Content declaration, CSAE Child Safety Standards form, and Privacy Policy (`support@example.com`) with your runtime age gates.",
          "Write instrumentation tests using `FakeAgeSignalsManager` covering all four verification states before uploading each release `.aab`."
        ]
      }
    ],
    checklist: [
      "Add `com.google.android.play:age-signals` and query `AgeSignalsManager.checkAgeSignals()` at cold start and gated feature entry.",
      "Implement explicit runtime handling for `VERIFIED`, `SUPERVISED`, `SUPERVISED_APPROVAL_PENDING`, `SUPERVISED_APPROVAL_DENIED`, and `UNKNOWN`/`null`.",
      "Gate material new social, AI, or rated features behind `significantChangeStatus` and declare Significant Changes in Play Console.",
      "Verify zero `ageLower`/`ageUpper` values leak into analytics events, Crashlytics metadata, or ad-targeting requests.",
      "Exercise all verification states locally using `FakeAgeSignalsManager` unit/instrumentation tests.",
      "Validate real adult onboarding and error-free Play Services IPC on a live Closed Testing track (`gootester-community@googlegroups.com`)."
    ],
    faqs: [
      {
        question: "Do all Android apps have to integrate the Google Play Age Signals API in 2026?",
        answer: "Integration depends on whether your app serves features regulated under applicable regional youth-safety laws (such as social interaction, user-generated content, mature themes, or supervised-minor consent requirements). Utility apps without restricted features should still review Play Console's Age Signals notices carefully."
      },
      {
        question: "Does the Play Age Signals API give me the user's exact birthday?",
        answer: "No. By design, the API preserves privacy by returning coarse age brackets (`ageLower()` and `ageUpper()`) and supervision/approval statuses rather than exact birthdates or identity documents."
      },
      {
        question: "What happens if I ship a new chat feature without declaring a Significant Change in Play Console?",
        answer: "Supervised minor accounts may bypass required guardian re-approval under regional youth-safety laws, exposing your app to Play Policy enforcement or removal. Always report material changes affecting minors in Play Console and gate them on `significantChangeStatus`."
      },
      {
        question: "Will integrating Play Age Signals guarantee Production Access approval on a personal developer account?",
        answer: "No. Age Signals compliance prevents youth-safety policy violations, while Google Play evaluates your 14-day Closed Testing quality, stability, and Production Access eligibility independently."
      }
    ],
    relatedSlugs: [
      "google-play-child-safety-standards-csae-declaration-social-apps",
      "google-play-high-risk-behavior-associated-account-ban-prevention",
      "play-integrity-api-standard-requests-migration-closed-testing"
    ]
  },

  // ============================================================================
  // ARTICLE 97
  // ============================================================================
  {
    slug: "play-integrity-api-standard-requests-migration-closed-testing",
    title: "Migrate to Standard Play Integrity API Before Production Access",
    subtitle:
      "Replace retired SafetyNet and high-latency Classic Integrity calls with StandardIntegrityManager: warm up token providers, bind Play App Signing keys, and avoid locking out real closed testers.",
    directAnswer:
      "Migrating to Standard Play Integrity (`StandardIntegrityManager`) splits token attestation into a background `prepareIntegrityToken()` warm-up and near-instant `tokenProvider.request()` calls bound to a SHA-256 `requestHash`. Link your Google Cloud project in Play Console, verify Play App Signing digests server-side, and run monitor-only verdict logging during early Closed Testing to prevent locking out genuine testers.",
    metaTitle: "Standard Play Integrity API Migration Guide — GOOtester",
    metaDescription:
      "Migrate off SafetyNet and Classic requests to Standard Play Integrity API: warm up StandardIntegrityManager, bind app signing, and test closed tracks.",
    category: "android-vitals-qa",
    categoryLabel: "Physical-Device QA & Android Vitals",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    readingTimeMinutes: 7,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "App Integrity, Anti-Abuse & Release Security"
    },
    tags: [
      "standard play integrity api migration",
      "standardintegritymanager prepareintegritytoken",
      "safetynet deprecated play integrity",
      "play integrity closed testing verdict",
      "meets_device_integrity vs strong_integrity",
      "play app signing integrity sha256"
    ],
    heroImage: {
      src: "/assets/blog/play-integrity-api-standard-requests-migration-closed-testing.svg",
      alt: "Two-phase Standard Play Integrity API pipeline separating background prepareIntegrityToken warm-up from low-latency SHA-256 requestHash backend verification",
      caption: "Standard Play Integrity separates slow network warm-up from instant per-action attestation tokens."
    },
    diagramImage: {
      src: "/assets/blog/play-integrity-api-standard-requests-migration-closed-testing-diagram.svg",
      alt: "Decision tree comparing PLAY_RECOGNIZED closed-track installs against sideloaded UNRECOGNIZED_VERSION debug APKs and showing how to avoid false-positive tester lockouts",
      caption: "How Play Integrity verdicts differ between local debug APKs, Play-installed Closed Testing tracks, and rooted devices."
    },
    keyTakeaways: [
      "Legacy SafetyNet Attestation is fully retired, and Classic Play Integrity requests add costly network round-trips to every protected API call—Google recommends **Standard Play Integrity** for almost all actions.",
      "Standard requests split execution into two phases: call `prepareIntegrityToken()` once at startup (strictly within the 5 calls/minute per-app-instance limit), then invoke `tokenProvider.request()` instantaneously per sensitive action.",
      "Always bind a SHA-256 `requestHash` of the HTTP request payload so intercepted integrity tokens cannot be replayed against different endpoints or accounts.",
      "Never block real Closed Testing participants on `MEETS_STRONG_INTEGRITY` or `UNRECOGNIZED_VERSION` without first verifying verdicts on Play-signed Closed Track downloads in monitor-only mode.",
      "Handle `INTEGRITY_TOKEN_PROVIDER_INVALID` (`-19`) gracefully by re-warming the provider rather than crashing or permanently banning legitimate testers."
    ],
    sections: [
      {
        id: "safetynet-and-classic-vs-standard-play-integrity",
        heading: "Why Standard Play Integrity Beats Classic Requests in Production",
        paragraphs: [
          "Indie apps integrating AI endpoints, freemium quotas, referral rewards, or cloud backends need cryptographic proof that traffic comes from an unmodified Play-installed binary on a genuine Android device. With SafetyNet Attestation shut down, teams still running Classic Play Integrity (`IntegrityManager.requestIntegrityToken`) pay a heavy UX penalty: every sign-in or checkout waits 400 ms–1,500 ms for a full round-trip to Google's attestation servers.",
          "**Standard Play Integrity** (`StandardIntegrityManager`) solves that bottleneck. You warm up a `StandardIntegrityTokenProvider` once during app startup (or before entering a sensitive screen), caching attested cryptographic state on-device. When the user taps Submit, generating a token bound to your SHA-256 `requestHash` completes locally in milliseconds."
        ],
        table: {
          caption: "Attestation Architecture Comparison: SafetyNet vs. Classic vs. Standard Play Integrity",
          headers: ["Capability", "SafetyNet (Retired)", "Classic Play Integrity", "Standard Play Integrity"],
          rows: [
            ["Status in 2026–2027", "Decommissioned / broken", "Legacy / high-value one-off only", "Recommended default for active apps"],
            ["Per-Action Latency", "High (network round-trip)", "High (network call every request)", "Near-instant after `prepareIntegrityToken()`"],
            ["Replay Protection", "Server nonce", "Base64 nonce string", "SHA-256 `requestHash` bound to request body"],
            ["Provider Expiration Handling", "N/A", "N/A", "Re-prepare on `INTEGRITY_TOKEN_PROVIDER_INVALID` (`-19`)"],
            ["Warm-Up Rate Limit", "N/A", "Daily project quota", "Max 5 `prepareIntegrityToken()` calls/min per app instance"]
          ]
        }
      },
      {
        id: "standardintegritymanager-kotlin-warm-up-and-request-hash",
        heading: "Implementing `StandardIntegrityManager` With Automatic Provider Recovery",
        paragraphs: [
          "Keep a single long-lived holder (e.g., an application-scoped singleton) that caches the `StandardIntegrityTokenProvider`. Never call `prepareIntegrityToken()` inside a Compose recomposition or button click listener—exceeding 5 warm-up calls per minute per app instance triggers rate-limit errors.",
          "Your backend must call Google Play's `decodeIntegrityToken` REST endpoint using a Google Cloud service account, then verify three fields strictly: `requestDetails.requestPackageName`, `requestDetails.requestHash` (matching the exact canonical request payload), and `appIntegrity.appRecognitionVerdict`."
        ],
        codeBlock: {
          language: "kotlin",
          filename: "StandardIntegrityGate.kt",
          code: `// build.gradle.kts -> implementation("com.google.android.play:integrity:1.4.0")
import com.google.android.play.core.integrity.IntegrityManagerFactory
import com.google.android.play.core.integrity.StandardIntegrityException
import com.google.android.play.core.integrity.StandardIntegrityManager
import com.google.android.play.core.integrity.model.StandardIntegrityErrorCode
import kotlinx.coroutines.tasks.await
import java.security.MessageDigest

class PlayIntegrityClient(context: Context, private val cloudProjectNumber: Long) {
    private val manager = IntegrityManagerFactory.createStandard(context.applicationContext)
    @Volatile private var provider: StandardIntegrityManager.StandardIntegrityTokenProvider? = null

    suspend fun warmUp() {
        val request = StandardIntegrityManager.PrepareIntegrityTokenRequest.builder()
            .setCloudProjectNumber(cloudProjectNumber)
            .build()
        provider = manager.prepareIntegrityToken(request).await()
    }

    suspend fun requestTokenForPayload(canonicalPayload: String): String {
        val hashHex = MessageDigest.getInstance("SHA-256")
            .digest(canonicalPayload.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }

        val activeProvider = provider ?: run { warmUp(); provider!! }
        val tokenReq = StandardIntegrityManager.StandardIntegrityTokenRequest.builder()
            .setRequestHash(hashHex)
            .build()

        return try {
            activeProvider.request(tokenReq).await().token()
        } catch (ex: StandardIntegrityException) {
            if (ex.errorCode == StandardIntegrityErrorCode.INTEGRITY_TOKEN_PROVIDER_INVALID) {
                warmUp()
                provider!!.request(tokenReq).await().token()
            } else {
                throw ex
            }
        }
    }
}`
        }
      },
      {
        id: "binding-play-app-signing-and-closed-track-verdicts",
        heading: "Binding Play App Signing & Reading Closed-Testing Track Verdicts",
        paragraphs: [
          "One of the most frequent Closed Testing bugs happens when developers link the wrong Google Cloud project number or test against a sideloaded debug build and wonder why `appRecognitionVerdict` returns `UNRECOGNIZED_VERSION`. Google Play only issues `PLAY_RECOGNIZED` when the APK was signed by Google's cloud Play App Signing key AND installed via the Google Play Store app (including Internal, Closed, and Open Testing tracks).",
          "Follow these four setup steps before shipping your integrity-protected build to testers."
        ],
        numberedSteps: [
          {
            title: "Link Your Cloud Project in Play Console App Integrity",
            detail: "Open Play Console > Release > App integrity > Play Integrity API, link the exact Google Cloud project whose numeric `cloudProjectNumber` you pass to `PrepareIntegrityTokenRequest`, and enable the Play Integrity API in Cloud Console."
          },
          {
            title: "Verify Cloud App Signing SHA-256 Digests on Your Server",
            detail: "Match `appIntegrity.certificateSha256Digest` against the App Signing key certificate in Play Console > Setup > App signing—never against your local upload keystore SHA-256."
          },
          {
            title: "Use Play Console 'Test Responses' for QA Without Hardcoding Bypasses",
            detail: "Configure custom test verdict responses under Play Console > App integrity > Test responses for your QA email (`qa@example.com`) instead of shipping insecure `if (BuildConfig.DEBUG)` server bypasses."
          },
          {
            title: "Run Monitor-Only Verdict Telemetry During Days 1–5 of Closed Testing",
            detail: "Log `appRecognitionVerdict`, `deviceRecognitionVerdict`, and `accountDetails.appLicensingVerdict` on your backend before turning on hard blocks so you catch misconfigured project IDs without locking out testers."
          }
        ]
      },
      {
        id: "preventing-false-positive-tester-lockouts",
        heading: "Preventing False-Positive Lockouts for Genuine Human Testers",
        paragraphs: [
          "Overly aggressive Play Integrity enforcement during Closed Testing quietly destroys tester engagement—and can trigger Google Play's 'More testing required' rejection because real testers get stuck on an unhelpful 'Security check failed' modal. Requiring `MEETS_STRONG_INTEGRITY` on every screen locks out legitimate older Android devices lacking recent hardware-backed security patches, while rejecting transient `NETWORK_ERROR` or `PLAY_SERVICES_NOT_FOUND` failures permanently punishes users on flaky mobile data.",
          "Require `MEETS_DEVICE_INTEGRITY` + `PLAY_RECOGNIZED` for normal write endpoints, reserve `MEETS_STRONG_INTEGRITY` strictly for high-value financial or anti-cheat actions, and show Play's built-in `showDialog()` remediation prompt (`GET_LICENSED` / `CLOSE_UNKNOWN_ACCESS_RISK`) when appropriate. When validating your 14-day Closed Testing cycle on GOOtester ($6 Basic = 12 human testers/14d, $12 Standard = 15 testers/16d, $20 Premium = 25 testers/24d), consenting human testers install your genuine Play-signed build directly from Google Play via `gootester-community@googlegroups.com`—returning authentic `PLAY_RECOGNIZED` verdicts—while Standard and Premium tiers keep automated ARM64 physical-device ADB QA strictly separated so sideloaded ADB smoke runs never pollute your human Play Store telemetry. Google Play makes all Production Access decisions independently, and GOOtester's clock starts only after verified Closed Testing track setup."
        ],
        callout: {
          tone: "info",
          title: "Never Treat Client-Side Verdict Decoding as Secure",
          body: "Standard Play Integrity tokens are encrypted by Google's servers specifically so your Android client cannot read or tamper with them. Always forward the opaque token over HTTPS to your own backend (Cloudflare Worker, Cloud Run, or Supabase Edge Function) to call `decodeIntegrityToken`."
        },
        bullets: [
          "Confirm `appLicensingVerdict == LICENSED` only on Play-installed builds (including Closed Testing opt-ins) and fall back cleanly during Play Console Pre-Launch checks.",
          "Implement exponential backoff on transient `TOO_MANY_REQUESTS` (`-8`) or `NETWORK_ERROR` (`-3`) exceptions instead of hard-failing app launch.",
          "Ensure Google Play's human reviewer (`reviewer@example.com` in App Access) can complete core flows cleanly even on Google's automated review test devices.",
          "Request a daily quota increase in Play Console > App integrity well before Production launch if your app anticipates more than 10,000 standard requests per day."
        ]
      }
    ],
    checklist: [
      "Migrate all legacy SafetyNet and Classic Integrity calls to `StandardIntegrityManager` (`com.google.android.play:integrity`).",
      "Call `prepareIntegrityToken()` once at app warm-up (respecting the 5/min per-instance limit) and recover automatically on `INTEGRITY_TOKEN_PROVIDER_INVALID` (`-19`).",
      "Bind a canonical SHA-256 `requestHash` to every protected API call and verify `requestPackageName` + `requestHash` server-side.",
      "Link the exact Google Cloud Project Number in Play Console > App integrity and validate against Play App Signing's SHA-256 certificate digest.",
      "Use `MEETS_DEVICE_INTEGRITY` (not overly strict `MEETS_STRONG_INTEGRITY`) for general flows and log verdicts in monitor-only mode across early Closed Testing days.",
      "Validate real Play-signed installs via `gootester-community@googlegroups.com` while keeping automated ADB smoke tests strictly isolated from Play Store opt-ins."
    ],
    faqs: [
      {
        question: "Do Closed Testing installs return `PLAY_RECOGNIZED` from the Standard Play Integrity API?",
        answer: "Yes. Any build uploaded to Google Play's Internal, Closed, or Open Testing tracks, signed by Play App Signing, and installed through the Google Play Store app returns `PLAY_RECOGNIZED` and `LICENSED` just like Production installs."
      },
      {
        question: "Why am I seeing `INTEGRITY_TOKEN_PROVIDER_INVALID` (`-19`) in production logs?",
        answer: "Prepared `StandardIntegrityTokenProvider` instances expire periodically or after Play Services updates. Catch `StandardIntegrityErrorCode.INTEGRITY_TOKEN_PROVIDER_INVALID`, call `prepareIntegrityToken()` again, and retry the token request transparently."
      },
      {
        question: "Should I block users who fail `MEETS_STRONG_INTEGRITY` during Closed Testing?",
        answer: "Generally no. `MEETS_STRONG_INTEGRITY` requires hardware-backed attestation and recent OEM security patch levels, which excludes many genuine budget and older Android handsets. Use `MEETS_DEVICE_INTEGRITY` for standard endpoints and step-up checks only where strictly warranted."
      },
      {
        question: "Will migrating to Standard Play Integrity guarantee Production Access approval?",
        answer: "No. Standard Play Integrity strengthens your backend security and prevents false tester lockouts, while Google Play evaluates overall app readiness and Production Access applications independently."
      }
    ],
    relatedSlugs: [
      "securing-ai-api-keys-play-integrity-firebase-app-check",
      "google-play-billing-library-8-migration-guide-2026-deadline",
      "google-play-high-risk-behavior-associated-account-ban-prevention"
    ]
  },

  // ============================================================================
  // ARTICLE 98
  // ============================================================================
  {
    slug: "replace-read-call-log-sms-permissions-credential-manager-play-store",
    title: "Replace SMS & Call Log Permissions with Credential Manager",
    subtitle:
      "Stop Google Play Console rejections for READ_CALL_LOG and READ_SMS verification loops: strip transitive manifest permissions and migrate cleanly to Credential Manager, Digital Credentials, and SMS Retriever.",
    directAnswer:
      "Google Play strictly prohibits declaring `READ_CALL_LOG`, `READ_SMS`, or `RECEIVE_SMS` for account or OTP verification unless your app is a default Phone or SMS handler. Remove those permissions from every active track (including merged library manifests) and migrate to Android Credential Manager passkeys, the Digital Credentials API, or zero-permission SMS Retriever and SMS User Consent APIs.",
    metaTitle: "Replace READ_SMS & READ_CALL_LOG on Play Store — GOOtester",
    metaDescription:
      "Remove restricted READ_CALL_LOG and READ_SMS permissions to stop Play Console rejections: migrate to Credential Manager, Digital Credentials & SMS APIs.",
    category: "play-console-troubleshooting",
    categoryLabel: "Play Console Setup & Error Troubleshooting",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    readingTimeMinutes: 7,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Permissions Policy & Modern Android Auth"
    },
    tags: [
      "replace read_call_log google play policy",
      "remove read_sms permission play console rejection",
      "android credential manager passkey google sign in",
      "sms retriever api zero permission otp",
      "digital credentials api android verification",
      "permissions declaration form play console"
    ],
    heroImage: {
      src: "/assets/blog/replace-read-call-log-sms-permissions-credential-manager-play-store.svg",
      alt: "Migration path replacing rejected READ_SMS and READ_CALL_LOG manifest permissions with Android Credential Manager passkeys, Digital Credentials API, and SMS Retriever",
      caption: "Eliminating restricted SMS and Call Log permissions ends Play Console Permissions Declaration rejections."
    },
    diagramImage: {
      src: "/assets/blog/replace-read-call-log-sms-permissions-credential-manager-play-store-diagram.svg",
      alt: "Authentication architecture diagram comparing blocked manifest permission requests against zero-permission Credential Manager and 11-character hashed SMS Retriever flows",
      caption: "How Credential Manager and SMS Retriever deliver seamless zero-permission sign-in without triggering Play Console policy blocks."
    },
    keyTakeaways: [
      "Google Play's SMS and Call Log Permissions Policy explicitly disqualifies phone-number flash-call verification (`READ_CALL_LOG`) and inbox OTP scraping (`READ_SMS` / `RECEIVE_SMS`) as valid permission use cases.",
      "Third-party auth, fintech, and analytics SDKs frequently inject restricted permissions via Gradle manifest merging—always audit your compiled `.aab` with `aapt2 dump permissions` or `tools:node=\"remove\"`.",
      "Migrate primary login to **Android Credential Manager** (`androidx.credentials:credentials`) for passkeys and Google Sign-In, or use the **Digital Credentials API** for cryptographically verified identity attributes.",
      "If SMS OTP remains required by legacy backends, use the zero-permission **SMS Retriever API** (with your Play App Signing 11-character hash) or **SMS User Consent API** instead of `READ_SMS`.",
      "Play Console scans **every active track** (Internal, Closed, Open, and Production)—an old draft APK carrying `READ_SMS` on an unused Internal track will still reject your new Closed Testing upload."
    ],
    sections: [
      {
        id: "why-google-play-rejects-read-call-log-and-read-sms",
        heading: "Why Google Play Rejects SMS & Call Log Verification Permissions",
        paragraphs: [
          "Every week, indie developers receive an automated Play Console rejection stating their Permissions Declaration Form failed review for `READ_CALL_LOG`, `PROCESS_OUTGOING_CALLS`, `READ_SMS`, or `RECEIVE_SMS`. Under Google Play's tightened Permissions Policy, requesting raw call-log or SMS inbox access is restricted almost exclusively to apps registered as the user's **default Phone or SMS handler** plus a tiny set of approved exceptions like Caller ID or spam blocking.",
          "Account verification, missed-call / flash-call phone validation, and automated OTP scraping are **explicitly disallowed**. Even if you write a detailed justification on the Permissions Declaration Form, Google Play rejects the release because privacy-preserving, zero-permission platform APIs already cover those exact workflows."
        ],
        table: {
          caption: "Policy-Compliant Replacements for Restricted SMS & Call Log Permissions",
          headers: ["Prohibited Legacy Pattern", "Permissions Triggering Rejection", "Play-Compliant Zero-Permission API"],
          rows: [
            ["Auto-reading SMS OTP codes", "`READ_SMS`, `RECEIVE_SMS`", "**SMS Retriever API** (11-char app hash) or **SMS User Consent API**"],
            ["Missed-call / flash-call verification", "`READ_CALL_LOG`, `READ_PHONE_STATE`", "**Credential Manager** (Passkeys / Sign-In) or **SMS Retriever API**"],
            ["Verified identity or phone attributes", "`READ_CALL_LOG`, `READ_SMS`", "**Digital Credentials API** via Credential Manager"],
            ["Passwordless cross-device login", "`RECEIVE_SMS` fallback", "**Credential Manager** (`androidx.credentials`) Passkeys + Google ID"]
          ]
        }
      },
      {
        id: "stripping-manifest-permissions-and-implementing-credential-manager",
        heading: "Stripping Transitive Permissions & Migrating to Credential Manager + SMS Retriever",
        paragraphs: [
          "Start by eliminating every direct and transitive declaration of `READ_SMS`, `RECEIVE_SMS`, and `READ_CALL_LOG` from your merged manifest. Adding `tools:node=\"remove\"` guarantees that a third-party auth or KYC library cannot silently re-inject a rejected permission during Gradle manifest merging.",
          "Next, adopt `CredentialManager` for frictionless passkeys and Google Sign-In—and where legacy SMS OTPs are still mandatory, pair `SmsRetriever.getClient(context).startSmsRetriever()` with an 11-character hash computed from your **Play App Signing** SHA-256 certificate (not your local debug key)."
        ],
        codeBlock: {
          language: "kotlin",
          filename: "ZeroPermissionAuthMigration.kt",
          code: `// 1. AndroidManifest.xml — force-remove restricted permissions injected by transitive SDKs:
// <uses-permission android:name="android.permission.READ_SMS" tools:node="remove" />
// <uses-permission android:name="android.permission.RECEIVE_SMS" tools:node="remove" />
// <uses-permission android:name="android.permission.READ_CALL_LOG" tools:node="remove" />

// 2. Credential Manager (Passkey + Google ID): zero SMS or Call Log permissions required
// build.gradle.kts -> implementation("androidx.credentials:credentials:1.5.0")
// implementation("androidx.credentials:credentials-play-services-auth:1.5.0")
suspend fun signInWithCredentialManager(
    activity: Activity,
    publicKeyRequestJson: String,
    googleIdOption: GetGoogleIdOption
): Credential {
    val credentialManager = CredentialManager.create(activity)
    val passkeyOption = GetPublicKeyCredentialOption(requestJson = publicKeyRequestJson)
    val request = GetCredentialRequest.Builder()
        .addCredentialOption(passkeyOption)
        .addCredentialOption(googleIdOption)
        .build()

    return credentialManager.getCredential(activity, request).credential
}

// 3. Zero-permission OTP fallback via Play Services SMS Retriever API:
// Backend sends: "<#> Your ExampleApp code is 482910\nFA+9qCX9VSu" (11-char Play App Signing hash)
fun startZeroPermissionSmsOtpListener(context: Context) {
    SmsRetriever.getClient(context)
        .startSmsRetriever()
        .addOnSuccessListener {
            // Play Services broadcasts SmsRetriever.SMS_RETRIEVED_ACTION for 5 minutes with zero READ_SMS
        }
}`
        }
      },
      {
        id: "four-step-play-console-permission-rejection-recovery",
        heading: "4-Step Recovery After a Play Console Permission Rejection",
        paragraphs: [
          "Developers often strip `READ_SMS` from their latest `.aab`, re-upload to Closed Testing, and still receive the exact same rejection email 12 hours later. Nine times out of ten, an older `versionCode` sitting active on the **Internal Testing** or **Open Testing** track still declares the restricted permission in its manifest.",
          "Execute all four cleanup steps before resubmitting for review."
        ],
        numberedSteps: [
          {
            title: "Verify the Compiled `.aab` Manifest Contains Zero Restricted Permissions",
            detail: "Run `bundletool dump manifest --bundle=app-release.aab | grep -E 'READ_SMS|RECEIVE_SMS|READ_CALL_LOG'` and confirm empty output before uploading."
          },
          {
            title: "Supersede Every Stale Track Holding the Old Permission",
            detail: "Check Internal Testing, Closed Testing, Open Testing, and Production tracks in Play Console—roll out your cleaned `.aab` (or pause/deactivate stale test tracks) so zero active artifacts declare `READ_CALL_LOG` or `READ_SMS`."
          },
          {
            title: "Recompute the SMS Retriever 11-Character Hash With Play App Signing",
            detail: "Generate the hash using Play Console > Setup > App signing's SHA-256 certificate (DER-encoded hex + package name) so Play-signed Closed Testing builds actually intercept OTP messages."
          },
          {
            title: "Update App Access Demo Login Credentials for Google Reviewers",
            detail: "If Google reviewers cannot receive real SMS codes on automated test phones, provide a bypass demo email/passcode (`reviewer@example.com`) under Play Console > App content > App access."
          }
        ]
      },
      {
        id: "validating-zero-permission-auth-during-closed-testing",
        heading: "Testing Passkeys & SMS Retriever Across 14 Days of Closed Testing",
        paragraphs: [
          "Because Credential Manager passkeys rely on your domain's `/.well-known/assetlinks.json` matching Google's cloud Play App Signing SHA-256 fingerprint—and SMS Retriever relies on that exact same cloud signing key—neither flow can be fully trusted on a local debug build alone. Both must be exercised end-to-end on a live Play-signed Closed Testing release.",
          "During your 14-day Closed Testing cycle on GOOtester ($6 Basic = 12 human testers/14d, $12 Standard = 15 testers/16d, $20 Premium = 25 testers/24d), consenting human testers sign into your live Play-signed app via `gootester-community@googlegroups.com` across real carrier and OEM configurations, while Standard and Premium tiers also run strictly separate ARM64 physical-device ADB QA to verify zero `GetCredentialException` crashes or manifest-merge regressions. Google Play makes all policy and Production Access decisions independently, and GOOtester starts your testing clock only after verified Closed Testing track setup."
        ],
        callout: {
          tone: "success",
          title: "Zero Restricted Permissions = Faster Automated Play Review",
          body: "Removing `READ_SMS` and `READ_CALL_LOG` eliminates the manual Permissions Declaration Form review queue altogether, significantly reducing back-and-forth rejection loops during Closed Testing and Production updates."
        },
        bullets: [
          "Publish `/.well-known/assetlinks.json` over HTTPS with your Play App Signing SHA-256 fingerprint so Credential Manager passkeys validate on Play-installed builds.",
          "Use **SMS User Consent API** if you cannot append the 11-character hash to third-party banking or telecom OTP messages.",
          "Never ask users to manually grant SMS permissions via Settings dialogs as a workaround—Play policy evaluates declared manifest permissions automatically.",
          "Inspect `android/app/build/outputs/logs/manifest-merger-release-report.txt` in CI to catch any SDK update that silently re-adds restricted permissions."
        ]
      }
    ],
    checklist: [
      "Add `tools:node=\"remove\"` for `READ_SMS`, `RECEIVE_SMS`, and `READ_CALL_LOG` unless your app is a genuine default SMS/Phone handler.",
      "Audit the compiled `.aab` manifest with `bundletool dump manifest` to verify zero restricted permissions remain.",
      "Migrate primary sign-in to Android Credential Manager (`androidx.credentials`) passkeys/Google ID or the Digital Credentials API.",
      "Replace legacy OTP scraping with Play Services SMS Retriever (using Play App Signing's 11-character hash) or SMS User Consent API.",
      "Replace or deactivate any stale Internal/Closed/Open track release still holding old restricted permissions.",
      "Provide working App Access demo credentials (`reviewer@example.com`) and verify real Play-signed login during Closed Testing (`gootester-community@googlegroups.com`)."
    ],
    faqs: [
      {
        question: "Why did Play Console reject my update for `READ_SMS` even though I removed it from `AndroidManifest.xml`?",
        answer: "Two causes account for almost every repeat rejection: either a third-party dependency re-merged `READ_SMS` at build time (fix with `tools:node=\"remove\"`), or an older active release on another track (such as Internal Testing) still declares the permission."
      },
      {
        question: "Does the SMS Retriever API work without any runtime permission prompt?",
        answer: "Yes. Google Play Services reads only the single incoming SMS matching your app's 11-character Play App Signing hash and forwards it to your app over an explicit broadcast—requiring zero `READ_SMS` or `RECEIVE_SMS` permissions."
      },
      {
        question: "Can I use `READ_CALL_LOG` if my backend uses missed-call verification to save SMS costs?",
        answer: "No. Google Play explicitly prohibits using `READ_CALL_LOG` for account or phone-number verification regardless of SMS pricing. Switch to Credential Manager passkeys, Google Sign-In, Digital Credentials API, or SMS Retriever."
      },
      {
        question: "Does removing `READ_SMS` and `READ_CALL_LOG` guarantee my app will pass Production Access?",
        answer: "No. Eliminating restricted permissions clears a major policy rejection blocker, while Google Play evaluates your 14-day Closed Testing engagement, app quality, and Production Access application independently."
      }
    ],
    relatedSlugs: [
      "google-play-age-signals-api-significant-changes-compliance-2026",
      "google-play-high-risk-behavior-associated-account-ban-prevention",
      "play-integrity-api-standard-requests-migration-closed-testing"
    ]
  },

  // ============================================================================
  // ARTICLE 99
  // ============================================================================
  {
    slug: "google-play-high-risk-behavior-associated-account-ban-prevention",
    title: "Prevent Google Play Associated Account & High-Risk Termination",
    subtitle:
      "Understand what triggers Google Play's High Risk Behavior and Associated Account terminations—shared keystores, reused freelancer laptops, payment cards, and bot-farm rings—plus zero-credential hygiene and factual appeal prep.",
    directAnswer:
      "Google Play issues 'High Risk Behavior' and 'Associated Account' terminations when its risk graph links your developer account to a prior policy violation via shared upload keystores, payment cards, freelancer Admin logins, recycled banned codebases, or bot-farm testing rings. Enforce strict zero-credential isolation, never share Play Console access or keys, and prepare factual provenance documentation if appealing.",
    metaTitle: "Prevent Play Console Associated Account Bans — GOOtester",
    metaDescription:
      "Avoid Google Play High Risk Behavior and Associated Account terminations: stop keystore, payment card, freelancer, and bot-farm leaks, plus appeal steps.",
    category: "policy-compliance",
    categoryLabel: "Play Console Policy & Compliance",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    readingTimeMinutes: 7,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Play Account Integrity & Zero-Credential Security"
    },
    tags: [
      "google play high risk behavior termination",
      "associated account ban google play console",
      "prior violations developer account appeal",
      "zero credential play console security",
      "avoid bot farm closed testing ban",
      "android upload keystore isolation"
    ],
    heroImage: {
      src: "/assets/blog/google-play-high-risk-behavior-associated-account-ban-prevention.svg",
      alt: "Account isolation diagram contrasting contaminated shared keystores, payment cards, and bot-farm rings against a strictly isolated zero-credential Play Console setup",
      caption: "Preventing cross-account contamination is infinitely easier than appealing a lifetime Play Console termination."
    },
    diagramImage: {
      src: "/assets/blog/google-play-high-risk-behavior-associated-account-ban-prevention-diagram.svg",
      alt: "Risk-graph diagram illustrating the six linkage vectors—upload keystores, financial billing profiles, freelancer devices, recycled templates, AdMob IDs, and device-farm testers",
      caption: "The six linkage signals that trigger Google Play Associated Account and High Risk Behavior flags."
    },
    keyTakeaways: [
      "Google Play correlates accounts across signing keys, payment instruments, device sessions, codebase fingerprints, and tester network clusters—not just email addresses.",
      "A freelancer logging into your Play Console from a laptop linked to a terminated client account can permanently terminate your clean developer account.",
      "Buying shady bot-farm or P2P emulator testing rings clusters your app beside terminated spam clones, triggering automated High Risk Behavior reviews.",
      "Enforce strict **zero-credential hygiene**: never share your Google login, Play Console cookies, or `upload-key.jks` with external testing vendors or unvetted contractors.",
      "If terminated erroneously, submit one concise, evidence-backed appeal proving independent ownership and NEVER open a secret replacement 'burner' account."
    ],
    sections: [
      {
        id: "six-linkage-signals-behind-high-risk-and-associated-account-bans",
        heading: "The 6 Signals That Trigger Associated Account & High-Risk Terminations",
        paragraphs: [
          "Few notices terrify an indie developer more than Google Play's **'Prior Violations / Associated Account'** or **'High Risk Behavior'** termination email. Unlike an ordinary app rejection that lets you fix a defect and resubmit, account termination removes every app simultaneously and restricts future Play Console registrations.",
          "Most indie incidents stem not from malware, but from accidentally linking an identity graph to a terminated third party through sloppy operational hygiene."
        ],
        table: {
          caption: "High-Danger Account Contamination Vectors & Concrete Prevention Controls",
          headers: ["Linkage Vector", "How Contamination Happens", "Zero-Leak Prevention Standard"],
          rows: [
            ["Shared Upload Keystores", "Agency signs multiple clients' `.aab` files using one master `.jks`", "Generate a dedicated `upload-key.jks` per app/account; store exclusively in your own vault"],
            ["Freelancer Play Console Logins", "Contractor logs in from a laptop previously linked to a banned client", "Never grant contractors Admin/Owner access; build & upload signed `.aab`s yourself via CI"],
            ["Shared Payment / Tax Profiles", "Using a friend's, employer's, or shared virtual card for the $25 fee", "Use only your own verified legal identity, DUNS (if org), and dedicated payment card"],
            ["Bot-Farm / Emulator Testing Rings", "Paying click-farms running 20 cloned emulators over one residential proxy", "Use real consented human testers (`gootester-community@googlegroups.com`) isolated from ADB QA"],
            ["Recycled Templates & AdMob IDs", "Uploading purchased 'reskin' source templates containing prior banned IDs", "Audit `applicationId`, package paths, `google-services.json`, and AdMob app IDs from scratch"],
            ["Credential-Sharing 'Publishing Helpers'", "Handing over Google login/password or 2FA codes to a 'guaranteed approval' broker", "Enforce strict zero-credential boundaries—nobody outside your org touches your Google login"]
          ]
        }
      },
      {
        id: "auditing-build-provenance-and-cryptographic-isolation",
        heading: "Pre-Upload Cryptographic & Codebase Provenance Audit",
        paragraphs: [
          "Before uploading your very first Closed Testing `.aab`—especially if you collaborated with contractors or started from a boilerplate repository—run a quick local provenance audit to verify that your upload keystore fingerprint, Firebase config, and package namespace belong exclusively to you.",
          "This 30-second verification script confirms zero leftover contractor certificates or foreign AdMob/Firebase identifiers exist inside your release bundle."
        ],
        codeBlock: {
          language: "bash",
          filename: "audit-account-isolation.sh",
          code: `#!/usr/bin/env bash
set -euo pipefail

KEYSTORE="secrets/upload-key.jks"
ALIAS="app_upload_key"
AAB="android/app/build/outputs/bundle/release/app-release.aab"

# 1. Verify upload keystore owner metadata & SHA-256 fingerprint belong solely to your org
keytool -list -v -keystore "$KEYSTORE" -alias "$ALIAS" | grep -E "Owner:|Issuer:|SHA256:"

# 2. Confirm the signed AAB uses ONLY your upload certificate
jarsigner -verify -verbose -certs "$AAB" | grep -E "CN=|jar verified"

# 3. Scan project configs for leftover contractor emails, AdMob IDs, or foreign package names
grep -rnE "ca-app-pub-[0-9]+|project_id|package_name" android/app/src/ android/app/google-services.json

# 4. Ensure no shared keystore or Play Console JSON credentials are ever committed to Git
git ls-files | grep -E "\.(jks|keystore|p12)$|play-service-account.*\.json" \
  && echo "WARNING: Sensitive key tracked in Git!" || echo "OK: Keys isolated from Git."`
        }
      },
      {
        id: "factual-appeal-preparation-when-falsely-flagged",
        heading: "4-Step Factual Appeal Preparation (If Terminated Erroneously)",
        paragraphs: [
          "If your legitimate account is ever hit by an Associated Account or High Risk Behavior notice, panic is your worst enemy. Submitting five angry tickets, contradicting your prior statements, or rushing to register a new Play Console account under a relative's name destroys any chance of reinstatement.",
          "Prepare a single, thorough, verifiable appeal packet following these four steps."
        ],
        numberedSteps: [
          {
            title: "Audit Every Historical User, Contractor & Payment Link First",
            detail: "List every email ever granted Play Console Users & Permissions access, every device/VPN used to log in, and whether any third-party template, SDK, or testing vendor could have introduced a link."
          },
          {
            title: "Gather Objective Ownership & Independent Provenance Evidence",
            detail: "Compile original Git commit history timestamps, domain WHOIS/DNS ownership matching your developer website (`example.com`), legal business registration (if applicable), and unique keystore creation dates."
          },
          {
            title: "Write One Concise, Factual, Non-Emotional Appeal Ticket",
            detail: "State clearly if a former contractor was terminated and removed on an exact date, provide objective documentation of independent app authorship, and avoid speculative accusations or copy-pasted internet templates."
          },
          {
            title: "Never Create a Secret Replacement 'Burner' Developer Account",
            detail: "Opening a second personal or proxy account while terminated violates Google Play's circumvention rules and permanently escalates enforcement across any newly linked entity."
          }
        ]
      },
      {
        id: "why-zero-credential-testing-protects-your-developer-account",
        heading: "Why Zero-Credential Closed Testing Architecture Protects Indie Accounts",
        paragraphs: [
          "Many indie developers accidentally trigger High Risk Behavior flags while scrambling to meet Google Play's 12-tester / 14-day Closed Testing requirement—handing Play Console sub-account access to sketchy 'testing agencies' or joining mutual-install rings full of disposable spam apps. The moment even a handful of accounts in a bot ring get terminated for malware or policy evasion, Google's risk graph inspects neighboring apps installed by that same device cluster.",
          "GOOtester was engineered specifically around **zero-credential security**: we NEVER ask for your Google account password, Play Console login, Users & Permissions invite, Play API JSON key, or upload keystore. You configure `gootester-community@googlegroups.com` directly inside your own Play Console Closed Testing track, and GOOtester coordinates real consenting human testers ($6 Basic = 12 human testers/14d, $12 Standard = 15 testers/16d, $20 Premium = 25 testers/24d) while keeping automated ARM64 physical-device ADB QA ($12 Standard / $20 Premium) strictly separated from human Play Store opt-ins. Google Play makes all enforcement, reinstatement, and Production Access decisions independently, and GOOtester's clock starts only after verified Closed Testing track setup."
        ],
        callout: {
          tone: "warning",
          title: "Red Flag: Vendors Promising Guaranteed Play Store Outcomes",
          body: "No external agency or testing service controls Google Play's internal review or risk systems. Treat any vendor asking for your Play Console login, upload keystore, or promising guaranteed outcomes as an immediate account-termination hazard."
        },
        bullets: [
          "Enable hardware-key or authenticator 2FA on your Google account and avoid shared public VPN exit nodes when uploading releases.",
          "Keep personal developer accounts isolated from client consulting—never let a client add your personal Play Console email to an unrelated account.",
          "Inspect starter templates carefully so leftover package strings or banned SDK IDs never enter your bundle.",
          "Keep your Privacy Policy, support email (`support@example.com`), and Data Safety form aligned with actual runtime traffic."
        ]
      }
    ],
    checklist: [
      "Generate a unique `upload-key.jks` strictly owned by your developer account and store it outside public Git repos.",
      "Never share your Google account credentials, browser cookies, or Play Console Admin access with external agencies or testing vendors.",
      "Use only your own verified legal identity and dedicated payment instrument for Play Console registration and merchant payouts.",
      "Avoid P2P mutual-install apps and emulator/bot-farm testing rings that cluster your app alongside terminated spam publishers.",
      "Audit contractor codebases, Firebase configs, and AdMob IDs for foreign identifiers before your first `.aab` upload.",
      "Use a zero-credential Closed Testing workflow binding `gootester-community@googlegroups.com` directly in your own Play Console."
    ],
    faqs: [
      {
        question: "Can sharing my Wi-Fi or laptop with another developer trigger an Associated Account ban?",
        answer: "If another person previously operated a terminated Play Console account from the exact same laptop, browser profile, or payment instrument, Google's risk signals can link the two accounts. Always operate your Play Console exclusively from a clean, dedicated browser profile and personal hardware."
      },
      {
        question: "Should I give a freelancer 'Release Manager' permission in Play Console to upload my `.aab`?",
        answer: "Avoid granting third-party contractors direct Play Console login access whenever possible. Have contractors submit pull requests to your Git repository, review the code yourself, and compile/upload the signed `.aab` from your own CI pipeline or workstation."
      },
      {
        question: "Does using a Google Group (`gootester-community@googlegroups.com`) link my developer account to other developers?",
        answer: "No. Binding a Google Group email list on your Closed Testing track is Google Play's officially documented mechanism for inviting external opted-in testers—testers never receive Play Console developer access, upload keys, or account credentials."
      },
      {
        question: "If my appeal is denied, can I publish the same app under a brand-new Play Console account?",
        answer: "No. Re-uploading the same app or opening a new account to bypass a termination violates Google Play's circumvention rules and typically results in immediate secondary termination. Google Play makes all enforcement and reinstatement decisions independently."
      }
    ],
    relatedSlugs: [
      "zero-credential-security-never-share-play-console-login-or-keystore",
      "google-play-age-signals-api-significant-changes-compliance-2026",
      "replace-read-call-log-sms-permissions-credential-manager-play-store"
    ]
  },

  // ============================================================================
  // ARTICLE 100
  // ============================================================================
  {
    slug: "android-16kb-page-size-february-2027-hard-block-ndk-migration",
    title: "16 KB Memory Page Size Feb 2027 Deadline: NDK & SDK Fix Guide",
    subtitle:
      "Prepare for Google Play's February 1, 2027 hard upload block on 64-bit native .so libraries lacking 16 KB ELF alignment: audit .aab archives with llvm-objdump, upgrade AGP 8.5.1+ and NDK r28+, and fix third-party SDKs.",
    directAnswer:
      "Starting February 1, 2027, Google Play enforces a hard upload block on API 35+ releases if any 64-bit native `.so` library lacks 16 KB ELF alignment (`2**14` / `0x4000`). Audit `.aab` binaries with `llvm-objdump`, upgrade to AGP 8.5.1+ and NDK r28+, update Flutter, React Native, or Unity SDKs, and test on real ARM64 hardware.",
    metaTitle: "16 KB Page Size Feb 2027 Deadline: NDK Fix — GOOtester",
    metaDescription:
      "Beat Google Play's February 1, 2027 16 KB page-size hard upload block: audit .aab .so binaries with llvm-objdump, upgrade AGP 8.5.1+ & NDK r28+, and test.",
    category: "android-vitals-qa",
    categoryLabel: "Physical-Device QA & Android Vitals",
    publishedAt: "2026-12-08",
    updatedAt: "2026-12-08",
    readingTimeMinutes: 7,
    featured: false,
    author: {
      name: "GOOtester Android Release Engineering",
      role: "Native NDK Toolchains & ARM64 Hardware QA"
    },
    tags: [
      "16 kb page size february 1 2027 deadline",
      "android ndk r28 agp 8.5.1 16kb alignment",
      "llvm-objdump readelf audit aab so files",
      "flutter react native unity 16kb so fix",
      "zipalign 16kb android 15 16",
      "arm64 physical device native crash qa"
    ],
    heroImage: {
      src: "/assets/blog/android-16kb-page-size-february-2027-hard-block-ndk-migration.svg",
      alt: "Native ELF PT_LOAD alignment diagram shifting from legacy 4 KB (0x1000) segments to mandatory 16 KB (0x4000) boundaries ahead of Google Play's February 1, 2027 hard upload block",
      caption: "Every 64-bit `.so` binary inside your `.aab` must align `PT_LOAD` segments to `2**14` (`16384` bytes) before February 1, 2027."
    },
    diagramImage: {
      src: "/assets/blog/android-16kb-page-size-february-2027-hard-block-ndk-migration-diagram.svg",
      alt: "CI verification pipeline extracting arm64-v8a and x86_64 shared libraries from an Android App Bundle, checking llvm-objdump alignment and zipalign -P 16, and testing on 16 KB devices",
      caption: "Catching even a single unaligned third-party `.so` dependency in CI before Play Console rejects your release."
    },
    keyTakeaways: [
      "On **February 1, 2027**, Google Play's 16 KB grace periods end: API 35+ releases with any unaligned 64-bit (`arm64-v8a`/`x86_64`) `.so` library hit a hard upload block.",
      "Pure Kotlin/Java apps without `.so` files are compliant automatically, while Flutter, React Native, Unity, Godot, SQLCipher, FFmpeg, and ML Kit all bundle native binaries.",
      "**AGP 8.5.1+** handles 16 KB uncompressed zip alignment automatically, and **NDK r28+** compiles C/C++ `.so` binaries with 16 KB ELF alignment by default.",
      "Every transitive `.so` must pass `llvm-objdump -p` (`LOAD` `align 2**14`)—one abandoned 4 KB (`2**12`) wrapper blocks your entire `.aab` upload.",
      "Test on a 16 KB emulator (`getconf PAGE_SIZE == 16384`) and real ARM64 hardware during Closed Testing to catch hardcoded `4096` native crashes."
    ],
    sections: [
      {
        id: "what-changes-on-february-1-2027-for-native-so-libraries",
        heading: "What Changes on February 1, 2027 (And Which Apps Are Hit Hardest)",
        paragraphs: [
          "Modern ARM64 phones running Android 15 and 16 adopt **16 KB memory pages** (replacing 4 KB pages) to cut TLB misses and speed cold launches. Starting **February 1, 2027**, Google Play's grace periods end: any API 35+ submission containing unaligned 64-bit native `.so` binaries faces a hard upload block.",
          "Even without custom C/C++ code, inspect `base/lib/arm64-v8a/` inside your `.aab`. Nearly every cross-platform engine and media/database plugin ships `.so` binaries—and **every single one** needs `16384`-byte (`0x4000` / `2**14`) ELF `PT_LOAD` alignment plus 16 KB zip alignment."
        ],
        table: {
          caption: "16 KB Page-Size Upgrade Requirements by Android Toolchain & Framework",
          headers: ["Toolchain / Framework", "Minimum 16 KB-Ready Version", "Critical Migration Action"],
          rows: [
            ["Android Gradle Plugin (AGP)", "`8.5.1+` (use `8.7+` / `8.8+`)", "Keep `jniLibs.useLegacyPackaging = false` for automatic 16 KB zip alignment"],
            ["Android NDK", "`NDK r28+` (default 16 KB ELF)", "On NDK r27, manually pass `-Wl,-z,max-page-size=16384`; eliminate hardcoded `4096`"],
            ["Flutter", "Flutter `3.27+` (use latest stable)", "Upgrade engine + native plugins (`sqlite3_flutter_libs`, `objectbox`, `ffmpeg`)"],
            ["React Native / Expo", "RN `0.77+` / Expo SDK `53+`", "Upgrade Hermes, `react-native-reanimated`, `react-native-screens`, and VisionCamera"],
            ["Unity / Godot", "Unity `2022.3.56f1+` / Unity 6 / Godot `4.4+`", "Rebuild IL2CPP / GDExtension plugins and update native ad/analytics AARs"]
          ]
        }
      },
      {
        id: "auditing-aab-binaries-with-llvm-objdump-and-readelf",
        heading: "Auditing Your `.aab` With `llvm-objdump` & `zipalign` in CI",
        paragraphs: [
          "Never wait for Play Console's upload rejection banner to discover which third-party `.so` file broke your release. Drop this deterministic Bash audit into your GitHub Actions workflow so every release `.aab` fails fast in seconds if even one `arm64-v8a` or `x86_64` library still reports `2**12` (`0x1000` = 4 KB) instead of `2**14` (`0x4000` = 16 KB).",
          "After verifying ELF alignment, generate universal APKs with `bundletool` and run `zipalign -c -P 16 -v 4` to confirm packaging-level 16 KB alignment as well."
        ],
        codeBlock: {
          language: "bash",
          filename: "audit-16kb-aab.sh",
          code: `#!/usr/bin/env bash
set -euo pipefail

AAB="android/app/build/outputs/bundle/release/app-release.aab"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "$TMP_DIR"' EXIT

unzip -q "$AAB" "base/lib/arm64-v8a/*.so" "base/lib/x86_64/*.so" -d "$TMP_DIR" || true

# Use NDK llvm-objdump (or readelf -lW on Linux) to verify every PT_LOAD segment is 2**14 (16 KB)
OBJDUMP="\${ANDROID_NDK_HOME}/toolchains/llvm/prebuilt/*/bin/llvm-objdump"
OBJDUMP_BIN=$(compgen -G "$OBJDUMP" | head -n 1)
FAILED=0

while IFS= read -r -d '' SO_FILE; do
  ALIGN_LINES=$("$OBJDUMP_BIN" -p "$SO_FILE" | awk '/LOAD/{print $0}')
  if echo "$ALIGN_LINES" | grep -qvE "align 2\*\*(14|15|16)"; then
    echo "FAIL (NOT 16KB ALIGNED): \${SO_FILE#"$TMP_DIR/"}"
    echo "$ALIGN_LINES"
    FAILED=1
  else
    echo "PASS (16KB+): \${SO_FILE#"$TMP_DIR/"}"
  fi
done < <(find "$TMP_DIR" -name "*.so" -print0)

# Optional APK zip-alignment check (requires Android SDK Build-Tools 35.0.0+):
# bundletool build-apks --bundle="$AAB" --output="$TMP_DIR/app.apks" --mode=universal
# unzip -q "$TMP_DIR/app.apks" universal.apk -d "$TMP_DIR"
# zipalign -c -P 16 -v 4 "$TMP_DIR/universal.apk" | tail -n 5

exit "$FAILED"`
        }
      },
      {
        id: "four-step-remediation-for-unaligned-third-party-sdks",
        heading: "4-Step Fix When a Third-Party `.so` Dependency Fails Alignment",
        paragraphs: [
          "Upgrading your own CMake targets to NDK r28 takes five minutes; hunting down an unaligned `libfoo_legacy.so` buried inside a transitive Maven dependency is where teams lose days. Treat every `FAIL` line from `audit-16kb-aab.sh` systematically.",
          "Follow this four-step triage playbook to eliminate stubborn third-party native blockers."
        ],
        numberedSteps: [
          {
            title: "Map the Offending `.so` Filename Back to Its Gradle Module",
            detail: "Inspect Android Studio's **APK Analyzer** (which highlights 16 KB alignment per `.so`) or search `~/.gradle/caches` for the `.so` filename to pinpoint the exact AAR artifact."
          },
          {
            title: "Upgrade, Replace, or Recompile Unmaintained Native Wrappers",
            detail: "Bump the SDK to its 16 KB-compliant release; if the upstream library is abandoned (common in old PDF, OpenCV, SQLCipher, or FFmpeg forks), migrate to an actively maintained replacement or build from source with NDK r28+."
          },
          {
            title: "Eliminate Hardcoded `4096` / `PAGE_SIZE` Assumptions in Custom C/C++",
            detail: "ELF alignment alone is not enough if native code hardcodes `4096` bytes for `mmap` buffers or memory allocators—replace static `PAGE_SIZE` macros with runtime `sysconf(_SC_PAGESIZE)` or `getpagesize()`."
          },
          {
            title: "Verify Runtime Execution on Both 16 KB Emulators and Real ARM64 Devices",
            detail: "Boot an Android 15/16 16 KB system image, confirm `adb shell getconf PAGE_SIZE` outputs `16384`, and exercise every native code path (camera, SQLite, audio, ML, encryption) for zero `SIGSEGV` or `dlopen` crashes."
          }
        ]
      },
      {
        id: "closed-testing-and-physical-arm64-hardware-verification",
        heading: "Verifying Aligned Native Builds on Real ARM64 Hardware Before Launch",
        paragraphs: [
          "Even when `llvm-objdump` reports `PASS` on every `.so`, native toolchain upgrades (AGP 8.5.1+, NDK r28+, updated Hermes/Flutter/IL2CPP engines) can still introduce missing JNI symbols after R8 shrinking, `UnsatisfiedLinkError` split-APK regressions, or elevated RAM PSS on 4 GB handsets.",
          "Validating your `.aab` during 14-day Closed Testing on GOOtester ($6 Basic = 12 human testers/14d, $12 Standard = 15 testers/16d, $20 Premium = 25 testers/24d) pairs real human Play Store opt-ins (`gootester-community@googlegroups.com`) with **strictly separated** ARM64 physical-device ADB QA on Standard and Premium tiers—catching `adb logcat` native tombstones and `dlopen` crashes before they breach Android Vitals limits (`1.09%` crash / `0.47%` ANR). Google Play makes all policy and Production Access decisions independently, and GOOtester starts your clock only after verified track setup."
        ],
        callout: {
          tone: "warning",
          title: "Do Not Use `extractNativeLibs=true` as a Shortcut",
          body: "Setting `useLegacyPackaging = true` bloats install size and still fails if `.so` ELF `PT_LOAD` segments remain 4 KB aligned. Fix alignment properly with NDK r28+ and AGP 8.5.1+."
        },
        bullets: [
          "Upload `native-debug-symbols.zip` with every `.aab` so Android Vitals symbolicates NDK stack traces cleanly.",
          "Verify Play Console's **App Bundle Explorer > Memory page size** badge reads **Supports 16 KB** right after upload.",
          "Keep `audit-16kb-aab.sh` as a CI gate so future SDK updates cannot reintroduce 4 KB binaries.",
          "Retain `arm64-v8a` in `abiFilters` (required by Play's 64-bit policy) and strip dead unused architectures."
        ]
      }
    ],
    checklist: [
      "Upgrade to AGP `8.5.1+` (`jniLibs.useLegacyPackaging = false`) and Android NDK `r28+`.",
      "Run `audit-16kb-aab.sh` (`llvm-objdump -p`) and confirm every 64-bit `.so` reports `align 2**14` (16 KB) or higher.",
      "Upgrade Flutter, React Native, Unity, SQLite, FFmpeg, and third-party native SDKs until zero 4 KB `.so` files remain.",
      "Replace hardcoded `4096` / `PAGE_SIZE` C/C++ logic with runtime `sysconf(_SC_PAGESIZE)`.",
      "Verify `adb shell getconf PAGE_SIZE` (`16384`) on a 16 KB emulator and confirm Play Console's `Supports 16 KB` badge.",
      "Test Play-delivered ABI splits via `gootester-community@googlegroups.com` alongside separate ARM64 physical-device ADB QA."
    ],
    faqs: [
      {
        question: "Does the February 1, 2027 16 KB page-size deadline affect pure Kotlin or Java Android apps?",
        answer: "Only if a third-party dependency bundles native `.so` binaries. Pure Kotlin/Java apps with zero `.so` files in `lib/arm64-v8a/` or `lib/x86_64/` are automatically 16 KB compliant—but always inspect your compiled `.aab` because many analytics, database, or media SDKs include hidden `.so` files."
      },
      {
        question: "Can I satisfy the 16 KB requirement just by upgrading AGP to 8.5.1 without upgrading NDK or SDKs?",
        answer: "No. AGP 8.5.1+ fixes 16 KB zip alignment of uncompressed `.so` files inside the bundle, but it cannot rewrite the internal ELF `PT_LOAD` segments of precompiled 4 KB `.so` libraries. You must recompile your native code with NDK r28+ and update any unaligned third-party SDKs."
      },
      {
        question: "How do I check in Google Play Console whether my uploaded `.aab` passes 16 KB validation?",
        answer: "Upload your `.aab` to Internal or Closed Testing, open **Test and release > App bundle explorer**, select the version, and inspect the **Memory page size** indicator—it will explicitly report whether the bundle supports 16 KB devices and list any non-compliant `.so` files."
      },
      {
        question: "Will passing the 16 KB page-size check guarantee Google Play Production Access approval?",
        answer: "No. Passing 16 KB alignment prevents Google Play's February 1, 2027 hard upload block and native crashes on 16 KB devices, while Google Play evaluates overall Closed Testing engagement and Production Access applications independently."
      }
    ],
    relatedSlugs: [
      "android-15-target-sdk-35-16kb-page-size-closed-testing-checklist",
      "android-16-api-36-edge-to-edge-windowinsets-migration-guide",
      "target-api-36-android-16-google-play-closed-testing"
    ]
  }
];
