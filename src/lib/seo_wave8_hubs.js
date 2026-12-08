/**
 * GOOtester V12 — Wave 8 SEO, GEO, Competitor Comparison Matrices, No-Code/Engine
 * Framework Playbooks, 2026–2027 Play Console Error Diagnostics, New App Content
 * Declarations & High-Intent BOFU Commercial Landing Pages Dataset
 * ------------------------------------------------------------------------------------
 * Single source of truth for https://gootester.com Wave 8 expansion routes (24 pages):
 * - /compare/:slug (WAVE8_COMPARE_GUIDES — 6 direct competitor & strategy comparison matrices)
 * - /frameworks/:slug (WAVE8_FRAMEWORKS — 6 No-Code / Low-Code / Game Engine Android playbooks)
 * - /errors/:slug (WAVE8_PLAY_ERRORS — 6 cutting-edge 2026–2027 Play Console error diagnostics)
 * - /declarations/:slug (WAVE8_DECLARATIONS — 2 new 2026 Play Console App Content declarations)
 * - /:slug (WAVE8_BOFU_SOLUTIONS — 4 high-intent BOFU commercial solution landing pages)
 *
 * Truthfulness, GEO Citation & Security Invariants (V12):
 * - Zero fake customer testimonials, zero fabricated reviews, zero disparaging competitor attacks,
 *   and zero Production Access guarantees. Google Play alone decides Production Access.
 * - Service clock starts ONLY after server-verified Dodo Payments checkout AND verified Play Console
 *   Google Group (gootester-community@googlegroups.com) configuration — never at checkout.
 * - Automated physical-device ARM64 ADB QA diagnostics (RAM PSS, UI frame jank, crash/ANR counts)
 *   are strictly separated from human testers and never count toward the 12-to-25 human target.
 * - One-time USD pricing per app: Basic ($6, 12 testers / 14d), Standard ($12, 15 testers / 16d +
 *   separate ARM64 ADB QA), Premium ($20, 25 testers / 24d + separate ARM64 ADB QA).
 * - Every item exposes an Answer-First `directAnswer` (45–58 words) for GEO citation extraction.
 */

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

/* ============================================================================
 * 1. WAVE 8 DIRECT COMPETITOR & STRATEGY COMPARISON GUIDES (6 ITEMS)
 * ========================================================================== */

export const WAVE8_COMPARE_GUIDES = deepFreeze([
  {
    slug: "gootester-vs-testers-community",
    canonicalPath: "/compare/gootester-vs-testers-community",
    title: "GOOtester vs. Testers Community: Managed Closed Testing vs. Credit-Swap Networks",
    subtitle:
      "An objective 2026 comparison of GOOtester ($6/$12/$20 one-time per app with dropout buffers and separate ARM64 ADB QA) versus Testers Community's free mutual credit-swap model and paid testing tiers.",
    metaTitle: "GOOtester vs. Testers Community (2026 Matrix) — GOOtester",
    metaDescription:
      "Objective 2026 comparison of GOOtester ($6-$20 one-time) vs. Testers Community swaps and paid plans: dropout buffers, labor hours, and ARM64 ADB QA.",
    directAnswer:
      "Testers Community helps zero-budget Android developers gather peer opt-ins through a mutual credit-swap app plus optional paid packages, though community swaps carry higher engagement variance and daily labor. GOOtester ($6 Basic, $12 Standard, $20 Premium one-time) removes reciprocal chores, adds 15-to-25 tester dropout buffers, and includes separate physical ARM64 ADB QA on Standard and Premium.",
    verdictSummary:
      "Choose **Testers Community** if your budget is strictly $0, you enjoy testing other indie Android apps daily to earn swap credits, and you have a dedicated spare Android phone for installing community builds. Choose **GOOtester** ($6 Basic, $12 Standard, or $20 Premium one-time per app) if you want zero reciprocal testing chores, synchronized 14–24 day human retention buffers, separate physical-device ARM64 ADB QA, and a service clock that starts only after Play Console Google Group setup is verified.",
    matrix: {
      headers: [
        "Evaluation Dimension",
        "GOOtester ($6 / $12 / $20 One-Time)",
        "Testers Community (Free Swaps & Paid Option)"
      ],
      rows: [
        [
          "Pricing Model",
          "$6 Basic (12 testers/14d), $12 Standard (15 testers/16d), $20 Premium (25 testers/24d) one-time per app",
          "$0 via reciprocal credit-earning swaps, or paid packages (typically $15–$25+ depending on tier)"
        ],
        [
          "Developer Reciprocal Labor",
          "Zero reciprocal testing chores (~15 min Google Group setup)",
          "Free tier requires installing and testing peer apps daily to maintain credits"
        ],
        [
          "14-Day Dropout Buffer",
          "Standard (+3 humans / +2 days) and Premium (+13 humans / +10 days) built into pricing",
          "Community swaps vary widely as peers graduate and uninstall apps mid-cycle"
        ],
        [
          "Service Clock Honesty",
          "Clock starts strictly AFTER verified `gootester-community@googlegroups.com` track readiness",
          "Community queues depend on when your listing earns credits or paid order activates"
        ],
        [
          "Physical-Device ARM64 ADB QA",
          "Included separately on Standard ($12) & Premium ($20) (`meminfo`, `gfxinfo`, crash/ANR)",
          "Not bundled as an isolated physical ARM64 ADB vitals & provenance pipeline"
        ],
        [
          "Human vs. Automated Provenance",
          "Strictly separated — automated QA never counts toward 12–25 human testers",
          "Community human participants; engagement depth varies by individual swap user"
        ],
        [
          "Play Console Credentials Required",
          "Zero credentials — `gootester-community@googlegroups.com` Google Group only",
          "Zero Play Console passwords; uses Google Group / testing URL opt-in"
        ],
        [
          "Production Access Decision",
          "Google Play decides independently (no false approval guarantees)",
          "Google Play decides independently"
        ]
      ]
    },
    sections: [
      {
        heading: "How Free Mutual Credit-Swap Models Differ from Managed Cohorts",
        paragraphs: [
          "Testers Community became one of the best-known Android indie networks after Google introduced personal developer closed-testing gates. Its free model works on reciprocity: you download, open, and test other developers' pre-release apps inside their community directory to earn credits, which you spend to promote your own Closed Testing link. For first-time students or hobbyists with zero cash budget and spare time, that mutual-aid loop is a practical starting point.",
          "The operational tradeoff is engagement variance and calendar drag. In any credit-driven peer exchange, many participants optimize for earning credits quickly rather than testing complex onboarding flows across `versionCode 1`, `versionCode 2`, and `versionCode 3`. Worse, when swap partners clear their own 14-day hurdle on Day 8 of your test, they often bulk-uninstall dozens of peer apps to reclaim phone storage.",
          "GOOtester eliminates reciprocal labor completely. You authorize `gootester-community@googlegroups.com` inside Play Console once, wait for preflight verification (your service clock never ticks while Google reviews your initial track), and let a dedicated 12, 15, or 25-tester consented human cohort stay aligned to your entire 14-to-24-day schedule."
        ],
        bullets: [
          "Zero stranger APKs installed on your personal smartphone or 2FA device.",
          "Standard ($12) provides 15 humans over 16 days (+3 tester margin, +2 buffer days) for less than the opportunity cost of one hour of engineering work.",
          "Separate physical ARM64 ADB QA diagnostics run independently without ever padding human headcount."
        ]
      },
      {
        heading: "Comparing Feedback Quality for Google Play's 3 Production Access Questions",
        paragraphs: [
          "Reaching 14 consecutive opted-in days only unlocks Play Console's `Apply for production` form. Google Play's reviewers still evaluate your answers describing how testers engaged with your build, what concrete issues they surfaced, and which changes you shipped before requesting Production Access.",
          "While peer-swap comments frequently consist of brief screenshot confirmations, GOOtester ties human observations directly to each uploaded `versionCode` and lets you sync new `.aab` releases from GitHub Actions via `/api/v1/ci/release`. Pairing real human UX notes with isolated ARM64 ADB `dumpsys meminfo` and `gfxinfo` reports makes documenting iterative fixes straightforward and honest."
        ]
      },
      {
        heading: "Can Developers Use Both Channels Together?",
        paragraphs: [
          "Yes. Google Play Console allows authorizing more than one Google Group on the same Closed Testing track. Some solo builders secure a predictable baseline quorum with GOOtester Standard ($12) or Premium ($20) while simultaneously sharing their opt-in link with domain-specific peers or community beta users who match their exact niche audience. Remember that neither GOOtester nor any community platform controls Google Play's independent Production Access decision."
        ]
      }
    ],
    faqs: [
      {
        question: "Is Testers Community safe to use alongside GOOtester on the same Closed Testing track?",
        answer:
          "Yes, provided you never trade or solicit fake public Play Store ratings. You can authorize `gootester-community@googlegroups.com` alongside another Google Group in Play Console so your dedicated cohort protects your 12-tester quorum floor."
      },
      {
        question: "Why does GOOtester offer $6, $12, and $20 tiers instead of one flat price?",
        answer:
          "Different apps carry different risk tolerances. Basic ($6, 12 testers / 14d) fits budget-constrained tests with existing organic testers; Standard ($12, 15 testers / 16d + separate ARM64 ADB QA) adds dropout protection for most solo launches; Premium ($20, 25 testers / 24d + separate ARM64 ADB QA) supports multi-release high-margin launches."
      },
      {
        question: "Does GOOtester require me to install other developers' Android apps?",
        answer:
          "Never. GOOtester is not a reciprocal swap or credit-farming network — you spend zero minutes installing third-party pre-release apps on your own handset."
      },
      {
        question: "Does either platform guarantee Google Play Production Access approval?",
        answer:
          "No. Google LLC evaluates every Production Access application independently based on policy compliance, Vitals stability, and testing depth. Be cautious of any service promising guaranteed approval."
      }
    ],
    relatedBlogSlugs: [
      "testers-community-alternatives-google-play-12-testers-2026",
      "how-to-hire-12-google-play-testers-safely-buyer-checklist",
      "why-test-for-test-exchange-apps-fail-day-9-dropout-crisis"
    ]
  },
  {
    slug: "gootester-vs-12tester",
    canonicalPath: "/compare/gootester-vs-12tester",
    title: "GOOtester vs. 12Tester & 12testers.io: Pricing, Dropout Buffers & CI/CD QA",
    subtitle:
      "Compare GOOtester against 12Tester and 12testers.io across one-time pricing tiers, human dropout protection buffers, physical-device ARM64 ADB QA, GitHub Actions release sync, and zero-credential security.",
    metaTitle: "GOOtester vs. 12Tester & 12testers.io (2026) — GOOtester",
    metaDescription:
      "Compare GOOtester ($6-$20 one-time) vs. 12Tester and 12testers.io on pricing tiers, dropout buffers, physical ARM64 ADB QA, CI/CD sync, and security.",
    directAnswer:
      "Both GOOtester and specialized closed-testing providers like 12Tester / 12testers.io help solo Android developers coordinate human testers over Google Play's 14-day window without reciprocal swaps. GOOtester differentiates with transparent $6/$12/$20 one-time per-app tiers, built-in 15-to-25 tester dropout buffers, isolated physical ARM64 ADB QA diagnostics, and an open-source GitHub Actions CI release sync bridge.",
    verdictSummary:
      "When evaluating **GOOtester** against **12Tester / 12testers.io**, focus on four verifiable operational factors: exact per-app cost versus headcount buffer (15 humans for $12 or 25 humans for $20 vs. exact 12-tester minimums), whether automated hardware diagnostics are separated transparently from human testers, whether your service clock waits until Play Console setup is live, and whether your CI/CD workflow can log `.aab` SHA-256 releases automatically without sharing Google credentials.",
    matrix: {
      headers: [
        "Capability / Criterion",
        "GOOtester ($6 / $12 / $20 One-Time)",
        "12Tester / 12testers.io Style Single-Tier Services"
      ],
      rows: [
        [
          "One-Time Pricing Tiers",
          "$6 Basic (12/14d) · $12 Standard (15/16d) · $20 Premium (25/24d) per app",
          "Typically $15–$30+ per app depending on current plan promos & duration"
        ],
        [
          "Built-In Dropout Margin",
          "+3 testers / +2 days on Standard ($12); +13 testers / +10 days on Premium ($20)",
          "Often centered on exact 12–15 testers with shorter buffer windows"
        ],
        [
          "Separate Physical ARM64 ADB QA",
          "Yes — dedicated physical ARM64 `meminfo`, `gfxinfo`, crash/ANR telemetry on Standard & Premium",
          "Primarily human opt-in tracking; rarely includes isolated physical ARM64 ADB vitals reports"
        ],
        [
          "CI/CD & GitHub Actions Sync",
          "Native open-source GitHub Action + `/api/v1/ci/release` SHA-256 lineage API",
          "Manual dashboard submission without scoped CI release API endpoints"
        ],
        [
          "Play Console Credential Boundary",
          "Strict zero-credential Google Group (`gootester-community@googlegroups.com`) only",
          "Google Group or email list opt-in (verify no Console Users & Permissions invite required)"
        ],
        [
          "Service Clock Activation",
          "Starts ONLY after Dodo checkout AND verified live Closed Testing track",
          "Check carefully whether countdown begins at order placement or post-review"
        ],
        [
          "Production Access Guarantee",
          "Honest policy: Google Play decides independently — zero false guarantees",
          "Google Play decides independently regardless of vendor marketing claims"
        ]
      ]
    },
    sections: [
      {
        heading: "Why Buffer Headcount and Post-Setup Clock Activation Matter Most",
        paragraphs: [
          "Across managed closed-testing platforms like GOOtester and 12Tester / 12testers.io, the core compliance requirement from Google Play is identical: at least **12 consented human testers** must remain continuously opted in on your Closed Testing track for **14 consecutive UTC days**.",
          "Where launches actually succeed or stall is in operational edge cases. First, initial Play Console track reviews routinely take 2 to 6 days after uploading `versionCode 1`; if a testing vendor starts burning your 14-day clock at checkout before your opt-in URL is even reachable, you lose critical days. GOOtester's clock starts strictly after `gootester-community@googlegroups.com` setup and opt-in reachability are confirmed.",
          "Second, exact `N = 12` cohorts have zero margin for real-world phone resets or accidental opt-outs. At $12 USD one-time, GOOtester Standard enrolls **15 consented humans across 16 days**, and Premium ($20 USD) enrolls **25 consented humans across 24 days** — giving indie builders substantial statistical cushion at an accessible one-time price."
        ],
        bullets: [
          "Inspect any provider's clock-start rule before paying: checkout-start clocks penalize normal Play Console review queues.",
          "Confirm whether email-list CSV updates or a single Google Group (`gootester-community@googlegroups.com`) are used.",
          "Ensure zero recurring subscription rebilling applies if Google takes 7 days to evaluate Production Access."
        ]
      },
      {
        heading: "CI/CD Release Lineage and Isolated ARM64 Hardware Diagnostics",
        paragraphs: [
          "Modern solo builders shipping Flutter, Expo, Kotlin Compose, or AI-assisted Capacitor apps iterate multiple times during their 14-day closed test. GOOtester integrates directly with GitHub Actions (`uses: nghi25211dd1488/gootester-ci-release-action@v1`) and scoped Bearer tokens (`ci:release`, `ci:read`) so every incremental `versionCode` `.aab` computes a local `SHA-256` checksum and logs its release notes alongside version-bound human feedback.",
          "In parallel, Standard ($12) and Premium ($20) include separate physical-device ARM64 ADB QA passes measuring real `RAM PSS`, `UI frame jank`, and `logcat` crash/ANR stability — always displayed in a distinct Automated QA view so automated engineering checks are never conflated with human closed testers."
        ]
      },
      {
        heading: "Zero-Credential Security & Independent Google Play Governance",
        paragraphs: [
          "Never grant any external testing service login credentials, keystore files, or `Users and permissions` invitations inside your Google Play Console. Both your Play App Signing keys and developer identity stay 100% isolated under your own account when routing testers exclusively through `gootester-community@googlegroups.com` and Google Play's official testing opt-in URL."
        ]
      }
    ],
    faqs: [
      {
        question: "Why does GOOtester link GitHub Actions if Google Play still requires uploading `.aab` bundles?",
        answer:
          "Uploading your `.aab` via Play Console or the Android Publisher API publishes the binary to Google, while GOOtester's GitHub Action registers the `versionCode`, `versionName`, `SHA-256` hash, and release notes in your campaign timeline so human tester feedback maps cleanly to each iteration."
      },
      {
        question: "Is $12 Standard enough, or do I need $20 Premium?",
        answer:
          "For most single-app indie launches, Standard ($12 one-time: 15 human testers, 16 days, separate ARM64 ADB QA) provides a strong +3 tester and +2 day buffer. Choose Premium ($20 one-time: 25 testers, 24 days) when launching games, complex login/billing apps, or agency client builds needing maximum retention margin."
      },
      {
        question: "Do I need to manually paste 15 or 25 Gmail addresses into Play Console?",
        answer:
          "No. GOOtester uses a single Google Group (`gootester-community@googlegroups.com`) inside `Closed testing -> Testers -> Google Groups`, avoiding CSV typos and allowing seamless buffer replacements without re-submitting Play Console changes."
      }
    ],
    relatedBlogSlugs: [
      "testers-community-alternatives-google-play-12-testers-2026",
      "how-to-hire-12-google-play-testers-safely-buyer-checklist",
      "automating-closed-testing-releases-github-actions-ci-bridge"
    ]
  },
  {
    slug: "gootester-vs-ontest-app",
    canonicalPath: "/compare/gootester-vs-ontest-app",
    title: "GOOtester vs. onTest.app: Tester Buffer Margin, QA Separation & Answer Co-Pilot",
    subtitle:
      "Compare GOOtester ($6 Basic / $12 Standard 15 testers 16d + ARM64 QA / $20 Premium 25 testers 24d) against onTest.app ($19.99 one-time for 12 devices / 15 days) on dropout cushion, QA provenance, and Production Access prep.",
    metaTitle: "GOOtester vs. onTest.app (Pricing & QA Matrix) — GOOtester",
    metaDescription:
      "Compare GOOtester ($6/$12/$20 for 12-25 testers) vs. onTest.app ($19.99 for 12 devices/15d): dropout margin, separated ADB QA, and Answer Co-Pilot.",
    directAnswer:
      "onTest.app offers a $19.99 one-time package covering 12 devices over 15 days, whereas GOOtester delivers 15 consented human testers across 16 days plus separate physical ARM64 ADB QA for $12 Standard, or 25 humans across 24 days for $20 Premium — adding higher dropout buffer margin, explicit human-vs-automated QA separation, and Answer Co-Pilot drafting.",
    verdictSummary:
      "Both **GOOtester** and **onTest.app** embrace developer-friendly one-time per-app pricing rather than monthly recurring subscriptions. At the same ~$20 price point, **GOOtester Premium ($20)** scales from 12 devices / 15 days up to **25 consented human testers across 24 days** (or **GOOtester Standard at $12** for 15 testers / 16 days), while keeping physical ARM64 ADB telemetry strictly separate from human opt-in counts and supplying version-backed Answer Co-Pilot drafts for Google's 3 Production Access prompts.",
    matrix: {
      headers: [
        "Comparison Metric",
        "GOOtester Basic ($6) / Standard ($12) / Premium ($20)",
        "onTest.app ($19.99 One-Time Package)"
      ],
      rows: [
        [
          "One-Time Price per App",
          "$6 Basic · $12 Standard · $20 Premium USD (zero recurring fees)",
          "$19.99 USD one-time"
        ],
        [
          "Human Tester Headcount & Buffer",
          "12 (Basic), 15 (+3 buffer, Standard), or 25 (+13 buffer, Premium) human testers",
          "12 devices / testers (zero extra headcount margin above Google's 12 minimum)"
        ],
        [
          "Testing Window Duration",
          "14 days (Basic) · 16 days (Standard) · 24 days (Premium) post-setup",
          "15 days (+1 buffer day over Google's 14-day requirement)"
        ],
        [
          "Human vs. Automated QA Separation",
          "Explicitly separated: human testers NEVER conflated with physical ARM64 ADB QA runs",
          "Verify whether device count represents independent human Google accounts vs. lab devices"
        ],
        [
          "Hardware Vitals Telemetry",
          "Dedicated physical ARM64 ADB `meminfo` PSS, `gfxinfo` jank & crash/ANR on Standard & Premium",
          "Standard device test execution / reporting"
        ],
        [
          "Production Access Questionnaire Prep",
          "Built-in Answer Co-Pilot grounded in version-linked human feedback & `.aab` changelog",
          "Manual questionnaire drafting by developer"
        ],
        [
          "Play Console Access Model",
          "Zero credentials — `gootester-community@googlegroups.com` Google Group only",
          "Testing link / group access (no Play Console login needed)"
        ],
        [
          "Approval Honesty",
          "Google Play decides Production Access independently (no false guarantees)",
          "Google Play decides Production Access independently"
        ]
      ]
    },
    sections: [
      {
        heading: "Why 15–25 Testers Beats Exact 12 Devices at the Same Price Point",
        paragraphs: [
          "Google Play's closed-testing mandate sets **12 opted-in testers for 14 consecutive days** as a hard floor — not a suggested target. If a 12-tester roster drops to 11 for even one UTC rollup window because a device resets, a tester accidentally leaves the program, or Play Console delays attribution on one account, your 14-day readiness timer stalls.",
          "Comparing one-time economics makes the buffer tradeoff concrete: **onTest.app's $19.99** tier targets 12 devices over 15 days. On GOOtester, **$12 Standard** gives you **15 consented humans across 16 days** (saving $7.99 while adding +3 human cushion and +1 extra buffer day), and **$20 Premium** — essentially identical to $19.99 — expands that cohort to **25 consented humans across 24 days** so even multi-week review delays or mid-campaign updates never threaten your quorum."
        ],
        bullets: [
          "Basic ($6): 12 humans / 14 days when you already have organic beta users providing extra margin.",
          "Standard ($12): 15 humans / 16 days + separate physical ARM64 ADB QA for most solo indie releases.",
          "Premium ($20): 25 humans / 24 days + separate physical ARM64 ADB QA for maximum safety margin."
        ]
      },
      {
        heading: "Explicit Separation Between Human Closed Testers and Automated Device QA",
        paragraphs: [
          "Whenever a closed-testing provider uses the phrase '12 devices', Android developers should ask a critical technical question: are those 12 independent consented human Google accounts opting in natively through Google Play, or automated hardware devices running scripted opens? Under Google Play's closed-testing signals, genuine human adoption across real accounts matters deeply — and automated scripts should never masquerade as human users.",
          "GOOtester enforces a strict architectural separation (`Truthful Evidence & Zero-Conflation`): your 12, 15, or 25 consented human participants are tracked strictly in the Human Continuity timeline, while our physical ARM64 ADB QA runs (`dumpsys meminfo`, `dumpsys gfxinfo`, `logcat` crash/ANR capture) execute on separate lab hardware solely to uncover engineering bugs before Production review."
        ]
      },
      {
        heading: "Answer Co-Pilot: Grounding Your Production Access Form in Real Version Evidence",
        paragraphs: [
          "When Day 14 finishes, developers still face Google Play's 3 mandatory Production Access prompts covering recruitment, tester engagement, and changes shipped from feedback. GOOtester's Answer Co-Pilot synthesizes your actual campaign release history (`versionCode 1 -> 2 -> 3`) and version-linked human feedback observations into structured, truthful drafts — helping you avoid generic one-line answers that trigger `More testing required` rejections."
        ]
      }
    ],
    faqs: [
      {
        question: "Why does GOOtester emphasize 'human testers' instead of '12 devices'?",
        answer:
          "Google Play tracks opted-in human Google accounts on your Closed Testing track and looks for authentic human usage signals. Labeling physical-device ADB QA strictly separately from consented human testers ensures transparent provenance and prevents misleading counts."
      },
      {
        question: "Can I preview GOOtester's Answer Co-Pilot structure before paying?",
        answer:
          "Yes! You can explore our free interactive `/tools/production-access-questionnaire-builder` and inspect illustrative deliverable structures at `/sample-reports` with zero login required."
      },
      {
        question: "When does GOOtester's 16-day or 24-day timer begin after I pay $12 or $20?",
        answer:
          "Never at checkout. Your paid service clock begins ONLY after both your Dodo Payments transaction AND your live Play Console `gootester-community@googlegroups.com` Closed Testing configuration are verified."
      }
    ],
    relatedBlogSlugs: [
      "testers-community-alternatives-google-play-12-testers-2026",
      "google-play-production-access-questionnaire-winning-examples-2026",
      "human-closed-testers-vs-automated-physical-device-adb-qa"
    ]
  },
  {
    slug: "gootester-vs-closedtestpro",
    canonicalPath: "/compare/gootester-vs-closedtestpro",
    title: "GOOtester vs. Closed Test Pro: Private Managed Cohorts vs. Public Credit Feeds",
    subtitle:
      "Compare GOOtester ($6/$12/$20 one-time private managed cohorts) against Closed Test Pro's free credit feed and ~$9.99 Pro / ~$21.99 Premium plans across privacy, dropout margins, and zero-credential security.",
    metaTitle: "GOOtester vs. Closed Test Pro (2026 Matrix) — GOOtester",
    metaDescription:
      "Objective comparison of GOOtester ($6-$20 one-time) vs. Closed Test Pro free feeds and Pro/Premium plans: private cohorts, dropout safety, and security.",
    directAnswer:
      "Closed Test Pro combines a free public credit-exchange feed with paid Pro (~$9.99) and Premium (~$21.99) tiers, which suits developers comfortable listing pre-launch apps in an open exchange directory. GOOtester ($6/$12/$20 one-time) coordinates private managed cohorts via `gootester-community@googlegroups.com` with zero public feed exposure, separate physical ARM64 ADB QA, and zero Play Console credentials.",
    verdictSummary:
      "Choose **Closed Test Pro** if you want to start in a free public credit-exchange feed before deciding whether to upgrade to its ~$9.99 Pro or ~$21.99 Premium tiers. Choose **GOOtester** ($6 Basic, $12 Standard, or $20 Premium one-time) if you prefer keeping pre-launch client or stealth apps out of public swap feeds, want 15-to-25 human buffers plus separate physical ARM64 ADB QA diagnostics, and value CI/CD release sync with zero Play Console credentials.",
    matrix: {
      headers: [
        "Evaluation Factor",
        "GOOtester ($6 / $12 / $20 One-Time)",
        "Closed Test Pro (Free Feed + ~$9.99 Pro / ~$21.99 Premium)"
      ],
      rows: [
        [
          "Pricing Structure",
          "$6 Basic (12/14d) · $12 Standard (15/16d) · $20 Premium (25/24d) one-time",
          "Free public credit-exchange feed; ~$9.99 Pro and ~$21.99 Premium paid tiers"
        ],
        [
          "Pre-Launch App Visibility",
          "Private managed campaign — your stealth/client app is never broadcast on a public swap feed",
          "Free/community tiers rely on public directory feeds where other developers browse & swap"
        ],
        [
          "Reciprocal App Testing Required?",
          "Never — zero credit earning or third-party app installs",
          "Required on free credit feed; reduced/eliminated on paid Pro/Premium upgrades"
        ],
        [
          "Cohort Buffer & Window",
          "15 testers / 16d ($12 Standard) or 25 testers / 24d ($20 Premium)",
          "Varies by tier (compare exact tester count & days beyond 14 before ordering)"
        ],
        [
          "Separate Physical ARM64 ADB QA",
          "Included on Standard ($12) & Premium ($20) (`meminfo`, `gfxinfo`, crash/ANR)",
          "Primarily opt-in & tester coordination without isolated physical ARM64 ADB telemetry"
        ],
        [
          "Zero-Credential Security",
          "Strict Google Group (`gootester-community@googlegroups.com`) boundary; zero Console logins",
          "Uses Google Group / Play opt-in URL (never share Console Admin logins anywhere)"
        ],
        [
          "GitHub Actions CI/CD Sync",
          "Official GitHub Action + `/api/v1/ci/release` SHA-256 lineage",
          "Manual submission workflow"
        ],
        [
          "Approval Policy",
          "Google Play decides Production Access independently",
          "Google Play decides Production Access independently"
        ]
      ]
    },
    sections: [
      {
        heading: "Private Managed Coordination vs. Public Pre-Launch Feed Exposure",
        paragraphs: [
          "Public credit-exchange apps such as Closed Test Pro's free tier work well for open hobby projects that don't mind posting their app name, screenshots, and opt-in URL into a public feed browsed by hundreds of other indie developers. Earning swap credits lets you test the waters with zero upfront cash before deciding whether a ~$9.99 Pro or ~$21.99 Premium upgrade fits your schedule.",
          "However, agencies building NDA client apps, SaaS startups shipping a mobile companion before an embargoed Product Hunt launch, and solo builders protecting original product ideas often want **private managed coordination** without broadcasting unreleased builds onto public exchange boards. GOOtester routes your campaign privately to consented human participants authorized via `gootester-community@googlegroups.com` — keeping pre-launch metadata off public swap feeds."
        ],
        bullets: [
          "Ideal for client NDA engagements, stealth SaaS betas, and original indie utility launches.",
          "Zero time lost installing unfamiliar community apps onto your daily Android phone.",
          "One-time Dodo Payments checkout ($6/$12/$20) with zero recurring monthly billing."
        ]
      },
      {
        heading: "Comparing ~$10–$22 Paid Tiers on Engineering & QA Depth",
        paragraphs: [
          "At the paid tier ($12 GOOtester Standard vs. ~$9.99 Pro, or $20 GOOtester Premium vs. ~$21.99 Premium), look beyond raw tester count to what helps you actually pass Google Play's Day-15 human evaluation. Google Play rejects apps that crash in Pre-Launch Reports, exhibit broken API 35/36 insets, or ship zero improvements across the 14-day window.",
          "GOOtester pairs 15 human testers over 16 days ($12) or 25 human testers over 24 days ($20) with an isolated physical ARM64 ADB QA diagnostic run measuring cold-start stability, `RAM PSS`, `gfxinfo` slow-frame ratios, and crash/ANR counts — strictly separated from human headcount so you get actionable engineering diagnostics alongside your human cohort."
        ]
      },
      {
        heading: "Protecting Your Play Console Account with Zero-Credential Architecture",
        paragraphs: [
          "Regardless of which closed-testing workflow you choose, uphold one non-negotiable security invariant: never share Google account passwords, signing keystores, or Play Console `Users and permissions` invitations. Authorizing `gootester-community@googlegroups.com` inside `Closed testing -> Testers -> Google Groups` grants opt-in eligibility only — preserving 100% developer ownership and eliminating Associated Account contagion risk."
        ]
      }
    ],
    faqs: [
      {
        question: "Does GOOtester list my pre-launch Android app in a public directory?",
        answer:
          "No. GOOtester never broadcasts your unreleased app on a public reciprocal-swap feed. Only assigned, consented human testers authorized via `gootester-community@googlegroups.com` receive your Play Console web opt-in link."
      },
      {
        question: "How does GOOtester Premium ($20) compare in value to ~$21.99 paid tiers?",
        answer:
          "For $20 USD one-time, GOOtester Premium provides 25 consented human testers across 24 consecutive days (+13 tester cushion and +10 days beyond Google's minimum), separate physical-device ARM64 ADB QA, CI/CD release sync, and Answer Co-Pilot drafting."
      },
      {
        question: "Does GOOtester start my service timer if my Closed Testing track is still in Google review?",
        answer:
          "No. Your 14-day, 16-day, or 24-day service clock starts strictly after our preflight check verifies that your Closed Testing track is live and `gootester-community@googlegroups.com` is properly attached."
      }
    ],
    relatedBlogSlugs: [
      "testers-community-alternatives-google-play-12-testers-2026",
      "google-play-high-risk-behavior-associated-account-ban-prevention",
      "zero-credential-security-never-share-play-console-login-or-keystore"
    ]
  },
  {
    slug: "gootester-vs-fasttesters-and-realapptesters",
    canonicalPath: "/compare/gootester-vs-fasttesters-and-realapptesters",
    title: "GOOtester vs. Fast Testers & RealAppTesters: Pricing, Buffers & ADB Vitals",
    subtitle:
      "An objective comparison of GOOtester ($6/$12/$20 one-time) against Fast Testers ($15 for 15 testers/16d) and RealAppTesters — evaluating per-app pricing, Streak Shield replacement buffers, physical ARM64 ADB QA, and CI/CD sync.",
    metaTitle: "GOOtester vs. Fast Testers & RealAppTesters — GOOtester",
    metaDescription:
      "Compare GOOtester ($6/$12/$20) vs. Fast Testers ($15/15 testers) and RealAppTesters on pricing, Streak Shield buffers, ARM64 ADB QA, and CI/CD sync.",
    directAnswer:
      "Fast Testers ($15 for 15 testers over 16 days) and RealAppTesters offer managed closed-testing services aimed at indie Android launches. GOOtester undercuts single-tier pricing with $12 Standard (15 testers, 16 days) and $20 Premium (25 testers, 24 days) while adding Streak Shield auto-replacement buffers, isolated physical ARM64 ADB vitals diagnostics, and GitHub Actions CI/CD sync.",
    verdictSummary:
      "All three services recognize that unmanaged 12-person DIY groups fail too often and aim to provide real human testers over a 14+ day window. **GOOtester Standard ($12)** matches a 15-tester / 16-day cushion at a lower one-time cost than **$15** tiers while bundling **separate physical-device ARM64 ADB vitals QA**, **Streak Shield auto-replacement** buffer protection, **post-setup clock start**, and **scoped GitHub Actions CI release sync**.",
    matrix: {
      headers: [
        "Comparison Dimension",
        "GOOtester ($6 / $12 / $20 One-Time)",
        "Fast Testers ($15 for 15 Testers / 16d)",
        "RealAppTesters (Managed Packages)"
      ],
      rows: [
        [
          "15-Tester / 16-Day Benchmark Cost",
          "$12 USD one-time (Standard) · $20 for 25 testers / 24d (Premium)",
          "$15 USD one-time (15 testers / 16 days)",
          "Varies by package tier (typically $15–$35+ per app)"
        ],
        [
          "Entry Budget Tier",
          "$6 USD Basic (12 testers / 14d one-time)",
          "Single-focused $15 tier",
          "Higher minimum package price"
        ],
        [
          "Streak Shield / Dropout Replacement",
          "Active buffer monitoring & automatic Google Group replacement without CSV edits",
          "3-tester buffer built into 15-tester cohort",
          "Managed cohort coverage (check replacement SLA per plan)"
        ],
        [
          "Separate Physical ARM64 ADB Vitals QA",
          "Included on Standard ($12) & Premium ($20) (`meminfo`, `gfxinfo`, crash/ANR)",
          "Human testing focus (no separate physical ARM64 ADB vitals telemetry)",
          "Human testing & feedback reports (no separate ADB hardware vitals)"
        ],
        [
          "CI/CD & GitHub Action Sync",
          "Official GitHub Action + `/api/v1/ci/release` SHA-256 provenance API",
          "Manual release tracking",
          "Manual release tracking"
        ],
        [
          "Service Clock Start Rule",
          "Strictly AFTER verified `gootester-community@googlegroups.com` track readiness",
          "Check activation timing vs. initial Google Play review delay",
          "Check activation timing vs. initial Google Play review delay"
        ],
        [
          "Play Console Credentials",
          "Zero credentials — Google Group (`gootester-community@googlegroups.com`) only",
          "No Play Console login required",
          "No Play Console login required"
        ],
        [
          "Production Access Guarantee",
          "None — Google Play alone makes Production Access decisions",
          "Google Play decides independently",
          "Google Play decides independently"
        ]
      ]
    },
    sections: [
      {
        heading: "Unit Economics & Streak Shield Dropout Protection Compared",
        paragraphs: [
          "Fast Testers popularized the sensible `15 testers / 16 days` buffer ratio at $15 USD — recognizing that exact 12-tester rosters leave zero room for human life events or UTC clock skew. RealAppTesters similarly markets managed real-device human testing packages for developers who want hands-off coordination.",
          "GOOtester builds on that buffer insight with sharper indie unit economics and operational automation: **GOOtester Standard delivers 15 consented human testers across 16 days for $12 USD one-time** (20% less than $15), while **GOOtester Premium scales to 25 consented human testers across 24 days for $20 USD**. Because recruitment runs through our unified Google Group (`gootester-community@googlegroups.com`), Streak Shield can rotate replacement participants cleanly without asking you to edit Play Console email CSV lists or risk resetting queued Publishing Overview changes."
        ],
        bullets: [
          "Standard ($12): 15 humans / 16d + Streak Shield buffer + separate ARM64 ADB QA.",
          "Premium ($20): 25 humans / 24d + maximum attrition margin for multi-update launches.",
          "Zero recurring subscriptions — pay once per `applicationId` via Dodo Payments."
        ]
      },
      {
        heading: "Why Separate Physical-Device ARM64 ADB QA Catches What Opt-Ins Miss",
        paragraphs: [
          "Even with 15 or 25 real human testers opted in cleanly, an unseen native memory leak, 16 KB ELF alignment fault on Android 15/16, or 25% slow-frame scroll jank spike in `dumpsys gfxinfo` can still degrade Android Vitals or trigger a Pre-Launch Report crash warning.",
          "GOOtester runs physical-device ARM64 ADB QA diagnostics separately from human testers on every Standard ($12) and Premium ($20) campaign, giving you quantitative `RAM PSS`, frame-timing, and crash/ANR telemetry alongside versioned human UX feedback — without ever counting lab devices as human closed testers."
        ]
      },
      {
        heading: "CI/CD Release Lineage for Active Multi-Update Closed Tests",
        paragraphs: [
          "Google Play's Production Access questionnaire explicitly asks what changes you made based on tester feedback. Connecting GOOtester's open-source GitHub Action (`gootester-ci-release-action`) or REST endpoint (`/api/v1/ci/release`) records each `.aab`'s `versionCode` and `SHA-256` digest automatically whenever you push fixes, creating a clean, truthful release timeline for Day 15 — while always respecting that Google Play alone makes final Production Access decisions."
        ]
      }
    ],
    faqs: [
      {
        question: "How does Streak Shield work without touching my Play Console account?",
        answer:
          "Because your Closed Testing track authorizes `gootester-community@googlegroups.com` as a Google Group rather than a static CSV list, GOOtester can assign replacement consented human testers through group membership automatically if an assigned tester becomes unavailable — requiring zero Play Console edits from you."
      },
      {
        question: "If I ship 5 apps this year, how much do I save with GOOtester Standard ($12) vs. $15–$25 services?",
        answer:
          "Five apps on GOOtester Standard ($12 one-time) total $60 USD all-in — saving $15 to $65+ compared to $15–$25 single-tier competitors while including separate physical-device ARM64 ADB QA and CI/CD release sync on every app."
      },
      {
        question: "Does GOOtester guarantee that Google Play will approve my app on Day 15?",
        answer:
          "No. Google Play evaluates every app independently on policy compliance, stability, and genuine testing evidence. GOOtester provides managed human closed-testing coordination, separate ARM64 QA diagnostics, and honest Answer Co-Pilot preparation — never fake approval promises."
      }
    ],
    relatedBlogSlugs: [
      "testers-community-alternatives-google-play-12-testers-2026",
      "why-14-day-closed-testing-clocks-reset-day-10-prevention-guide",
      "human-closed-testers-vs-automated-physical-device-adb-qa"
    ]
  },
  {
    slug: "google-play-closed-testing-vs-firebase-app-distribution",
    canonicalPath: "/compare/google-play-closed-testing-vs-firebase-app-distribution",
    title: "Google Play Closed Testing vs. Firebase App Distribution: What Counts Toward 14 Days",
    subtitle:
      "Why Firebase App Distribution is ideal for fast internal QA builds and Crashlytics checks — yet counts for ZERO days toward Google Play's mandatory 12-tester, 14-day Production Access rule.",
    metaTitle: "Play Closed Testing vs. Firebase Distribution — GOOtester",
    metaDescription:
      "Why Firebase App Distribution cannot satisfy Google Play's 12-tester, 14-day Production Access rule, and how to pair Firebase QA with Closed Testing.",
    directAnswer:
      "Firebase App Distribution is excellent for distributing rapid pre-release `.apk` or `.aab` builds to internal QA engineers with zero review delay, but it earns **zero credit** toward Google Play's mandatory 12-tester, 14-consecutive-day personal developer gate. Only an official Google Play Console **Closed Testing** track advances your Production Access readiness counter.",
    verdictSummary:
      "Use **Firebase App Distribution** during early Day-minus-7 internal development when you want instant build links, Firebase Crashlytics breadcrumbs, and zero Play Store policy waits. The moment your app is ready to start its mandatory 14-day Production Access clock on a personal Play Console account, move immediately to an official **Google Play Console Closed Testing track** (with `gootester-community@googlegroups.com` and Google Play App Signing) — because zero Firebase App Distribution testers ever count toward Google's 12-tester requirement.",
    matrix: {
      headers: [
        "Release & Compliance Property",
        "Google Play Console Closed Testing Track",
        "Firebase App Distribution (App Tester)"
      ],
      rows: [
        [
          "Counts Toward 12-Tester / 14-Day Production Gate?",
          "YES — The ONLY track that advances the 14-day Production Access counter",
          "NO — 0 testers and 0 days ever count in Google Play Console"
        ],
        [
          "Binary Delivery & Signing",
          "Official `.aab` signed by Google Play App Signing via Play Store",
          "Direct `.apk` or `.aab` (links to Play Internal App Sharing if `.aab`)"
        ],
        [
          "Google Play Policy Review",
          "Runs full Play Store policy review + automated Pre-Launch Report",
          "Zero Play Store policy review (instant link availability in seconds)"
        ],
        [
          "Certified Android 2026/2027 Verification",
          "Trusted natively via verified Play App Signing certificate worldwide",
          "Raw `.apk` sideloads require registered developer identity + SHA-256 key"
        ],
        [
          "Play Billing & Licensing Behavior",
          "Tests real Play Store subscription/IAP sandbox with License Testers",
          "Sideloaded `.apk` fails Play Billing unless exact signed package matches Play"
        ],
        [
          "Tester Opt-In Friction",
          "One-click official Play web opt-in (`play.google.com/apps/testing/<pkg>`)",
          "Requires installing Firebase App Tester app + enabling Unknown Sources"
        ],
        [
          "Best Engineering Stage",
          "Mandatory 14-day personal account launch gate & Production promotion",
          "Rapid daily dev builds, PR previews & internal team dogfooding"
        ]
      ]
    },
    sections: [
      {
        heading: "Why Firebase App Distribution Testers Leave Your Play Console Clock at 0 of 14",
        paragraphs: [
          "Because both Firebase and Google Play live under the Google umbrella — and Firebase App Distribution even accepts `.aab` uploads linked to your Play Console account — thousands of Android engineers mistakenly assume that inviting 20 testers inside Firebase App Distribution satisfies Google Play's personal developer testing mandate.",
          "It does not. Google Play Console tracks Production Access eligibility exclusively through **Play Console Closed Testing opt-in records** (`play.google.com/apps/testing/<applicationId>`). Testing an app for three weeks with 30 engineers on Firebase App Distribution leaves your Play Console Dashboard stuck permanently at `0 of 12 testers opted-in` and `0 of 14 days`.",
          "Furthermore, starting September 2026 in Brazil, Indonesia, Singapore, and Thailand (and globally in 2027), Certified Android devices enforce OS-level Developer Verification on sideloaded `.apk` installs — adding extra friction to raw Firebase `.apk` distribution compared to official Play-signed Closed Testing splits."
        ],
        bullets: [
          "Firebase App Distribution skips Google Play's App Content, Data Safety, and Pre-Launch policy checks.",
          "Sideloaded Firebase APKs do not run Play Store's real Play App Signing key unless routed via Play Console.",
          "Play Billing License Testing and Play Integrity `PLAY_RECOGNIZED` verdicts require Play-installed builds."
        ]
      },
      {
        heading: "The Clean Two-Stage Pipeline: Firebase for Dev Speed, Closed Testing for Launch",
        paragraphs: [
          "You don't need to abandon Firebase App Distribution to ship smoothly on Google Play — simply sequence the two tools properly. During Sprint 1–3, push daily experimental commits to Firebase App Distribution (paired with Firebase Crashlytics and App Check debug tokens) so your core engineers iterate in 60 seconds without waiting on Play review.",
          "Once `versionCode 1` compiles cleanly with R8 minification, `targetSdk 35/36`, and 16 KB ELF alignment, upload your signed `.aab` to **Play Console -> Testing -> Closed testing**, add `gootester-community@googlegroups.com`, publish queued edits in `Publishing overview`, and kick off your 14-to-24-day human cohort ($6 Basic, $12 Standard, or $20 Premium — clock starting strictly after setup verification)."
        ]
      },
      {
        heading: "Promoting Directly from Closed Testing to Production Without Re-Signing",
        paragraphs: [
          "Another major advantage of Google Play Closed Testing over Firebase App Distribution is single-click promotion. Once Google Play independently approves your Production Access application after 14+ days of human testing and incremental `versionCode` refinements, you can promote your exact verified Closed Testing `.aab` straight into Production (or a 20% staged rollout) with identical Play App Signing SHA-256 signatures."
        ]
      }
    ],
    faqs: [
      {
        question: "If I link Firebase App Distribution to Google Play to distribute `.aab` files, does it count toward 14 days?",
        answer:
          "No. Linking Firebase App Distribution to Google Play uses Play's **Internal App Sharing** mechanism under the hood to generate split APKs, NOT a Play Console Closed Testing track. Zero days count toward Production Access."
      },
      {
        question: "Can I keep Firebase Crashlytics active inside my Google Play Closed Testing `.aab`?",
        answer:
          "Yes! Firebase Crashlytics works seamlessly inside Play Console Closed Testing `.aab` releases — just remember to upload ProGuard/R8 mapping files and NDK native debug symbols so stack traces symbolicate cleanly, and disclose Crashlytics diagnostics in Play Console `Data safety`."
      },
      {
        question: "How fast does Google Play Closed Testing approve incremental updates compared to Firebase?",
        answer:
          "While your very first Closed Testing `.aab` typically takes 1 to 5 days for initial policy review, subsequent bug-fix builds (`versionCode 2`, `versionCode 3`) generally propagate to opted-in testers within hours — and never reset your 14-day opt-in continuity counter."
      }
    ],
    relatedBlogSlugs: [
      "firebase-app-distribution-vs-google-play-closed-testing-rule",
      "google-play-closed-testing-vs-internal-testing-vs-open-testing",
      "how-google-play-counts-14-consecutive-days-opt-in-clock"
    ]
  }
]);

/* ============================================================================
 * 2. WAVE 8 NO-CODE, LOW-CODE & GAME ENGINE ANDROID PLAYBOOKS (6 ITEMS)
 * ========================================================================== */

export const WAVE8_FRAMEWORKS = deepFreeze([
  {
    slug: "flutterflow",
    stackName: "FlutterFlow",
    badge: "Low-Code Flutter",
    title: "FlutterFlow to Google Play Closed Testing Playbook: Keystores, Firebase SHA-1 & 12 Testers",
    subtitle:
      "Deploy FlutterFlow Android App Bundles (.aab) cleanly to Play Console Closed Testing — syncing Play App Signing SHA-1/SHA-256 with Firebase Auth, fixing 16 KB custom packages, and passing the 14-day personal account gate.",
    metaTitle: "FlutterFlow Google Play Closed Testing Guide — GOOtester",
    metaDescription:
      "Publish FlutterFlow Android .aab builds through Google Play 14-day closed testing. Sync Play Signing SHA-1 keys, fix 16 KB plugins, and pass review.",
    canonicalPath: "/frameworks/flutterflow",
    directAnswer:
      "Publishing a FlutterFlow app on a personal Google Play Console account requires uploading an initial signed `.aab` manually to your Closed Testing track before enabling FlutterFlow's automated Play Store deployment, registering Play App Signing SHA-1 and SHA-256 keys inside Firebase, verifying `targetSdk 35/36` and 16 KB plugins, and running 14-day closed testing.",
    configFile: "FlutterFlow Settings -> Mobile Deployment & android/app/build.gradle",
    packageIdField: "Package Name under Settings -> App Details",
    buildCommand: "flutter build appbundle --release --obfuscate --split-debug-info=build/symbols",
    configSnippet: {
      language: "yaml",
      filename: "flutterflow-play-preflight.yaml",
      code: `# FlutterFlow -> Google Play Closed Testing Checklist
app_details:
  package_name: com.example.flutterflowapp
  min_sdk: 24
  target_sdk: 35 # Update to 36 as FlutterFlow rolls out API 36 templates
deployment:
  track: closed_testing_alpha # Upload versionCode 1 manually in Play Console first!
  google_group: gootester-community@googlegroups.com
firebase_auth_sha_keys:
  - upload_key_sha1_and_sha256
  - play_app_signing_sha1_and_sha256 # REQUIRED or Google Sign-In fails with ApiException 10!`
    },
    gotchas: [
      {
        title: "Clicking FlutterFlow 'Deploy to Play Store' before uploading `versionCode 1` manually",
        detail:
          "Google Play's Android Publisher API rejects automated uploads until you create the app in Play Console and upload your very first signed `.aab` manually via the web UI. Export or build `versionCode 1` first, then attach your Service Account JSON for `versionCode 2+`."
      },
      {
        title: "Google Sign-In / Phone OTP failing after Play Store install due to missing Play App Signing SHA-1",
        detail:
          "FlutterFlow's Firebase setup wizard registers your local/upload certificate, NOT Google Play's cloud-managed App Signing certificate. Copy both SHA-1 and SHA-256 from `Play Console -> App integrity -> Play app signing` into Firebase Project Settings before testers install."
      },
      {
        title: "Outdated `pub.dev` Custom Actions or native Flutter plugins breaking 16 KB (`0x4000`) alignment",
        detail:
          "Core Flutter 3.27+ binaries align to 16 KB pages, but third-party custom code widgets pulling old WebRTC, PDF, or SQLite native plugins can inject 4 KB `.so` files that fail Android 15/16 bundle validation."
      },
      {
        title: "Firebase Auth login screens with zero `App access` demo account in Play Console",
        detail:
          "FlutterFlow apps commonly gate Screen 1 behind email/Google Auth. Without a working non-OTP demo account (`support@example.com`) entered in `App content -> App access`, Google Play reviewers immediately reject Closed Testing builds."
      }
    ],
    sections: [
      {
        heading: "Bridging FlutterFlow Mobile Deployment with Google Play Closed Testing",
        paragraphs: [
          "FlutterFlow generates genuine compiled Flutter Dart code (`libapp.so` + Impeller engine), which means FlutterFlow apps do **not** suffer from WebView wrapper rejections on Google Play. Where FlutterFlow builders stumble is Play Console orchestration: FlutterFlow's one-click Play Store Deployment button requires a Service Account with Release Manager permissions AND expects `versionCode 1` to already exist in Play Console.",
          "Start by downloading your FlutterFlow code (or running a local `flutter build appbundle --release` via FlutterFlow CLI / GitHub sync), manually uploading `versionCode 1` into `Closed testing -> Alpha`, enabling 170+ countries, and adding `gootester-community@googlegroups.com` under `Google Groups`. Once your initial track clears Google review, FlutterFlow's deployment pipeline or GitHub Actions can push `versionCode 2` and `versionCode 3` cleanly during your 14-day window."
        ],
        bullets: [
          "Keep your FlutterFlow package name permanent (`com.example.app`) — Play Console locks `applicationId` forever after upload 1.",
          "Copy both **Upload Key** and **Play App Signing** SHA-1/SHA-256 fingerprints into Firebase Console.",
          "Publish a static HTTPS Account Deletion page (`/delete-account`) if your FlutterFlow app creates Firebase Auth accounts."
        ]
      },
      {
        heading: "Auditing Permissions, Data Safety & Edge-to-Edge Safe Areas in FlutterFlow",
        paragraphs: [
          "FlutterFlow automatically injects Android manifest permissions whenever you drop Camera, Location, Push Notification, or Photo Upload actions into a page. Before uploading to Closed Testing, audit `Settings -> Permissions` and remove any unused toggles (especially `READ_MEDIA_IMAGES` or background location) so you do not trigger unnecessary Special Access questionnaires.",
          "Enable `SafeArea` on every FlutterFlow Scaffold page — especially screens with pinned bottom buttons or `NavBar` widgets — so Android 15/16 edge-to-edge system navigation bars never overlap clickable CTAs on physical ARM64 handsets."
        ]
      },
      {
        heading: "Coordinating 12–25 Human Testers Plus Separate ARM64 ADB QA",
        paragraphs: [
          "Because FlutterFlow apps are still bound by Google Play's personal developer rule, completing 14 consecutive opted-in days with at least 12 real humans is mandatory before applying for Production Access (decided solely by Google Play). GOOtester's clock starts strictly after your `gootester-community@googlegroups.com` Closed Testing track is live — giving you 12 ($6 Basic), 15 ($12 Standard), or 25 ($20 Premium) consented humans plus Standard/Premium's separate physical ARM64 ADB QA catching Impeller scroll jank or Firebase auth crashes early."
        ]
      }
    ],
    faqs: [
      {
        question: "Can FlutterFlow publish directly to Google Play Production on a new personal account?",
        answer:
          "No. Even with FlutterFlow's automated Google Play deployment configured, personal Play Console accounts created after November 13, 2023 must first complete Closed Testing with 12+ opted-in humans for 14 consecutive days and obtain Production Access approval from Google."
      },
      {
        question: "Why does Google Sign-In work in FlutterFlow Run Mode / APK but fail after Closed Testing install?",
        answer:
          "Google Play App Signing re-signs your `.aab` with Google's cloud key before delivering split APKs to testers. Adding the Play App Signing SHA-1 and SHA-256 from Play Console into Firebase Authentication fixes `ApiException: 10` immediately."
      },
      {
        question: "Should I upload FlutterFlow builds to Internal Testing or Closed Testing?",
        answer:
          "Use Internal Testing only for a quick 5-minute smoke test on your own phone; only **Closed Testing** counts toward your 14-day Production Access requirement."
      }
    ],
    relatedBlogSlugs: [
      "flutterflow-google-play-closed-testing-12-testers-guide",
      "flutter-appbundle-google-play-closed-testing-12-testers-guide",
      "fix-google-sign-in-firebase-auth-sha1-mismatch-play-signing"
    ]
  },
  {
    slug: "thunkable",
    stackName: "Thunkable",
    badge: "No-Code Builder",
    title: "Thunkable to Google Play Closed Testing Playbook: AAB Export, Keystores & Permissions",
    subtitle:
      "Ship Thunkable drag-and-drop Android App Bundles (.aab) through Google Play's 14-day closed testing gate — backing up keystores, auditing auto-added permissions, setting AdMob test IDs, and verifying API 35/36 builds.",
    metaTitle: "Thunkable Google Play Closed Testing Playbook — GOOtester",
    metaDescription:
      "Ship Thunkable Android .aab exports through Google Play 14-day closed testing. Back up keystores, trim block permissions, and configure AdMob safely.",
    canonicalPath: "/frameworks/thunkable",
    directAnswer:
      "Publishing a Thunkable Android app to Google Play requires exporting a signed `.aab` via Thunkable's Publish Android flow, immediately backing up your Android keystore and passwords, stripping unused sensor or storage permissions generated by drag-and-drop components, using AdMob test units during testing, and completing 14-day Closed Testing.",
    configFile: "Thunkable Project Settings -> Android App Bundle Settings",
    packageIdField: "App (Bundle) ID (e.g. com.example.thunkableapp)",
    buildCommand: "Thunkable Dashboard -> Publish -> Publish Android (.aab) + Export Keystore Backup",
    configSnippet: {
      language: "text",
      filename: "thunkable-aab-release-checklist.txt",
      code: `# Thunkable -> Google Play Closed Testing Preflight
1. App (Bundle) ID:     com.example.thunkableapp (lowercase, >=2 dot segments)
2. Version Code:        1 (increment monotonically: 1 -> 2 -> 3 on each AAB export)
3. Keystore Export:     Download & vault keystore.jks + alias + passwords immediately!
4. AdMob Config:        Use Google Test Ad Unit IDs during 14-day Closed Testing
5. Play Console Group:  Add gootester-community@googlegroups.com on Closed Testing track`
    },
    gotchas: [
      {
        title: "Forgetting to export and back up your Thunkable Android keystore",
        detail:
          "If you ever migrate off Thunkable or need to re-sign your app manually later, losing your original upload keystore forces a multi-day Play Console upload key reset. Export your keystore from Thunkable immediately after your first build."
      },
      {
        title: "Unused components silently injecting Camera, Location, or Microphone permissions",
        detail:
          "Even invisible or legacy blocks left inside an unused Thunkable screen can bundle `ACCESS_FINE_LOCATION`, `CAMERA`, or `RECORD_AUDIO` into the compiled `.aab`, triggering unexpected Data Safety or Permissions Policy rejections."
      },
      {
        title: "Shipping live AdMob Ad Unit IDs into a 14-day closed test cohort",
        detail:
          "Showing production AdMob banners or interstitials to 12–25 repeated closed testers frequently triggers AdMob 'Ad serving is limited' invalid-traffic holds. Use Google's official test ad unit IDs during Closed Testing and swap to live IDs when promoting to Production."
      },
      {
        title: "Re-uploading a new `.aab` without incrementing `Version Code`",
        detail:
          "Thunkable's Version Code field must be strictly higher (`2`, `3`, `4`) than every previous upload inside Play Console, or Google Play rejects the upload immediately."
      }
    ],
    sections: [
      {
        heading: "Exporting Clean Signed `.aab` Releases from Thunkable",
        paragraphs: [
          "Thunkable empowers educators, solo founders, and product prototypers to build cross-platform mobile utilities visually without maintaining local Gradle toolchains. When publishing to Google Play, always generate an **Android App Bundle (`.aab`)** through Thunkable's `Publish Android` pipeline rather than a standalone `.apk`, because Play Console mandates `.aab` uploads for all new apps.",
          "Before exporting `versionCode 1`, inspect your project's `App (Bundle) ID`, confirm your Privacy Policy HTTPS URL (`https://example.com/privacy`) is live, and remove any experimental components (Bluetooth, Location Sensor, Photo Library, AdMob) that are not actively used in production screens. Clean component hygiene shrinks your merged `AndroidManifest.xml` permissions and accelerates initial Closed Testing review."
        ],
        bullets: [
          "Inspect the exported `.aab`'s merged permissions locally with `bundletool dump manifest` before uploading if available.",
          "Declare every Firebase, Airtable, Cloudinary, or AdMob integration accurately inside Play Console `Data safety`.",
          "Keep `Target audience` aligned with your real user base — avoid selecting ages under 13 unless fully Families-Policy compliant."
        ]
      },
      {
        heading: "Preventing AdMob & Advertising ID Rejections on Thunkable Builds",
        paragraphs: [
          "Many Thunkable indie apps monetize with AdMob banners or rewarded ads. Two Play Console traps regularly stall Thunkable releases: first, forgetting to declare **Yes** in `App content -> Advertising ID` when the AdMob SDK is present in the `.aab`; second, testing live AdMob units during the 14-day closed test and triggering Invalid Traffic limits.",
          "During your 14-day closed testing window, either configure Google's official AdMob test IDs or enable Test Mode inside Thunkable's AdMob settings, publish a clean `app-ads.txt` file on your developer website domain, and swap in live ad units only in the final Production candidate."
        ]
      },
      {
        heading: "Completing 14-Day Closed Testing on a Personal Play Console Account",
        paragraphs: [
          "No-code apps built in Thunkable follow the exact same Google Play personal account testing rule as native Kotlin apps: at least 12 consented human testers continuously opted in for 14 consecutive days, with Google Play deciding Production Access independently.",
          "Upload `versionCode 1` to `Closed testing`, authorize `gootester-community@googlegroups.com`, and verify setup so GOOtester's clock begins cleanly. Using Standard ($12: 15 human testers / 16 days + separate ARM64 ADB QA) or Premium ($20: 25 testers / 24 days + separate ARM64 ADB QA) catches layout clipping on smaller screens so you can export `versionCode 2` from Thunkable mid-window."
        ]
      }
    ],
    faqs: [
      {
        question: "Do Thunkable apps require 12 testers for 14 days on Google Play?",
        answer:
          "Yes, if you publish under a Personal Google Play Console account created after November 13, 2023. Verified D-U-N-S Organization accounts are exempt from the mandatory 12-tester gate."
      },
      {
        question: "Can I update my Thunkable app during the 14-day closed testing window without restarting the clock?",
        answer:
          "Yes! Exporting `versionCode 2` and `versionCode 3` from Thunkable and rolling them out to your existing Closed Testing track preserves every opted-in tester and strengthens your Production Access submission."
      },
      {
        question: "How do I avoid 'Item not found' when testers open my Thunkable Closed Testing link?",
        answer:
          "Ensure your Closed Testing release finished initial review (`Available to selected testers`), enable global countries on the Closed track, add `gootester-community@googlegroups.com` under Google Groups, flush `Publishing overview`, and share the `play.google.com/apps/testing/<package>` opt-in URL."
      }
    ],
    relatedBlogSlugs: [
      "thunkable-kodular-mit-app-inventor-google-play-closed-testing",
      "admob-test-ads-invalid-traffic-closed-testing-14-days-guide",
      "fix-google-play-closed-testing-item-not-found-404-error"
    ]
  },
  {
    slug: "kodular-app-inventor",
    stackName: "Kodular & MIT App Inventor",
    badge: "Visual Blocks",
    title: "Kodular & MIT App Inventor to Google Play Closed Testing Playbook (API 35/36)",
    subtitle:
      "Package Kodular Creator and MIT App Inventor 2 projects into compliant Google Play `.aab` releases — preserving `.keystore` files, removing legacy storage permissions, auditing `.aix` extensions, and clearing 14-day closed testing.",
    metaTitle: "Kodular & App Inventor Closed Testing Guide — GOOtester",
    metaDescription:
      "Publish Kodular and MIT App Inventor .aab apps to Google Play. Fix legacy storage permissions, audit extensions for API 35/36, and pass closed testing.",
    canonicalPath: "/frameworks/kodular-app-inventor",
    directAnswer:
      "Shipping a Kodular Creator or MIT App Inventor project to Google Play requires exporting an Android App Bundle (`.aab`), downloading and backing up your `android.keystore`, auditing third-party `.aix` extensions for Android 15/16 `targetSdk` and restricted storage permissions, ensuring zero broken WebViewer links, and running 14-day Closed Testing.",
    configFile: "Screen1 Properties (PackageName, VersionCode, MinSDK) & android.keystore",
    packageIdField: "Screen1 -> Advanced -> PackageName",
    buildCommand: "Build -> Android App Bundle (.aab) + Projects -> Export Keystore (.keystore)",
    configSnippet: {
      language: "text",
      filename: "kodular-ai2-play-preflight.txt",
      code: `# Kodular Creator / MIT App Inventor Play Preflight
1. PackageName:     Set explicit com.example.myapp (NEVER ship default appinventor.ai_*)
2. Export Type:     Android App Bundle (.aab) — Play Console rejects .apk for new apps
3. Keystore Vault:  Export android.keystore BEFORE uploading versionCode 1
4. Extension Audit: Remove unmaintained .aix extensions declaring READ_EXTERNAL_STORAGE,
                    QUERY_ALL_PACKAGES, or 4 KB native .so libraries
5. Closed Testing:  Add gootester-community@googlegroups.com -> Flush Publishing overview`
    },
    gotchas: [
      {
        title: "Uploading with default `appinventor.ai_username.ProjectName` package namespace",
        detail:
          "Leaving MIT App Inventor's auto-generated `appinventor.ai_*` identifier exposes your login handle permanently in the Play Store URL and complicates domain verification (`assetlinks.json`). Set a clean reverse-DNS `PackageName` on `Screen1` before exporting `versionCode 1`."
      },
      {
        title: "Old third-party `.aix` extensions injecting prohibited API 35/36 permissions or 4 KB `.so` libs",
        detail:
          "Community `.aix` extensions authored for Android 10–12 frequently request `WRITE_EXTERNAL_STORAGE`, `READ_MEDIA_IMAGES`, `REQUEST_INSTALL_PACKAGES`, or outdated Billing Library v4/v5 SDKs — causing instant Play Console rejections."
      },
      {
        title: "Losing the auto-generated Kodular/AI2 `android.keystore` across accounts",
        detail:
          "Kodular and MIT App Inventor maintain separate auto-generated keystores per account. Export and securely store your `android.keystore` immediately so you never lose signing continuity for future Play Store updates."
      },
      {
        title: "Legacy `File` / `Canvas` / `ImagePicker` blocks failing scoped-storage checks on Android 15/16",
        detail:
          "Accessing `/sdcard/` directly fails on modern Android Scoped Storage. Set `DefaultFileScope = App` (or `Shared` strictly where supported) and test file pickers on a physical Android 15/16 device before Closed Testing."
      }
    ],
    sections: [
      {
        heading: "Hardening Kodular & MIT App Inventor `.aab` Exports for 2026 Play Rules",
        paragraphs: [
          "Kodular Creator and MIT App Inventor remain hugely popular across India, Indonesia, Brazil, Latin America, and student developer communities worldwide for shipping practical local utilities, exam prep tools, and educational Android apps. Both platforms export valid Google Play `.aab` bundles targeting modern Android APIs — yet Play Console rejections spike whenever older `.aix` extensions or unconfigured `Screen1` defaults slip into `versionCode 1`.",
          "Before uploading to Play Console, set an explicit custom `PackageName`, audit every imported `.aix` extension against Google Play's current **Billing Library v7/v8**, **Android 15/16 target SDK**, and **Scoped Storage** mandates, and inspect the built `.aab` manifest via `bundletool dump manifest` if you suspect a transitive permission leak."
        ],
        bullets: [
          "Set `DefaultFileScope` to `App` to avoid `READ_MEDIA_*` and `MANAGE_EXTERNAL_STORAGE` rejections.",
          "Remove unmaintained monetization or social `.aix` extensions containing deprecated Play Billing SDKs.",
          "Host clean HTTPS Privacy Policy and Account Deletion pages matching every component's data usage."
        ]
      },
      {
        heading: "Handling Multi-Screen Memory, Orientation & Edge-to-Edge Layouts",
        paragraphs: [
          "A classic MIT App Inventor / Kodular runtime crash is opening new screens repeatedly (`open another screen`) without closing previous screens (`close screen`), which leaks Activity instances until Android OOM-kills the app on 3 GB–4 GB RAM handsets. Prefer virtual screens (`VerticalArrangement` visibility toggles) or strictly close previous screens during navigation.",
          "Test every `Screen1` title bar, bottom bar, and `WebViewer` container on Android 15/16 devices with gesture navigation enabled so status bars and bottom gesture pills never clip clickable buttons."
        ]
      },
      {
        heading: "Running 14-Day Closed Testing Smoothly on a Student or Indie Budget",
        paragraphs: [
          "Because many Kodular and MIT App Inventor creators operate on personal Play Console accounts, completing Google Play's 12-tester, 14-consecutive-day Closed Testing track is mandatory before Production Access (evaluated independently by Google Play). GOOtester's transparent one-time pricing ($6 Basic for 12 humans/14d, $12 Standard for 15 humans/16d + separate physical ARM64 ADB QA, or $20 Premium for 25 humans/24d + separate ARM64 ADB QA) starts its service clock only after `gootester-community@googlegroups.com` is verified live — catching OOM screen leaks and layout overlap bugs on real ARM64 silicon before Day 15."
        ]
      }
    ],
    faqs: [
      {
        question: "Can MIT App Inventor apps pass Google Play's 2026 Production Access review?",
        answer:
          "Yes! Google Play evaluates functionality, stability, and policy compliance rather than whether you wrote Kotlin by hand or built blocks in MIT App Inventor / Kodular. Ensuring zero crashes, clean UI, valid declarations, and authentic 14-day closed testing gives your app a fair evaluation."
      },
      {
        question: "Why did Play Console reject my Kodular `.aab` for an old Play Billing Library version?",
        answer:
          "Kodular's legacy built-in In-App Billing component or older `.aix` billing extensions often bundle deprecated Billing Library v4–v6 classes. Upgrade to an up-to-date Billing Library v7/v8 extension or remove unused billing components before exporting a new `.aab`."
      },
      {
        question: "Does GOOtester require my `.aia` project file or `.keystore`?",
        answer:
          "Never. Your `.aia` source and `.keystore` stay strictly private. Testers install your app exclusively from Google Play via `gootester-community@googlegroups.com` and your official Play testing URL."
      }
    ],
    relatedBlogSlugs: [
      "thunkable-kodular-mit-app-inventor-google-play-closed-testing",
      "google-play-billing-library-8-migration-guide-2026-deadline",
      "google-play-data-safety-permissions-policy-rejections-guide"
    ]
  },
  {
    slug: "bubble-median-wrapper",
    stackName: "Bubble, Adalo & Median.co",
    badge: "No-Code Web-to-App",
    title: "Bubble, Adalo & Median.co to Google Play Closed Testing: Passing Minimum Functionality",
    subtitle:
      "Ship Bubble (Mobile or Median.co/BDK wrapped), Adalo, and no-code Android `.aab` builds cleanly — clearing Google Play's Minimum Functionality filter, Play Billing digital goods rules, offline fallback UI, and 14-day closed testing.",
    metaTitle: "Bubble, Adalo & Median.co Play Store Playbook — GOOtester",
    metaDescription:
      "Ship Bubble, Adalo, and Median.co wrapped Android apps to Google Play. Clear Minimum Functionality review, add offline fallbacks, and run closed tests.",
    canonicalPath: "/frameworks/bubble-median-wrapper",
    directAnswer:
      "Publishing Bubble, Adalo, or Median.co wrapped Android apps on Google Play requires proving genuine standalone app utility beyond a static website, handling Airplane Mode offline states cleanly, respecting native hardware Back navigation and Android 16 edge-to-edge safe areas, using Google Play Billing for digital unlocks, and completing 14-day Closed Testing.",
    configFile: "Median.co App Studio / Bubble Mobile Settings / Adalo Android Build",
    packageIdField: "Android Package Name (e.g. com.example.nocodeapp)",
    buildCommand: "Export signed Play Store .aab from Median.co / Adalo / Bubble Native Mobile Build",
    configSnippet: {
      language: "json",
      filename: "median-android-compliance-config.json",
      code: `{
  "general": {
    "androidPackageName": "com.example.nocodeapp",
    "initialUrl": "https://app.example.com/mobile-home",
    "enableOfflineFallbackPage": true
  },
  "navigation": {
    "androidHardwareBackButton": "historyBackThenConfirmExit",
    "pullToRefresh": true,
    "externalLinksOpenInCustomTab": true
  },
  "styling": {
    "edgeToEdgeSafeAreaPadding": true,
    "hideWebCookieBannersAndFooter": true
  }
}`
    },
    gotchas: [
      {
        title: "Minimum Functionality / 'WebView Spam' rejections on raw website wrappers",
        detail:
          "Wrapping a marketing landing page, blog, or desktop Bubble layout complete with top hamburger menus, 'Cookie Consent' modals, and 'Download on App Store' footers triggers immediate Google Play Minimum Functionality rejections."
      },
      {
        title: "Routing Stripe Web Checkout inside an Android app for digital subscriptions",
        detail:
          "Bubble and Adalo builders routinely integrate Stripe for web SaaS plans, then wrap that exact checkout URL into Android. Under Google Play's Payments policy, digital features unlocked inside a Play-distributed app must use Google Play Billing (or eligible user-choice billing programs)."
      },
      {
        title: "Blank white `net::ERR_INTERNET_DISCONNECTED` page when reviewers toggle Airplane Mode",
        detail:
          "Median.co and custom wrappers without a bundled local HTML offline screen display Chrome's raw error page when connectivity drops — failing Play's Broken Functionality audit."
      },
      {
        title: "Missing static non-SSO reviewer login (`App access`) or missing Account Deletion flow",
        detail:
          "No-code SaaS apps almost always require accounts. Failing to supply a seeded demo email/password (`support@example.com`) under `App content -> App access` or omitting an in-app + web Account Deletion trigger stalls Closed Testing review."
      }
    ],
    sections: [
      {
        heading: "Passing Google Play's Minimum Functionality Audit with Bubble, Adalo & Median.co",
        paragraphs: [
          "Google Play does not ban Bubble, Adalo, or Median.co by name — thousands of no-code marketplaces, booking tools, and internal SaaS companions ship cleanly on Google Play. Rejections happen when wrapped apps feel like unmodified desktop websites: tiny 10px links, dead external social links, browser popups, or raw Chromium error pages offline.",
          "Configure a dedicated mobile viewport route (`https://app.example.com/mobile`) that strips desktop headers/footers, enforces mobile-sized 48dp touch targets, bundles a branded offline retry page inside your Median.co/wrapper `.aab`, wires native hardware Back navigation, and enables native push notifications or biometrics where genuinely useful to users."
        ],
        bullets: [
          "Hide desktop marketing navbars, 'Pricing' web Stripe links, and 'Install App' banners when running inside the Android User-Agent.",
          "Enable native pull-to-refresh, smooth loading skeletons, and a bundled local HTML offline retry view.",
          "Verify Android 15/16 edge-to-edge CSS padding (`env(safe-area-inset-top)` & `env(safe-area-inset-bottom)`) across sticky headers and bottom tabs."
        ]
      },
      {
        heading: "Navigating Play Billing vs. Stripe Subscriptions on No-Code Wrappers",
        paragraphs: [
          "If your Bubble or Adalo app sells physical goods, local in-person services (salon bookings, delivery, real-estate tours), or acts strictly as a free reader/companion to an enterprise B2B contract where sign-ups occur externally without in-app checkout links, Stripe/external billing rules differ from consumer digital apps.",
          "Whenever your Android app unlocks digital subscriptions, credits, or Pro tiers inside the app, integrate Google Play Billing (via Bubble Native IAP, Adalo IAP, or Median.co's RevenueCat / In-App Purchases native bridge) and verify purchase flows using Play Console **License Testers** during Closed Testing."
        ]
      },
      {
        heading: "Stress-Testing Real Mobile UX Across 14 Days of Human + ARM64 ADB QA",
        paragraphs: [
          "No-code visual editors look crisp on a 15-inch laptop monitor while hiding Android keyboard overlap, slow WebView cold starts, and sluggish repeating-group scrolling on mid-range phones. After authorizing `gootester-community@googlegroups.com` on your Play Console Closed Testing track (starting GOOtester's service clock strictly post-verification), let 12 ($6 Basic), 15 ($12 Standard), or 25 ($20 Premium) real humans test every screen alongside Standard/Premium's separate physical ARM64 ADB QA (`meminfo` & `gfxinfo`) before applying for Production Access (decided solely by Google Play)."
        ]
      }
    ],
    faqs: [
      {
        question: "Do Bubble Mobile or Adalo apps still need 12 testers for 14 days on Google Play?",
        answer:
          "Yes, whenever published under a Personal Google Play Console account created after November 13, 2023. The 12-tester, 14-consecutive-day mandate depends on your Play Console account type, not whether you used Bubble, Adalo, Median.co, or Kotlin."
      },
      {
        question: "If I fix a Bubble web layout bug, do I still need to ship a new `.aab` `versionCode` during Closed Testing?",
        answer:
          "Bubble web changes deploy instantly server-side, which is great for rapid UI polish — yet shipping at least one or two updated `.aab` builds (`versionCode 2`, `versionCode 3`) with native wrapper improvements (offline page, safe-area config, native icon/splash fixes) creates visible Play Console release history supporting your Production Access form."
      },
      {
        question: "Will Google Play reject my Median.co app just for using a WebView?",
        answer:
          "No. Google Play rejects low-utility website bookmarks and broken offline wrappers, whereas interactive apps offering real mobile utility, clean native navigation, offline error handling, and full policy compliance pass review routinely."
      }
    ],
    relatedBlogSlugs: [
      "bubble-adalo-median-web-wrapper-google-play-12-testers-guide",
      "avoiding-google-play-webview-spam-minimum-functionality-rejection",
      "play-billing-v7-v8-license-testing-closed-track-guide"
    ]
  },
  {
    slug: "construct-3-gdevelop",
    stackName: "Construct 3 & GDevelop",
    badge: "2D Game Engines",
    title: "Construct 3 & GDevelop to Google Play Closed Testing: WebGL Audio, Cutouts & 12 Players",
    subtitle:
      "Ship Construct 3 and GDevelop 2D mobile games to Google Play — mastering cloud `.aab` exports, Android 16 edge-to-edge display cutouts, WebGL audio pause compliance, AdMob test IDs, and 14-day closed testing.",
    metaTitle: "Construct 3 & GDevelop Android Playbook — GOOtester",
    metaDescription:
      "Publish Construct 3 and GDevelop 2D games on Google Play. Fix Android 16 edge-to-edge cutouts, audio pause bugs, AdMob test IDs, and 14-day testing.",
    canonicalPath: "/frameworks/construct-3-gdevelop",
    directAnswer:
      "Publishing Construct 3 or GDevelop 2D games to Google Play requires exporting a signed Android App Bundle (`.aab` targeting API 35/36), configuring immersive display-cutout safe margins so Android 16 notches never hide HUD buttons, muting WebGL audio cleanly on `onPause`, using AdMob test units during testing, and completing 14-day Closed Testing.",
    configFile: "Construct 3 Project Properties / GDevelop Game Properties & config.xml",
    packageIdField: "App ID / Package Name (e.g. com.example.arcadegame)",
    buildCommand: "Construct 3 Build Service / GDevelop Cloud Build -> Signed Android App Bundle (.aab)",
    configSnippet: {
      language: "xml",
      filename: "cordova-game-config-snippet.xml",
      code: `<!-- Construct 3 / GDevelop Cordova Android Release Settings -->
<preference name="android-minSdkVersion" value="24" />
<preference name="android-targetSdkVersion" value="35" />
<preference name="Orientation" value="landscape" />
<preference name="Fullscreen" value="true" />
<preference name="AndroidWindowSplashScreenAnimatedIcon" value="res/screen/android/splash.png" />
<!-- Ensure HUD controls sit inside safe viewport insets on camera-cutout phones! -->`
    },
    gotchas: [
      {
        title: "Background music continuing to play when user presses Home or receives a phone call",
        detail:
          "Google Play Pre-Launch QA and human testers immediately flag games whose WebAudio / soundtrack keeps playing after backgrounding or locking the screen. Verify `Suspend on unfocus` (Construct 3) or pause-lifecycle audio handling (GDevelop) on real Android hardware."
      },
      {
        title: "Camera punch-holes and Android 16 gesture bars overlapping HUD pause/fire buttons",
        detail:
          "Hardcoding virtual joysticks or Pause icons at `x = 0` or `y = 0` leaves controls buried underneath camera notches or rounded corners on 20:9 phones. Anchor HUD elements using safe-area margins (`ViewportLeft` + inset padding)."
      },
      {
        title: "Accidentally triggering Families Policy by mixing child-friendly cartoon art with unfiltered AdMob ads",
        detail:
          "2D arcade games with bright pixel art often get flagged under Google Play's Families Policy if `Target audience` includes children under 13 without Families-certified AdMob SDK configuration (`tagForChildDirectedTreatment`) and a compliant neutral age screen."
      },
      {
        title: "Hardware Back button abruptly exiting mid-level without confirmation or pause menu",
        detail:
          "Intercept Android's Back event inside your Construct 3 (`Browser -> On back button`) or GDevelop event sheet so pressing Back opens the Pause dialog during gameplay rather than killing progress."
      }
    ],
    sections: [
      {
        heading: "Optimizing Construct 3 & GDevelop `.aab` Builds for Modern Android Phones",
        paragraphs: [
          "Construct 3's Build Service and GDevelop's one-click Android Cloud Build package your HTML5/WebGL canvas inside a signed Cordova `.aab` cleanly — letting indie 2D creators ship platformers, roguelikes, and puzzle games without installing Android Studio locally. Just remember to back up your `.keystore` file and passwords from your first export (or enable Google Play App Signing cleanly) so future updates never break signing continuity.",
          "Because Construct 3 and GDevelop render inside Android System WebView WebGL contexts, test frame pacing and touch input latency on real mid-range ARM64 smartphones — not just desktop Chrome! Large uncompressed sprite sheets (`4096x4096` textures) can spike GPU/RAM PSS budgets and trigger WebView renderer crashes on 3 GB RAM phones."
        ],
        bullets: [
          "Compress audio tracks to `.ogg`/`.webm` and downscale oversized sprite atlases to keep `.aab` size lean and RAM PSS steady.",
          "Lock intended screen orientation (`landscape` or `portrait`) explicitly and test `16:9`, `19.5:9`, and `20:9` aspect ratios.",
          "Configure Google AdMob official test unit IDs during your 14-day closed test so repeated play sessions never trigger Invalid Traffic holds."
        ]
      },
      {
        heading: "Play Billing, Ads & Target Audience Alignment for 2D Indie Games",
        paragraphs: [
          "Before uploading `versionCode 1` to Closed Testing, verify three interconnected Play Console declarations: (1) `App content -> Ads` and `Advertising ID` if AdMob or Unity Ads are integrated, (2) `Target audience` matching your actual game content (if targeting `13+` or `18+`, ensure store graphics do not explicitly market to young children), and (3) `Play Games Services` SHA-1 fingerprints matching your **Play App Signing** certificate if using leaderboards or achievements."
        ]
      },
      {
        heading: "Running 14-Day Closed Testing with Real Players + ARM64 Frame Telemetry",
        paragraphs: [
          "Solo game creators on personal Play Console accounts must clear the same 12-tester, 14-consecutive-day Closed Testing gate before Google Play evaluates Production Access independently. Authorize `gootester-community@googlegroups.com` on your Closed Testing track so GOOtester's service clock begins strictly post-verification.",
          "Standard ($12: 15 humans / 16d + separate ARM64 ADB QA) and Premium ($20: 25 humans / 24d + separate ARM64 ADB QA) pair real player gameplay feedback (difficulty spikes, touch hitbox sizing, audio glitches) with isolated physical-device ARM64 `dumpsys gfxinfo` frame-time and `meminfo` diagnostics so `versionCode 2` launches rock-solid."
        ]
      }
    ],
    faqs: [
      {
        question: "Should I export Construct 3 or GDevelop games as `.apk` or `.aab` for Closed Testing?",
        answer:
          "Always export as a signed **Android App Bundle (`.aab`)** for Google Play Console. Standalone `.apk` exports are useful only for local USB `adb install` tests on your own phone."
      },
      {
        question: "Do Construct 3 or GDevelop Cordova builds fail Google Play's 16 KB ELF alignment rule?",
        answer:
          "Pure JavaScript/WebGL Construct 3 and GDevelop exports contain zero custom native C++ `.so` libraries and pass 16 KB alignment automatically — unless you add third-party native Cordova plugins with outdated C++ `.so` binaries."
      },
      {
        question: "Can human closed testers evaluate gameplay balance as well as install stability?",
        answer:
          "Yes! GOOtester's consented human testers record version-linked observations on onboarding clarity, controls, and bugs, while separate ARM64 ADB QA (Standard/Premium) captures cold-start stability, memory PSS, and frame jank."
      }
    ],
    relatedBlogSlugs: [
      "construct-3-gdevelop-html5-game-google-play-closed-testing",
      "admob-test-ads-invalid-traffic-closed-testing-14-days-guide",
      "android-16-api-36-edge-to-edge-windowinsets-migration-guide"
    ]
  },
  {
    slug: "unreal-engine-android",
    stackName: "Unreal Engine 5 (Android)",
    badge: "3D Game Engine",
    title: "Unreal Engine 5 Android Closed Testing Playbook: PAD, 16 KB NDK r28 & PSO Caching",
    subtitle:
      "Ship Unreal Engine 5.4–5.6 Android `.aab` builds to Google Play — mastering Play Asset Delivery (PAD) for >200 MB games, NDK r28 16 KB ELF alignment, Vulkan PSO precaching, and physical ARM64 QA.",
    metaTitle: "Unreal Engine 5 Android Closed Testing Guide — GOOtester",
    metaDescription:
      "Ship Unreal Engine 5 Android .aab games through Google Play closed testing. Master Play Asset Delivery, 16 KB NDK r28 alignment, PSO caches, and QA.",
    canonicalPath: "/frameworks/unreal-engine-android",
    directAnswer:
      "Shipping an Unreal Engine 5 Android game through Google Play Closed Testing requires packaging an `arm64-v8a` `.aab` compiled with NDK r28 for 16 KB (`0x4000`) ELF alignment, splitting assets over 200 MB via Play Asset Delivery (PAD), enabling Vulkan/GLES PSO shader precaching to prevent frame hitches, and running 14-day closed testing.",
    configFile: "Config/DefaultEngine.ini (/Script/AndroidRuntimeSettings.AndroidRuntimeSettings)",
    packageIdField: "PackageName in DefaultEngine.ini",
    buildCommand: "RunUAT.sh BuildCookRun -project=Game.uproject -platform=Android -cookflavor=ASTC -configuration=Shipping -package -distribution",
    configSnippet: {
      language: "ini",
      filename: "Config/DefaultEngine.ini",
      code: `[/Script/AndroidRuntimeSettings.AndroidRuntimeSettings]
PackageName=com.example.ue5game
StoreVersion=1
MinSDKVersion=26
TargetSDKVersion=35
bBuildForArm64=True
bBuildForArmV7=False
bPackageDataInsideApk=False
bGenerateBundle=True
bUsePlayAssetDelivery=True
bSupportsVulkan=True
bEnableBundleSymbols=True`
    },
    gotchas: [
      {
        title: "Exceeding Google Play's 200 MB base `.aab` module limit without Play Asset Delivery",
        detail:
          "Enabling `Package game data inside .apk?` on a UE5 project quickly crosses Google Play's 200 MB base-download ceiling. Enable **Play Asset Delivery (PAD)** install-time / fast-follow asset packs inside Android Packaging settings instead."
      },
      {
        title: "16 KB (`0x4000`) ELF alignment failures in `libUnreal.so` or third-party C++ plugins",
        detail:
          "Compiling UE5 Android shipping builds with legacy NDK r25/r26 produces 4 KB-aligned `libUnreal.so` or marketplace plugin `.so` files that fail Android 15/16 Play Console checks. Upgrade to UE 5.5/5.6+ toolchain with NDK r27/r28 (`-Wl,-z,max-page-size=16384`)."
      },
      {
        title: "First-run Vulkan shader compilation freeze causing ANR rejections in Pre-Launch Reports",
        detail:
          "Compiling complex UE5 materials synchronously on the first frame freezes Android's UI thread past 5 seconds — triggering ANRs on Play Pre-Launch devices and closed testers' phones. Enable **Bundled PSO (Pipeline State Object) Precaching** (`r.PSOPrecaching=1`)."
      },
      {
        title: "Missing native debug symbols `.zip` blinding Android Vitals crash reports",
        detail:
          "Without uploading `libUnreal.so` unstripped symbol tables inside your `.aab` (`bEnableBundleSymbols=True`), native C++ crashes in Play Console Android Vitals appear as unreadable hex addresses."
      }
    ],
    sections: [
      {
        heading: "Configuring UE5 Android Packaging, NDK r28 & Play Asset Delivery (PAD)",
        paragraphs: [
          "Unreal Engine 5 unlocks console-caliber 3D visuals on mobile, yet its native C++ packaging pipeline demands strict discipline for Google Play ingestion. Configure `AndroidRuntimeSettings` exclusively for **`arm64-v8a`** (`bBuildForArm64=True`, `bBuildForArmV7=False`), target **ASTC** texture compression (universal across modern ARM64 GPUs), set `TargetSDKVersion=35` (or `36`), and enable `Generate bundle (AAB)` alongside **Play Asset Delivery** whenever cooked `.pak` assets push total size past 150–200 MB.",
          "Before uploading `versionCode 1`, run `llvm-readelf -l` on `libUnreal.so` and every third-party plugin `.so` extracted from your `.aab` to confirm `Align 0x4000` (16 KB) compliance — avoiding painful last-minute rebuilds when Play Console validates Android 15/16 compatibility."
        ],
        bullets: [
          "Ship `Shipping` + `For Distribution` builds signed with your upload keystore (never `Development` builds with console cheats active).",
          "Bundle native debug symbols (`bEnableBundleSymbols=True`) so Play Console Android Vitals symbolicates C++ crashes automatically.",
          "Verify `r.Mobile.ShadingPath` and scalability profiles (`DeviceProfiles.ini`) gracefully scale down on mid-range Mali and Adreno GPUs."
        ]
      },
      {
        heading: "Preventing Thermal Throttling, OOM Crashes & Shader-Compile ANRs",
        paragraphs: [
          "Google Play's Android Vitals bad-behavior thresholds (`1.09%` user-perceived crash rate, `0.47%` user-perceived ANR rate) punish unoptimized 3D games mercilessly. On 4 GB–6 GB RAM physical Android devices, an unchecked UE5 texture streaming pool (`r.Streaming.PoolSize`) quickly pushes `RAM PSS` past OS LMK (Low Memory Killer) thresholds.",
          "Pair bundled PSO precaching with a lightweight animated loading screen during initial asset mount, cap mobile texture pools conservatively (`300–500 MB` on mid-tier profiles), and profile cold-start `dumpsys meminfo` + `gfxinfo` before inviting 12–25 human closed testers."
        ]
      },
      {
        heading: "Running 14-Day Closed Testing Across Real ARM64 Players & Hardware QA",
        paragraphs: [
          "Personal Play Console accounts shipping UE5 indie games must complete 12+ opted-in humans across 14 consecutive days before Google Play independently evaluates Production Access. Add `gootester-community@googlegroups.com` to your Closed Testing track and ensure all countries are enabled so large PAD installs download smoothly worldwide.",
          "Because 3D games have higher hardware-failure variance than lightweight utilities, **GOOtester Standard ($12: 15 humans / 16d)** or **Premium ($20: 25 humans / 24d)** — both paired with separate physical-device ARM64 ADB QA (`RAM PSS`, `gfxinfo` jank, crash/ANR monitoring) — let you ship tuned `DeviceProfiles` in `versionCode 2` and `versionCode 3` well ahead of Day 15."
        ]
      }
    ],
    faqs: [
      {
        question: "Does Google Play Closed Testing support Unreal Engine Play Asset Delivery (PAD) packs over 200 MB?",
        answer:
          "Yes! Uploading a UE5 `.aab` with install-time or fast-follow Play Asset Delivery packs works seamlessly on Google Play Closed Testing tracks — allowing closed testers to download the full multi-hundred-MB game directly via Play Store."
      },
      {
        question: "Why does my UE5 game work on my flagship phone but crash on closed testers' Android devices?",
        answer:
          "Almost always Vulkan driver quirks on mid-range Mali/PowerVR GPUs or excessive texture streaming RAM (`r.Streaming.PoolSize`) triggering Android's Low Memory Killer. Enable OpenGL ES 3.2 fallback where appropriate and test conservative mid-tier `DeviceProfiles`."
      },
      {
        question: "Are GOOtester's physical ARM64 ADB QA runs counted as part of my 12 human closed testers?",
        answer:
          "No. GOOtester's automated physical-device ARM64 ADB QA runs (Standard $12 & Premium $20) are strictly separated from your 12, 15, or 25 consented human closed testers."
      }
    ],
    relatedBlogSlugs: [
      "unreal-engine-5-android-aab-16kb-google-play-closed-testing",
      "android-16kb-page-size-february-2027-hard-block-ndk-migration",
      "profiling-android-ram-pss-and-ui-frame-jank-on-real-devices"
    ]
  }
]);

/* ============================================================================
 * 3. WAVE 8 CUTTING-EDGE 2026–2027 PLAY CONSOLE ERROR DIAGNOSTICS (6 ITEMS)
 * ========================================================================== */

export const WAVE8_PLAY_ERRORS = deepFreeze([
  {
    slug: "billing-library-version-deprecated-upgrade-required",
    errorBannerText: "We've detected that this app is using an old version of Google Play Billing Library",
    severity: "Blocker",
    surface: "Release Upload & Monetization",
    title: "Fix 'Old Version of Google Play Billing Library' Error in Play Console (v7/v8 Upgrade)",
    subtitle:
      "Resolve Google Play Console's deprecated Play Billing Library release blocker by upgrading direct and transitive Billing SDK dependencies (RevenueCat, Flutter, Expo, Unity IAP) to Billing Library v7 or v8.",
    metaTitle: "Fix Deprecated Play Billing Library Error — GOOtester",
    metaDescription:
      "Fix Google Play Console old Play Billing Library deprecation errors. Upgrade to Billing Library v7/v8, resolve transitive SDK conflicts, and test IAPs.",
    canonicalPath: "/errors/billing-library-version-deprecated-upgrade-required",
    directAnswer:
      "Google Play blocks new releases and updates bundled with deprecated Google Play Billing Library versions (v6 and older). Fix this by upgrading `com.android.billingclient:billing` and wrapper SDKs (RevenueCat, Flutter `in_app_purchase`, Unity IAP, `react-native-iap`) to Billing Library v7 or v8, updating `enablePendingPurchases` calls, and verifying transitive trees via Gradle.",
    rootCauses: [
      {
        title: "Direct dependency pinned to `com.android.billingclient:billing:5.x` or `6.x`",
        detail:
          "Older `build.gradle` files or AI-generated boilerplate frequently pin Play Billing Library v5 or v6, which exceeded Google Play's mandatory deprecation deadline for new app submissions and updates."
      },
      {
        title: "Transitive Billing Library downgrade hidden inside RevenueCat, Unity IAP, or Flutter plugins",
        detail:
          "Even when your app code never imports Billing directly, an older `purchases_flutter`, `react-native-purchases`, `cordova-plugin-purchase`, or Unity In-App Purchasing package pulls a deprecated `billing-ktx` artifact into your `.aab`."
      },
      {
        title: "Legacy `.aab` still active on an unpaused Internal or Closed Testing track",
        detail:
          "Play Console evaluates active artifacts across ALL tracks (Internal, Closed, Open, Production). Leaving an old `versionCode 1` containing Billing v6 live on Internal Testing keeps the deprecation banner active even after updating Closed Testing."
      },
      {
        title: "Breaking v7/v8 API migration skipped (`enablePendingPurchases` / `queryProductDetailsAsync`)",
        detail:
          "Bumping the Maven version string without passing `PendingPurchasesParams.newBuilder().enableOneTimeProducts().build()` or migrating removed v6 methods causes Gradle compilation or runtime purchase initialization failures."
      }
    ],
    fixSteps: [
      {
        title: "Inspect exact resolved Billing Library versions across all Gradle configurations",
        detail:
          "Run `./gradlew :app:dependencyInsight --configuration releaseRuntimeClasspath --dependency billing` to see both the resolved version and which plugin pulled an outdated `com.android.billingclient:billing` artifact."
      },
      {
        title: "Upgrade `com.android.billingclient:billing-ktx` and every monetization wrapper SDK",
        detail:
          "Bump direct Billing dependencies to `7.1.1+` or `8.x` (the current Google Play baseline), and upgrade RevenueCat (`purchases-android` / `purchases_flutter`), Flutter `in_app_purchase`, Expo `react-native-iap`, or Unity IAP to releases explicitly built on Billing Library v7/v8."
      },
      {
        title: "Update `BillingClient.newBuilder()` initialization for v7/v8 compliance",
        detail:
          "Replace parameterless `.enablePendingPurchases()` with `.enablePendingPurchases(PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())`, verify `enableAutoServiceReconnection()` where supported in v8, and remove deprecated `querySkuDetailsAsync` calls."
      },
      {
        title: "Verify the compiled `.aab` contains zero legacy Billing metadata",
        detail:
          "Build a fresh release `.aab` (`./gradlew bundleRelease`), inspect `META-INF/com/android/build/gradle/app-metadata.properties` or `bundletool dump manifest` for `com.google.android.play.billingclient.version`, and confirm it prints `7.x` or `8.x`."
      },
      {
        title: "Supersede old active tracks and test purchases with Play Console License Testers",
        detail:
          "Roll out the higher `versionCode` `.aab` onto your Closed Testing track (and supersede any stale Internal track build), then verify sandbox subscription/IAP checkout using Play Console License Testing emails."
      }
    ],
    diagnosticSnippet: {
      language: "bash",
      filename: "audit-play-billing-version.sh",
      code: `#!/usr/bin/env bash
set -euo pipefail

echo "[1/2] Checking Gradle releaseRuntimeClasspath for Play Billing Library version:"
./gradlew :app:dependencyInsight \\
  --configuration releaseRuntimeClasspath \\
  --dependency com.android.billingclient:billing

echo "[2/2] Verifying merged AAB Billing metadata property:"
bundletool dump manifest --bundle=app/build/outputs/bundle/release/app-release.aab \\
  | grep -i "billingclient.version" || true`
    },
    sections: [
      {
        heading: "Why Google Play Enforces Annual Billing Library Minimums",
        paragraphs: [
          "Google Play upgrades its Play Billing Library baseline every year (retiring v5, then v6, and moving apps onto v7 and v8) to support prepaid plan renewals, multi-quantity items, installment subscriptions, pending prepaid purchases, and improved Play Console fraud telemetry. Attempting to upload a new `.aab` — or keep an outdated active track alive past the cutoff date — triggers Play Console's hard deprecation blocker.",
          "The sneakiest cause for indie builders is **hidden transitive billing dependencies**: for instance, an ad-mediation SDK, no-code Kodular extension, or 18-month-old `purchases-capacitor` package that quietly pulls `com.android.billingclient:billing:6.2.1` into your bundle. Always inspect `dependencyInsight` rather than guessing from `package.json` or `pubspec.yaml` alone."
        ],
        bullets: [
          "Audit BOTH `Closed testing` and `Internal testing` tracks — supersede stale artifacts holding old Billing metadata.",
          "Check `bundletool dump manifest` for `com.google.android.play.billingclient.version` before uploading.",
          "Test real sandbox purchase + restore flows via `Play Console -> Settings -> License testing`."
        ]
      },
      {
        heading: "Validating Upgraded Play Billing v7/v8 Flows During 14-Day Closed Testing",
        paragraphs: [
          "Never ship a blind Billing Library v7/v8 upgrade straight to Production without exercising purchase initialization, cancellation handling (`BillingResponseCode.USER_CANCELED`), and entitlement restoration on real Play-signed builds. Rolling out your upgraded `.aab` (`versionCode 2`) on your Closed Testing track lets you verify `PLAY_RECOGNIZED` billing behavior safely while advancing your 14-day personal developer window.",
          "On GOOtester, your service clock starts strictly after `gootester-community@googlegroups.com` track verification — and upgrading `versionCode 1 -> 2` mid-campaign never resets your 12, 15 ($12 Standard), or 25 ($20 Premium) human tester opt-in continuity."
        ]
      }
    ],
    faqs: [
      {
        question: "Why does Play Console still warn about old Billing Library after I uploaded a fixed `.aab`?",
        answer:
          "Play Console checks ALL active tracks simultaneously. If an older `.aab` using Billing Library v6 is still active on `Internal testing`, an alternate `Closed testing` track, or `Open testing`, upload the new Billing v7/v8 `.aab` to supersede those stale tracks as well."
      },
      {
        question: "My app is completely free — why did Play Console say I'm using an old Billing Library?",
        answer:
          "A third-party SDK, no-code template, or unused plugin (such as an unconfigured RevenueCat, Unity IAP, or older template library) is bundling `com.android.billingclient` transitively. Run `./gradlew :app:dependencyInsight --dependency billing` to locate and exclude or remove it."
      },
      {
        question: "Can closed testers accidentally get charged real money when testing Billing Library v7/v8?",
        answer:
          "Yes — unless an account is listed under `Play Console -> Settings -> License testing`, live Google Play Billing products charge real payment methods on Closed Testing tracks! Keep License Testers configured for QA test accounts and never ask general closed testers to buy paid items."
      }
    ],
    relatedBlogSlugs: [
      "google-play-billing-library-8-migration-guide-2026-deadline",
      "play-billing-v7-v8-license-testing-closed-track-guide",
      "revenuecat-subscriptions-closed-testing-sandbox-play-billing"
    ]
  },
  {
    slug: "android-16-edge-to-edge-system-bar-overlap",
    errorBannerText: "Android 16 (API 36) edge-to-edge layout overlaps status bar or gesture navigation",
    severity: "Blocker",
    surface: "Android 16 (API 36) Pre-Launch & UI QA",
    title: "Fix Android 16 (API 36) Edge-to-Edge Status Bar & Navigation Overlap Bugs",
    subtitle:
      "Android 16 (API 36) permanently removes the `windowOptOutEdgeToEdgeEnforcement` escape hatch. Fix clipped top app bars, hidden bottom CTAs, and IME keyboard overlaps across Jetpack Compose, XML Views, Flutter, React Native, and Capacitor.",
    metaTitle: "Fix Android 16 Edge-to-Edge Bar Overlap — GOOtester",
    metaDescription:
      "Fix Android 16 (API 36) edge-to-edge status and navigation bar overlap after opt-out removal. Apply WindowInsets in Compose, Views, Flutter, and Web.",
    canonicalPath: "/errors/android-16-edge-to-edge-system-bar-overlap",
    directAnswer:
      "Apps targeting Android 16 (`targetSdk 36`) lose the temporary `windowOptOutEdgeToEdgeEnforcement` opt-out introduced in Android 15, forcing every activity to draw behind translucent status and navigation bars. Resolve overlapping headers, bottom nav bars, and keyboard fields by consuming `WindowInsetsCompat` (`systemBars`, `displayCutout`, `ime`) in Compose, Views, Flutter, React Native, or WebView CSS.",
    rootCauses: [
      {
        title: "Relying on `android:windowOptOutEdgeToEdgeEnforcement=\"true\"` when bumping to `targetSdk 36`",
        detail:
          "Many teams patched Android 15 (`API 35`) quickly with the XML theme opt-out flag. On Android 16 (`API 36`), the OS ignores that attribute completely, instantly re-exposing clipped headers and unreachable bottom buttons."
      },
      {
        title: "Ignoring `innerPadding` inside Jetpack Compose `Scaffold` or missing `safeDrawingPadding()`",
        detail:
          "Custom Compose top bars, modal bottom sheets, and full-screen login forms that omit `Modifier.statusBarsPadding()`, `Modifier.navigationBarsPadding()`, or `Modifier.imePadding()` draw directly under the clock, camera punch-hole, and 3-button/gesture nav bar."
      },
      {
        title: "WebView, Capacitor, and Cordova HTML layouts missing `viewport-fit=cover` and CSS `env()` insets",
        detail:
          "Hybrid web builds from Bolt.new, Lovable, Replit, or Bubble often have `position: fixed; bottom: 0` toolbars that sink beneath Android 16's navigation bar unless native edge-to-edge inset injection or `safe-area-inset-*` padding is applied."
      },
      {
        title: "Hardcoded `24dp` status-bar spacers breaking on tall punch-hole cameras and 3-button navigation",
        detail:
          "Guessing a fixed top or bottom pixel offset fails across diverse physical OEM handsets where camera cutouts reach `42dp+` and 3-button navigation bars occupy `48dp`."
      }
    ],
    fixSteps: [
      {
        title: "Delete `windowOptOutEdgeToEdgeEnforcement` and call `enableEdgeToEdge()` explicitly",
        detail:
          "Call `enableEdgeToEdge()` before `setContent` / `setContentView` inside `ComponentActivity.onCreate` so your edge-to-edge behavior is consistent across Android 10 through Android 16."
      },
      {
        title: "Consume `systemBars()`, `displayCutout()`, and `ime()` insets dynamically",
        detail:
          "In Jetpack Compose, apply `Scaffold` `innerPadding` or `Modifier.safeDrawingPadding()` + `Modifier.imePadding()`. In XML Views, attach `ViewCompat.setOnApplyWindowInsetsListener` on root containers and return `WindowInsetsCompat.CONSUMED` appropriately."
      },
      {
        title: "Harden Flutter, React Native, and Capacitor / WebView safe areas",
        detail:
          "Wrap Flutter screens in `SafeArea` (or `MediaQuery.paddingOf(context)`), wrap Expo/React Native screens in `react-native-safe-area-context` (`SafeAreaProvider` + `useSafeAreaInsets`), and verify Capacitor/WebView safe-area CSS plugins on Android 16."
      },
      {
        title: "Verify light/dark status-bar icon contrast with `SystemBarStyle`",
        detail:
          "Ensure dark status icons render over light screens and light icons over dark screens via `SystemBarStyle.auto(...)` so battery and clock indicators never turn invisible."
      },
      {
        title: "Audit BOTH Gesture Navigation AND 3-Button Navigation on physical Android 15/16 hardware",
        detail:
          "Toggle between Gesture Navigation and 3-Button Navigation inside Android System Settings and check Pre-Launch Report screenshots + physical ARM64 ADB QA captures across portrait and landscape."
      }
    ],
    diagnosticSnippet: {
      language: "kotlin",
      filename: "MainActivityEdgeToEdge.kt",
      code: `override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge() // Mandatory baseline for Android 15 (API 35) & Android 16 (API 36)
    super.onCreate(savedInstanceState)

    // XML View example (or use Compose Scaffold innerPadding + Modifier.imePadding()):
    ViewCompat.setOnApplyWindowInsetsListener(findViewById(R.id.root_container)) { view, insets ->
        val bars = insets.getInsets(
            WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout()
        )
        view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
        insets
    }
}`
    },
    sections: [
      {
        heading: "Why Android 16 (API 36) Turns Ignored Insets into Broken Functionality Rejections",
        paragraphs: [
          "When Android 15 (`API 35`) introduced default edge-to-edge rendering, Google offered developers a temporary transition flag (`windowOptOutEdgeToEdgeEnforcement`) to buy time. Starting with **Android 16 (`API 36`)**, that opt-out is gone. Any app targeting `targetSdk 36` renders full-bleed behind transparent system bars automatically.",
          "If your Login submit button sits at the very bottom of the screen behind Android's 3-button back/home bar, or your Back arrow hides under a Pixel/Samsung punch-hole camera, Google Play reviewers and closed testers cannot tap core UI controls — causing immediate **Broken Functionality** or **Poor User Experience** rejections during Closed Testing and Production Access review."
        ],
        bullets: [
          "Never use hardcoded `paddingTop: 24dp` — real camera cutouts vary from `28dp` to `52dp`.",
          "Always test with 3-button navigation enabled as well as gesture navigation.",
          "Check `ModalBottomSheet`, `AlertDialog`, and keyboard-open chat input fields specifically."
        ]
      },
      {
        heading: "Catching OEM Cutout & Inset Regressions During 14-Day Closed Testing",
        paragraphs: [
          "Emulators rarely reveal real-world OEM notch geometry, Samsung One UI gesture-hint spacing, or budget MediaTek 20:9 aspect ratios. Running a 14-to-24-day GOOtester human cohort ($6 Basic, $12 Standard, or $20 Premium) across real user handsets — paired on Standard/Premium with isolated physical ARM64 ADB QA — surfaces overlapping headers and occluded buttons in `versionCode 1` so you ship a clean `versionCode 2` before requesting Production Access."
        ]
      }
    ],
    faqs: [
      {
        question: "Does `android:fitsSystemWindows=\"true\"` alone fix Android 16 edge-to-edge overlap?",
        answer:
          "On simple legacy single-pane XML `CoordinatorLayout` or `DrawerLayout` screens it can help, yet `fitsSystemWindows` behaves inconsistently across nested `FragmentContainerView`, `RecyclerView`, and Material 3 bottom bars. Explicit `WindowInsetsCompat` listeners (or Compose `Scaffold` `innerPadding`) are far more reliable."
      },
      {
        question: "My app targets `targetSdk 35` today — should I fix edge-to-edge before `targetSdk 36` becomes mandatory?",
        answer:
          "Yes! Removing `windowOptOutEdgeToEdgeEnforcement` and fixing `WindowInsets` now guarantees a painless 1-line `targetSdk 36` upgrade when Google Play enforces the Android 16 target API deadline."
      },
      {
        question: "Why does my Capacitor/WebView fixed bottom navbar overlap Android 16 gesture bars even with `env(safe-area-inset-bottom)`?",
        answer:
          "Android System WebView historically did not always populate CSS `env(safe-area-inset-*)` automatically on every OEM/Chromium build unless your native Capacitor Activity injects system-bar inset CSS variables via `WindowInsetsCompat` or `@capawesome/capacitor-android-edge-to-edge-support`."
      }
    ],
    relatedBlogSlugs: [
      "android-16-api-36-edge-to-edge-windowinsets-migration-guide",
      "target-api-36-android-16-google-play-closed-testing",
      "google-play-pre-launch-report-firebase-robo-crawler-fixes"
    ]
  },
  {
    slug: "play-age-signals-significant-change-blocked",
    errorBannerText: "Play Age Signals & Significant Changes declaration required for minor users",
    severity: "Policy Rejection",
    surface: "App Content -> Age Signals",
    title: "Fix 'Play Age Signals & Significant Changes Declaration Required' in Play Console",
    subtitle:
      "Resolve 2026 Google Play Age Signals and Significant Changes policy blocks — integrating `com.google.android.play:age-signals`, handling supervised minor signals, and keeping Play Console declarations synchronized.",
    metaTitle: "Fix Play Age Signals Significant Change Block — GOOtester",
    metaDescription:
      "Resolve Play Age Signals and Significant Changes blocks for minor users in Google Play Console. Integrate the Age Signals API and align declarations.",
    canonicalPath: "/errors/play-age-signals-significant-change-blocked",
    directAnswer:
      "Regional age-assurance laws taking effect in 2026 require eligible Android apps serving minor users to consume Google Play's **Play Age Signals API** and submit **Significant Changes** notices inside Play Console when material minor-affecting features launch. Resolve blocks by integrating `age-signals`, gating restricted social/monetization flows cleanly, and updating `App content -> Age signals`.",
    rootCauses: [
      {
        title: "Missing Play Age Signals API handling in jurisdictions enforcing app-store age accountability",
        detail:
          "Apps accessible to users under 18 in regulated US states or international age-assurance jurisdictions must respect Google Play's age-verification / parental-approval signals rather than ignoring supervised-account status."
      },
      {
        title: "Shipping a material minor-facing change without declaring a Significant Change in Play Console",
        detail:
          "Adding open chat/UGC, new personal-data collection, in-app monetization, or higher-maturity content to an app used by supervised minors without submitting a `Significant change` notice triggers compliance enforcement."
      },
      {
        title: "Contradictory `Target audience`, `Content rating (IARC)`, and `Age signals` configurations",
        detail:
          "Marking an app strictly `18+` in one declaration while marketing teen community chat or gaming features in screenshots triggers manual Play policy holds."
      },
      {
        title: "Storing or repurposing raw Play Age Signals API payloads beyond legal age-assurance scope",
        detail:
          "Play Age Signals responses are strictly scoped to legal age-assurance and parental-consent compliance — persisting or selling age brackets for ad targeting violates Google Play's API terms."
      }
    ],
    fixSteps: [
      {
        title: "Audit whether your app serves users under 18 in regulated age-assurance jurisdictions",
        detail:
          "Open `Monitor & improve -> Policy -> App content -> Age signals` in Play Console alongside `Target audience and content` to verify your app's exact regional obligations."
      },
      {
        title: "Integrate `com.google.android.play:age-signals` and handle every `AgeSignalsVerificationStatus` branch",
        detail:
          "Query `AgeSignalsManagerFactory.create(context).checkAgeSignals(...)` and handle verified adult, supervised minor, supervision-pending, supervision-denied, and unknown/out-of-scope states gracefully without crashing."
      },
      {
        title: "Gate restricted social, UGC, or monetization surfaces when parental consent is pending or revoked",
        detail:
          "When Play Age Signals reports a supervised minor lacking approval (or revoked approval after a Significant Change), restrict gated features cleanly and display a calm parental-approval prompt rather than an unhandled error."
      },
      {
        title: "Submit accurate `Significant changes` notices in Play Console before rolling out major minor-affecting updates",
        detail:
          "Whenever a new release materially expands data collection, social communication, or mature features for supervised minors, declare the change inside Play Console `Age signals` and flush `Publishing overview`."
      }
    ],
    diagnosticSnippet: {
      language: "kotlin",
      filename: "PlayAgeSignalsCheck.kt",
      code: `// Gradle: implementation("com.google.android.play:age-signals:<latest>")
val ageSignalsManager = AgeSignalsManagerFactory.create(context)
val request = AgeSignalsRequest.builder().build()

ageSignalsManager.checkAgeSignals(request)
    .addOnSuccessListener { result ->
        // Use result strictly for legal age-assurance & parental-consent gating;
        // never persist raw age-signal responses for ad targeting or profiling!
        applyAgeAppropriateExperience(result.userStatus(), result.ageLower(), result.ageUpper())
    }
    .addOnFailureListener { err ->
        // Degrade safely when outside enforced jurisdictions or offline
        handleAgeSignalUnavailable(err)
    }`
    },
    sections: [
      {
        heading: "Understanding 2026 Play Age Signals vs. Legacy Self-Reported Birthdays",
        paragraphs: [
          "Historically, indie apps asked users to spin a self-reported birthday wheel on onboarding. Starting in 2026, state-level and regional app-store accountability statutes require verifiable platform-level age signals and parental re-approval workflows whenever apps serving minors undergo material feature or privacy expansions ('Significant Changes').",
          "Google Play's **Play Age Signals API** provides privacy-preserving OS/Play Store verification signals (`VERIFIED`, `SUPERVISED`, `SUPERVISED_APPROVAL_PENDING`, `SUPERVISED_APPROVAL_DENIED`, or `UNKNOWN` outside regulated regions) so indie developers do NOT have to collect government IDs from teenagers themselves."
        ],
        bullets: [
          "Use Play Age Signals strictly for compliance gating — never repurpose signals for ad personalization.",
          "Test offline/fallback paths cleanly so Pre-Launch Robo crawlers in non-regulated test zones never crash.",
          "Keep `Target audience`, `IARC Content rating`, `CSAE`, and `Age signals` 100% consistent."
        ]
      },
      {
        heading: "Validating Age-Gated Flows Safely During 14-Day Closed Testing",
        paragraphs: [
          "Use Play Age Signals' fake/testing manager (`FakeAgeSignalsManager`) in unit/instrumentation tests to verify every approval-pending and revoked branch before uploading `versionCode 1` to Closed Testing. Remember to supply an adult reviewer demo account (`support@example.com`) under `App content -> App access` so Google Play reviewers can inspect full app functionality cleanly alongside your 14-day GOOtester human testing cohort ($6 Basic, $12 Standard, or $20 Premium)."
        ]
      }
    ],
    faqs: [
      {
        question: "Do adult-only (`18+`) utility or B2B productivity apps still need to check `App content -> Age signals`?",
        answer:
          "Yes — review the `App content -> Age signals` section inside Play Console whenever Google surfaces it for your app so you confirm accurate age-rating alignment and regional compliance rather than leaving an unsubmitted App Content task blocking releases."
      },
      {
        question: "Does using Play Age Signals require storing a user's exact date of birth on my server?",
        answer:
          "No! In fact, Google Play's API terms strictly restrict storing or repurposing age-signal data beyond statutory age-assurance compliance. Query the API as needed and honor the returned status cleanly."
      },
      {
        question: "Will Play Age Signals crash my app in countries where regional age-assurance laws don't apply?",
        answer:
          "Not if you handle null/unknown status values and `OnFailureListener` callbacks defensively. Always test both regulated mock responses (`FakeAgeSignalsManager`) and default/unknown responses before Closed Testing."
      }
    ],
    relatedBlogSlugs: [
      "google-play-age-signals-api-significant-changes-compliance-2026",
      "complete-google-play-app-content-declarations-walkthrough-2026",
      "google-play-child-safety-standards-csae-declaration-social-apps"
    ]
  },
  {
    slug: "sms-call-log-permission-declaration-rejected",
    errorBannerText: "SMS or Call Log permissions (READ_CALL_LOG / READ_SMS) rejected for account verification",
    severity: "Policy Rejection",
    surface: "App Content -> Sensitive Permissions",
    title: "Fix 'SMS or Call Log Permissions Rejected for Account Verification' in Play Console",
    subtitle:
      "Resolve Play Console rejections for `READ_SMS`, `RECEIVE_SMS`, and `READ_CALL_LOG` on login/OTP screens by stripping restricted permissions and migrating to zero-permission SMS Retriever API or Credential Manager passkeys.",
    metaTitle: "Fix SMS & Call Log Permission Rejection — GOOtester",
    metaDescription:
      "Fix Google Play READ_SMS and READ_CALL_LOG permission rejections for OTP verification. Migrate to SMS Retriever API and Credential Manager passkeys.",
    canonicalPath: "/errors/sms-call-log-permission-declaration-rejected",
    directAnswer:
      "Google Play strictly prohibits `READ_SMS`, `RECEIVE_SMS`, and `READ_CALL_LOG` for OTP login autofill or phone number verification unless your app is registered as the user's Default SMS or Phone handler. Resolve rejections by removing those permissions from `AndroidManifest.xml` (including transitive SDKs) and migrating to Google's zero-permission **SMS Retriever API** or **Credential Manager**.",
    rootCauses: [
      {
        title: "Declaring `READ_SMS` or `RECEIVE_SMS` solely to auto-read 6-digit login OTP codes",
        detail:
          "Google Play explicitly lists 'Account verification via SMS' as an INVALID justification for `READ_SMS` / `RECEIVE_SMS` because Google Play Services provides the zero-permission SMS Retriever and SMS User Consent APIs."
      },
      {
        title: "Using `READ_CALL_LOG` for missed-call phone verification ('flash call' auth)",
        detail:
          "Reading a user's entire call history via `READ_CALL_LOG` to verify a missed-call phone number is rejected on standard consumer apps unless an explicitly approved enterprise/carrier exception applies."
      },
      {
        title: "Old React Native, Flutter, or Expo OTP plugins silently injecting `RECEIVE_SMS`",
        detail:
          "Community packages like legacy `react-native-otp-verify` forks or outdated Flutter SMS autofill plugins merge `<uses-permission android:name=\"android.permission.RECEIVE_SMS\" />` during Gradle manifest merge without alerting you."
      },
      {
        title: "Forgetting to supersede an older active Closed or Internal `.aab` still carrying `READ_SMS`",
        detail:
          "Even after removing `READ_SMS` from `versionCode 2`, an old `versionCode 1` still active on `Internal testing` keeps triggering the Sensitive Permissions declaration rejection."
      }
    ],
    fixSteps: [
      {
        title: "Scan your merged `.aab` manifest for every SMS and Call Log permission",
        detail:
          "Run `bundletool dump manifest --bundle=app-release.aab | grep -E \"SMS|CALL_LOG|OUTGOING_CALLS\"` to confirm exact restricted permissions entering your build."
      },
      {
        title: "Remove direct and transitive SMS / Call Log permissions using `tools:node=\"remove\"`",
        detail:
          "Delete `READ_SMS`, `RECEIVE_SMS`, `SEND_SMS`, `READ_CALL_LOG`, and `PROCESS_OUTGOING_CALLS` from `AndroidManifest.xml` (and add `tools:node=\"remove\"` overrides if a legacy library attempts to merge them)."
      },
      {
        title: "Migrate OTP autofill to Google Play Services SMS Retriever API or SMS User Consent API",
        detail:
          "Replace raw SMS BroadcastReceivers with `SmsRetriever.getClient(context).startSmsRetriever()` (using an 11-character app hash appended to your OTP SMS) or `startSmsUserConsent(null)` — requiring **zero** runtime permissions!"
      },
      {
        title: "Adopt Android Credential Manager (`androidx.credentials`) for modern passkeys & Google Sign-In",
        detail:
          "Where phone SMS costs or carrier delays hurt onboarding, offer passwordless Passkeys or Sign in with Google via `androidx.credentials` alongside static reviewer demo login (`support@example.com`) in `App access`."
      },
      {
        title: "Upload the cleaned `.aab` to ALL active tracks (`Internal` & `Closed testing`)",
        detail:
          "Increment `versionCode`, supersede every active track holding the old permissioned `.aab`, and verify `App content -> Sensitive permissions` clears without needing an SMS/Call Log exception."
      }
    ],
    diagnosticSnippet: {
      language: "xml",
      filename: "AndroidManifest-remove-sms.xml",
      code: `<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:tools="http://schemas.android.com/tools">

    <!-- Strip any transitive legacy OTP SDK permissions that trigger Play rejection -->
    <uses-permission android:name="android.permission.READ_SMS" tools:node="remove" />
    <uses-permission android:name="android.permission.RECEIVE_SMS" tools:node="remove" />
    <uses-permission android:name="android.permission.READ_CALL_LOG" tools:node="remove" />

    <!-- Use com.google.android.gms:play-services-auth-api-phone (SmsRetrieverClient): ZERO permissions! -->
</manifest>`
    },
    sections: [
      {
        heading: "Why Google Play Almost Never Approves `READ_SMS` or `READ_CALL_LOG` for Indie Apps",
        paragraphs: [
          "Google Play restricts SMS and Call Log permissions to a tiny handful of core default-handler categories (default SMS messenger, default Phone dialer, default assistant, or verified cross-device sync / backup utilities). Standard SaaS apps, e-commerce marketplaces, delivery trackers, and fintech apps trying to justify `READ_SMS` for 'smooth OTP autofill' receive near-automatic rejections.",
          "The zero-friction replacement has been built into Google Play Services for years: **SMS Retriever API** automatically hands your app a single incoming SMS containing your app's 11-character base64 signature hash (derived from your **Play App Signing** SHA-256!) with zero manifest permissions and zero runtime permission popups."
        ],
        bullets: [
          "Remember to compute your 11-character SMS Retriever hash from your **Play App Signing** certificate (not just your local upload key!).",
          "If you cannot modify the SMS template to append the 11-char hash, use **SMS User Consent API** (`startSmsUserConsent`) instead.",
          "Always provide a static non-SMS demo account (`support@example.com`) in `App content -> App access` for Google Play reviewers."
        ]
      },
      {
        heading: "Verifying Zero-Permission OTP & Reviewer Sign-In During 14-Day Closed Testing",
        paragraphs: [
          "Because SMS Retriever hashes depend on Play App Signing, Closed Testing is the exact right environment to verify real Play-signed OTP autofill! Upload your permission-clean `.aab` to Closed Testing, add `gootester-community@googlegroups.com` (starting GOOtester's service clock strictly post-verification), and verify smooth login onboarding across 12 ($6 Basic), 15 ($12 Standard), or 25 ($20 Premium) real human testers before applying for Production Access."
        ]
      }
    ],
    faqs: [
      {
        question: "Why did my SMS Retriever autofill stop working after uploading to Google Play Closed Testing?",
        answer:
          "Google Play App Signing signs your Closed Testing split APK with Google's App Signing key rather than your local upload keystore — changing the 11-character SMS Retriever app hash! Recompute the hash from your Play Console `App signing key certificate` and update your backend SMS template."
      },
      {
        question: "Can Firebase Phone Auth work without `READ_SMS` permission?",
        answer:
          "Yes! Modern Firebase Authentication Phone Auth uses Android's built-in Play Integrity / SMS Retriever verification mechanisms automatically without requiring your app to declare `READ_SMS` or `RECEIVE_SMS`."
      },
      {
        question: "How do Google Play reviewers test my phone-OTP app if they don't have a local SIM card?",
        answer:
          "Configure a static Firebase Auth test phone number + static 6-digit OTP code (or an email/password reviewer bypass such as `support@example.com`) and enter exact sign-in steps inside `Play Console -> App content -> App access`."
      }
    ],
    relatedBlogSlugs: [
      "replace-read-call-log-sms-permissions-credential-manager-play-store",
      "otp-phone-oauth-test-credentials-google-play-app-access",
      "google-play-data-safety-permissions-policy-rejections-guide"
    ]
  },
  {
    slug: "admob-ad-serving-limited-during-closed-testing",
    errorBannerText: "Ad serving is limited — Invalid traffic concerns during 14-day closed testing",
    severity: "Policy Rejection",
    surface: "AdMob Policy Center & Closed Testing",
    title: "Fix AdMob 'Ad Serving Is Limited' Invalid Traffic Holds During 14-Day Closed Testing",
    subtitle:
      "Prevent and recover from AdMob invalid-traffic ad limits triggered during Google Play's 12-tester, 14-day closed test — using official Google test ad unit IDs, `setTestDeviceIds`, and verified `app-ads.txt`.",
    metaTitle: "Fix AdMob Ad Serving Limited in Closed Test — GOOtester",
    metaDescription:
      "Fix AdMob Ad serving is limited invalid traffic holds during 14-day Google Play closed testing. Configure test ad units, test devices, and app-ads.txt.",
    canonicalPath: "/errors/admob-ad-serving-limited-during-closed-testing",
    directAnswer:
      "Shipping live production AdMob ad units into a 14-day closed test of 12 to 25 repeated testers routinely triggers AdMob's **Ad serving is limited** invalid-traffic hold because small, repetitive tester traffic looks statistically anomalous. Prevent this by binding Google's official test ad unit IDs in Closed Testing builds and switching to live AdMob units only upon Production rollout.",
    rootCauses: [
      {
        title: "Leaving live production AdMob Unit IDs (`ca-app-pub-XXXXXXXXXXXXXXXX/...`) active during Closed Testing",
        detail:
          "When 12–25 closed testers (plus you during debugging) generate concentrated daily impressions or accidental clicks on a pre-launch app with zero organic Play Store traffic, AdMob's automated Invalid Traffic (IVT) filters throttle ad serving immediately."
      },
      {
        title: "Clicking or repeatedly refreshing your own live banner/interstitial ads during QA",
        detail:
          "Even a handful of developer test clicks on non-test ad units from your home Wi-Fi IP triggers strict AdMob Invalid Activity flags — and repeated violations risk permanent AdMob account suspension."
      },
      {
        title: "Missing `app-ads.txt` on your Play Console developer website root domain",
        detail:
          "Once your app launches into Production, missing or mismatched `https://example.com/app-ads.txt` publisher lines suppress AdMob demand and slow post-limit traffic quality re-evaluation."
      },
      {
        title: "Aggressive accidental-click placements (interstitials popping right over Play/Next buttons)",
        detail:
          "Placing banners touching interactive buttons or firing sudden interstitials mid-tap drives abnormally high CTR during testing — violating both AdMob Invalid Traffic and Google Play Better Ads policies."
      }
    ],
    fixSteps: [
      {
        title: "Swap to Google's official AdMob Test Ad Unit IDs for Closed Testing builds",
        detail:
          "Use Gradle `buildConfigField` flavors (or `.env` flags) so Closed Testing builds render Google's dedicated sample IDs (such as Banner `ca-app-pub-3940256099942544/9214589741` and Interstitial `ca-app-pub-3940256099942544/1033173712`), showing the clean 'Test Ad' badge with zero invalid-traffic risk."
      },
      {
        title: "Register every personal development handset inside `RequestConfiguration.setTestDeviceIds`",
        detail:
          "Copy your device's hashed test ID from Logcat (`Use RequestConfiguration.Builder().setTestDeviceIds(...)`) and register it both in code and inside `AdMob Console -> Settings -> Test devices`."
      },
      {
        title: "Audit ad spacing and interstitial timing to eliminate accidental taps",
        detail:
          "Keep clear padding around banners, never trigger interstitials on app cold-launch before content loads or immediately on Back-button exit, and honor GDPR/UMP consent dialogs cleanly."
      },
      {
        title: "Publish a valid `https://example.com/app-ads.txt` and link your Store Listing website",
        detail:
          "Add your developer domain under `Play Console -> Store settings`, host your exact AdMob `google.com, pub-..., DIRECT, f08c47fec0942df2` line at `/app-ads.txt`, and verify syntax with `/tools/app-ads-txt-admob-validator`."
      },
      {
        title: "Switch to live AdMob Unit IDs only when promoting your approved release to Production",
        detail:
          "After Google Play independently grants Production Access, compile your Production release candidate with live AdMob IDs (keeping your own phones registered as AdMob Test Devices) so organic Play Store users rebuild clean traffic quality automatically."
      }
    ],
    diagnosticSnippet: {
      language: "kotlin",
      filename: "AdMobClosedTestSafeConfig.kt",
      code: `// Use official Google Test Ad Unit IDs during 14-day Closed Testing!
object AdUnitConfig {
    // Flip USE_TEST_ADS = false ONLY on the Production release build after approval
    const val USE_TEST_ADS = true

    val bannerId: String
        get() = if (USE_TEST_ADS) {
            "ca-app-pub-3940256099942544/9214589741" // Google official Adaptive Banner test ID
        } else {
            BuildConfig.PROD_ADMOB_BANNER_ID
        }
}`
    },
    sections: [
      {
        heading: "Why AdMob Automatically Throttles Pre-Launch Closed Testing Traffic",
        paragraphs: [
          "Google AdMob's machine-learning anti-fraud system protects advertisers from botnets and click rings by evaluating traffic diversity: unique IP spread, organic Play Store acquisition volume, session depth, and click-through ratios. A pre-launch Closed Testing build with 15 testers opening the app daily from a narrow set of testers — and **zero** organic public Play Store installs — naturally trips AdMob's early-stage traffic-quality governor.",
          "The good news is that **'Ad serving is limited'** is typically a temporary automated safeguard rather than a permanent ban. Even better, you avoid triggering it entirely by shipping Google's official sample Test Ad Unit IDs throughout your 14-day Closed Testing campaign — verifying ad layout sizing, edge-to-edge clearance, and crash-free SDK initialization without risking a single invalid live impression."
        ],
        bullets: [
          "Official Google Test Ads verify layout height, UMP consent flow, and `AD_ID` manifest wiring safely.",
          "Keep `App content -> Ads = Yes` and `Advertising ID = Yes` declared in Play Console even while serving Test Ads.",
          "Never ask closed testers to 'click ads to test monetization' — that strictly violates AdMob program policies."
        ]
      },
      {
        heading: "Recovering Safely If AdMob Already Placed a Limit During Your Closed Test",
        paragraphs: [
          "If your AdMob Policy Center already displays `Ad serving is limited`, do NOT panic or open duplicate AdMob accounts (creating a second AdMob account triggers permanent suspension). Immediately push a new Closed Testing `versionCode` using Google's official Test Ad Unit IDs, complete your 14-day GOOtester human testing cohort ($6 Basic, $12 Standard, or $20 Premium) cleanly, wait for Google Play's independent Production Access approval, and let genuine organic Play Store installs clear AdMob's automated traffic assessment over the first 2–4 weeks live."
        ]
      }
    ],
    faqs: [
      {
        question: "Will Google Play reject my Production Access application if my Closed Testing build uses AdMob Test Ads?",
        answer:
          "No! In fact, using Google's official Test Ad Unit IDs during Closed Testing is Google's own documented best practice in the Mobile Ads SDK guidelines so developers never generate invalid live ad traffic during QA."
      },
      {
        question: "Do I still declare 'Yes, my app contains ads' in Play Console while using Test Ad units?",
        answer:
          "Yes. Because the Google Mobile Ads SDK (`com.google.android.gms:play-services-ads`) is compiled inside your `.aab` and requests `com.google.android.gms.permission.AD_ID`, keep both `Ads` and `Advertising ID` declared accurately in `App content`."
      },
      {
        question: "How long does an AdMob 'Ad serving is limited' hold take to lift?",
        answer:
          "AdMob evaluates traffic quality automatically with no manual appeal button for standard traffic-assessment limits. Once live ads receive clean organic traffic (and zero invalid tester/developer clicks), limits typically clear automatically within 2 to 4 weeks."
      }
    ],
    relatedBlogSlugs: [
      "admob-test-ads-invalid-traffic-closed-testing-14-days-guide",
      "advertising-id-admob-families-policy-closed-testing",
      "google-play-staged-rollout-after-closed-testing"
    ]
  },
  {
    slug: "play-integrity-classic-api-deprecated-error",
    errorBannerText: "Play Integrity Classic request deprecated or integrity verdict failed on closed track",
    severity: "Runtime Auth Failure",
    surface: "Play Integrity API & Closed Track",
    title: "Fix Play Integrity Classic Deprecation & Closed-Track Verdict Failures",
    subtitle:
      "Migrate off deprecated Play Integrity Classic requests to Standard Play Integrity tokens (`prepareIntegrityToken`), link Play App Signing to Google Cloud, and eliminate false integrity failures on Closed Testing tracks.",
    metaTitle: "Fix Play Integrity Classic Deprecated Error — GOOtester",
    metaDescription:
      "Migrate off deprecated Play Integrity Classic requests to Standard tokens and fix failed closed-track integrity verdicts with Play App Signing links.",
    canonicalPath: "/errors/play-integrity-classic-api-deprecated-error",
    directAnswer:
      "Google Play deprecated legacy **Play Integrity Classic** per-request flows in favor of **Standard Play Integrity** (`prepareIntegrityToken` + `StandardIntegrityTokenProvider`), which cuts latency and scales cleanly. Fix failed verdicts on Closed Testing builds by linking your Google Cloud project inside Play Console `App integrity`, handling `PLAY_RECOGNIZED` properly, and testing via official Integrity test responses.",
    rootCauses: [
      {
        title: "Calling deprecated Classic `requestIntegrityToken()` on every API call instead of Standard Integrity",
        detail:
          "Classic Play Integrity hits strict daily quota ceilings, incurs high round-trip latency on cold requests, and was superseded by Standard Play Integrity's warm token provider model (`prepareIntegrityToken`)."
      },
      {
        title: "Play Console `App integrity` not linked to the exact Google Cloud Project number",
        detail:
          "Calling `prepareIntegrityToken` with a `cloudProjectNumber` that is not linked under `Play Console -> Test and release -> App integrity -> Play Integrity API` causes `CLOUD_PROJECT_NUMBER_IS_INVALID` or decryption rejections on your backend."
      },
      {
        title: "Testing local USB-sideloaded APKs and expecting `PLAY_RECOGNIZED` app verdict",
        detail:
          "Only binaries installed directly through Google Play (Internal, Closed, Open, or Production tracks) return `appRecognitionVerdict == PLAY_RECOGNIZED`. Sideloaded local APKs return `UNRECOGNIZED_VERSION`, locking out your own QA if your backend hard-blocks during dev."
      },
      {
        title: "Hard-blocking Play Pre-Launch Report virtual devices on `MEETS_STRONG_INTEGRITY`",
        detail:
          "Requiring hardware-backed `MEETS_STRONG_INTEGRITY` on Screen 1 without a graceful fallback can cause Google Play's automated Pre-Launch Robo test devices to hit an error wall and flag Broken Functionality."
      }
    ],
    fixSteps: [
      {
        title: "Upgrade `com.google.android.play:integrity` to the latest 1.4.x+ release",
        detail:
          "Bump the Play Integrity SDK in `app/build.gradle.kts` to get Standard Integrity support, hardware-backed Android 13+ signals, and automatic error remediation dialogs."
      },
      {
        title: "Migrate from Classic `requestIntegrityToken` to Standard `prepareIntegrityToken`",
        detail:
          "Warm up `StandardIntegrityManager.prepareIntegrityToken(PrepareIntegrityTokenRequest.builder().setCloudProjectNumber(CLOUD_PROJECT_NUMBER).build())` at app startup and request fresh per-action tokens with `requestHash` bound to your sensitive API payload."
      },
      {
        title: "Link your Google Cloud Project inside `Play Console -> App integrity -> Play Integrity API`",
        detail:
          "Enable the Play Integrity API in Google Cloud Console, link that exact project inside Play Console `App integrity`, and verify your backend calls `playintegrity.googleapis.com/v1/{packageName}:decodeIntegrityToken` with matching credentials."
      },
      {
        title: "Verify verdict behavior on a real Google Play Closed Testing install",
        detail:
          "Install your app from your Closed Testing opt-in URL (so Play Store delivers the Play App Signing split APK) and confirm `appRecognitionVerdict == PLAY_RECOGNIZED` and `MEETS_DEVICE_INTEGRITY`."
      },
      {
        title: "Configure Play Console Integrity Test Responses and non-crashing fallbacks",
        detail:
          "Add your developer Gmail inside `Play Console -> App integrity -> Test` to simulate failed verdicts safely, and ensure failed attestation returns a friendly retry UI rather than an unhandled app crash."
      }
    ],
    diagnosticSnippet: {
      language: "kotlin",
      filename: "StandardPlayIntegrityClient.kt",
      code: `// Modern Standard Play Integrity API (replaces deprecated Classic requests)
val standardIntegrityManager = IntegrityManagerFactory.createStandard(context)
lateinit var tokenProvider: StandardIntegrityManager.StandardIntegrityTokenProvider

// 1. Warm up once at startup (fast cached provider):
standardIntegrityManager.prepareIntegrityToken(
    PrepareIntegrityTokenRequest.builder()
        .setCloudProjectNumber(BuildConfig.GOOGLE_CLOUD_PROJECT_NUMBER)
        .build()
).addOnSuccessListener { provider ->
    tokenProvider = provider
}

// 2. Request low-latency token bound to sensitive action hash:
tokenProvider.request(
    StandardIntegrityTokenRequest.builder()
        .setRequestHash(sha256ActionPayloadHash)
        .build()
).addOnSuccessListener { response ->
    verifyIntegrityTokenOnBackend(response.token())
}`
    },
    sections: [
      {
        heading: "Why Standard Play Integrity Is Essential for AI, SaaS & Fintech Indie Apps",
        paragraphs: [
          "Indie Android developers shipping Gemini/OpenAI wrappers, Supabase apps, or subscription tools rely on **Play Integrity API** (and Firebase App Check backed by Play Integrity) to stop scrapers and scripted abuse from draining backend API quotas. Migrating from Classic to **Standard Play Integrity** slashes latency from multi-second cold calls down to tens of milliseconds because `prepareIntegrityToken` pre-warms cryptographic state once at startup.",
          "Just make sure your backend enforces sensible verdict tiers: check `MEETS_DEVICE_INTEGRITY` and `PLAY_RECOGNIZED` on high-cost endpoints (like LLM inference or account creation), log verdicts transparently during Closed Testing, and never hard-crash the app UI if a reviewer or Pre-Launch virtual emulator receives a degraded verdict."
        ],
        bullets: [
          "Bind `requestHash` (`SHA-256` of payload + nonce) to prevent token replay attacks.",
          "Keep Google Cloud Project linkage identical across Play Console `App integrity` and Firebase App Check.",
          "Never ship hardcoded backend API keys inside client DEX bytecode as a fallback."
        ]
      },
      {
        heading: "Testing Real Play-Signed Integrity Verdicts Across 14-Day Closed Testing",
        paragraphs: [
          "Because only Google Play-distributed binaries earn `PLAY_RECOGNIZED` verdicts, your 14-day Closed Testing track is the ideal live verification stage for Standard Play Integrity. Pair your Closed Testing rollout (`gootester-community@googlegroups.com`) with GOOtester's 12 ($6 Basic), 15 ($12 Standard), or 25 ($20 Premium) real consented human testers on genuine consumer handsets — confirming clean attestation across Samsung, Pixel, Xiaomi, and Motorola hardware before requesting Production Access (decided solely by Google Play)."
        ]
      }
    ],
    faqs: [
      {
        question: "Do apps installed from Google Play Closed Testing return `PLAY_RECOGNIZED` in Play Integrity?",
        answer:
          "Yes! Because Closed Testing delivers Play App Signing split APKs straight from the Google Play Store app, opted-in human closed testers on certified unrooted handsets receive `appRecognitionVerdict = PLAY_RECOGNIZED` and `MEETS_DEVICE_INTEGRITY`."
      },
      {
        question: "Why did Firebase App Check with Play Integrity fail on my Closed Testing build?",
        answer:
          "Most commonly because your Play Console **App Signing SHA-256** (not just your local upload keystore SHA-256) was missing from Firebase Project Settings, or your Play Console app wasn't linked to the matching Google Cloud project under `App integrity`."
      },
      {
        question: "Should my app enforce `MEETS_STRONG_INTEGRITY` for every screen?",
        answer:
          "Usually no. `MEETS_DEVICE_INTEGRITY` covers genuine certified Android devices broadly, whereas `MEETS_STRONG_INTEGRITY` requires newer hardware-backed keystore updates that some older legitimate user phones lack — reserve Strong Integrity strictly for high-risk banking/DRM operations."
      }
    ],
    relatedBlogSlugs: [
      "play-integrity-api-standard-requests-migration-closed-testing",
      "securing-ai-api-keys-play-integrity-firebase-app-check",
      "fix-google-sign-in-firebase-auth-sha1-mismatch-play-signing"
    ]
  }
]);

/* ============================================================================
 * 4. WAVE 8 NEW 2026 PLAY CONSOLE APP CONTENT DECLARATIONS (2 ITEMS)
 * ========================================================================== */

export const WAVE8_DECLARATIONS = deepFreeze([
  {
    slug: "play-age-signals-and-minor-safety",
    canonicalPath: "/declarations/play-age-signals-and-minor-safety",
    consoleLocation: "Monitor & improve -> Policy -> App content -> Age signals",
    mandatoryFor: "Apps Serving Minor Users in Regulated Age-Assurance Regions (Verify in Console)",
    accountRequirement: "Personal or Organization",
    title: "Google Play Age Signals & Significant Changes Declaration Guide (2026 Minor Safety)",
    subtitle:
      "Complete Play Console's 2026 Age Signals and Significant Changes workflow accurately — aligning Play Age Signals API handling, parental approval states, Target Audience, and CSAE declarations.",
    metaTitle: "Google Play Age Signals Declaration Guide — GOOtester",
    metaDescription:
      "Complete Play Console's Age Signals and Significant Changes declaration for minor safety. Integrate Play Age Signals API and avoid policy blocks.",
    directAnswer:
      "Google Play's 2026 Age Signals declaration and Play Age Signals API help Android apps comply with regional age-assurance and parental-consent laws without collecting raw government IDs from minors. Developers must audit minor-facing features, honor supervised-account verdicts in code, and declare material Significant Changes inside Play Console before rolling out minor-affecting updates.",
    whoMustDeclare: [
      "Apps accessible to users under 18 (general audience, social, gaming, education, or entertainment) distributed in jurisdictions enforcing app-store age-assurance laws",
      "Apps integrating Google Play's `com.google.android.play:age-signals` API to gate age-restricted or parental-consent features",
      "Existing apps introducing a 'Significant Change' (such as new UGC chat, expanded personal data collection, monetization, or higher-maturity content) affecting supervised minor users",
      "Personal and Organization Play Console apps that see an active `Age signals` task surfaced inside `Monitor & improve -> Policy -> App content`"
    ],
    stepByStepAnswers: [
      {
        title: "Audit `Target audience`, `Content rating (IARC)`, and `Age signals` together",
        detail:
          "Open `Monitor & improve -> Policy -> App content -> Age signals` and cross-check your selected `Target audience` age bands and `IARC` content rating so all three declarations agree on whether minors can access your app."
      },
      {
        title: "Integrate `com.google.android.play:age-signals` where regional age gating applies",
        detail:
          "Call `AgeSignalsManagerFactory.create(context).checkAgeSignals(...)` and enforce clear age-appropriate behavior for verified adults, supervised approved minors, supervision-pending accounts, and denied/revoked accounts."
      },
      {
        title: "Submit a `Significant changes` notice whenever material minor-affecting features launch",
        detail:
          "Inside Play Console's `Age signals` surface, declare material expansions (new social messaging, new sensitive data collection, or newly gated mature features) so Google Play can coordinate required parental re-approval cleanly."
      },
      {
        title: "Verify zero unauthorized storage of age-signal outputs and flush `Publishing overview`",
        detail:
          "Confirm your Privacy Policy (`https://example.com/privacy`) and backend never repurpose Play Age Signals responses for ad targeting or unrelated profiling, save your declaration, and submit pending edits via `Publishing overview`."
      }
    ],
    commonRejectionTraps: [
      {
        title: "Ignoring `SUPERVISED_APPROVAL_PENDING` or revoked-consent states on social/monetization screens",
        detail:
          "Allowing a supervised minor whose parental approval is pending or revoked to continue accessing restricted UGC chat or purchases violates age-assurance compliance."
      },
      {
        title: "Repurposing Play Age Signals age brackets inside analytics or ad-targeting profiles",
        detail:
          "Google Play restricts Play Age Signals payloads strictly to statutory age-assurance compliance — forwarding age brackets to ad networks violates API terms and Data Safety policies."
      },
      {
        title: "Skipping `Significant changes` declarations when adding community chat or AI generation to an existing app",
        detail:
          "Adding open user messaging or generative AI outputs to a previously offline app used by teens constitutes a material minor-safety expansion requiring both `Age signals` updates and `CSAE` / `AI-generated content` alignment."
      }
    ],
    sections: [
      {
        heading: "How Play Age Signals Connects with Target Audience, Families Policy & CSAE",
        paragraphs: [
          "By 2026, child and teen safety on Google Play is no longer a single isolated checkbox — it operates as four interlocking surfaces inside `App content`: **Target audience and content**, **Families Policy** (for apps directed primarily to children under 13), **Child safety standards (CSAE)** (for social/dating/messaging apps), and **Age signals** (for regional age-assurance and parental-consent statutes).",
          "Checking all four together before uploading `versionCode 1` to Closed Testing prevents cascading review loops where updating one form invalidates another. If your utility or B2B SaaS app is genuinely built for adults (`18+`), keep store listing copy, icons, and screenshots clearly adult-focused while verifying any surfaced `Age signals` prompt cleanly."
        ],
        bullets: [
          "Use Play Age Signals instead of building risky DIY ID-card photo uploaders for teens.",
          "Test every `FakeAgeSignalsManager` status branch (`VERIFIED`, `SUPERVISED`, pending, denied, unknown).",
          "Keep `Data safety` and your hosted Privacy Policy (`https://example.com/privacy`) strictly truthful."
        ]
      },
      {
        heading: "Testing Minor-Safety & Reviewer Access Flows During 14-Day Closed Testing",
        paragraphs: [
          "Before starting your 14-day closed testing campaign with `gootester-community@googlegroups.com`, verify that your `App content -> App access` reviewer account (`support@example.com`) lets Google reviewers navigate your app cleanly without hitting an unresolved parental-approval deadlock. Remember that GOOtester's service clock ($6 Basic, $12 Standard, or $20 Premium) starts only after your Closed Testing track and declarations clear initial Play review — and Google Play makes all Production Access decisions independently."
        ],
        bullets: [
          "Test both supervised minor and adult fallback paths before submitting your Closed Testing track.",
          "Submit Significant Change updates promptly inside `App content -> Age signals` whenever gating scope changes.",
          "Supply a working `App access` reviewer account (`support@example.com`) that avoids parental-approval deadlocks."
        ]
      }
    ],
    faqs: [
      {
        question: "Do I have to integrate the Play Age Signals API if my app is a simple offline calculator?",
        answer:
          "Check `Monitor & improve -> Policy -> App content -> Age signals` in Play Console and review Google Play's current regional applicability guidance. Pure offline utilities with zero age-restricted features, zero UGC, and zero regulated data flows generally carry minimal gating burden, though keeping Console declarations current is still essential."
      },
      {
        question: "Can I cache Play Age Signals verdicts indefinitely in my database?",
        answer:
          "No. Parental consent can be revoked and a minor's age status changes over time — always refresh signals according to Google Play's API guidance and never retain or repurpose raw age-signal responses outside statutory compliance."
      },
      {
        question: "Does submitting a Significant Change notice reset my 14-day Closed Testing clock?",
        answer:
          "No. Submitting App Content declarations or shipping updated `.aab` builds (`versionCode 2`, `versionCode 3`) during Closed Testing never resets existing tester opt-in continuity."
      }
    ],
    relatedBlogSlugs: [
      "google-play-age-signals-api-significant-changes-compliance-2026",
      "complete-google-play-app-content-declarations-walkthrough-2026",
      "google-play-child-safety-standards-csae-declaration-social-apps"
    ]
  },
  {
    slug: "sms-call-log-and-credential-manager",
    canonicalPath: "/declarations/sms-call-log-and-credential-manager",
    consoleLocation: "Monitor & improve -> Policy -> App content -> Sensitive permissions & APIs",
    mandatoryFor: "Conditional (Required ONLY If Merged AAB Declares SMS or Call Log Permissions)",
    accountRequirement: "Personal or Organization",
    title: "Google Play SMS, Call Log & Credential Manager Declaration Guide (Sensitive Permissions)",
    subtitle:
      "Clear Play Console's Sensitive Permissions & APIs audit without triggering automatic `READ_SMS` or `READ_CALL_LOG` rejections — migrating OTP and authentication flows to zero-permission SMS Retriever and Android Credential Manager.",
    metaTitle: "SMS, Call Log & Sensitive Permissions Guide — GOOtester",
    metaDescription:
      "Pass Play Console's Sensitive Permissions declaration for SMS and Call Log APIs. Learn Default Handler rules and migrate OTP flows to SMS Retriever.",
    directAnswer:
      "Google Play triggers the Sensitive Permissions declaration automatically whenever your `.aab` requests `READ_SMS`, `RECEIVE_SMS`, `SEND_SMS`, or `READ_CALL_LOG`. Unless your app is a genuine Default SMS or Phone handler, the fastest path to approval is removing those permissions completely and migrating verification flows to zero-permission **SMS Retriever API** or **Android Credential Manager**.",
    whoMustDeclare: [
      "Genuine Default SMS Messenger apps, Default Phone Dialer apps, and Default Assistant apps requiring core telephony capabilities",
      "Approved Caller ID / Spam-Blocking apps (using Android's `CallScreeningService` role rather than raw `READ_CALL_LOG` wherever possible)",
      "Enterprise device-backup, cross-device SMS sync, or connected-companion utilities qualifying under Google Play's narrow documented exceptions",
      "Any app whose merged `AndroidManifest.xml` accidentally inherits `READ_SMS`, `RECEIVE_SMS`, or `READ_CALL_LOG` from a third-party SDK (must strip permissions instead of declaring!)"
    ],
    stepByStepAnswers: [
      {
        title: "Verify whether your `.aab` actually needs SMS/Call Log or inherited them by mistake",
        detail:
          "Run `bundletool dump manifest --bundle=app-release.aab | grep -E \"SMS|CALL_LOG|OUTGOING_CALLS\"`. If you only authenticate users via OTP, DO NOT try to justify `READ_SMS` — remove the permission completely."
      },
      {
        title: "Migrate OTP login and sign-in to zero-permission alternatives",
        detail:
          "Use Google Play Services **SMS Retriever API** (`SmsRetrieverClient`), **SMS User Consent API**, or **Android Credential Manager** (`androidx.credentials` for Passkeys & Sign in with Google) so the Sensitive Permissions form disappears entirely."
      },
      {
        title: "If genuinely building a Default Handler, select ONLY the exact permitted core use case",
        detail:
          "Open `Monitor & improve -> Policy -> App content -> Sensitive permissions & APIs`, select the exact core functionality category (`Default SMS handler` or `Default Phone handler`), and verify your app actually registers the corresponding Android system default-role `IntentFilter`."
      },
      {
        title: "Upload an unlisted YouTube walkthrough video proving core user-facing utility",
        detail:
          "For legitimate Default Handler or exception apps, attach a concise 30–60 second screen recording showing a real user selecting your app as default handler and exercising the exact feature, then supersede stale tracks and submit via `Publishing overview`."
      }
    ],
    commonRejectionTraps: [
      {
        title: "Submitting an SMS Permission Declaration claiming 'OTP Account Verification'",
        detail:
          "Google Play explicitly rejects OTP login verification as a non-qualifying use case because zero-permission SMS Retriever and Credential Manager APIs exist."
      },
      {
        title: "Checking 'Default Phone / SMS Handler' when your app is actually a CRM, rideshare, or delivery tracker",
        detail:
          "Reviewers launch your `.aab` to verify your primary app identity is a full SMS messenger or dialer; misrepresenting a business or consumer utility as a default handler results in policy rejection and repeat strikes."
      },
      {
        title: "Leaving a permissioned `.aab` active on Internal Testing while cleaning only Closed Testing",
        detail:
          "Google Play scans every active track (`Internal`, `Closed`, `Open`, `Production`). Until you upload a permission-free `.aab` with a higher `versionCode` to supersede stale Internal builds, the Sensitive Permissions blocker remains active."
      }
    ],
    sections: [
      {
        heading: "Why Zero-Permission Migration Beats Fighting the Sensitive Permissions Form",
        paragraphs: [
          "The single most common mistake indie developers make in `App content -> Sensitive permissions & APIs` is spending two weeks writing appeals and recording YouTube videos trying to justify `READ_SMS` or `READ_CALL_LOG` for a login screen. Google Play's policy is crystal clear: unless messaging or telephony IS your app's primary default-handler identity, those permissions will not be approved.",
          "Migrating to **SMS Retriever API** (for automatic 1-tap OTP extraction using your 11-character Play App Signing hash) or **Android Credential Manager** (for modern Passkeys, password autofill, and Sign in with Google) removes every SMS/Call Log permission from your merged manifest — eliminating the Sensitive Permissions audit altogether and cutting initial Closed Testing review turnaround dramatically."
        ],
        bullets: [
          "Audit merged manifests via `bundletool dump manifest` before every Play Console upload.",
          "Use `tools:node=\"remove\"` in `AndroidManifest.xml` to block legacy OTP libraries from re-injecting `RECEIVE_SMS`.",
          "For Caller ID apps on Android 10+, use `RoleManager.ROLE_CALL_SCREENING` + `CallScreeningService` instead of broad `READ_CALL_LOG`."
        ]
      },
      {
        heading: "Preparing Authentication Flows for 14-Day Closed Testing & Play Reviewers",
        paragraphs: [
          "After migrating cleanly to Credential Manager or zero-permission SMS Retriever, always configure a static non-OTP demo account (`support@example.com`) inside `App content -> App access` so Google Play reviewers can sign in effortlessly during Closed Testing and Production Access reviews.",
          "Authorize `gootester-community@googlegroups.com` on your Closed Testing track so GOOtester's 14-to-24-day service clock ($6 Basic, $12 Standard, or $20 Premium) begins strictly after live track verification — letting real human testers validate smooth login and onboarding across genuine Android phones while Google Play evaluates Production Access independently."
        ],
        bullets: [
          "Configure a static non-OTP reviewer login in `App content -> App access` (`support@example.com`).",
          "Confirm `bundletool dump manifest` shows zero `READ_SMS` or `READ_CALL_LOG` lines on every active track.",
          "Authorize `gootester-community@googlegroups.com` so the 14-day closed testing clock starts cleanly after setup verification."
        ]
      }
    ],
    faqs: [
      {
        question: "If I remove `READ_SMS` from `versionCode 2`, why is Play Console still asking for the Sensitive Permissions form?",
        answer:
          "Check `App bundle explorer` and your `Internal testing` track! If `versionCode 1` (which still declared `READ_SMS`) remains active on Internal Testing or a paused track, roll out `versionCode 2` across every active track to supersede it."
      },
      {
        question: "Does Android Credential Manager (`androidx.credentials`) require any dangerous runtime permissions?",
        answer:
          "No! Credential Manager for Passkeys, saved passwords, and Sign in with Google requires zero SMS, Call Log, or Contacts runtime permissions — making Play Console review fast and frictionless."
      },
      {
        question: "Can an indie personal developer account publish a legitimate Default SMS or Call Screening utility?",
        answer:
          "Yes, provided the app genuinely implements the official Android default-handler roles (`ROLE_SMS` or `ROLE_CALL_SCREENING`), passes full Sensitive Permissions review with a clear demo video, and completes the standard 12-tester, 14-day personal closed-testing gate."
      }
    ],
    relatedBlogSlugs: [
      "replace-read-call-log-sms-permissions-credential-manager-play-store",
      "otp-phone-oauth-test-credentials-google-play-app-access",
      "complete-google-play-app-content-declarations-walkthrough-2026"
    ]
  }
]);

/* ============================================================================
 * 5. WAVE 8 HIGH-INTENT BOFU COMMERCIAL SOLUTION LANDING PAGES (4 ITEMS)
 * ========================================================================== */

export const WAVE8_BOFU_SOLUTIONS = deepFreeze([
  {
    slug: "hire-12-google-play-testers",
    canonicalPath: "/hire-12-google-play-testers",
    eyebrow: "One-Time Per App ($6 / $12 / $20) · Zero Subscriptions · Zero Play Credentials",
    title: "Hire 12 to 25 Real Google Play Closed Testers for 14+ Days ($6–$20 One-Time)",
    subtitle:
      "Coordinate 12, 15, or 25 consented human Android testers via Google Groups (`gootester-community@googlegroups.com`) with zero reciprocal swaps, an honest post-setup clock, and separate physical-device ARM64 ADB QA.",
    metaTitle: "Hire 12 Google Play Testers ($6-$20 One-Time) — GOOtester",
    metaDescription:
      "Hire 12 to 25 real consented Google Play closed testers for $6-$20 one-time per app. Zero subscriptions, Google Group setup, and separate ARM64 QA.",
    directAnswer:
      "Solo developers on personal Google Play Console accounts need at least 12 opted-in human testers across 14 consecutive days before applying for Production Access. GOOtester coordinates 12 testers ($6 Basic), 15 testers + ARM64 QA ($12 Standard), or 25 testers + ARM64 QA ($20 Premium) one-time per app with zero Play Console credentials.",
    heroBullets: [
      "One-time per-app pricing via Dodo Payments: $6 Basic, $12 Standard (15 testers/16d), or $20 Premium (25 testers/24d)",
      "Service clock begins strictly AFTER `gootester-community@googlegroups.com` Play Console track setup is verified",
      "Strict provenance separation: physical ARM64 ADB QA never counts toward your 12-to-25 human tester headcount",
      "Zero Play Console passwords, zero Admin invites, zero fake reviews, and honest Google Play governance"
    ],
    sections: [
      {
        heading: "Why Hiring 15 or 25 Testers Protects Your 14-Day Streak Better Than Exact 12",
        paragraphs: [
          "Google Play sets **12 continuously opted-in testers for 14 consecutive days** as an unforgiving floor on personal developer accounts created after November 13, 2023. If an unmanaged group of exactly 12 volunteers loses even one participant on Day 10 because of a phone reset, Google account switch, or accidental opt-out, your 14-day streak stalls or restarts.",
          "Instead of gambling two weeks of launch momentum on zero margin, GOOtester gives indie builders three transparent one-time tiers per `applicationId` — with built-in headcount and schedule buffers plus Streak Shield group replacement via `gootester-community@googlegroups.com`."
        ],
        table: {
          headers: [
            "GOOtester Plan (One-Time USD)",
            "Human Cohort & Buffer",
            "Service Window (Post-Setup)",
            "Separate Physical ARM64 ADB QA & Tools"
          ],
          rows: [
            [
              "Basic ($6 USD / app)",
              "12 consented human testers (0 buffer)",
              "14 consecutive days",
              "Google Group verification + human opt-in tracking & feedback log"
            ],
            [
              "Standard ($12 USD / app)",
              "15 consented human testers (+3 buffer)",
              "16 days (+2 buffer days)",
              "Separate physical ARM64 ADB QA (`meminfo`, `gfxinfo`, crash/ANR) + Answer Co-Pilot"
            ],
            [
              "Premium ($20 USD / app)",
              "25 consented human testers (+13 buffer)",
              "24 days (+10 buffer days)",
              "Separate physical ARM64 ADB QA + multi-release CI/CD sync + Answer Co-Pilot"
            ]
          ]
        }
      },
      {
        heading: "Zero-Credential Setup: 15 Minutes in Play Console, Zero Account Risk",
        paragraphs: [
          "Unlike risky freelance gigs that demand Google Play Console `Users and permissions` invites or run cloned desktop emulator farms, GOOtester never touches your Play Console login, keystore, or `.aab` signing pipeline. You retain 100% control of your account at every step.",
          "Simply upload `versionCode 1` to your **Closed testing** track, enable global countries (170+ regions recommended), paste `gootester-community@googlegroups.com` under `Testers -> Google Groups`, flush `Publishing overview`, and verify your public `play.google.com/apps/testing/<package>` link inside GOOtester. Only once live reachability is verified does your 14, 16, or 24-day service clock begin."
        ],
        bullets: [
          "Push `versionCode 2` and `versionCode 3` bug fixes during the window without resetting opt-ins.",
          "Sync `.aab` SHA-256 checksums automatically from GitHub Actions via `/api/v1/ci/release`.",
          "Export version-bound human feedback to draft truthful answers for Google's 3 Production Access questions."
        ]
      },
      {
        heading: "Honest Engineering Scope & Independent Google Play Decisions",
        paragraphs: [
          "Transparency protects your developer account. GOOtester **never** promises guaranteed Google Play approval and **never** sells public Play Store star ratings. Google Play evaluates every Production Access submission independently based on policy compliance, technical stability, and real testing rigor — while GOOtester delivers disciplined human cohort continuity, isolated ARM64 ADB vitals QA, and honest submission preparation."
        ]
      }
    ],
    faqs: [
      {
        question: "How quickly do testers start opting in after I pay $6, $12, or $20?",
        answer:
          "Recruitment activates right after our preflight check confirms your Play Console Closed Testing track is live (`Available to selected testers`), `gootester-community@googlegroups.com` is saved, and `Publishing overview` has zero held changes — ensuring no paid days are wasted during Google's initial track review."
      },
      {
        question: "Are the 12, 15, or 25 testers real people using real Android phones?",
        answer:
          "Yes. GOOtester coordinates real consented human participants who opt in via Google Play's official testing URL on independent Android devices. Automated physical-device ARM64 ADB diagnostics (Standard & Premium) are tracked strictly separately and never counted as human testers."
      },
      {
        question: "Does hiring closed testers violate Google Play Developer Program Policies?",
        answer:
          "No. Google Play requires personal developers to run a closed test with at least 12 opted-in testers for 14 consecutive days and explicitly permits recruiting external testers via Google Groups — provided you NEVER buy or incentivize public Play Store star ratings or share Play Console account credentials."
      },
      {
        question: "Can I hire testers for multiple Android apps without paying a monthly fee?",
        answer:
          "Yes! Every GOOtester checkout is strictly one-time per `applicationId` ($6, $12, or $20 USD) via Dodo Payments with zero recurring subscriptions or hidden auto-renewals."
      }
    ],
    relatedBlogSlugs: [
      "how-to-hire-12-google-play-testers-safely-buyer-checklist",
      "testers-community-alternatives-google-play-12-testers-2026",
      "solo-indie-developer-google-play-launch-budget-timeline-2026",
      "google-play-high-risk-behavior-associated-account-ban-prevention"
    ]
  },
  {
    slug: "no-code-android-closed-testing",
    canonicalPath: "/no-code-android-closed-testing",
    eyebrow: "Built for FlutterFlow · Bubble · Adalo · Thunkable · Kodular · Median.co · Bolt · Lovable",
    title: "No-Code Android Closed Testing Service: Ship Visual & AI-Built Apps to Google Play",
    subtitle:
      "Clear Google Play's mandatory 12-tester, 14-day personal account gate for FlutterFlow, Bubble, Adalo, Thunkable, Kodular, Median.co, Bolt.new, and Lovable `.aab` builds — with zero local Android Studio headaches.",
    metaTitle: "No-Code Android Closed Testing ($6-$20/App) — GOOtester",
    metaDescription:
      "14-day Google Play closed testing for FlutterFlow, Bubble, Adalo, Thunkable, Kodular, and Median.co apps. 12-25 real testers + ARM64 ADB QA ($6-$20).",
    directAnswer:
      "No-code and low-code Android apps built with FlutterFlow, Bubble, Adalo, Thunkable, Kodular, Median.co, Bolt.new, or Lovable face the exact same 12-tester, 14-day personal Play Console mandate as native Kotlin apps. GOOtester coordinates 12–25 real testers ($6–$20 one-time) plus separate ARM64 ADB QA to catch layout, WebView, and SHA-1 issues before Production.",
    heroBullets: [
      "Supports every no-code/low-code `.aab` export: FlutterFlow, Bubble, Adalo, Thunkable, Kodular, Median.co, Bolt.new & Lovable",
      "Guided 6-step Play Console preflight (`gootester-community@googlegroups.com`) with zero terminal or Gradle setup required",
      "Separate physical ARM64 ADB QA on Standard ($12) & Premium ($20) catches real-phone WebView crashes & safe-area clipping",
      "One-time $6 / $12 / $20 per app — never billed monthly while waiting on no-code exports or Play Console reviews"
    ],
    sections: [
      {
        heading: "Why No-Code Builders Hit Unexpected Google Play Rejections (And How to Prevent Them)",
        paragraphs: [
          "Visual builders and AI app platforms remove 90% of Android coding friction, yet Google Play Console applies identical compliance standards to every `.aab` regardless of how it was built. Across thousands of no-code submissions, four avoidable pitfalls account for the vast majority of Closed Testing stalls: Minimum Functionality / offline error pages on web wrappers, missing Play App Signing SHA-1 keys breaking Firebase Auth, unstripped component permissions (`READ_MEDIA_IMAGES` / `CAMERA`), and shipping live AdMob IDs into a 14-day closed test.",
          "Checking your specific no-code stack before Day 1 ensures your initial Closed Testing track approves smoothly so your 14-day human testing cohort starts right on schedule."
        ],
        table: {
          headers: [
            "No-Code / Low-Code Platform",
            "Most Common Play Console Blocker",
            "Pre-Flight Fix Before Day 1"
          ],
          rows: [
            [
              "FlutterFlow",
              "Google Sign-In `ApiException: 10` & API upload before manual v1",
              "Upload `versionCode 1` manually & copy Play App Signing SHA-1/SHA-256 to Firebase"
            ],
            [
              "Bubble / Adalo / Median.co",
              "Minimum Functionality & Airplane Mode blank error screen",
              "Bundle local offline fallback UI, strip desktop footers & use Play Billing for digital unlocks"
            ],
            [
              "Thunkable / Kodular / AI2",
              "Unused block permissions, old Billing extensions & lost keystores",
              "Export `.keystore` backup, trim unused sensor blocks & remove legacy `.aix` extensions"
            ],
            [
              "Bolt.new / Lovable / Replit",
              "Remote `.replit.dev` URLs, exposed `VITE_` secrets & Supabase RLS",
              "Bundle static `dist/` in Capacitor, proxy API keys server-side & enforce Postgres RLS"
            ]
          ]
        }
      },
      {
        heading: "Hands-Off 14-Day Human Testing Without Begging Friends or Swapping Apps",
        paragraphs: [
          "Non-technical founders and solo no-code makers rarely have 15 Android-owning colleagues willing to stay opted into a Play Console test track for two full weeks — and spending 12 hours inside reciprocal Reddit/credit-swap apps defeats the entire speed advantage of no-code building.",
          "With GOOtester, you authorize `gootester-community@googlegroups.com` once in Play Console. Our service clock starts strictly after setup verification, coordinating 12 consented humans ($6 Basic / 14d), 15 humans ($12 Standard / 16d + separate ARM64 ADB QA), or 25 humans ($20 Premium / 24d + separate ARM64 ADB QA) while you polish your app's UX based on real version-linked observations."
        ],
        bullets: [
          "Never install stranger APKs on your personal phone to earn swap credits.",
          "Ship `versionCode 2` from your visual builder mid-window to fix any tester-reported UI overlap.",
          "Use Answer Co-Pilot to turn real tester observations into crisp, honest Production Access answers."
        ]
      },
      {
        heading: "Clear, Truthful Boundaries for No-Code App Launches",
        paragraphs: [
          "No testing platform can override Google Play's independent review authority or force approval for a broken website bookmark. Google Play makes every Production Access decision independently based on app utility, policy compliance, and stability — while GOOtester supplies reliable human closed-testing continuity, objective physical ARM64 QA telemetry, and pre-submission readiness guidance tailored to no-code makers."
        ]
      }
    ],
    faqs: [
      {
        question: "Do I need Android Studio or command-line coding skills to use GOOtester with FlutterFlow or Bubble?",
        answer:
          "No! As long as your no-code platform exports an `.aab` that you upload to Google Play Console's Closed Testing track, connecting GOOtester takes only pasting `gootester-community@googlegroups.com` into Play Console's Google Groups field and copying your Play web opt-in link."
      },
      {
        question: "Does Google Play penalize apps built with FlutterFlow, Thunkable, Kodular, or Median.co?",
        answer:
          "No — Google Play evaluates user value, policy adherence, privacy declarations, and crash-free stability, not which builder compiled your `.aab`. Wrapped web apps simply need strong mobile utility, offline error handling, and clean native navigation."
      },
      {
        question: "Which GOOtester plan works best for a first-time no-code maker?",
        answer:
          "Standard ($12 USD one-time) is the most popular starting tier for no-code builders: 15 consented human testers across 16 days (+3 tester and +2 day buffer) plus a separate physical ARM64 ADB QA pass that verifies real-device layout and crash stability."
      },
      {
        question: "What if my no-code app requires login — how do testers and Google reviewers sign in?",
        answer:
          "Create a dedicated static email/password test account (for example `support@example.com`) seeded with sample content, enter it under `Play Console -> App content -> App access`, and include test instructions in your GOOtester campaign notes."
      }
    ],
    relatedBlogSlugs: [
      "flutterflow-google-play-closed-testing-12-testers-guide",
      "bubble-adalo-median-web-wrapper-google-play-12-testers-guide",
      "thunkable-kodular-mit-app-inventor-google-play-closed-testing",
      "publishing-vibe-coded-bolt-lovable-replit-apps-to-google-play"
    ]
  },
  {
    slug: "google-play-14-day-closed-testing-service",
    canonicalPath: "/google-play-14-day-closed-testing-service",
    eyebrow: "Honest Post-Setup Clock · Streak Shield Buffers · $6 / $12 / $20 One-Time",
    title: "Google Play 14-Day Closed Testing Service: Protect Every Consecutive UTC Day",
    subtitle:
      "Navigate Google Play's 14-consecutive-day opt-in continuity clock without Day-10 attrition resets, wasted review-queue days, or recurring monthly SaaS fees — backed by 15–25 human buffers and physical ARM64 ADB QA.",
    metaTitle: "Google Play 14-Day Closed Testing Service — GOOtester",
    metaDescription:
      "Managed 14-day Google Play closed testing service from $6-$20 one-time per app. Honest clock starts post-setup with 15-25 tester buffers and ADB QA.",
    directAnswer:
      "Google Play's 14-day closed testing clock requires at least 12 opted-in testers continuously across 14 consecutive UTC days, while total calendar launch time spans 21–32 days including reviews. GOOtester's one-time service ($6 Basic, $12 Standard 16d, $20 Premium 24d) starts your clock strictly after verified Play Console setup with Streak Shield buffers and separate ARM64 ADB QA.",
    heroBullets: [
      "Honest Service Clock: Day 1 starts ONLY after verified `gootester-community@googlegroups.com` track readiness — never at checkout",
      "Zero monthly billing traps when Google's initial review + 14-day test + Production review exceeds 30 calendar days",
      "Built-in schedule buffers: 16 days (+2d) on $12 Standard and 24 days (+10d) on $20 Premium protect against UTC lag",
      "Version-linked human feedback + separate physical ARM64 ADB QA + Answer Co-Pilot for Day-15 submission"
    ],
    sections: [
      {
        heading: "Exact Calendar Anatomy of a 14-Day Google Play Closed Testing Launch",
        paragraphs: [
          "Most first-time Android publishers underestimate how Play Console's 14-day counter behaves. The counter does **not** start when you upload `versionCode 1`, nor when you type emails into a CSV list. Day 1 begins only after your initial Closed Testing release clears Google review (`Available to selected testers`) AND at least **12 eligible humans** click `Become a tester` on your official testing link — and Play Console's dashboard itself often lags live opt-ins by 24–48 hours.",
          "Planning a realistic 3-week release rhythm with built-in buffer days prevents frantic mid-window restarts and builds authentic multi-version release proof for Google Play's Day-15 evaluation."
        ],
        table: {
          headers: [
            "Launch Phase",
            "Typical Calendar Duration",
            "Key Developer Action & GOOtester Milestone"
          ],
          rows: [
            [
              "Phase 1: Initial Track Review",
              "1–5 calendar days",
              "Upload `versionCode 1`, add `gootester-community@googlegroups.com`, flush `Publishing overview` (GOOtester clock stays PAUSED)"
            ],
            [
              "Phase 2: Day 1–5 Onboarding & Diagnostics",
              "5 days",
              "GOOtester clock starts post-verification; 12–25 humans opt in + separate ARM64 ADB QA catches early crashes/layout issues"
            ],
            [
              "Phase 3: Day 6–12 Iterative Updates",
              "7 days",
              "Ship `versionCode 2` (and optional `versionCode 3`) fixing tester feedback; sync SHA-256 via CI/CD without resetting opt-ins"
            ],
            [
              "Phase 4: Day 14–16+ Readiness & Application",
              "2–7 days (Google review)",
              "Confirm 14/14 days in Play Console, refine Answer Co-Pilot drafts, submit Production Access & keep Closed track live until approved"
            ]
          ]
        }
      },
      {
        heading: "Why One-Time $12/$20 Buffer Tiers Outperform Monthly Subscriptions & Exact 14-Day Clocks",
        paragraphs: [
          "Notice that Phase 1 + Phase 2 + Phase 3 + Phase 4 routinely spans **22 to 32 calendar days**. Testing tools charging $29–$49/month automatically bill developers a second month right as their app sits in Google Play's Production Access review queue. Meanwhile, bare 12-tester / 14-day cohorts have zero margin for Play Console's 24-to-48-hour UTC rollup delay.",
          "GOOtester eliminates both traps permanently: **Standard ($12 USD one-time)** covers **15 consented humans across 16 consecutive days** (+3 testers, +2 buffer days) plus separate physical ARM64 ADB QA, and **Premium ($20 USD one-time)** covers **25 consented humans across 24 days** (+13 testers, +10 buffer days) so your Closed Testing cohort remains safely active even while Google evaluates your Production Access application."
        ],
        bullets: [
          "Never pause or delete your Closed Testing track until Google formally approves Production Access.",
          "Shipping `versionCode 2` and `versionCode 3` strengthens engagement evidence without resetting the 14-day timer.",
          "Check exact dates for your app using our free `/tools/closed-testing-timeline-calculator`."
        ]
      },
      {
        heading: "Independent Google Play Review & Zero-Conflation Evidence",
        paragraphs: [
          "Finishing 14 consecutive opted-in days unlocks Play Console's `Apply for production` button, after which Google Play independently decides whether to grant Production Access. GOOtester never fabricates approval guarantees and never mixes automated ARM64 ADB QA metrics into human tester headcounts — giving you clean, verifiable engineering evidence you can stand behind."
        ]
      }
    ],
    faqs: [
      {
        question: "Why is my Play Console 14-day counter still showing '0 days' on Day 2 of testing?",
        answer:
          "Play Console requires at least 12 testers to cross the opted-in threshold before Day 1 registers, AND Google's backend dashboard rollups frequently trail live opt-ins by 24–48 hours. That is why GOOtester Standard (16d) and Premium (24d) build extra buffer days into one-time pricing."
      },
      {
        question: "Does pushing an updated `.aab` (`versionCode 2`) restart my 14-day closed testing clock?",
        answer:
          "No! Rolling out higher `versionCode` updates onto your existing Closed Testing track preserves every opted-in tester and keeps your 14-consecutive-day streak intact — while directly demonstrating responsive bug-fixing to Google Play reviewers."
      },
      {
        question: "What happens if my initial Closed Testing review takes 6 days after I pay GOOtester?",
        answer:
          "Zero paid days are lost. GOOtester's service clock remains paused until your track finishes Google's initial review and `gootester-community@googlegroups.com` setup is verified reachable."
      },
      {
        question: "Should I pause my Closed Testing track on Day 15 right after clicking 'Apply for production'?",
        answer:
          "No — leave your Closed Testing track and `gootester-community@googlegroups.com` group active while Google reviews your Production Access application so your opted-in state never drops mid-review."
      }
    ],
    relatedBlogSlugs: [
      "why-14-day-closed-testing-clocks-reset-day-10-prevention-guide",
      "multiple-closed-testing-tracks-do-testers-combine-play-console",
      "google-play-production-access-questionnaire-winning-examples-2026",
      "how-google-play-counts-14-consecutive-days-opt-in-clock"
    ]
  },
  {
    slug: "android-16-api-36-compliance-testing",
    canonicalPath: "/android-16-api-36-compliance-testing",
    eyebrow: "Android 16 (API 36) Ready · Edge-to-Edge · 16 KB ELF · Play Billing v7/v8",
    title: "Android 16 (API 36) Compliance & Physical ARM64 Closed Testing QA",
    subtitle:
      "Validate Android 16 (API 36) mandatory edge-to-edge insets, 16 KB (`0x4000`) ELF native library alignment, Play Billing Library v7/v8, and Play Age Signals across 12–25 real human testers plus isolated physical-device ARM64 ADB QA.",
    metaTitle: "Android 16 (API 36) Compliance & Closed QA — GOOtester",
    metaDescription:
      "Verify Android 16 (API 36) edge-to-edge insets, 16 KB page alignment, and Play Billing v7/v8 across 12-25 human testers plus physical ARM64 ADB QA.",
    directAnswer:
      "Targeting Android 16 (`targetSdk 36`) enforces strict edge-to-edge layout rendering with no opt-out flag, 16 KB (`0x4000`) ELF page alignment for native `.so` binaries, Play Billing Library v7/v8, and modern Play Age Signals. GOOtester pairs 12–25 real human closed testers ($6–$20 one-time) with separate physical ARM64 ADB QA to catch regressions before Production.",
    heroBullets: [
      "Validate Android 16 (`API 36`) mandatory edge-to-edge insets & 3-button / gesture navigation across real consumer handsets",
      "Catch 16 KB (`0x4000`) native `.so` alignment faults, ANRs & slow-frame jank via isolated physical ARM64 ADB QA ($12/$20)",
      "Verify Play Billing v7/v8, Standard Play Integrity (`PLAY_RECOGNIZED`), and Play Age Signals on real Play-signed splits",
      "One-time $6 / $12 / $20 per app with honest post-setup clock & strict human vs. automated QA provenance separation"
    ],
    sections: [
      {
        heading: "2026–2027 Android 16 (API 36) Release Engineering Mandate Matrix",
        paragraphs: [
          "Shipping a new Android app or major update across 2026 and 2027 introduces four overlapping technical gates that desktop emulators alone routinely miss. Android 16 (`API 36`) eliminates the temporary `windowOptOutEdgeToEdgeEnforcement` flag, activates stricter adaptive large-screen resizability defaults, continues mandatory 16 KB (`0x4000`) ELF page-size verification across native libraries, and pairs with Google Play's Play Billing v7/v8 and Certified Android Developer Verification rollouts.",
          "Auditing all five technical surfaces *before* and *during* your 14-day Closed Testing track eliminates surprise Pre-Launch Report crashes and Broken Functionality rejections."
        ],
        table: {
          headers: [
            "2026–2027 Technical Requirement",
            "What Breaks If Ignored",
            "How Closed Testing + ARM64 ADB QA Verifies It"
          ],
          rows: [
            [
              "Android 16 (`API 36`) Edge-to-Edge (No Opt-Out)",
              "Status bars, camera notches & bottom nav bars occlude clickable buttons",
              "Real OEM handsets (gesture + 3-button nav) + visual/UX feedback on `versionCode 1`"
            ],
            [
              "16 KB (`0x4000`) Native `.so` Page Alignment",
              "Play Console ingestion warning / install crash on 16 KB Android 15/16 devices",
              "Pre-upload `/tools/android-15-16kb-bundle-auditor` + physical ARM64 runtime verification"
            ],
            [
              "Play Billing Library v7/v8 & Standard Integrity",
              "Deprecated Billing release blocker or failed `PLAY_RECOGNIZED` runtime check",
              "Live Play App Signing split delivery on Closed Testing track + License Testing"
            ],
            [
              "Android Vitals Crash (<1.09%) & ANR (<0.47%)",
              "Pre-Launch crash rejection or visibility suppression post-launch",
              "Separate physical ARM64 ADB QA measuring `RAM PSS`, `gfxinfo` slow frames & `logcat` crashes/ANRs"
            ],
            [
              "2026/2027 Certified Android Developer Verification",
              "Unverified sideloaded APKs blocked in Brazil, Indonesia, Singapore, Thailand & globally",
              "Verified Play Console identity + official Google Play App Signing Closed Testing delivery"
            ]
          ]
        }
      },
      {
        heading: "Pairing 15–25 Real Human Closed Testers with Isolated Physical ARM64 ADB Telemetry",
        paragraphs: [
          "Human closed testers and automated physical-device ADB QA catch completely different classes of Android 16 bugs. Real human testers immediately report when a Samsung punch-hole clips a back arrow, when dark mode makes status bar icons invisible, or when predictive-back gestures discard unsaved form edits. Meanwhile, physical-device ARM64 ADB QA (`dumpsys meminfo`, `dumpsys gfxinfo`, cold-start `logcat` sweeps) detects native heap bloat, 16.6ms frame-budget violations, and silent background exceptions deterministically.",
          "GOOtester keeps both streams cleanly separated: on Standard ($12: 15 humans / 16d) and Premium ($20: 25 humans / 24d), automated ARM64 ADB QA diagnostics never inflate your human tester count, and every `.aab` fix pushed via GitHub Actions (`/api/v1/ci/release`) records a deterministic `SHA-256` release lineage across your testing window."
        ],
        bullets: [
          "Check your local `.aab` 16 KB ELF readiness free at `/tools/android-15-16kb-bundle-auditor`.",
          "Verify 2026/2027 Developer Verification milestones at `/tools/android-developer-verification-2027-checker`.",
          "Run `versionCode 1 -> 2 -> 3` upgrades on Closed Testing without losing a single opted-in tester."
        ]
      },
      {
        heading: "Truthful Release Verification — Google Play Decides Production Access",
        paragraphs: [
          "Shipping a technically compliant Android 16 `.aab` backed by genuine 14-day human closed testing and clean physical ARM64 telemetry puts your app in its strongest engineering posture — while respecting Google Play's sole independent authority over Production Access approvals."
        ]
      }
    ],
    faqs: [
      {
        question: "When should indie Android developers start testing against `compileSdk 36` and `targetSdk 36`?",
        answer:
          "Right now! Compiling against `compileSdk 36` early lets you remove `windowOptOutEdgeToEdgeEnforcement`, test predictive back animations, and validate adaptive resizability during Closed Testing well ahead of Google Play's annual mandatory target API cutoff."
      },
      {
        question: "Does GOOtester's physical-device ARM64 ADB QA run on emulators or real ARM64 hardware?",
        answer:
          "Real physical ARM64 Android hardware — measuring genuine `RAM PSS` (`dumpsys meminfo`), UI frame jank (`dumpsys gfxinfo`), and `logcat` crash/ANR counts in a dedicated Automated QA report strictly separated from your 12, 15, or 25 consented human closed testers."
      },
      {
        question: "How do I test Android 16 `AppFunctions` or predictive back during a 14-day closed test?",
        answer:
          "Enable `android:enableOnBackInvokedCallback=\"true\"` in your manifest, implement `OnBackPressedDispatcher` cleanly across screens, and note specific back-navigation checks inside your GOOtester campaign instructions so human testers validate gestures on real handsets."
      },
      {
        question: "Can I use GOOtester's GitHub Actions integration to verify every Android 16 patch build?",
        answer:
          "Yes! Add `nghi25211dd1488/gootester-ci-release-action@v1` to your workflow so each new `.aab` uploaded to Play Console logs its `versionCode`, `versionName`, and `SHA-256` digest automatically via `/api/v1/ci/release` with zero Play Console credentials shared."
      }
    ],
    relatedBlogSlugs: [
      "android-16-api-36-edge-to-edge-windowinsets-migration-guide",
      "android-16kb-page-size-february-2027-hard-block-ndk-migration",
      "google-play-billing-library-8-migration-guide-2026-deadline",
      "target-api-36-android-16-google-play-closed-testing"
    ]
  }
]);

/* ============================================================================
 * 6. FAST SLUG LOOKUP HELPERS
 * ========================================================================== */

const WAVE8_COMPARE_BY_SLUG = Object.freeze(
  Object.fromEntries(WAVE8_COMPARE_GUIDES.map((item) => [item.slug, item]))
);

const WAVE8_FRAMEWORKS_BY_SLUG = Object.freeze(
  Object.fromEntries(WAVE8_FRAMEWORKS.map((item) => [item.slug, item]))
);

const WAVE8_ERRORS_BY_SLUG = Object.freeze(
  Object.fromEntries(WAVE8_PLAY_ERRORS.map((item) => [item.slug, item]))
);

const WAVE8_DECLARATIONS_BY_SLUG = Object.freeze(
  Object.fromEntries(WAVE8_DECLARATIONS.map((item) => [item.slug, item]))
);

const WAVE8_BOFU_BY_SLUG = Object.freeze(
  Object.fromEntries(WAVE8_BOFU_SOLUTIONS.map((item) => [item.slug, item]))
);

export function getWave8CompareGuideBySlug(slug) {
  const clean = normalizeLookupKey(slug).replace(/^compare\//, "");
  if (!clean || !Object.prototype.hasOwnProperty.call(WAVE8_COMPARE_BY_SLUG, clean)) {
    return null;
  }
  return WAVE8_COMPARE_BY_SLUG[clean] || null;
}

export function getWave8FrameworkBySlug(slug) {
  const clean = normalizeLookupKey(slug).replace(/^frameworks\//, "");
  if (!clean || !Object.prototype.hasOwnProperty.call(WAVE8_FRAMEWORKS_BY_SLUG, clean)) {
    return null;
  }
  return WAVE8_FRAMEWORKS_BY_SLUG[clean] || null;
}

export function getWave8PlayErrorBySlug(slug) {
  const clean = normalizeLookupKey(slug).replace(/^errors\//, "");
  if (!clean || !Object.prototype.hasOwnProperty.call(WAVE8_ERRORS_BY_SLUG, clean)) {
    return null;
  }
  return WAVE8_ERRORS_BY_SLUG[clean] || null;
}

export function getWave8DeclarationBySlug(slug) {
  const clean = normalizeLookupKey(slug).replace(/^declarations\//, "");
  if (!clean || !Object.prototype.hasOwnProperty.call(WAVE8_DECLARATIONS_BY_SLUG, clean)) {
    return null;
  }
  return WAVE8_DECLARATIONS_BY_SLUG[clean] || null;
}

export function getWave8BofuSolutionBySlug(slug) {
  const clean = normalizeLookupKey(slug);
  if (!clean || !Object.prototype.hasOwnProperty.call(WAVE8_BOFU_BY_SLUG, clean)) {
    return null;
  }
  return WAVE8_BOFU_BY_SLUG[clean] || null;
}
