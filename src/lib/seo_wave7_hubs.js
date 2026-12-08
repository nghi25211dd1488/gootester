/**
 * GOOtester V12 — Wave 7 SEO, GEO, App Content Declarations Encyclopedia,
 * Interactive Developer Tools, AI-Native Framework Playbooks, Exact-Match Play Console
 * Error Diagnostics & High-Intent Comparison Matrix Dataset
 * ------------------------------------------------------------------------------------
 * Single source of truth for https://gootester.com Wave 7 expansion routes:
 * - /declarations & /declarations/:slug (APP_CONTENT_DECLARATIONS — 10 Play Console App Content guides)
 * - /tools/:slug (WAVE7_FREE_TOOLS — 4 interactive readiness, 2027 verification, declaration & ABI tools)
 * - /frameworks/:slug (WAVE7_FRAMEWORKS — 6 AI-native & modern cross-platform Android build playbooks)
 * - /errors/:slug (WAVE7_PLAY_ERRORS — 6 exact-match Play Console & Certified Android OS error guides)
 * - /compare/:slug (WAVE7_COMPARE_GUIDES — 4 high-intent Reddit, Fiverr/Upwork, track & stack comparisons)
 *
 * Truthfulness, GEO Citation & Security Invariants (V12):
 * - Zero fake customer testimonials, zero fabricated reviews, zero fabricated customer claim stats,
 *   and zero Production Access guarantees. Google Play alone decides Production Access.
 * - Service clock starts ONLY after server-verified Dodo Payments checkout AND verified Play Console
 *   Google Group (gootester-community@googlegroups.com) configuration — never at checkout.
 * - Automated physical-device ARM64 ADB QA diagnostics (RAM PSS, UI frame jank, crash/ANR counts)
 *   are strictly separated from human testers and never count toward the 12-to-25 human target.
 * - One-time USD pricing per app: Basic ($6, 12 testers / 14d), Standard ($12, 15 testers / 16d +
 *   separate ARM64 ADB QA), Premium ($20, 25 testers / 24d + separate ARM64 ADB QA).
 * - Every item exposes an Answer-First `directAnswer` (45–58 words) for GEO citation extraction.
 */

import { WAVE8_DECLARATIONS } from "./seo_wave8_hubs.js";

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
 * 1. PLAY CONSOLE APP CONTENT DECLARATIONS HUB (10 ITEMS)
 * ========================================================================== */

export const APP_CONTENT_DECLARATIONS = deepFreeze([
  {
    slug: "health-apps-declaration",
    canonicalPath: "/declarations/health-apps-declaration",
    consoleLocation: "Monitor & improve -> Policy -> App content -> Health apps",
    mandatoryFor: "All Apps (Must declare even if none)",
    accountRequirement: "D-U-N-S Organization Required for Regulated Tiers",
    title: "Google Play Health Apps Declaration Guide: Wellness vs. Regulated Medical Categories",
    subtitle:
      "Complete Play Console's mandatory Health Apps questionnaire without accidentally locking a personal indie wellness tracker behind clinical D-U-N-S organization requirements or Health Connect policy blocks.",
    metaTitle: "Google Play Health Apps Declaration & Policy Guide — GOOtester",
    metaDescription:
      "Complete Google Play Console's Health apps declaration accurately. Separate personal wellness trackers from D-U-N-S regulated medical & Health Connect rules.",
    directAnswer:
      "Every Android app on Google Play must complete the Health apps declaration under App Content, even when offering zero health features. Basic fitness, sleep, and nutrition trackers run on personal accounts if scoped to general wellness, whereas clinical decision support, medical device connectivity, and human research require verified D-U-N-S organization accounts.",
    whoMustDeclare: [
      "Every new and updated Android app in Play Console (non-health apps must explicitly select 'My app does not have any health features')",
      "General wellness, workout logging, step counter, hydration, mindfulness, and sleep tracking apps on personal or organization accounts",
      "Apps reading or writing Android Health Connect (`android.permission.health.*`) biometric, exercise, or sleep records",
      "Regulated healthcare administration, clinical decision support, medical device companion, and IRB human-subject research apps"
    ],
    stepByStepAnswers: [
      {
        title: "Audit every screen and Play Store string for clinical vs. wellness claims",
        detail:
          "Open `Monitor & improve -> Policy -> App content -> Health apps`. Before checking any box, verify whether your app strictly logs lifestyle wellness habits or claims to diagnose, treat, mitigate, or prevent medical conditions."
      },
      {
        title: "Select exact functional checkboxes matching your binary capabilities",
        detail:
          "Non-health apps select only 'My app does not have any health features'. Wellness apps select only applicable categories such as 'Activity and fitness' or 'Nutrition and weight management' while leaving clinical and medical-device boxes unchecked."
      },
      {
        title: "Align Android Health Connect permission scopes with declared categories",
        detail:
          "If your merged `AndroidManifest.xml` declares `android.permission.health.READ_HEART_RATE` or `READ_STEPS`, complete the integrated Health Connect data-type justification table and remove any unused granular scopes prior to `.aab` upload."
      },
      {
        title: "Publish a prominent non-medical disclaimer and submit in Publishing Overview",
        detail:
          "Add an in-app and Privacy Policy (`https://example.com/privacy`) medical disclaimer clarifying that wellness metrics are informational only, save the declaration, and send queued changes for review in `Publishing overview`."
      }
    ],
    commonRejectionTraps: [
      {
        title: "Checking clinical or disease-management boxes on a Personal developer account",
        detail:
          "Selecting 'Medical reference and education' with clinical dosing, 'Disease management', or 'Medical device apps' on an individual Play Console account triggers an immediate organization-account policy block requiring a verified D-U-N-S entity."
      },
      {
        title: "Marketing diagnostic accuracy in screenshots for an uncertified wellness app",
        detail:
          "Claiming smartphone camera photoplethysmography (PPG) or microphone audio measures blood pressure, blood glucose, or sleep apnea without FDA/CE regulatory clearance violates Google Play's deceptive health functionality rules."
      },
      {
        title: "Bundling unused Health Connect permissions from cross-platform fitness plugins",
        detail:
          "Flutter `health` and React Native Health Connect wrappers often inject broad `READ_*` and `WRITE_*` permissions by default; requesting permissions unused by visible app UI fails Google's minimum-scope audit during Closed Testing review."
      }
    ],
    sections: [
      {
        heading: "Personal Wellness Apps vs. Organization-Only Regulated Healthcare Tiers",
        paragraphs: [
          "Google Play divides the Health Apps declaration into two distinct enforcement regimes. Solo developers on personal Play Console accounts ($25 one-time registration + 12 human testers for 14 consecutive days) are fully permitted to ship general fitness loggers, gym timers, calorie counters, meditation guides, and period calendars — provided neither the Store Listing copy nor the App Content checkboxes cross into clinical diagnosis, prescription management, or medical hardware control.",
          "Whenever an app connects to regulated medical hardware, delivers clinical decision support to practitioners, processes public-health surveillance, or conducts human-subject research, Google Play enforces institutional accountability. Those regulated categories require a verified D-U-N-S Organization developer account alongside regulatory clearance citations or Ethics/IRB approval letters before Closed Testing or Production releases can go live."
        ],
        bullets: [
          "Personal Account Safe Zone: Workout trackers, hydration reminders, fasting timers, meditation audio, and manual macro logs.",
          "D-U-N-S Organization Mandatory Zone: Telemedicine portals, EHR viewers, clinical calculators, Bluetooth glucometers/ECGs, and clinical trials.",
          "Transfer Path: If your indie prototype evolves into a clinical product, form a legal entity, verify D-U-N-S, and transfer the app before checking regulated boxes."
        ]
      },
      {
        heading: "Synchronizing Health Connect Scopes, Privacy Policies, and 14-Day Closed Testing",
        paragraphs: [
          "Starting on Android 14 (`API 34`) and expanding across Android 15/16 (`API 35/36`), Health Connect became part of the Android OS framework, replacing legacy Google Fit REST scopes with strict OS-level permissions under `android.permission.health.*`. Google Play's automated App Content reviewer cross-checks every Health Connect permission inside your `.aab` against both your Health Apps declaration and your public HTTPS Privacy Policy.",
          "Complete and submit your Health Apps declaration before inviting human testers via `gootester-community@googlegroups.com` so an unresolved Health Connect scope hold never stalls your initial Closed Testing track approval. Remember that GOOtester's 14-to-24-day service clock starts only after your Closed Testing track is live and Google Group access is verified, giving you time to trim unnecessary health permissions cleanly."
        ],
        bullets: [
          "Inspect merged health permissions locally with `bundletool dump manifest --bundle=app-release.aab | grep android.permission.health`.",
          "Document limited-use compliance in your hosted Privacy Policy (`https://example.com/privacy`), confirming health records are never sold to ad networks.",
          "Provide seeded mock workout data on your `App access` demo account (`support@example.com`) so Play reviewers can inspect charts without walking 10,000 steps."
        ]
      }
    ],
    faqs: [
      {
        question: "Do I have to fill out the Health Apps declaration if my app is a puzzle game or todo list?",
        answer:
          "Yes. Google Play Console adds the Health apps task to `App content` for every app workspace; non-health apps simply select 'My app does not have any health features', click Save, and submit the update."
      },
      {
        question: "Can an AI calorie or workout coach run on a personal Google Play Console account?",
        answer:
          "Yes, provided the app frames all AI suggestions strictly as general fitness and nutritional wellness guidance, avoids diagnosing eating disorders or medical conditions, includes a clear informational disclaimer, and complies with the AI-Generated Content policy."
      },
      {
        question: "Why was my Health Connect request rejected during Closed Testing review?",
        answer:
          "Google Play rejects Health Connect declarations when an app requests `WRITE_*` or background `READ_HEALTH_DATA_IN_BACKGROUND` scopes that are not visibly used in a primary user-facing feature or lacks an explicit Health Connect privacy disclosure on its HTTPS Privacy Policy URL."
      }
    ],
    relatedBlogSlugs: [
      "restricted-categories-health-finance-vpn-closed-testing",
      "google-play-personal-vs-organization-developer-account-duns",
      "google-play-data-safety-permissions-policy-rejections-guide"
    ]
  },
  {
    slug: "financial-features-declaration",
    canonicalPath: "/declarations/financial-features-declaration",
    consoleLocation: "Monitor & improve -> Policy -> App content -> Financial features",
    mandatoryFor: "All Apps (Must declare even if none)",
    accountRequirement: "D-U-N-S Organization Required for Regulated Tiers",
    title: "Google Play Financial Features Declaration: Expense Trackers vs. Regulated Fintech Rules",
    subtitle:
      "Navigate Play Console's mandatory Financial Features form — distinguishing offline/manual budgeting utilities and SaaS subscriptions from regulated banking, lending, crypto, and money-transfer tiers.",
    metaTitle: "Google Play Financial Features Declaration Guide — GOOtester",
    metaDescription:
      "How to complete Google Play Console's Financial features declaration. Avoid false fintech rejections on budgeting apps and check D-U-N-S licensing rules.",
    directAnswer:
      "Google Play mandates the Financial features declaration for every app in Play Console, including apps with standard in-app purchases that simply declare zero financial services. Manual expense trackers qualify on personal accounts, while banking, personal loans, cryptocurrency exchanges, and money transfers require D-U-N-S organization accounts and government financial licenses.",
    whoMustDeclare: [
      "Every Android app on Google Play (apps using only Google Play Billing for digital goods still select 'My app doesn't provide any financial features')",
      "Manual personal budgeting, receipt scanning, compound-interest calculators, and subscription-reminder tools with zero money custody",
      "Read-only market tickers, financial news readers, and educational stock paper-trading simulators that execute zero real-money trades",
      "Regulated digital wallets, remittance apps, BNPL/personal lenders, brokerage platforms, and custodial cryptocurrency exchanges"
    ],
    stepByStepAnswers: [
      {
        title: "Separate digital monetization (Play Billing) from regulated financial services",
        detail:
          "Open `Monitor & improve -> Policy -> App content -> Financial features`. Selling a Pro unlock or SaaS subscription via Google Play Billing does NOT make your app a financial-features app — check 'My app doesn't provide any financial features' unless the app's product domain is finance."
      },
      {
        title: "Select 'Dedicated budgeting and expense management' only when zero funds move",
        detail:
          "If your indie app lets users manually type expenses, categorize CSV bank exports locally, or track net worth without initiating transfers, loans, or securities orders, select only the non-transactional expense/budgeting tier."
      },
      {
        title: "Verify D-U-N-S organization status and regional licenses for transactional fintech",
        detail:
          "Apps offering e-wallets, P2P payments, credit/loans, stock trading, or crypto exchange services must operate under a verified D-U-N-S Organization account and upload jurisdiction-specific central bank, FinCEN, FCA, or MAS license numbers."
      },
      {
        title: "Audit store listing copy for prohibited short-term loan or guaranteed-return phrasing",
        detail:
          "Ensure Personal Loan apps never offer full repayment periods under 60 days, publish maximum APR plus representative fee examples in Store Listing text, and submit all changes through `Publishing overview`."
      }
    ],
    commonRejectionTraps: [
      {
        title: "Mistakenly checking 'Digital wallets' or 'Banking' for an in-app coin/points balance",
        detail:
          "Virtual game currencies or loyalty points redeemable solely inside your own app via Play Billing are not regulated e-wallets; checking 'Digital wallets' triggers an immediate licensing and D-U-N-S audit that blocks personal accounts."
      },
      {
        title: "Using 'Instant Cash', 'Loan Calculator', or 'Crypto Trading' keywords in a simple tracker",
        detail:
          "Even if you check non-regulated expense tracking, Play Store titles or screenshots implying instant credit approval, live yield generation, or custodial crypto swaps trigger Deceptive Financial Products enforcement."
      },
      {
        title: "Connecting live Plaid / Open Banking write-initiation scopes on an unverified personal account",
        detail:
          "Initiating ACH/SEPA transfers or holding user balances requires corporate KYC and regulatory disclosures that cannot be satisfied under an individual developer profile."
      }
    ],
    sections: [
      {
        heading: "Why Standard In-App Purchases and Expense Loggers Get Flagged by Mistake",
        paragraphs: [
          "New Android developers frequently misread Play Console's `Financial features` prompt and assume that integrating RevenueCat, Stripe for physical goods, or Google Play Billing Library v7/v8 counts as providing a 'financial feature'. In Google Play policy, Financial Features refers exclusively to consumer financial products and services (banking, lending, investments, insurance, crypto, money transmission, and dedicated personal finance management) — never standard app monetization.",
          "Equally important for solo builders shipping manual expense trackers or mortgage calculators on personal accounts is choosing exact non-regulated checkboxes and keeping Store Listing screenshots crystal clear. Explicitly state in your full description that the app is a manual personal bookkeeping calculator that never connects to bank accounts to move funds, issue credit, or broker investments."
        ],
        bullets: [
          "Standard SaaS / Utility / Game with Play Billing: Select 'My app doesn't provide any financial features'.",
          "Manual Expense / Receipt / Budget Tracker: Declare non-transactional budgeting only and exclude loan/wallet terminology.",
          "Personal Loans Policy: Strictly prohibits payday loans requiring full repayment in 60 days or less (and APR >= 36% in the US)."
        ]
      },
      {
        heading: "Preparing Financial Utility Apps for 14-Day Closed Testing & Reviewer Access",
        paragraphs: [
          "Financial tracking apps carry sensitive user expectations around privacy and calculation accuracy. Before launching your 12-to-25 human tester campaign on GOOtester ($6 Basic, $12 Standard, or $20 Premium), verify that your `Data safety` section accurately reflects whether financial entries stay strictly in local encrypted SQLite/Room storage or sync to a cloud database (`Financial info -> Other financial info`).",
          "If your budgeting app sits behind authentication, seed a dedicated reviewer login (`support@example.com`) in `App content -> App access` populated with sample monthly budgets and mock transactions so Google Play reviewers never hit a blank dashboard or bank-login dead end during Closed Testing or Production Access review."
        ],
        bullets: [
          "Never ask Google Play reviewers or closed testers to link real personal bank accounts or credit cards.",
          "Enable Sandbox/Demo mode on any read-only aggregation widget and document exact demo credentials in `App access`.",
          "Pair human UX feedback on multi-currency formatting with separate ARM64 ADB QA (Standard/Premium) to catch locale crash bugs."
        ]
      }
    ],
    faqs: [
      {
        question: "Does a currency converter or tip calculator count as a regulated financial app?",
        answer:
          "No. Pure mathematical calculators (tip splitters, compound interest estimators, offline FX reference converters) do not custody funds, extend credit, or execute financial transactions, and can be published on personal Play Console accounts after completing standard declarations."
      },
      {
        question: "Can I publish a non-custodial cryptocurrency portfolio tracker on a personal account?",
        answer:
          "Read-only market price trackers carry far fewer restrictions than exchanges or wallets, whereas software cryptocurrency wallets, swaps, and exchanges fall under Google Play's Blockchain-Based Content and Financial Features policies requiring D-U-N-S organization accounts and regional registration."
      },
      {
        question: "Do I need to resubmit the Financial Features declaration when I add RevenueCat later?",
        answer:
          "Adding Google Play Billing via RevenueCat to sell digital subscriptions requires updating `Data safety` (`Financial info -> Purchase history`) and declaring in-app purchases in Console settings, while `Financial features` remains 'none' if your app is not a finance product."
      }
    ],
    relatedBlogSlugs: [
      "restricted-categories-health-finance-vpn-closed-testing",
      "play-billing-v7-v8-license-testing-closed-track-guide",
      "google-play-personal-vs-organization-developer-account-duns"
    ]
  },
  {
    slug: "child-safety-standards-csae",
    canonicalPath: "/declarations/child-safety-standards-csae",
    consoleLocation: "Monitor & improve -> Policy -> App content -> Child safety standards",
    mandatoryFor: "Conditional (Social / Dating / Chat / Community UGC Apps)",
    accountRequirement: "Personal or Organization",
    title: "Google Play Child Safety Standards (CSAE) Declaration Guide for Social & Chat Apps",
    subtitle:
      "Meet Google Play's strict Child Sexual Abuse and Exploitation (CSAE) policy for social, dating, messaging, and community apps — hosting public safety standards, in-app reporting, and point-of-contact verification.",
    metaTitle: "Google Play Child Safety Standards (CSAE) Declaration — GOOtester",
    metaDescription:
      "Complete Google Play Console's Child safety standards (CSAE) declaration for social, dating, and chat apps with compliant URLs and in-app reporting flows.",
    directAnswer:
      "Google Play's Child Safety Standards policy requires every social, dating, messaging, or user-generated communication app to publish an externally accessible HTTPS CSAE safety policy URL, implement an in-app user reporting mechanism, comply with mandatory CSAM legal reporting obligations, and register a verified Child Safety Point of Contact inside Play Console.",
    whoMustDeclare: [
      "Social networking feeds, community forums, microblogging apps, and interest-based group platforms",
      "Dating, matchmaking, friend-discovery, and adult social apps (`18+` age gating does NOT exempt social/dating apps from CSAE standards)",
      "Direct messaging (`1:1` or group chat), voice/video room apps, and multiplayer companion chat hubs",
      "Any utility or hobby app whose primary or major secondary surface enables open user-to-user messaging or media sharing"
    ],
    stepByStepAnswers: [
      {
        title: "Host a public HTTPS Child Safety Standards page naming your app and developer entity",
        detail:
          "Publish a static, login-free web page (for example `https://example.com/child-safety`) explicitly prohibiting Child Sexual Abuse and Exploitation (CSAE) and Child Sexual Abuse Material (CSAM), naming your exact Play Store app title and legal developer name."
      },
      {
        title: "Implement discoverable in-app reporting and blocking controls on user content and profiles",
        detail:
          "Build a native `Report Child Safety / Abuse` action directly inside chat threads, user profiles, and UGC posts so users can flag suspected CSAE or predatory behavior without leaving the Android app."
      },
      {
        title: "Document CSAM takedown workflows and statutory authority reporting commitments",
        detail:
          "Ensure your moderation pipeline immediately removes flagged CSAM, terminates offending accounts, and reports confirmed incidents to NCMEC (CyberTipline) or your jurisdiction's designated national child protection authority."
      },
      {
        title: "Submit your public CSAE URL and monitored safety contact email in Play Console",
        detail:
          "Open `App content -> Child safety standards`, paste your live `https://example.com/child-safety` URL, enter a monitored contact address such as `safety@example.com`, check all compliance attestations, and publish via `Publishing overview`."
      }
    ],
    commonRejectionTraps: [
      {
        title: "Linking a generic Privacy Policy URL that never mentions CSAE or child safety",
        detail:
          "Pasting a boilerplate `/privacy` link that contains zero explicit standards against child sexual abuse and exploitation fails Google Play's dedicated CSAE URL content check."
      },
      {
        title: "Assuming an '18+ Only' Target Audience exempts dating or chat apps from CSAE",
        detail:
          "Google Play enforces the Child Safety Standards declaration specifically on adult-targeted (`18+`) dating and social networking apps; restricting target audience to adults makes CSAE standards MORE mandatory, not optional."
      },
      {
        title: "Shipping social feeds or DMs without an in-app user feedback/reporting button",
        detail:
          "Telling users solely to 'send an email via your mail client' without providing an integrated in-app report trigger on posts, messages, and profiles violates both Google's CSAE and User-Generated Content (UGC) moderation rules."
      }
    ],
    sections: [
      {
        heading: "What Google Play's Automated & Human Reviewers Check on Your CSAE URL",
        paragraphs: [
          "When Play Console flags an app under the Social or Dating taxonomy (either from your Play Store category selection or from detected chat/community features during review), the `Child safety standards` task unlocks inside `App content` as a hard release blocker. Reviewers load your submitted HTTPS URL directly and verify that it renders HTTP `200 OK` without login walls, explicitly names your exact app or developer entity, states zero-tolerance prohibitions against CSAE/CSAM, and lists a direct safety contact method (`safety@example.com`).",
          "Simultaneously, Google's reviewer launches your binary using the credentials supplied in `App content -> App access` (`support@example.com`) to verify that in-app reporting and user-blocking controls actually function on real posts and chat messages. Under Google Play's UGC policy, social apps must also require users to accept Terms of Use/EULA prohibiting objectionable content prior to posting."
        ],
        bullets: [
          "Host a dedicated `https://example.com/child-safety` HTML document rather than burying one sentence inside a 5,000-word EULA.",
          "Include 2-tap `Report` + `Block User` actions on every UGC card, comment, profile sheet, and direct-message header.",
          "Monitor your declared Child Safety Point of Contact (`safety@example.com`) continuously so Google's trust-and-safety notices never bounce."
        ]
      },
      {
        heading: "Validating Moderation & Reporting Flows During 14-Day Closed Testing",
        paragraphs: [
          "Social and community MVPs built rapidly with Supabase, Firebase Firestore, or Stream Chat frequently fail their first Google Play review because moderation buttons are non-functional UI stubs (`TODO: wire report endpoint`). Before starting your 14-day closed testing campaign with GOOtester, wire report submissions into a real moderation table with server-side row security and immediate local content hiding for the reporting user.",
          "During your 14-to-24-day GOOtester human testing window ($6 Basic, $12 Standard, or $20 Premium), ask consented human testers to exercise your onboarding EULA gate, block/unblock state transitions, and report-submission confirmation dialogs on `versionCode 1` so any edge-case navigation bug is patched in `versionCode 2` well ahead of Production Access review."
        ],
        bullets: [
          "Pre-seed 2–3 benign sample community posts in your reviewer workspace so `Report` and `Block` menus can be tested immediately.",
          "Verify hiding/blocking persists across app restarts (`adb shell am force-stop <package>`) rather than vanishing on refresh.",
          "Keep GOOtester's separate physical-device ARM64 ADB QA (Standard/Premium) verifying 0 crashes on media-heavy feed scrolling."
        ]
      }
    ],
    faqs: [
      {
        question: "Why did Play Console add the Child Safety Standards task to my app when it isn't a dating app?",
        answer:
          "Google Play applies the CSAE declaration across the broader Social and Communication spectrum — including community forums, friend-finding utilities, chat rooms, and hobbyist social feeds. If Play Console surfaces the task in `App content`, completing all four requirements is mandatory to publish."
      },
      {
        question: "Does completing the CSAE declaration mean children under 13 are allowed to use my app?",
        answer:
          "No. The CSAE declaration enforces platform anti-exploitation safeguards and CSAM reporting on social/dating apps (which almost always restrict `Target audience` strictly to `18 and over`), and is completely separate from Google Play's Families Policy for child-directed apps."
      },
      {
        question: "Can solo developers on Personal Play Console accounts satisfy the CSAE Point of Contact rule?",
        answer:
          "Yes. Solo developers designate themselves (or a dedicated safety operations inbox such as `safety@example.com` that they actively monitor and can respond from regarding your app's moderation procedures) inside the Play Console form."
      }
    ],
    relatedBlogSlugs: [
      "google-play-privacy-policy-account-deletion-url-compliance",
      "pre-flight-checklist-before-starting-14-day-google-play-closed-test",
      "otp-phone-oauth-test-credentials-google-play-app-access"
    ]
  },
  {
    slug: "ai-generated-content-policy",
    canonicalPath: "/declarations/ai-generated-content-policy",
    consoleLocation: "Monitor & improve -> Policy -> App content -> AI-generated content",
    mandatoryFor: "Conditional (Apps Generating Text, Image, Audio, or Video via AI)",
    accountRequirement: "Personal or Organization",
    title: "Google Play AI-Generated Content Policy & In-App Reporting Declaration Guide",
    subtitle:
      "Ship LLM chat assistants, AI image generators, voice synthesizers, and vibe-coded Gemini/OpenAI apps on Google Play with mandatory in-app content flagging, prompt filters, and API key security.",
    metaTitle: "Google Play AI-Generated Content Policy Guide — GOOtester",
    metaDescription:
      "Pass Google Play's AI-generated content policy review. Implement mandatory in-app offensive-output reporting, safety filters, and Play Console disclosures.",
    directAnswer:
      "Google Play's AI-Generated Content policy requires any Android app using generative models (text LLMs, image diffusion, audio, or video) to prevent harmful or prohibited outputs, provide a built-in in-app mechanism for users to report or flag offensive AI generations, and avoid marketing deceptive deepfake or unmoderated NSFW capabilities.",
    whoMustDeclare: [
      "LLM chat wrappers, AI study tutors, writing assistants, code helpers, and RAG document summarizers",
      "Generative image, avatar, sticker, music, voice-cloning, and AI video editing Android applications",
      "Productivity, journaling, or coaching apps that synthesize personalized AI responses from open-ended user prompts",
      "Roleplay, interactive storytelling, and AI companion apps (subject to strict anti-NSFW and safety-reporting scrutiny)"
    ],
    stepByStepAnswers: [
      {
        title: "Add an inline 'Report / Flag AI Response' button on every generated output",
        detail:
          "Google Play explicitly requires in-app user reporting/flagging on generative AI outputs without forcing users to exit the app. Place a thumbs-down or flag icon directly adjacent to every AI message bubble, generated image, or audio clip."
      },
      {
        title: "Enforce server-side input & output safety moderation filters",
        detail:
          "Configure Gemini safety settings (`HarmBlockThreshold.BLOCK_LOW_AND_ABOVE` / `BLOCK_MEDIUM_AND_ABOVE`), OpenAI Moderation endpoints, or Anthropic system guardrails behind an authenticated backend proxy so prohibited hate, self-harm, or CSAM prompts are refused."
      },
      {
        title: "Strip hardcoded LLM API keys from client DEX/JS bundles before uploading `.aab`",
        detail:
          "Never ship `AIza...`, `sk-...`, or `ANTHROPIC_API_KEY` inside `BuildConfig`, `EXPO_PUBLIC_*`, or `VITE_*` variables; route AI inference through Cloudflare Workers, Supabase Edge Functions, or Firebase AI Logic protected by Play Integrity."
      },
      {
        title: "Complete AI-Generated Content & Data Safety prompts disclosures in Play Console",
        detail:
          "Confirm in-app reporting safeguards inside `App content`, disclose off-device user prompt transmission in `Data safety` (`Messages` or `Other user-generated content`), and submit via `Publishing overview`."
      }
    ],
    commonRejectionTraps: [
      {
        title: "Shipping an AI chat or image generator with zero in-app 'Report Output' button",
        detail:
          "Even if your app never shares AI generations publicly between users, Google Play's AI-Generated Content policy treats generative models as dynamic content sources that MUST include an in-app user flagging mechanism."
      },
      {
        title: "Using 'Uncensored AI', 'Undress / Deepfake', or 'NSFW Roleplay' store listing hooks",
        detail:
          "Apps marketed around bypassing safety guardrails, non-consensual sexual content, or deceptive impersonation suffer immediate rejection and high risk of permanent Play Console account termination."
      },
      {
        title: "Failing to disclose third-party LLM prompt transmission in Data Safety & Privacy Policy",
        detail:
          "Sending user voice recordings, camera photos, or typed prompts to cloud LLM APIs while declaring 'No data collected' in `Data safety` triggers a Data Safety non-compliance rejection."
      }
    ],
    sections: [
      {
        heading: "Why Private 1-on-1 AI Apps Still Need User Reporting Controls",
        paragraphs: [
          "Developers coming from traditional mobile apps often assume moderation flags apply only to public multi-user social feeds. Under Google Play's dedicated **AI-Generated Content** policy, generative models (`Gemini`, `Claude`, `GPT`, `Stable Diffusion`, `Flux`) are non-deterministic engines capable of producing unexpected hallucinations or offensive completions even in a private single-user session. Google therefore mandates that developers incorporate user feedback/reporting directly inside the app UI and use those reports to harden prompt filters.",
          "Implementing compliance takes less than an hour: attach a contextual `Report AI Output` bottom sheet to every generated text block or media card allowing the user to pick a reason (`Offensive / Harmful`, `Inaccurate / Hallucination`, `Unsafe Advice`), hide the flagged output locally, and POST the anonymized prompt/completion metadata ID to your backend moderation log."
        ],
        bullets: [
          "Place the `Flag / Report` control within 1–2 taps of every AI-generated message, image, or voice clip.",
          "Log reported prompt/model metadata server-side so you can update system prompts and blocklists iteratively.",
          "Display clear labelling when synthetic images, audio, or summaries are generated by AI."
        ]
      },
      {
        heading: "Protecting LLM Quotas During 14-Day Closed Testing & Google Review",
        paragraphs: [
          "AI apps face two operational hazards during pre-launch testing: automated crawlers (like Firebase Robo in Play Pre-Launch Reports) hammering expensive image/LLM endpoints in a loop, and Google Play reviewers hitting rate-limit `429` errors because a trial API key ran out of credits on Day 15 during Production Access review.",
          "Enforce sensible per-account daily token caps while granting generous quota on your dedicated `App access` reviewer account (`support@example.com`), and verify real-world UX latency plus edge-case prompt handling across 12 to 25 consented human testers on GOOtester ($6/$12/$20 one-time) alongside separate physical-device ARM64 ADB QA."
        ],
        bullets: [
          "Verify zero plaintext API keys appear when running `strings` or `jadx` against your release `.aab`.",
          "Protect backend AI routes with Play Integrity (`MEETS_DEVICE_INTEGRITY`) + per-user rate limiting.",
          "Confirm your `support@example.com` reviewer login has active AI credits through Production Access approval."
        ]
      }
    ],
    faqs: [
      {
        question: "Does an app using static offline ML Kit text recognition (OCR) fall under Generative AI rules?",
        answer:
          "No. Deterministic classification, barcode scanning, or optical character recognition (`ML Kit` OCR) extracts existing data rather than synthesizing novel open-ended text, images, or audio. The AI-Generated Content policy targets generative AI models."
      },
      {
        question: "Should my Privacy Policy name the cloud AI provider processing user prompts?",
        answer:
          "Yes. Your hosted HTTPS Privacy Policy (`https://example.com/privacy`) and `Data safety` disclosures should clearly state what user inputs (text, audio, images) are transmitted over TLS for AI processing and whether inputs are retained or excluded from model training."
      },
      {
        question: "Can I ship an AI wrapper built in Google AI Studio, Bolt.new, or Cursor on Google Play?",
        answer:
          "Yes — provided the app delivers genuine standalone utility beyond a broken web bookmark, secures API keys server-side, includes in-app AI output reporting, and completes the 12-tester, 14-day closed test required on personal developer accounts."
      }
    ],
    relatedBlogSlugs: [
      "shipping-google-ai-studio-cursor-claude-code-apps-to-google-play",
      "securing-ai-api-keys-play-integrity-firebase-app-check",
      "android-16-appfunctions-ai-agent-readiness-indie-apps"
    ]
  },
  {
    slug: "data-safety-and-account-deletion",
    canonicalPath: "/declarations/data-safety-and-account-deletion",
    consoleLocation: "Monitor & improve -> Policy -> App content -> Data safety",
    mandatoryFor: "All Apps (Must declare even if none)",
    accountRequirement: "Personal or Organization",
    title: "Google Play Data Safety & Dual-Surface Account Deletion Declaration Guide",
    subtitle:
      "Master Play Console's most rejected App Content form — mapping transitive SDK bytecode telemetry (`Crashlytics`, `AdMob`, `RevenueCat`, `Supabase`) and satisfying mandatory web + in-app account deletion.",
    metaTitle: "Google Play Data Safety & Account Deletion Guide — GOOtester",
    metaDescription:
      "Complete Google Play Console's Data safety and Account deletion declaration without SDK bytecode mismatch rejections or broken web deletion URL blocks.",
    directAnswer:
      "Every Google Play app must submit an accurate Data Safety declaration matching all first-party and transitive third-party SDK network transmissions inside its `.aab` bytecode. Furthermore, any app allowing user account creation (including OAuth or phone OTP) must provide both in-app deletion and a public HTTPS web deletion URL.",
    whoMustDeclare: [
      "100% of Android apps on Internal/Closed/Open/Production tracks (offline zero-telemetry apps still submit 'No data collected')",
      "Apps bundling Firebase Crashlytics/Analytics, Sentry, PostHog, AdMob, RevenueCat, OneSignal, or Play Billing SDKs",
      "Apps authenticating users via Email/Password, Google Sign-In, Apple OAuth, Magic Links, or Phone SMS OTP",
      "Apps uploading user photos, voice memos, health metrics, location coordinates, or AI chat prompts to cloud servers"
    ],
    stepByStepAnswers: [
      {
        title: "Inspect your release runtime dependency graph before answering Page 1",
        detail:
          "Run `./gradlew :app:dependencies --configuration releaseRuntimeClasspath` (or use `/tools/play-store-data-safety-sdk-mapper`) so transitive SDKs like `firebase-installations` or `play-services-ads` aren't omitted."
      },
      {
        title: "Declare Collection vs. Sharing, Encryption in Transit, and Account Creation accurately",
        detail:
          "Mark `Yes` for data collection whenever any SDK sends crash logs, device IDs, or user records off-device; check TLS encryption in transit; and declare every authentication method used to create accounts."
      },
      {
        title: "Host and paste a public HTTPS Web Account Deletion URL (`200 OK`, no login wall)",
        detail:
          "Whenever account creation is enabled, deploy a static page (for example `https://example.com/delete-account`) naming your exact Play Store app, explaining web deletion steps, and detailing erased vs. retained data."
      },
      {
        title: "Map per-category Required vs. Optional flags and publish in Publishing Overview",
        detail:
          "Specify exact purposes (`App functionality`, `Analytics`, `Advertising or marketing`, `Fraud prevention`) for each selected data type, save the CSV-exportable form, and submit via `Publishing overview`."
      }
    ],
    commonRejectionTraps: [
      {
        title: "Answering 'No, my app does not collect or share any user data' while bundling Crashlytics or AdMob",
        detail:
          "Google Play's static DEX scanner detects Firebase, Sentry, and Google Mobile Ads endpoints inside `classes.dex` automatically and blocks releases claiming zero telemetry collection."
      },
      {
        title: "Assuming 'Continue with Google' OAuth does not count as creating an app account",
        detail:
          "Federated OAuth sign-in creates a persistent server-side user record (`uid` + email) in Firebase Auth, Supabase, or Clerk — triggering mandatory in-app AND public web account deletion requirements."
      },
      {
        title: "Linking a Web Account Deletion page that tells uninstalled users to 'reinstall the app to delete'",
        detail:
          "Google Play's web deletion rule exists specifically so users who already uninstalled your APK can request full account and associated data erasure directly from the web."
      }
    ],
    sections: [
      {
        heading: "How Google Play Cross-Checks DEX Bytecode, Privacy Policy Prose, and Data Safety",
        paragraphs: [
          "Data Safety rejections rarely happen by random chance: Google Play compares three artifacts in unison — the Google Play SDK Index signatures compiled into your `.aab`, the checkboxes selected inside `App content -> Data safety`, and the plain-HTML text served at your Privacy Policy URL (`https://example.com/privacy`). When any one of those three contradicts the others, automated review halts your track rollout.",
          "Pay special attention to the distinction between **Collected** and **Shared**. Sending crash traces to Sentry or Firebase Crashlytics under your processor agreement counts as `Collected` (`Required`, `App functionality` / `Analytics`), whereas bundling an ad network like AdMob (`play-services-ads`) transmits `Device or other IDs`, `Diagnostics`, `App interactions`, and IP-derived `Approximate location` as **both** `Collected` and `Shared`."
        ],
        bullets: [
          "Use `/tools/play-store-data-safety-sdk-mapper` to translate Gradle, Flutter, and Expo packages into exact checkboxes.",
          "Generate synchronized `/privacy` and `/delete-account` HTML files via `/tools/google-play-privacy-policy-data-deletion-generator`.",
          "Enforce `cleartextTrafficPermitted=\"false\"` in Network Security Config so all SDK traffic stays TLS-encrypted."
        ]
      },
      {
        heading: "Updating Data Safety During Iterative 14-Day Closed Testing Releases",
        paragraphs: [
          "During an active 14-to-24-day closed testing window on GOOtester ($6 Basic, $12 Standard, or $20 Premium), solo developers routinely add Crashlytics in `versionCode 2` after a human tester spots an edge-case crash or wire Play Billing in `versionCode 3` ahead of Production launch. Always update `App content -> Data safety` **before** rolling out the `.aab` that introduces the new SDK.",
          "Keeping your Data Safety matrix synchronized across every `versionCode` prevents mid-campaign `Publishing overview` holds and ensures your final Production Access submission passes Google Play's compliance inspection cleanly."
        ],
        bullets: [
          "Audit `Settings -> Delete Account` inside the Android binary on real devices to confirm 2-tap erasure works.",
          "Test `curl -IL https://example.com/delete-account` to verify direct `HTTP 200` with zero login redirects.",
          "Export Play Console's Data Safety CSV snapshot alongside your release notes for version control."
        ]
      }
    ],
    faqs: [
      {
        question: "Does storing notes strictly in local SQLite or Room on the phone count as 'Data Collected'?",
        answer:
          "No. Under Google Play's Data Safety definition, data that stays strictly on the user's local device and is never transmitted off-device to your servers or third-party SDK servers does not count as 'Collected' (even when backed up via encrypted Android Auto Backup to the user's own Google Drive)."
      },
      {
        question: "How fast must my backend erase user data after a web deletion request?",
        answer:
          "Google Play requires honoring verified deletion requests within a reasonable, clearly disclosed timeframe (commonly immediate to 30 days for active databases and backups), while transparently listing any narrow records retained solely for statutory tax or fraud-prevention law."
      },
      {
        question: "Can I offer partial data deletion (like clearing chat history) alongside full account deletion?",
        answer:
          "Yes. Play Console provides an optional secondary URL field in `Data safety` where you can link instructions for deleting specific activity records without terminating the entire user account."
      }
    ],
    relatedBlogSlugs: [
      "google-play-data-safety-permissions-policy-rejections-guide",
      "google-play-privacy-policy-account-deletion-url-compliance",
      "pre-flight-checklist-before-starting-14-day-google-play-closed-test"
    ]
  },
  {
    slug: "advertising-id-ad-id-declaration",
    canonicalPath: "/declarations/advertising-id-ad-id-declaration",
    consoleLocation: "Monitor & improve -> Policy -> App content -> Advertising ID",
    mandatoryFor: "All Apps Targeting Android 13+ (API 33+)",
    accountRequirement: "Personal or Organization",
    title: "Google Play Advertising ID (AD_ID) Declaration & Manifest Merge Guide",
    subtitle:
      "Prevent instant `.aab` upload blocks caused by mismatches between `com.google.android.gms.permission.AD_ID` in your merged manifest, Play Console's Advertising ID form, and Families Policy rules.",
    metaTitle: "Google Play Advertising ID (AD_ID) Declaration Guide — GOOtester",
    metaDescription:
      "Fix Google Play Console Advertising ID (AD_ID) declaration mismatches on API 33+. Sync AdMob and Firebase manifest merges or strip AD_ID for Families apps.",
    directAnswer:
      "Every Android app targeting API 33 (Android 13) or higher must synchronize its Play Console Advertising ID declaration with `com.google.android.gms.permission.AD_ID` in its merged `AndroidManifest.xml`. Transitive SDKs like AdMob and Firebase Analytics auto-inject `AD_ID`, requiring you either to declare valid usage purposes in Console or strip the permission cleanly via `tools:node=\"remove\"`.",
    whoMustDeclare: [
      "Every Android App Bundle targeting `targetSdk 33`, `34`, `35`, or `36` uploaded to Internal, Closed, Open, or Production tracks",
      "Apps monetizing with Google AdMob (`play-services-ads`), AppLovin, Unity Ads, or Meta Audience Network",
      "Ad-free utility or SaaS apps bundling `firebase-analytics`, Adjust, AppsFlyer, or Branch attribution SDKs that merge `AD_ID`",
      "Child-directed or Mixed-Audience apps under Google Play's Families Policy that MUST block `AD_ID` access completely"
    ],
    stepByStepAnswers: [
      {
        title: "Inspect your compiled `.aab` merged manifest for `AD_ID` before answering",
        detail:
          "Run `bundletool dump manifest --bundle=app-release.aab | grep AD_ID` to see whether Gradle or Expo plugins merged `com.google.android.gms.permission.AD_ID` into your release binary."
      },
      {
        title: "Choose Path A (Keep & Declare) for 13+/18+ apps using Analytics or Ads",
        detail:
          "If your app targets general/adult users and uses AdMob or Firebase attribution, answer `Yes` in `App content -> Advertising ID`, check exact purposes (`Advertising or marketing`, `Analytics`, `Fraud prevention`), and declare `Device or other IDs` in `Data safety`."
      },
      {
        title: "Choose Path B (Strip Permission) for ad-free apps or Families / Under-13 apps",
        detail:
          "If your app never uses Advertising ID — or targets children under 13 — add `<uses-permission android:name=\"com.google.android.gms.permission.AD_ID\" tools:node=\"remove\" />` to `AndroidManifest.xml` and answer `No` in Play Console."
      },
      {
        title: "Verify Google demo ad units on Closed Testing builds and publish changes",
        detail:
          "Ensure AdMob builds use official Google demo ad unit IDs (`ca-app-pub-3940256099942544/...`) during your 14-day closed test to avoid invalid-traffic limits, then submit in `Publishing overview`."
      }
    ],
    commonRejectionTraps: [
      {
        title: "Answering 'No' on the Console form when `firebase-analytics` injected `AD_ID` silently",
        detail:
          "Developers who show zero banner ads assume their app does not use Advertising ID, unaware that `play-services-measurement-api` merges `AD_ID` automatically — triggering an immediate Play Console release block."
      },
      {
        title: "Leaving `AD_ID` inside an app whose Target Audience includes children under 13",
        detail:
          "Google Play's Families Policy strictly forbids transmitting Google Advertising ID (`AAID`) from children; bundling `AD_ID` alongside under-13 age brackets guarantees policy rejection."
      },
      {
        title: "Answering 'Yes' in Advertising ID while unchecking 'Device or other IDs' in Data Safety",
        detail:
          "Play Console cross-validates both forms; declaring `AD_ID` usage requires disclosing `Device or other IDs` in `App content -> Data safety`."
        }
    ],
    sections: [
      {
        heading: "Why Gradle Manifest Merging Causes Surprise AD_ID Blocks",
        paragraphs: [
          "In Android's build system, your final `.aab` manifest is not just your hand-written `app/src/main/AndroidManifest.xml` — it is the union of every library AAR's `AndroidManifest.xml` merged by the Android Gradle Plugin (`AGP`). Including `com.google.firebase:firebase-analytics`, `com.google.android.gms:play-services-ads`, or OneSignal automatically appends `<uses-permission android:name=\"com.google.android.gms.permission.AD_ID\" />` into the compiled bundle.",
          "When you upload that `.aab` to Closed Testing before completing `App content -> Advertising ID` (or after answering `No`), Play Console halts the release immediately with an Advertising ID mismatch error. Inspecting the merged manifest first with `bundletool` or `/tools/app-ads-txt-admob-validator` removes all guesswork."
        ],
        bullets: [
          "Disable Firebase Analytics ad-ID collection explicitly with `GOOGLE_ANALYTICS_DEFAULT_ALLOW_AD_PERSONALIZATION_SIGNALS_ANALYTICS_STORAGE` flags when stripping `AD_ID`.",
          "Add `xmlns:tools=\"http://schemas.android.com/tools\"` on `<manifest>` whenever using `tools:node=\"remove\"`.",
          "In Expo (`app.json`), add `com.google.android.gms.permission.AD_ID` to `expo.android.blockedPermissions` when unneeded."
        ]
      },
      {
        heading: "Safe AdMob Verification During Your 14-Day Closed Testing Window",
        paragraphs: [
          "Once your `AD_ID` declaration aligns cleanly with your manifest and `Data safety` checkboxes, protect your AdMob account standing throughout your 12-to-25 human tester closed test on GOOtester ($6 Basic, $12 Standard, or $20 Premium). Never ship live production AdMob ad unit IDs to a small cohort of testers repeatedly navigating screens, as concentrated pre-launch impressions routinely trip AdMob Invalid Traffic (`IVT`) limits.",
          "Bind a `closedTesting` build variant or configuration flag to Google's official test ad unit IDs during the 14-day window, host `app-ads.txt` at your Play Store developer website root ahead of launch, and swap in live ad unit IDs on your Production rollout candidate."
        ],
        bullets: [
          "Use `ca-app-pub-3940256099942544/6300978111` (test banner) and `1033173712` (test interstitial) during Closed Testing.",
          "Deploy `google.com, pub-xxxxxxxxxxxxxxxx, DIRECT, f08c47fec0942fa0` at `https://example.com/app-ads.txt`.",
          "Verify layout insets around bottom banner ads via GOOtester's separate physical-device ARM64 ADB QA (Standard/Premium)."
        ]
      }
    ],
    faqs: [
      {
        question: "If I remove `AD_ID` with `tools:node=\"remove\"`, does Firebase Crashlytics still work?",
        answer:
          "Yes. Firebase Crashlytics relies on Firebase Installation IDs (`FID`) rather than the Google Advertising ID (`AAID`), so crash reporting continues functioning normally when `AD_ID` is stripped."
      },
      {
        question: "Does declaring `AD_ID = Yes` force me to display banner ads in my app?",
        answer:
          "No. Many ad-free apps legitimately retain `AD_ID` solely for `Analytics` or `Fraud prevention, security, and compliance` via attribution SDKs — just select only the exact purposes your SDKs actually execute."
      },
      {
        question: "Do I have to upload a new `.aab` if I change my Advertising ID answer from No to Yes?",
        answer:
          "If your currently uploaded `.aab` already contains `com.google.android.gms.permission.AD_ID` in its merged manifest, updating the Console declaration to `Yes` (plus matching `Data safety` disclosures) resolves the block without rebuilding."
      }
    ],
    relatedBlogSlugs: [
      "advertising-id-admob-families-policy-closed-testing",
      "google-play-data-safety-permissions-policy-rejections-guide",
      "install-and-test-android-aab-locally-bundletool-guide"
    ]
  },
  {
    slug: "foreground-service-permissions",
    canonicalPath: "/declarations/foreground-service-permissions",
    consoleLocation: "Monitor & improve -> Policy -> App content -> Foreground service permissions",
    mandatoryFor: "Conditional (Apps Targeting API 34+ with FOREGROUND_SERVICE_* Permissions)",
    accountRequirement: "Personal or Organization",
    title: "Google Play Foreground Service (FGS) Permissions & Video Proof Declaration Guide",
    subtitle:
      "Pass Android 14/15/16 (`API 34–36`) `FOREGROUND_SERVICE_*` Play Console reviews — replacing unnecessary background sync services with `WorkManager` or recording compliant video demonstrations.",
    metaTitle: "Google Play Foreground Service Permissions Guide — GOOtester",
    metaDescription:
      "Pass Google Play Console's Foreground service permissions review on API 34+. Record compliant FGS video proof or migrate background tasks to WorkManager.",
    directAnswer:
      "Android apps targeting Android 14 (API 34) or higher that declare `FOREGROUND_SERVICE_*` permissions must justify each service type (`location`, `mediaPlayback`, `microphone`, `camera`, `health`, `connectedDevice`) inside Google Play Console with a public screen-recording video proving user-initiated activation, a visible persistent notification, and why standard deferrable `WorkManager` background APIs cannot replace it.",
    whoMustDeclare: [
      "Turn-by-turn GPS navigation, outdoor run/cycling trackers, and live safety sharing apps (`FOREGROUND_SERVICE_LOCATION`)",
      "Podcast players, music streamers, meditation audio apps, and internet radio (`FOREGROUND_SERVICE_MEDIA_PLAYBACK`)",
      "Voice recorders, VoIP/WebRTC calling apps, and active Bluetooth/BLE hardware companions (`MICROPHONE` / `CONNECTED_DEVICE`)",
      "Any Flutter, React Native, or Expo app where an audio, geofencing, or download plugin injected `FOREGROUND_SERVICE_*` into the manifest"
    ],
    stepByStepAnswers: [
      {
        title: "Audit every `FOREGROUND_SERVICE_*` permission and `<service>` tag in your merged manifest",
        detail:
          "Run `bundletool dump manifest --bundle=app-release.aab | grep -i foreground` to list every foreground service permission injected by first-party code or cross-platform background plugins."
      },
      {
        title: "Delete `dataSync` or unused FGS permissions replaceable by `WorkManager` or `DownloadManager`",
        detail:
          "Google Play routinely rejects `FOREGROUND_SERVICE_DATA_SYNC` for routine REST API calls or cloud backups (and Android 15+ enforces strict 6-hour timeouts on `dataSync`). Migrate deferrable sync to `WorkManager` and strip unused FGS permissions."
      },
      {
        title: "Record an unedited 30-to-60-second screen-capture video for each retained FGS type",
        detail:
          "Capture a real Android screen recording showing the user tapping an explicit start action (e.g. 'Start Run' or 'Play Episode'), locking/backgrounding the app, pulling down the notification shade to show the persistent FGS notification, and stopping the task."
      },
      {
        title: "Paste an unlisted/public HTTPS video link into `App content -> Foreground service permissions`",
        detail:
          "Host the MP4 or unlisted YouTube link so anyone with the link can view it without login gates, write a concise task justification per FGS type, and submit via `Publishing overview`."
      }
    ],
    commonRejectionTraps: [
      {
        title: "Submitting a Google Drive video link set to 'Restricted — Request Access'",
        detail:
          "If Google Play's reviewer opens your FGS demonstration URL and hits a Google Drive permission-request screen, your release is rejected immediately without follow-up."
      },
      {
        title: "Declaring `FOREGROUND_SERVICE_SPECIAL_USE` as a lazy catch-all for periodic polling",
        detail:
          "`specialUse` undergoes strict manual inspection and is rejected whenever standard `WorkManager` jobs, FCM high-priority push messages, or user-initiated transfer APIs cover the use case."
      },
      {
        title: "Leaving transitive FGS permissions from unused Flutter/Expo audio or location plugins",
        detail:
          "Installing `flutter_background_service` or `expo-task-manager` for an experiment and leaving its manifest permissions behind forces the FGS video form to appear even when no UI starts a service."
      }
    ],
    sections: [
      {
        heading: "Android 14–16 FGS Rules: Why Google Scrutinizes Background Execution",
        paragraphs: [
          "Abusive background services historically caused runaway battery drain and covert location tracking on Android. Starting with Android 14 (`API 34`) and tightened further in Android 15 (`API 35`) and Android 16 (`API 36`), Google coupled OS-level `SecurityException` runtime checks with Play Console's mandatory **Foreground service permissions** gate. Every `<service>` invoking `ServiceCompat.startForeground()` must specify an exact `android:foregroundServiceType` matching both its runtime capabilities and a core user-perceivable feature.",
          "Before spending hours filming justification videos, ask a blunt architectural question: *Would the user immediately notice perceptible breakage right now if Android deferred this work by three minutes?* For music playback, active VoIP calls, BLE sensor streaming, or live workout GPS, the answer is clearly yes. For syncing notes, uploading analytics, or refreshing feed caches, the answer is no — migrate to `WorkManager` and remove `FOREGROUND_SERVICE_*` completely."
        ],
        bullets: [
          "Use `WorkManager` (`Expedited` or periodic jobs) for cloud sync, backups, and retry queues.",
          "Use Android 14+ `JobInfo.Builder.setUserInitiated(true)` or `DownloadManager` for large file transfers instead of `dataSync`.",
          "Strip unwanted plugin FGS permissions with `tools:node=\"remove\"` in `AndroidManifest.xml`."
        ]
      },
      {
        heading: "Filming a First-Pass-Approved FGS Demonstration Video & Testing on ARM64",
        paragraphs: [
          "When your app genuinely requires a foreground service, film a crystal-clear demonstration video on a physical Android device (`adb shell screenrecord /sdcard/fgs-demo.mp4`). Enable Android Developer Options `Show taps` so the reviewer sees the exact user tap initiating the feature, pull down the system notification drawer clearly displaying the ongoing notification with a working `Stop` / `Pause` control, and demonstrate perceptible impact (such as live audio playing or live GPS pace updating while the app is backgrounded).",
          "Also test your foreground service lifecycle on Android 15/16 hardware during your 14-day closed test on GOOtester ($6/$12/$20 one-time): Android 15+ throws `ForegroundServiceStartNotAllowedException` when `BOOT_COMPLETED` receivers or background broadcasts attempt to launch restricted FGS types without visible user interaction!"
        ],
        bullets: [
          "Turn on `Developer options -> Show taps` before recording your 30–60s video walkthrough.",
          "Host the video at a direct HTTPS URL or unlisted YouTube link (`200 OK`, zero login prompt).",
          "Verify zero `ForegroundServiceStartNotAllowedException` crashes across GOOtester's separate physical-device ARM64 ADB QA."
        ]
      }
    ],
    faqs: [
      {
        question: "How do I make the Foreground Service Permissions task disappear in Play Console?",
        answer:
          "Remove all `android.permission.FOREGROUND_SERVICE*` declarations and `android:foregroundServiceType` service entries from your merged `AndroidManifest.xml`, increment `versionCode`, and upload the clean `.aab` onto every active track (remembering to deactivate or supersede older `Draft`/active bundles still holding the permission)."
      },
      {
        question: "Why is Play Console still asking for FGS justification after I removed the permission in v2?",
        answer:
          "Play Console evaluates ALL active tracks simultaneously! If `Internal testing` or an unpaused `Closed testing` track still serves an older `versionCode 1` bundle containing `FOREGROUND_SERVICE_LOCATION`, you must upload the clean `versionCode 2` bundle (or an empty/superseded release) to overwrite that older track artifact."
      },
      {
        question: "Can I use an emulator recording for the FGS Play Console video link?",
        answer:
          "Google accepts clean Android emulator or physical-device screen recordings provided the video shows the actual Android app interface (no marketing slides or mockups), English UI labels or captions, the user-initiated trigger, and the system notification shade."
      }
    ],
    relatedBlogSlugs: [
      "google-play-data-safety-permissions-policy-rejections-guide",
      "android-15-target-sdk-35-16kb-page-size-closed-testing-checklist",
      "target-api-36-android-16-google-play-closed-testing"
    ]
  },
  {
    slug: "government-apps-and-official-affiliation",
    canonicalPath: "/declarations/government-apps-and-official-affiliation",
    consoleLocation: "Monitor & improve -> Policy -> App content -> Government apps",
    mandatoryFor: "All Apps (Must declare Yes or No)",
    accountRequirement: "Personal or Organization (Official Authorization Required if Yes)",
    title: "Google Play Government Apps & Civic Information Disclaimer Declaration Guide",
    subtitle:
      "Avoid Google Play Misleading Claims suspensions when building transit trackers, tax calculators, DMV/citizenship study guides, or public-records apps without official government affiliation.",
    metaTitle: "Google Play Government Apps Declaration & Disclaimer Guide — GOOtester",
    metaDescription:
      "Complete Google Play Console's Government apps declaration safely. Add mandatory non-affiliation disclaimers and official .gov source links for civic apps.",
    directAnswer:
      "Every Google Play app must complete the Government apps declaration. Independent developers building transit, tax, citizenship exam, or public-service guides without formal state mandate must answer 'No', display an unmistakable non-affiliation disclaimer in both the app and Store Listing, and link directly to verifiable official `.gov` primary sources.",
    whoMustDeclare: [
      "Every Android app on Google Play (99% of commercial, indie, and game apps simply select 'No' and save)",
      "Independent civic utilities: DMV / driving theory prep, citizenship civics flashcards, tax estimators, and public transit schedules",
      "Public open-data readers: weather radar/NOAA viewers, national park trail maps, court/patent lookup tools, and election date reminders",
      "Official municipal, state, national, or contracted government agency apps authorized via government documentation"
    ],
    stepByStepAnswers: [
      {
        title: "Select 'No' in `App content -> Government apps` unless formally authorized by a state agency",
        detail:
          "Unless you are a government entity (or hold a signed government procurement contract authorizing publication on the agency's behalf), always answer `No` inside `Monitor & improve -> Policy -> App content -> Government apps`."
      },
      {
        title: "Place a clear Non-Affiliation Disclaimer at the top of your Play Store Description AND inside the app",
        detail:
          "If your app references any public agency, exam, tax code, or transit system, state prominently: 'Disclaimer: ExampleApp is an independent application and is NOT affiliated with, endorsed by, or representing any government entity.'"
      },
      {
        title: "Cite clickable, verifiable official `.gov` / public-domain source URLs for all civic information",
        detail:
          "List the exact official government domains where public rules, handbooks, or open APIs originate both in your Play Store Full Description and on an accessible in-app `Sources & Disclaimer` screen."
      },
      {
        title: "Remove official state seals, coats of arms, or agency acronyms from your app icon and title",
        detail:
          "Never use national emblems, police/ministry badges, or titles implying official agency authorship; use an original brand mark and descriptive title (e.g. `PrepDrive: US Permit Practice`) before submitting in `Publishing overview`."
      }
    ],
    commonRejectionTraps: [
      {
        title: "Answering 'No' in Government Apps while showing a government seal or ministry acronym in the app icon",
        detail:
          "Google Play's Misleading Claims & Deceptive Behavior scanner treats state flags combined with official emblems or agency-first naming as government impersonation — one of the fastest triggers for immediate app suspension."
      },
      {
        title: "Listing 'Official government website' without linking exact source URLs inside the app UI",
        detail:
          "Writing 'Data sourced from public government websites' without printing the exact clickable `.gov` (or national equivalent) URL both in your Play Store listing and inside the app fails Google's transparent-sourcing check."
      },
      {
        title: "Checking 'Yes' as an indie contractor without uploading signed government authorization proof",
        detail:
          "Selecting `Yes` unlocks mandatory verification requiring official government domain correspondence or signed agency authorization letters."
      }
    ],
    sections: [
      {
        heading: "Why Civic Study Guides & Transit Apps Trigger Severe Impersonation Strikes",
        paragraphs: [
          "Google Play enforces heightened consumer-protection scrutiny around government information to stop phishing apps from harvesting national ID numbers, tax filings, or benefit fees. Consequently, perfectly honest indie apps — such as a driver's license practice quiz, a municipal bus tracker consuming GTFS open data, or an income-tax bracket calculator — routinely get suspended on first submission when they omit explicit source links or use official-looking crests.",
          "Fortunately, Google Play explicitly permits independent apps that aggregate publicly available government information when three rules are respected simultaneously: (1) declare `No` under `Government apps`, (2) display an unmistakable non-affiliation disclaimer in both the Play Store description and an easily visible in-app banner/screen, and (3) link directly to every original official source URL."
        ],
        bullets: [
          "Put your Non-Affiliation Disclaimer + Source URLs in BOTH the Play Store description and an in-app `About / Sources` modal.",
          "Never collect Social Security Numbers, passport scans, or government portal passwords in an unaffiliated app.",
          "Audit Store Listing screenshots via `/tools/play-store-metadata-character-policy-checker` before uploading."
        ]
      },
      {
        heading: "Verifying Source Links Across Geographies During 14-Day Closed Testing",
        paragraphs: [
          "A subtle pitfall with official `.gov` source links occurs when government web servers geo-block international IP ranges! If a Google Play reviewer located outside your target country taps your in-app source link and hits a connection timeout or `403 Forbidden`, reviewers may flag your cited source as unreachable or broken.",
          "Test source URLs cleanly, explain any regional government firewall behavior inside `App content -> App access` notes if needed, and validate link rendering plus disclaimer visibility with 12 to 25 consented human testers on GOOtester ($6/$12/$20 one-time) during your 14-day closed test."
        ],
        bullets: [
          "Confirm every cited government source URL uses HTTPS and points to the specific agency handbook or open-data portal.",
          "Keep your Privacy Policy (`https://example.com/privacy`) consistent with your non-affiliation disclaimer.",
          "Ensure zero paywalls disguise free government forms as mandatory state filing fees."
        ]
      }
    ],
    faqs: [
      {
        question: "Do I still have to complete the Government Apps declaration for an arcade game?",
        answer:
          "Yes. Every app in Google Play Console must submit `App content -> Government apps`; non-civic apps simply select `No`, click Save, and move on in ten seconds."
      },
      {
        question: "Can a municipality's contracted software agency publish an official city app?",
        answer:
          "Yes, when an agency holds written authorization from the government body, they select `Yes` and submit verifiable authorization documentation from an official government domain — though Google strongly encourages governments to maintain their own official Organization Play Console account."
      },
      {
        question: "Where inside the Android app should the non-affiliation disclaimer appear?",
        answer:
          "Place a concise non-affiliation notice and clickable official source links on the onboarding/home footer AND inside a dedicated `Disclaimer & Official Sources` item in your main navigation or settings menu so reviewers find it immediately."
      }
    ],
    relatedBlogSlugs: [
      "fix-google-play-store-listing-metadata-screenshot-rejections",
      "pre-flight-checklist-before-starting-14-day-google-play-closed-test",
      "google-play-data-safety-permissions-policy-rejections-guide"
    ]
  },
  {
    slug: "target-audience-and-families-policy",
    canonicalPath: "/declarations/target-audience-and-families-policy",
    consoleLocation: "Monitor & improve -> Policy -> App content -> Target audience and content",
    mandatoryFor: "All Apps",
    accountRequirement: "Personal or Organization",
    title: "Google Play Target Audience & Families Policy Declaration Guide (Avoiding Under-13 Traps)",
    subtitle:
      "Stop accidental Families Policy rejections caused by selecting `All Ages / Under 13` on general utility apps — understanding SDK restrictions, `AD_ID` bans, neutral age screens, and IARC alignment.",
    metaTitle: "Google Play Target Audience & Families Policy Guide — GOOtester",
    metaDescription:
      "Set Google Play Console's Target audience and content declaration safely. Avoid accidental Under-13 Families Policy SDK rejections on general Android apps.",
    directAnswer:
      "Selecting any target age group under 13 (`Under 5`, `6–8`, `9–12`) in Google Play Console subjects your Android binary to strict Families Policy rules — banning Google Advertising ID (`AD_ID`), restricting third-party SDKs, forbidding Google Sign-In for children, and requiring manual Families review. General utility apps should target `18 and over` (or `13+` with teen safeguards).",
    whoMustDeclare: [
      "100% of Android apps before any Internal, Closed, Open, or Production release can be published",
      "General productivity, SaaS, finance, fitness, AI, and developer tools intended for adults (`18 and over`) or older teens (`13–17`)",
      "Dedicated educational kids apps and family games intentionally designed for children under 13 (strict Families Policy)",
      "Mixed-audience casual games targeting both children and adults (requiring neutral age gates and Families-certified ad SDKs)"
    ],
    stepByStepAnswers: [
      {
        title: "Complete the IARC Content Rating questionnaire BEFORE opening Target Audience",
        detail:
          "Play Console unlocks `Target audience and content` only after `Content rating` generates regional age ratings (`ESRB`, `PEGI`, `USK`). Note that receiving an `Everyone` / `PEGI 3` rating does NOT mean you must select Under-13 target audiences!"
      },
      {
        title: "Select `18 and over` (or `13+` if appropriate) for general non-child utility & SaaS apps",
        detail:
          "Never check `Under 5`, `6–8`, or `9–12` merely because your calculator or habit tracker contains zero violence! Checking any under-13 bracket enrolls your app in the Families Policy and subjects every bundled SDK to child-directed enforcement."
      },
      {
        title: "Audit store icons and screenshots so adult/general apps don't 'Unintentionally Appeal to Children'",
        detail:
          "If you select `13+` or `18+` while using cartoon toddler mascots or juvenile toy graphics in your Store Listing, Play Console may require adding a 'Not designed for children' badge or revising artwork."
      },
      {
        title: "Enforce strict SDK hygiene if genuinely building a Child-Directed or Mixed-Audience app",
        detail:
          "For genuine kids apps, strip `com.google.android.gms.permission.AD_ID` via `tools:node=\"remove\"`, use only Google Play Families Self-Certified Ads SDKs configured with `TAG_FOR_CHILD_DIRECTED_TREATMENT_TRUE`, and publish via `Publishing overview`."
      }
    ],
    commonRejectionTraps: [
      {
        title: "Checking every age box (`Under 5` through `18+`) thinking it maximizes Play Store downloads",
        detail:
          "This is the #1 self-inflicted policy rejection among first-time Android developers: checking under-13 brackets on a normal Firebase/AdMob/OAuth app triggers immediate Families SDK, `AD_ID`, and login policy violations."
      },
      {
        title: "Using standard Google Sign-In, Facebook Login, or unmoderated chat inside an Under-13 app",
        detail:
          "Apps solely targeting children cannot require standard OAuth/email sign-ups collecting personal child data or expose open UGC without COPPA/GDPR-K verifiable parental consent and strict Families API compliance."
      },
      {
        title: "Implementing a biased 'Are you 13 or older? [YES]' button instead of a Neutral Age Screen",
        detail:
          "Mixed-audience apps that branch behavior by age must present a neutral birth-year/age selector that does not nudge children to falsify their age."
      }
    ],
    sections: [
      {
        heading: "IARC 'Rated for 3+ / Everyone' vs. Play Console 'Target Audience': The Crucial Difference",
        paragraphs: [
          "Almost every clean utility app — a markdown editor, weather forecast, Pomodoro timer, or expense tracker — receives an IARC Content Rating of **Everyone (ESRB)** and **PEGI 3** because it contains zero violence, profanity, or gambling. New developers see `Rated for 3+`, open `Target audience and content`, and mistakenly check `Under 5`, `6–8`, and `9–12`.",
          "In Google Play Console, **Content Rating** measures *absence of mature content*, whereas **Target Audience** declares *whom you intentionally designed and compliant-engineered the app for*. An enterprise SSH client is rated `Everyone`, yet its Target Audience is `18 and over`. Selecting `18 and over` keeps your app rated `Everyone` on the Play Store while sparing you from unintentional COPPA/Families SDK rejections!"
        ],
        bullets: [
          "IARC `Everyone / PEGI 3` + Target Audience `18 and over` is completely valid and standard for general utilities.",
          "Only check under-13 age brackets when purposefully building a COPPA/Families-engineered children's product.",
          "Changing Target Audience later submits a formal policy update in `Publishing overview`."
        ]
      },
      {
        heading: "Preventing Multi-Day Review Delays Before Your 14-Day Closed Test",
        paragraphs: [
          "Apps enrolled in the Families program undergo extended manual Google Play policy reviews that routinely take 5 to 7+ business days per build compared to faster reviews for standard adult-targeted utility releases. Fixing an accidental Under-13 selection *before* uploading your Closed Testing release keeps your iteration loop agile throughout your 14-day test.",
          "Once your Target Audience matches your actual user base and your Closed Testing track goes live, GOOtester's service clock starts only after `gootester-community@googlegroups.com` is verified — allowing 12, 15, or 25 consented adult human testers ($6/$12/$20 one-time) to test your release cleanly while separate ARM64 ADB QA (Standard/Premium) audits binary stability."
        ],
        bullets: [
          "Verify `AD_ID`, login providers, and third-party SDKs match your selected age tier before Day 1.",
          "Keep Closed Testing `.aab` reviews fast so Day-5 and Day-10 bug-fix updates roll out without multi-day Families holds.",
          "Review `/declarations/advertising-id-ad-id-declaration` if switching between general and mixed audiences."
        ]
      }
    ],
    faqs: [
      {
        question: "Will selecting '18 and over' hide my productivity app or slap an 'Adults Only 18+' warning on it?",
        answer:
          "No! Storefront maturity badges (`Everyone`, `Teen`, `Mature 17+`) come from your **IARC Content Rating**, not from selecting `18 and over` in Target Audience. Selecting `18 and over` simply tells Google your app is not directed at minors."
      },
      {
        question: "What extra rules apply if I select '13–15' and '16–17' alongside '18 and over'?",
        answer:
          "Targeting teens (`13–17`) does not trigger full Under-13 Families restrictions, though Google Play still enforces child-protection rules for minors — such as restricting personalized behavioral ad targeting to minors and prohibiting age-inappropriate ads (`MAX_AD_CONTENT_RATING_T` or stricter)."
      },
      {
        question: "How do I fix a rejection if I accidentally selected Under-13 on my SaaS app?",
        answer:
          "Open `Monitor & improve -> Policy -> App content -> Target audience and content`, uncheck all under-13 brackets (`Under 5`, `6–8`, `9–12`), select `18 and over`, save, and send the queued update for review inside `Publishing overview`."
      }
    ],
    relatedBlogSlugs: [
      "advertising-id-admob-families-policy-closed-testing",
      "pre-flight-checklist-before-starting-14-day-google-play-closed-test",
      "google-play-closed-testing-review-time-and-production-approval-timeline"
    ]
  },
  {
    slug: "vpn-and-exact-alarm-special-access",
    canonicalPath: "/declarations/vpn-and-exact-alarm-special-access",
    consoleLocation: "Monitor & improve -> Policy -> App content -> Special app access",
    mandatoryFor: "Conditional (Apps Declaring VpnService, USE_EXACT_ALARM, or High-Risk Permissions)",
    accountRequirement: "D-U-N-S Organization Required for Regulated Tiers",
    title: "Google Play VPN Service & USE_EXACT_ALARM Special App Access Declaration Guide",
    subtitle:
      "Resolve instant Play Console blocks triggered by `android.net.VpnService`, `USE_EXACT_ALARM`, `MANAGE_EXTERNAL_STORAGE`, and `QUERY_ALL_PACKAGES` permissions in Android 14–16 App Bundles.",
    metaTitle: "Google Play VpnService & USE_EXACT_ALARM Policy Guide — GOOtester",
    metaDescription:
      "Resolve Google Play Console VpnService and USE_EXACT_ALARM special app access blocks. Swap restricted exact alarms for WorkManager or SCHEDULE_EXACT_ALARM.",
    directAnswer:
      "Google Play restricts high-privilege OS capabilities under Special App Access strictly to verified core-purpose applications. `android.net.VpnService` requires a verified D-U-N-S Organization account and core VPN/security functionality, while `USE_EXACT_ALARM` is limited exclusively to alarm clock, timer, and calendar apps — requiring all other apps to use `WorkManager` or `SCHEDULE_EXACT_ALARM`.",
    whoMustDeclare: [
      "Dedicated consumer VPN clients, enterprise Zero-Trust tunnels, and approved parental/firewall security apps (`VpnService` — Organization only)",
      "Dedicated alarm clocks, kitchen/workout countdown timers, and primary calendar apps (`USE_EXACT_ALARM`)",
      "Notification/reminder apps where Flutter (`flutter_local_notifications`) or React Native plugins injected `USE_EXACT_ALARM` by mistake",
      "File managers, antivirus scanners, or launcher apps requesting `MANAGE_EXTERNAL_STORAGE` or `QUERY_ALL_PACKAGES`"
    ],
    stepByStepAnswers: [
      {
        title: "Scan your merged `.aab` manifest for restricted Special Access permissions",
        detail:
          "Run `bundletool dump manifest --bundle=app-release.aab | grep -E 'USE_EXACT_ALARM|BIND_VPN_SERVICE|MANAGE_EXTERNAL_STORAGE|QUERY_ALL_PACKAGES'` before uploading to Play Console."
      },
      {
        title: "Replace `USE_EXACT_ALARM` with `WorkManager` or user-granted `SCHEDULE_EXACT_ALARM` on non-clock apps",
        detail:
          "Habit trackers, fasting reminders, medication logs, and todo apps are NOT permitted to declare `USE_EXACT_ALARM` unless calendar/alarm is the sole core purpose; remove `USE_EXACT_ALARM` via `tools:node=\"remove\"` and use `SCHEDULE_EXACT_ALARM` or inexact alarms."
      },
      {
        title: "Verify D-U-N-S Organization account & encryption standards before declaring `VpnService`",
        detail:
          "Personal Play Console accounts cannot publish `VpnService` apps. Verified organizations must encrypt tunnel traffic end-to-end, obey Data Safety disclosures, and never manipulate ads or monetize redirected user traffic."
      },
      {
        title: "Supersede older `.aab` builds across ALL tracks after removing restricted permissions",
        detail:
          "If an earlier `versionCode 1` on `Internal testing` or `Closed testing` contained `USE_EXACT_ALARM`, roll out a clean `versionCode 2` across every affected track so Play Console clears the Special Access blocker."
      }
    ],
    commonRejectionTraps: [
      {
        title: "Declaring `USE_EXACT_ALARM` in a habit tracker, daily quote app, or water reminder",
        detail:
          "Google Play strictly denies `USE_EXACT_ALARM` for general daily reminder notifications; non-alarm apps must degrade gracefully to `AlarmManager.setAndAllowWhileIdle` or user-authorized `SCHEDULE_EXACT_ALARM`."
      },
      {
        title: "Using local loopback `VpnService` inside an indie ad-blocker or screen-time tracker on a Personal account",
        detail:
          "Even local DNS filtering via `VpnService` invokes `android.permission.BIND_VPN_SERVICE`, triggering Google's VPN core-purpose and mandatory Organization account enforcement."
      },
      {
        title: "Bundling `QUERY_ALL_PACKAGES` just to check if WhatsApp or Instagram is installed",
        detail:
          "Android 11+ (`API 30+`) requires using targeted `<queries><package android:name=\"...\" /></queries>` manifest declarations instead of broad `QUERY_ALL_PACKAGES`."
      }
    ],
    sections: [
      {
        heading: "Fixing the #1 Flutter & Expo Notification Blocker: `USE_EXACT_ALARM`",
        paragraphs: [
          "Introduced in Android 13 (`API 33`) and strictly policed across Android 14–16 (`API 34–36`), `android.permission.USE_EXACT_ALARM` grants unrevokable exact-second wakeups without prompting the user. Because unrestricted wakeups ruin standby battery life, Google Play limits `USE_EXACT_ALARM` exclusively to apps whose **primary identity** is an alarm clock, countdown timer, or calendar.",
          "Whenever a habit tracker, prayer reminder, study flashcard app, or hydration logger bundles `USE_EXACT_ALARM` (frequently copied from outdated `flutter_local_notifications` or `notifee` READMEs), Play Console blocks the upload until a Special Access declaration is approved — and then rejects the declaration because the app isn't an alarm clock! Stripping `USE_EXACT_ALARM` and switching to `SCHEDULE_EXACT_ALARM` (checking `AlarmManager.canScheduleExactAlarms()` at runtime) or `WorkManager` resolves the block permanently."
        ],
        bullets: [
          "Remove `<uses-permission android:name=\"android.permission.USE_EXACT_ALARM\" tools:node=\"remove\" />` for non-clock apps.",
          "Use `<queries>` package/intent elements instead of `QUERY_ALL_PACKAGES` for app-to-app sharing.",
          "Use Android's Storage Access Framework (`SAF`) or system Photo Picker instead of `MANAGE_EXTERNAL_STORAGE`."
        ]
      },
      {
        heading: "Why VPN & Tunneling Apps Require Verified D-U-N-S Organizations",
        paragraphs: [
          "Because `VpnService` can inspect and route every network packet leaving an Android handset, Google Play classifies VPN apps among its highest-trust categories alongside clinical health and regulated finance. Individual personal Play Console accounts are blocked from publishing apps utilizing `VpnService`; developers building legitimate WireGuard, OpenVPN, or enterprise SASE clients must register a verified D-U-N-S Organization developer account.",
          "For non-VPN apps preparing for 14-day closed testing on personal accounts via GOOtester ($6 Basic, $12 Standard, $20 Premium), auditing your merged manifest for stray Special Access permissions before Day 1 guarantees your initial `.aab` enters Closed Testing cleanly without multi-week policy appeals."
        ],
        bullets: [
          "Audit all high-risk permissions pre-submission with `/tools/play-console-app-content-declaration-finder`.",
          "Overwrite any legacy `Draft` or `Internal testing` bundle still carrying a removed Special Access permission.",
          "Verify background scheduling reliability on Android 15/16 via GOOtester's separate ARM64 ADB QA (Standard/Premium)."
        ]
      }
    ],
    faqs: [
      {
        question: "Is `SCHEDULE_EXACT_ALARM` allowed in reminder or workout apps without a Play Console declaration?",
        answer:
          "Yes! Unlike `USE_EXACT_ALARM`, `android.permission.SCHEDULE_EXACT_ALARM` is user-revocable in Android System Settings (`Alarms & reminders`) and does NOT trigger Play Console's restricted `USE_EXACT_ALARM` core-purpose block — just check `canScheduleExactAlarms()` before scheduling."
      },
      {
        question: "Why does Play Console still flag `QUERY_ALL_PACKAGES` when it isn't in my `AndroidManifest.xml`?",
        answer:
          "Older payment, fraud-detection, or social-share SDKs sometimes declare `QUERY_ALL_PACKAGES` inside their library AAR manifest. Add `<uses-permission android:name=\"android.permission.QUERY_ALL_PACKAGES\" tools:node=\"remove\" />` to strip it during Gradle manifest merging."
      },
      {
        question: "Can I test a `VpnService` app on a Personal account using Closed Testing first?",
        answer:
          "No — Google Play enforces `VpnService` organization-account eligibility across Play-distributed tracks, so corporate VPN products should be created directly inside a verified D-U-N-S Organization Play Console account."
      }
    ],
    relatedBlogSlugs: [
      "restricted-categories-health-finance-vpn-closed-testing",
      "google-play-data-safety-permissions-policy-rejections-guide",
      "google-play-personal-vs-organization-developer-account-duns"
    ]
  },
  ...WAVE8_DECLARATIONS
]);

/* ============================================================================
 * 2. WAVE 7 INTERACTIVE DEVELOPER TOOLS (4 ITEMS)
 * ========================================================================== */

export const WAVE7_FREE_TOOLS = deepFreeze([
  {
    slug: "google-play-pre-submission-readiness-audit",
    title: "Google Play 25-Point Pre-Submission & Production Readiness Scorer",
    shortTitle: "25-Point Readiness Scorer",
    subtitle:
      "Run a weighted 25-point preflight audit across binary engineering (`API 35/36`, `16 KB` ELF alignment, R8 symbols), App Content compliance, Closed Testing track hygiene, and Production Access evidence.",
    metaTitle:
      "Google Play 25-Point Pre-Submission Readiness Scorer — GOOtester",
    metaDescription:
      "Free 25-point Google Play pre-submission readiness audit. Score API 35/36 AAB hygiene, App Content URLs, 12-tester quorum, and Production Access evidence.",
    badge: "Readiness Audit",
    canonicalPath: "/tools/google-play-pre-submission-readiness-audit",
    directAnswer:
      "Most Google Play rejections stem from preventable configuration mismatches across four independent gates: binary ABI/SDK compliance, App Content policy URLs, Closed Testing track visibility, and iterative Production Access documentation. This browser-local 25-point readiness scorer evaluates every technical checkpoint before you start Day 1 or submit for Production review.",
    howToSteps: [
      {
        title: "Audit Gate 1: Binary & Signing Hygiene (7 Engineering Checkpoints)",
        detail:
          "Verify `targetSdk >= 35`, `16 KB (0x4000)` ELF native library alignment, R8 `mapping.txt` upload, Play App Signing SHA-1/SHA-256 OAuth registration, zero `com.example.*` package IDs, and zero hardcoded client API keys."
      },
      {
        title: "Audit Gate 2: App Content & Store Listing Compliance (7 Policy Checkpoints)",
        detail:
          "Confirm live HTTPS Privacy Policy (`200 OK`), dual-surface Web + In-App Account Deletion (if auth exists), static `App access` reviewer credentials (`support@example.com`), Data Safety SDK parity, `AD_ID` sync, and Target Audience (`18+` for general apps)."
      },
      {
        title: "Audit Gate 3: Closed Testing Track & Publishing Overview (6 Quorum Checkpoints)",
        detail:
          "Check that your release sits on an approved `Closed testing` track (never `Internal testing`), `gootester-community@googlegroups.com` is saved, 170+ countries are enabled, `Publishing overview` holds zero queued edits, and License Testing covers paid SKUs."
      },
      {
        title: "Audit Gate 4: Production Access Evidence Lineage (5 Review Checkpoints)",
        detail:
          "Score your cohort buffer (`>= 12` opted-in for 14 consecutive UTC days, ideally 15–25 testers), multi-build `versionCode` cadence (`2–3` releases), Android Vitals `< 1.09%` crash / `< 0.47%` ANR rates, and specific 3-question answers."
      }
    ],
    guideSections: [
      {
        heading: "Why Sequential Guessing Wastes Weeks in Google Play Console",
        paragraphs: [
          "First-time Android publishers frequently treat Google Play submission like compiler errors — fixing one rejection, waiting four days for re-review, hitting a second rejection in Data Safety, waiting four more days, and then discovering their Closed Testing opt-in URL returns HTTP 404 because country availability was never saved. Four sequential round-trips easily burn three calendar weeks before Day 1 of the 14-day closed test even begins.",
          "Evaluating all 25 engineering, policy, track, and telemetry checkpoints in a single deterministic pass compresses those hidden round-trips to zero. Every checkpoint in this scorer maps directly to an actual Google Play automated ingestion validator, App Content review rule, or Production Access human review signal.",
          "Remember that Google Play alone grants or denies Production Access, and GOOtester's 14-to-24-day human campaign clock starts only after your Closed Testing track and `gootester-community@googlegroups.com` Google Group setup pass verification — making pre-Day-1 readiness your highest-leverage time saver."
        ],
        bullets: [
          "Clear all 7 Binary & 7 App Content items BEFORE uploading your first Closed Testing `.aab`.",
          "Flush `Publishing overview` immediately after editing Testers, Countries, or Store Listing fields.",
          "Export your 25-point Markdown readiness report into your repository's `RELEASE_CHECKLIST.md`."
        ]
      },
      {
        heading: "Distinguishing Hard Upload Blockers From Day-15 Review Rejections",
        paragraphs: [
          "Not all 25 readiness items fail at the same stage. Hard ingestion blockers — such as `targetSdk < 35`, duplicate `versionCode`, debug keystore signatures, or `AD_ID` manifest declaration mismatches — halt `.aab` upload instantaneously inside Play Console. Policy blockers — such as OTP-locked `App access` logins, missing `/delete-account` web links, or accidental Under-13 Families selection — fail 2 to 5 days later during track review.",
          "The subtlest category is **Day-15 Production Access rejection risk**: your Closed Testing track goes live cleanly, 12 volunteers opt in, 14 days elapse, and then a human reviewer rejects Production Access with `More testing required` because `versionCode 1` never received a single bug-fix update or startup crashes breached Android Vitals (`>= 1.09%`).",
          "Scoring Gate 4 *before* and *during* your 14-day window ensures you actively ship `versionCode 2` and `versionCode 3` based on real human feedback rather than treating Closed Testing as an idle countdown timer."
        ],
        bullets: [
          "Stage 1 (Upload): Blocked instantly by `versionCode`, signing certificate, or `targetSdk` errors.",
          "Stage 2 (Track Review): Blocked in 1–7 days by broken `App access`, Data Safety, or Minimum Functionality defects.",
          "Stage 3 (Production Review): Evaluated after 14 consecutive days on engagement, `versionCode` iteration, and Vitals stability."
        ]
      },
      {
        heading: "Combining Human Cohort Buffers with Isolated ARM64 Hardware Telemetry",
        paragraphs: [
          "To maximize Gate 3 and Gate 4 readiness without muddying data provenance, pair a buffered human closed-testing cohort — 12 testers on GOOtester Basic ($6), 15 testers + 2 buffer days on Standard ($12), or 25 testers + 3 buffer days on Premium ($20) — with isolated physical-device ARM64 ADB QA (included in Standard and Premium).",
          "Human testers validate onboarding clarity, edge-to-edge UI tap targets, and real user flows on Google Play builds, while separate physical-device ADB diagnostics measure RAM PSS (`dumpsys meminfo`), UI frame pacing (`dumpsys gfxinfo`), and zero-crash `logcat` stability without ever inflating human headcount."
        ],
        bullets: [
          "Target `0` crashes and `0` ANRs across both Play Pre-Launch Reports and physical ARM64 ADB QA.",
          "Maintain `+3` (`N = 15`) or `+13` (`N = 25`) human tester headroom above Google's 12-tester floor.",
          "Keep human feedback and automated ADB metrics strictly separated in your Production Access answers."
        ]
      }
    ],
    faqs: [
      {
        question: "Does scoring 25/25 on this preflight audit guarantee Google Play Production Access?",
        answer:
          "No external tool or vendor can guarantee Google Play approval, because Google LLC independently evaluates every app's content compliance, tester engagement, and technical quality. Scoring 25/25 systematically eliminates the known self-inflicted configuration, policy, and stability errors that cause avoidable rejections."
      },
      {
        question: "When should I run this 25-point audit — before Closed Testing or before Production Access?",
        answer:
          "Run Gates 1–3 before starting Day 1 of Closed Testing so your initial release and opt-in link launch cleanly on the first review pass, then re-run Gate 4 on Day 12–14 before submitting your Production Access questionnaire."
      },
      {
        question: "Does this readiness tool transmit my package ID or audit answers to a server?",
        answer:
          "No. Scoring and Markdown checklist export execute 100% client-side in your browser memory with zero network calls or local storage persistence."
      }
    ],
    relatedBlogSlugs: [
      "pre-flight-checklist-before-starting-14-day-google-play-closed-test",
      "how-to-answer-google-play-production-access-3-mandatory-questions",
      "android-vitals-crash-rate-anr-thresholds-production-access"
    ]
  },
  {
    slug: "android-developer-verification-2027-checker",
    title: "Android Developer Verification (2026–2027 Mandate) Impact & Country Checker",
    shortTitle: "2027 Dev Verification Checker",
    subtitle:
      "Check how Google's Certified Android OS Developer Verification mandate (Sept 2026 in Brazil, Indonesia, Singapore & Thailand; global rollout in 2027) affects your Play Store, APK sideloading, CI test builds, and D-U-N-S requirements.",
    metaTitle:
      "Android Developer Verification 2026–2027 Mandate Checker — GOOtester",
    metaDescription:
      "Check how Google's 2026–2027 Certified Android Developer Verification mandate impacts Play Store apps, sideloaded APKs, SHA-256 keys, and regional rollouts.",
    badge: "2027 Mandate",
    canonicalPath: "/tools/android-developer-verification-2027-checker",
    directAnswer:
      "Google's Android Developer Verification policy requires every developer distributing apps on Certified Android devices — whether through Google Play, third-party app stores, or direct HTTPS APK sideloading — to verify legal identity and register package names plus SHA-256 signing keys, enforcing blocks starting September 2026 in Brazil, Indonesia, Singapore, and Thailand before global expansion in 2027.",
    howToSteps: [
      {
        title: "Select your distribution channels (Google Play Store, Direct APK / Enterprise, or Both)",
        detail:
          "Indicate whether you distribute exclusively through Google Play Console, ship direct downloadable APKs / alternative app stores, or run local `adb install` debug builds for students and hobbyists."
      },
      {
        title: "Select your target user regions and developer entity type (Individual vs. Organization)",
        detail:
          "Check whether your audience includes Phase-1 enforcement countries (Brazil, Indonesia, Singapore, Thailand — September 2026) or global Certified Android markets (2027+), and whether you hold a D-U-N-S number."
      },
      {
        title: "Review your exact KYC, Package Registration, and SHA-256 Key Binding checklist",
        detail:
          "See whether your existing verified Google Play Console account already satisfies Play-distributed requirements versus when you must register off-Play `applicationId` + signing certificate digests in the Android Developer Console."
      },
      {
        title: "Verify Closed Testing vs. Sideloading trade-offs for pre-release beta distribution",
        detail:
          "Compare why routing beta builds through Google Play Closed Testing (`gootester-community@googlegroups.com`) avoids OS-level unverified-APK install blocks while simultaneously fulfilling the 12-tester, 14-day Production gate."
      }
    ],
    guideSections: [
      {
        heading: "What Changes Under Certified Android Developer Verification in 2026 & 2027",
        paragraphs: [
          "Historically, developer identity verification (government photo ID, proof of address, phone/email verification, and D-U-N-S numbers for organizations) applied only when publishing inside **Google Play Console**, while direct APK sideloading outside the Play Store required only clicking through an 'Install unknown apps' warning. To combat banking trojans and impersonation malware across Southeast Asia and Latin America, Google extended identity and signing-key verification directly into the **Certified Android OS installation flow**.",
          "Under the phased rollout timeline, Certified Android devices (devices shipping with Google Play Services and Google Play Protect) begin blocking installations of apps from unverified developers in **Brazil, Indonesia, Singapore, and Thailand starting September 2026**, followed by **global enforcement across Certified Android devices in 2027**.",
          "Crucially, verification outside Google Play checks **who** signed the binary (`applicationId` ownership + cryptographic SHA-256 signing certificate linked to a verified legal identity) — without requiring Google Play content review for off-Play distribution, and while preserving `adb install` local debugging workflows for development."
        ],
        bullets: [
          "Play Store Publishers: Completing full identity/D-U-N-S verification in Google Play Console + Play App Signing already covers your Play-distributed `.aab` releases.",
          "Direct APK / Off-Play Publishers: Must verify identity and register `applicationId` + release keystore SHA-256 fingerprints in Google's Android Developer Console.",
          "Phase-1 Enforcement Markets (Sept 2026): Brazil (`BR`), Indonesia (`ID`), Singapore (`SG`), and Thailand (`TH`), expanding worldwide in 2027."
        ]
      },
      {
        heading: "Why 'Just Email Testers an Unsigned APK' No Longer Works for Regional Betas",
        paragraphs: [
          "Many indie teams previously skipped Google Play tracks during early QA by posting raw `app-release.apk` links in Telegram groups or Discord servers across Indonesia, Brazil, or India. Under Certified Android Developer Verification, sending an unregistered APK signed with an ad-hoc laptop keystore to beta users in enforced countries results in hard OS-level installation blocks.",
          "Even more importantly for personal Play Console accounts, zero installs via emailed APKs or Firebase App Distribution ever count toward Google Play's mandatory **12-tester, 14-consecutive-day Closed Testing** Production Access requirement! Only testers opting in and installing from an approved Google Play Closed Testing track increment your Play Console readiness counter.",
          "Routing pre-production beta cohorts through Google Play's official Closed Testing track (`gootester-community@googlegroups.com`) solves both mandates in a single pipeline: binaries are signed by your verified Play App Signing certificate (trusted automatically by Certified Android OS worldwide) AND advance your 14-day Production Access clock."
        ],
        bullets: [
          "Firebase App Distribution & raw APK links do NOT count toward the 12-tester, 14-day Play Console gate.",
          "Play App Signing binaries installed via Closed Testing automatically carry verified developer provenance on Certified Android.",
          "Never lose or leak your off-Play or upload keystore — back up SHA-256 digests in encrypted offline vaults."
        ]
      },
      {
        heading: "Aligning Legal Name, Google Payments Profile, and D-U-N-S Early",
        paragraphs: [
          "Whether verifying inside Google Play Console or the standalone Android Developer Console for off-Play APKs, identity rejections almost always trace back to character-level discrepancies between your Google Payments profile, your government-issued ID, and (for companies) Dun & Bradstreet D-U-N-S records.",
          "Complete developer verification weeks ahead of your launch schedule so KYC document reviews never bottleneck your 14-day GOOtester human closed test ($6 Basic, $12 Standard, or $20 Premium)."
        ],
        bullets: [
          "Match your Google Payments legal name and street address character-for-character against your passport/ID and bank statement.",
          "Student and hobbyist accounts without commercial monetization have dedicated streamlined registration tiers for non-commercial testing.",
          "See `/errors/developer-identity-payments-profile-name-mismatch` if verification rejects your uploaded ID."
        ]
      }
    ],
    faqs: [
      {
        question: "If my app is already verified and published through Google Play Console, do I need to verify twice?",
        answer:
          "For apps distributed through Google Play, completing Play Console's mandatory Developer Account Verification (identity, address, phone/email, and D-U-N-S for organizations) alongside Play App Signing satisfies Play distribution verification. You only need additional package-key registration if you also distribute separately signed APKs outside Google Play."
      },
      {
        question: "Does the 2026–2027 Android Developer Verification rule replace the 12-tester, 14-day Closed Testing rule?",
        answer:
          "No. Android Developer Verification confirms legal identity and cryptographic signing ownership across Certified Android devices, whereas Google Play's 12-tester, 14-consecutive-day Closed Testing rule remains a separate pre-production quality requirement for personal Google Play Console accounts."
      },
      {
        question: "Can I still install debug builds onto my own phone over USB `adb install` while coding?",
        answer:
          "Yes. Local developer debugging via Android Studio and `adb` on USB/wireless-debugging-enabled test devices remains supported so engineers can iterate locally without registering every throwaway scratch package."
      }
    ],
    relatedBlogSlugs: [
      "google-play-account-verification-deadlines-identity-duns-checklist",
      "google-play-personal-vs-organization-developer-account-duns",
      "zero-credential-security-never-share-play-console-login-or-keystore"
    ]
  },
  {
    slug: "play-console-app-content-declaration-finder",
    title: "Google Play Console App Content Declaration Finder & Policy Wizard",
    shortTitle: "App Content Declaration Finder",
    subtitle:
      "Select your Android app's features (login, AI prompts, chat/UGC, AdMob, fitness logs, notifications, civic info) to generate your exact list of mandatory Play Console App Content declarations, D-U-N-S flags, and required public URLs.",
    metaTitle:
      "Play Console App Content Declaration Finder Wizard — GOOtester",
    metaDescription:
      "Interactive Google Play Console App Content declaration finder. Map login, AI, AdMob, UGC, health, and finance features to mandatory forms and HTTPS URLs.",
    badge: "Policy Wizard",
    canonicalPath: "/tools/play-console-app-content-declaration-finder",
    directAnswer:
      "Google Play Console gates every Closed Testing and Production release behind up to 14 distinct App Content questionnaires under Policy and Programs. This interactive declaration finder maps your app's exact SDKs, authentication flows, permissions, and product category into required Console forms, mandatory public HTTPS URLs, and D-U-N-S organization account alerts.",
    howToSteps: [
      {
        title: "Toggle your app's authentication, monetization, AI, and social capabilities",
        detail:
          "Select whether your app supports user sign-in (OAuth/Email/OTP), generative AI outputs, user-to-user chat/UGC, AdMob/analytics SDKs, fitness/wellness tracking, budgeting, or public government data."
      },
      {
        title: "Toggle any OS-level manifest permissions (`FOREGROUND_SERVICE_*`, `AD_ID`, `Health Connect`, `Exact Alarm`)",
        detail:
          "Check permissions present in your merged `AndroidManifest.xml` to see which conditional Special App Access or video-demonstration forms Play Console will unlock upon `.aab` ingestion."
      },
      {
        title: "Inspect your personalized Baseline + Conditional App Content Checklist",
        detail:
          "Review every mandatory universal form (Privacy Policy, App Access, Ads, Content Rating, Target Audience, Data Safety, Government, Financial, Health) plus conditional forms (CSAE, AI Content, FGS Video, Special Access)."
      },
      {
        title: "Jump directly to deep-dive step-by-step guides inside `/declarations/:slug`",
        detail:
          "Follow each linked declaration guide to prepare required static HTTPS pages (`/privacy`, `/delete-account`, `/child-safety`), demo credentials, or video walkthroughs before uploading your `.aab`."
      }
    ],
    guideSections: [
      {
        heading: "Universal Baseline Declarations vs. Bytecode-Triggered Conditional Tasks",
        paragraphs: [
          "Why do some App Content tasks appear immediately when you create an empty app in Google Play Console, while four new tasks suddenly pop into your queue ten seconds after you upload `app-release.aab`? Play Console splits App Content enforcement into two layers: **Universal Baseline Declarations** required of 100% of apps, and **Conditional Declarations** triggered dynamically by your Store Category or merged `AndroidManifest.xml` / DEX bytecode.",
          "Every app on Google Play must complete Privacy Policy, App Access, Ads, Content Rating (IARC), Target Audience & Content, News Apps, Data Safety, Government Apps, Financial Features, and Health Apps — even if your answer on the last three is 'No / None'.",
          "Then, as soon as you upload an `.aab` targeting API 33–36, Play Console scans your manifest permissions and unlocks Advertising ID (`AD_ID`), Foreground Service Permissions (`FOREGROUND_SERVICE_*` + video URL), Child Safety Standards (`CSAE` for social/dating categories), or Special App Access (`USE_EXACT_ALARM`, `VpnService`, `READ_MEDIA_IMAGES`)."
        ],
        bullets: [
          "10 Universal Forms: Required even for a 100% offline single-screen calculator.",
          "Manifest Triggers: `AD_ID`, `FOREGROUND_SERVICE_*`, `USE_EXACT_ALARM`, `Health Connect`, and `READ_MEDIA_*`.",
          "Category/Feature Triggers: Child Safety Standards (`CSAE`), AI-Generated Content reporting, and News publisher verification."
        ]
      },
      {
        heading: "Catching D-U-N-S Organization Account Locks Before Writing Code",
        paragraphs: [
          "Nothing hurts solo indie momentum worse than spending six weeks building a WireGuard VPN wrapper, a Bluetooth ECG monitor, or a peer-to-peer wallet on a $25 Personal Play Console account, only to discover inside `App content` that Google Play prohibits individual accounts from publishing in that regulated vertical.",
          "Running this Declaration Finder during sprint planning flags **Organization-Only** capabilities immediately — specifically `android.net.VpnService` apps, regulated clinical/medical-device health categories, and regulated banking/loan/crypto exchange financial tiers — so solo developers can either scope their MVP strictly to allowed personal wellness/manual-budgeting tiers or incorporate and obtain a D-U-N-S Organization account upfront."
        ],
        bullets: [
          "Personal Account Allowed: General wellness/fitness loggers, manual expense calculators, AI productivity tools, games, and social apps.",
          "D-U-N-S Organization Required: `VpnService` apps, clinical/diagnostic medical apps, and regulated banking/lending/crypto exchanges.",
          "Verify every nuance inside the 10-part `/declarations` encyclopedia before cutting `versionCode 1`."
        ]
      },
      {
        heading: "Preventing Mid-Test App Content Rejections During 14-Day Closed Testing",
        paragraphs: [
          "Whenever you modify an App Content declaration — or whenever uploading `versionCode 2` adds a new permission that triggers an uncompleted declaration — Play Console holds track rollouts until the new declaration passes review via `Publishing overview`.",
          "Completing all baseline and conditional declarations cleanly before Day 1 ensures your GOOtester human closed test ($6 Basic, $12 Standard, $20 Premium; service clock starting strictly after verified `gootester-community@googlegroups.com` setup) runs smoothly from Day 1 through Production Access."
        ],
        bullets: [
          "Host `/privacy`, `/delete-account`, and (for social apps) `/child-safety` on fast static HTTPS pages (`200 OK`).",
          "Seed static OTP-free demo credentials (`support@example.com`) whenever any login wall exists.",
          "Check `Publishing overview` after saving every single App Content form."
        ]
      }
    ],
    faqs: [
      {
        question: "Why won't Play Console let me click 'Roll out to Closed Testing' even after uploading an `.aab`?",
        answer:
          "Google Play keeps release rollout disabled until every mandatory item inside `Monitor & improve -> Policy -> App content` (plus `Main store listing` and `Countries / regions`) transitions from `Needs attention` to `Completed`."
      },
      {
        question: "Does Closed Testing enforce the exact same App Content rules as Production?",
        answer:
          "Yes! Unlike Internal Testing, Closed Testing releases undergo automated and human Google Play policy review against all App Content declarations (Data Safety, App Access, Target Audience, Permissions, Health/Finance) before external testers can opt in."
      },
      {
        question: "Where do I go if an App Content task stays stuck on an old removed permission?",
        answer:
          "Check `App bundle explorer` and every track (`Internal`, `Closed`, `Open`): if an older `versionCode` carrying the removed permission is still active on Internal Testing, supersede that track with your newer clean `.aab`."
      }
    ],
    relatedBlogSlugs: [
      "google-play-data-safety-permissions-policy-rejections-guide",
      "restricted-categories-health-finance-vpn-closed-testing",
      "pre-flight-checklist-before-starting-14-day-google-play-closed-test"
    ]
  },
  {
    slug: "aab-version-code-abi-scheme-calculator",
    title: "Android AAB versionCode Monotonic Calculator & ABI / Form-Factor Scheme Planner",
    shortTitle: "versionCode & ABI Calculator",
    subtitle:
      "Calculate collision-free Android `versionCode` integers (`<= 2,100,000,000`) across CI/CD runs, multi-track Closed Testing updates, Wear OS / Android TV companion bundles, and Flutter `+buildNumber` / Expo `eas.json` schemas.",
    metaTitle:
      "Android AAB versionCode & Multi-Track Calculator — GOOtester",
    metaDescription:
      "Free Android AAB versionCode calculator. Prevent duplicate versionCode Play Console upload errors across Closed Testing, CI runs, Wear OS, and Flutter/Expo.",
    badge: "Build Engineering",
    canonicalPath: "/tools/aab-version-code-abi-scheme-calculator",
    directAnswer:
      "Google Play requires every uploaded `.aab` across all tracks to carry a strictly unique positive 32-bit integer `versionCode` capped at `2,100,000,000` (never Unix epoch seconds, which overflow `INT32_MAX`). This calculator generates monotonic CI-safe `versionCode` formulas for single-binary Android apps, multi-form-factor Wear OS/TV releases, Flutter `pubspec.yaml`, and Expo EAS.",
    howToSteps: [
      {
        title: "Enter your semantic `versionName` (`MAJOR.MINOR.PATCH`), CI build counter, and target form factors",
        detail:
          "Input your current release version (for example `1.2.4`), optional GitHub Actions `$GITHUB_RUN_NUMBER` offset, and whether you ship a single universal `.aab` or separate Phone + Wear OS + Android TV bundles."
      },
      {
        title: "Validate `2,100,000,000` ceiling headroom and multi-track shadowing rules",
        detail:
          "Verify your integer stays safely below Play Console's `2100000000` hard cap (avoiding `YYYYMMDDHHmm` 12-digit timestamp overflows!) and exceeds the highest historical `versionCode` ever uploaded to Internal or Closed Testing."
      },
      {
        title: "Copy ready-to-paste `build.gradle.kts`, `pubspec.yaml`, or `eas.json` snippets",
        detail:
          "Export deterministic version formulas for Native Kotlin/Compose (`MAJOR * 1000000 + MINOR * 10000 + PATCH * 100 + PATCH_BUILD`), Flutter `--build-number`, or Expo `appVersionSource: \"remote\"`."
      },
      {
        title: "Plan your Day-1, Day-5, and Day-10 Closed Testing `versionCode` iteration sequence",
        detail:
          "Map out 3 clean monotonic builds across your 14-day GOOtester campaign and generate the matching `/api/v1/ci/release` webhook payload (`gt_live_example_token_12345`) for automated evidence tracking."
      }
    ],
    guideSections: [
      {
        heading: "Why Android `versionCode` Overflows and Collisions Break CI/CD Pipelines",
        paragraphs: [
          "Inside Google Play Console, `versionName` (`\"1.0.2-beta\"`) is purely cosmetic display text ignored by Android's `PackageManager`, whereas `versionCode` is an immutable, workspace-global integer key. Once `versionCode 10` is uploaded to *any* track (even a discarded `Internal testing` draft that you deleted before publishing!), `versionCode 10` is burned forever for that `applicationId`.",
          "Two classic bugs break automated CI builds every week. First, vibe-coded CI scripts set `versionCode = $(date +%s)` (Unix epoch seconds, currently `~1,795,000,000` and climbing toward `2,100,000,000`) or `YYYYMMDDHH` (`2026112606`, which is `2.026 billion` — perilously close to Play Console's **`2,100,000,000` maximum limit**, and `YYYYMMDDHHmm` `202611260650` instantly crashes Gradle with a 32-bit signed integer overflow!).",
          "Second, developers shipping a single modern Android App Bundle (`.aab`) copy obsolete 2017 Stack Overflow snippets multiplying `versionCode` by per-ABI prefixes (`1` for `armeabi-v7a`, `2` for `arm64-v8a`). With Play App Signing and `.aab` bundles, Google generates ABI split APKs automatically from **one single `versionCode`** — ABI prefix multipliers are only needed if you still maintain separate multi-APK artifacts or separate Wear OS / Android TV companion bundles!"
        ],
        bullets: [
          "Play Console hard ceiling: `versionCode <= 2,100,000,000` (signed 32-bit `INT_MAX` is `2,147,483,647`).",
          "Never use `YYYYMMDDHHmm` timestamps — use structured semantic encoding (`MAJOR * 100000 + MINOR * 1000 + PATCH * 10 + REV`) or monotonic CI counters.",
          "Single `.aab` covers `arm64-v8a`, `armeabi-v7a`, and `x86_64` automatically under one `versionCode`."
        ]
      },
      {
        heading: "Multi-Track Shadowing: Internal vs. Closed vs. Wear OS Form Factors",
        paragraphs: [
          "Android devices install the highest `versionCode` entitled to the signed-in Google account. If you upload `versionCode 50` to `Internal testing` for yourself and leave `versionCode 12` on `Closed testing` for your 15 external testers, any account enrolled in *both* tracks receives `versionCode 50` — whereas promoting Closed Testing to Production later requires understanding which binary supersedes which.",
          "If your `applicationId` also publishes a standalone **Wear OS** watch bundle or **Android TV** bundle alongside your phone `.aab`, assign clean leading-digit form-factor prefixes (for example `10010200` for Phone/Tablet `1.2.0` and `20010200` for Wear OS `1.2.0`) so watch updates and phone updates never collide in Play Console's global version table."
        ],
        bullets: [
          "Phone/Tablet universal `.aab` prefix scheme: `1_XX_YY_ZZ` (supports up to v99.99.99 with zero overflow risk).",
          "Wear OS companion `.aab` prefix scheme: `2_XX_YY_ZZ` (independent monotonic lane).",
          "In Flutter, `version: 1.2.0+10200` sets `versionName = \"1.2.0\"` and `versionCode = 10200`."
        ]
      },
      {
        heading: "Structuring a 3-Release Cadence Across Your 14-Day Closed Test",
        paragraphs: [
          "Shipping monotonic updates (`versionCode 100` on Day 1 -> `versionCode 101` on Day 5 -> `versionCode 102` on Day 10) on the same Closed Testing track never resets Google Play's 14-day consecutive opt-in counter. Instead, it creates concrete Play Console release history corroborating Question 2 of your Production Access submission.",
          "Pair each new `.aab` rollout with a scoped `POST https://gootester.com/api/v1/ci/release` webhook call authenticated via `gt_live_example_token_12345` so GOOtester binds human tester feedback ($6/$12/$20 one-time) and separate physical-device ARM64 ADB QA (Standard/Premium) directly to the exact `versionCode` under test."
        ],
        bullets: [
          "Day 1 (`v1.0.0`, `versionCode 100`): Baseline Closed Testing release after preflight verification.",
          "Day 5–6 (`v1.0.1`, `versionCode 101`): UX, edge-to-edge inset, and onboarding fixes from Wave-1 human feedback.",
          "Day 10–11 (`v1.0.2`, `versionCode 102`): Performance & stability polish verified by human testers and separate ARM64 ADB QA."
        ]
      }
    ],
    faqs: [
      {
        question: "What happens if I accidentally upload `versionCode 999999999` to Internal Testing?",
        answer:
          "Because Android `PackageManager` refuses downgrades and Play Console enforces monotonic ordering within tracks, any subsequent release designed to supersede `999999999` on that track must use `1000000000` or higher (up to `2100000000`). If you haven't rolled `999999999` out to Production yet, discard the draft or keep Production/Closed tracks on sane lower numbers if Internal is paused, though global uniqueness still blocks reusing exact burned integers."
      },
      {
        question: "Do I need separate ABI `versionCode` multipliers for `arm64-v8a` when uploading an `.aab`?",
        answer:
          "No! Per-ABI `versionCode` multipliers were a legacy workaround for uploading multiple standalone `.apk` files. A single Android App Bundle (`.aab`) uses one unified `versionCode`, and Google Play App Signing generates ABI-specific split APKs transparently."
      },
      {
        question: "How do I sync Expo EAS `autoIncrement` when Play Console already has manual uploads?",
        answer:
          "Set `\"appVersionSource\": \"remote\"` inside `eas.json` and run `npx eas-cli build:version:set -p android` to initialize EAS's remote counter strictly above the highest `versionCode` listed in Play Console's `App bundle explorer`."
      }
    ],
    relatedBlogSlugs: [
      "how-many-app-updates-to-ship-during-14-day-closed-testing",
      "automating-closed-testing-releases-github-actions-ci-bridge",
      "wear-os-android-tv-tablet-closed-testing-guide"
    ]
  }
]);

/* ============================================================================
 * 3. WAVE 7 AI-NATIVE & CROSS-PLATFORM FRAMEWORK PLAYBOOKS (6 ITEMS)
 * ========================================================================== */

export const WAVE7_FRAMEWORKS = deepFreeze([
  {
    slug: "replit-agent-android",
    stackName: "Replit Agent",
    badge: "Vibe Coding",
    title: "Replit Agent to Google Play Closed Testing Playbook: Exporting AABs, Secrets & 12 Testers",
    subtitle:
      "Turn a Replit Agent full-stack web or Expo prototype into a policy-compliant Android App Bundle (`.aab`), decouple ephemeral `.replit.app` dev URLs, secure server secrets, and pass 14-day closed testing.",
    metaTitle: "Replit Agent to Google Play Closed Testing Playbook — GOOtester",
    metaDescription:
      "Ship Replit Agent apps to Google Play Closed Testing. Export Capacitor or Expo AABs, lock API secrets server-side, and clear 12-tester, 14-day Play review.",
    canonicalPath: "/frameworks/replit-agent-android",
    directAnswer:
      "Shipping a Replit Agent prototype to Google Play requires exporting your frontend into a native Capacitor or Expo Android App Bundle (`.aab` targeting API 35/36), pointing API calls at an always-on production HTTPS deployment rather than sleeping `.replit.dev` preview URLs, adding offline UI handling, and completing 14-day closed testing.",
    configFile: "capacitor.config.ts & android/app/build.gradle",
    packageIdField: "appId in capacitor.config.ts",
    buildCommand: "npm run build && npx cap sync android && cd android && ./gradlew bundleRelease",
    configSnippet: {
      language: "typescript",
      filename: "capacitor.config.ts",
      code: `import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.example.replitapp",
  appName: "Example Replit App",
  webDir: "dist/public",
  // Bundle static Vite/React assets locally inside the AAB (never point server.url at .replit.dev!)
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false
  },
  plugins: {
    StatusBar: {
      overlaysWebView: true
    }
  }
};

export default config;`
    },
    gotchas: [
      {
        title: "Pointing Capacitor `server.url` at a sleeping `.replit.dev` workspace URL",
        detail:
          "Leaving `server.url` pointed at your live Replit workspace causes a blank white Chromium WebView error screen whenever your workspace container sleeps — triggering an instant Google Play 'Broken Functionality' rejection."
      },
      {
        title: "Exposing Replit Secrets inside `VITE_*` client environment variables",
        detail:
          "Any variable prefixed with `VITE_` or `EXPO_PUBLIC_` is baked directly into static JavaScript inside `assets/public/` where `jadx` or `unzip` reveals it in seconds. Keep OpenAI, Gemini, and Postgres credentials strictly inside your Express/Fastify backend deployment."
      },
      {
        title: "Express session cookies failing across Android Capacitor `https://localhost` origin",
        detail:
          "Replit Agent full-stack templates default to `express-session` cookies on the same web origin. Inside Capacitor Android (`https://localhost`), cross-origin API calls drop cookies unless `SameSite=None; Secure` + explicit CORS allowlists or Bearer token auth are configured."
      },
      {
        title: "Missing Android 15/16 edge-to-edge safe-area padding on bottom navigation bars",
        detail:
          "Web CSS built in Replit's desktop preview pane ignores `env(safe-area-inset-bottom)`, causing Android gesture bars on API 35+ phones to overlap primary submit buttons during Closed Testing."
      }
    ],
    sections: [
      {
        heading: "Decoupling Replit Full-Stack Monorepos into Local Assets + Always-On API",
        paragraphs: [
          "Replit Agent excels at scaffolding a unified React + Vite + Express + Drizzle/PostgreSQL monorepo in minutes. However, wrapping that monorepo naively as a remote URL bookmark fails Google Play's **Minimum Functionality** and **Broken Functionality** policies the moment network connectivity flickers or container cold-starts exceed timeout budgets.",
          "The durable production architecture splits deployment cleanly in two: compile your `client/` Vite build into static `dist/public` assets bundled *inside* your Capacitor `.aab` (so the app shell, navigation, and offline retry UI render instantaneously with zero network dependency), while deploying your `server/` API onto an Reserved VM / Autoscale HTTPS custom domain (`https://api.example.com`) with proper CORS and TLS.",
          "Before uploading `versionCode 1` to Play Console, verify that `applicationId` in `android/app/build.gradle` uses your permanent domain namespace (`com.example.replitapp`), set `targetSdkVersion = 35` (or `36`), sign with a backed-up upload keystore, and add `gootester-community@googlegroups.com` to your Closed Testing Google Group."
        ],
        bullets: [
          "Bundle compiled HTML/JS/CSS inside the `.aab` rather than loading remote `server.url` pages.",
          "Configure an explicit offline-detection banner and native Android hardware Back-button handler (`@capacitor/app`).",
          "Sync iterative `.aab` builds with GOOtester's `/api/v1/ci/release` webhook (`gt_live_example_token_12345`)."
        ]
      },
      {
        heading: "Authentication, Session Cookies, and Reviewer Demo Accounts",
        paragraphs: [
          "If your Replit Agent project uses Replit Auth, Passport.js session cookies, or OAuth redirects, test authentication inside a real Play-signed Android build before starting Day 1 of closed testing. Browser popups that try to redirect back to `https://*.replit.app/api/callback` strand Android users inside Chrome Custom Tabs unless wired to verified Android App Links (`/.well-known/assetlinks.json` signed with your Play App Signing SHA-256).",
          "Equally critical, provision a non-expiring static email/password demo login (`support@example.com`) seeded with realistic sample rows and submit those exact instructions under `Play Console -> App content -> App access` — plus publish both `/privacy` and `/delete-account` HTTPS pages so Data Safety passes on the first review."
        ]
      },
      {
        heading: "Validating Vibe-Coded Layouts Across Real ARM64 Phones Over 14 Days",
        paragraphs: [
          "Desktop browser previews hide mobile viewport keyboard squishing, touch-target crowding, and WebView memory spikes. Remember that GOOtester's service clock starts only after your `gootester-community@googlegroups.com` Closed Testing track setup is verified.",
          "During your 14-to-24-day window ($6 Basic for 12 human testers, $12 Standard for 15 testers + 2 buffer days + separate ARM64 ADB QA, or $20 Premium for 25 testers + 3 buffer days + separate ARM64 ADB QA), use real human tester observations alongside isolated physical-device `dumpsys meminfo` / `gfxinfo` runs to ship `versionCode 2` and `versionCode 3` with tangible UX polish."
        ]
      }
    ],
    faqs: [
      {
        question: "Can I build the signed Android `.aab` directly inside the Replit cloud container?",
        answer:
          "While small Gradle builds can run in high-memory Nix containers, Android SDK + Gradle + NDK toolchains easily exceed standard Replit RAM limits. Best practice is pushing your Replit repo to GitHub and running `./gradlew bundleRelease` locally in Android Studio or automatically inside GitHub Actions (`ubuntu-latest`)."
      },
      {
        question: "Will Google Play reject a Replit web app wrapped in Capacitor as 'WebView spam'?",
        answer:
          "Google Play approves Capacitor apps every day when they bundle assets locally, handle offline states gracefully, respect native system bars and hardware back navigation, and provide genuine standalone app utility rather than wrapping a static marketing website."
      },
      {
        question: "Do GOOtester's automated ARM64 ADB checks count toward my 12 required testers?",
        answer:
          "No. Automated physical-device ARM64 ADB diagnostics (included in Standard $12 and Premium $20) are strictly separated from your 12, 15, or 25 consented human closed testers."
      }
    ],
    relatedBlogSlugs: [
      "shipping-google-ai-studio-cursor-claude-code-apps-to-google-play",
      "capacitor-ionic-web-to-android-google-play-closed-testing",
      "securing-ai-api-keys-play-integrity-firebase-app-check"
    ]
  },
  {
    slug: "windsurf-claude-code-android",
    stackName: "Windsurf & Claude Code",
    badge: "AI Native",
    title: "Windsurf & Claude Code Android Release Playbook: Guardrails for AI-Authored AABs",
    subtitle:
      "Ship Kotlin, Flutter, and Expo Android apps written with Claude Code and Windsurf Cascade — catching hallucinated deprecated SDKs, over-broad manifest permissions, 16 KB alignment gaps, and CI release automation.",
    metaTitle: "Windsurf & Claude Code Android Google Play Guide — GOOtester",
    metaDescription:
      "Publish Windsurf and Claude Code Android apps to Google Play. Audit AI-generated manifests, enforce API 35/36 & 16 KB alignment, and automate 14-day testing.",
    canonicalPath: "/frameworks/windsurf-claude-code-android",
    directAnswer:
      "Agentic coding tools like Claude Code and Windsurf dramatically accelerate Android development, yet LLM training-cutoff habits routinely inject deprecated `targetSdk 33/34` configs, restricted manifest permissions (`READ_MEDIA_IMAGES`, `USE_EXACT_ALARM`), and 4 KB native libraries. Enforcing deterministic CLI `bundletool` audits before 14-day closed testing prevents instant Play Console rejections.",
    configFile: "CLAUDE.md / .windsurfrules & app/build.gradle.kts",
    packageIdField: "applicationId in app/build.gradle.kts",
    buildCommand: "./gradlew clean :app:bundleRelease && bundletool dump manifest --bundle=app/build/outputs/bundle/release/app-release.aab",
    configSnippet: {
      language: "markdown",
      filename: "CLAUDE.md",
      code: `# Android Google Play Release Invariants (Enforced on Every Build)
- Target SDK: compileSdk = 36, targetSdk = 35+ (edge-to-edge WindowInsets mandatory)
- Native ABI Alignment: NDK r28+ / AGP 8.5.1+ with 16 KB (0x4000) ELF LOAD alignment
- Forbidden Permissions unless explicitly approved:
  READ_MEDIA_IMAGES, READ_MEDIA_VIDEO, MANAGE_EXTERNAL_STORAGE,
  USE_EXACT_ALARM, QUERY_ALL_PACKAGES, FOREGROUND_SERVICE_DATA_SYNC
- Secrets: ZERO API keys in BuildConfig, local.properties bundled into DEX, or assets/
- Verification: Run ./gradlew lintRelease testReleaseUnitTest bundleRelease before commit`
    },
    gotchas: [
      {
        title: "LLM training-cutoff inertia generating `targetSdk = 33` or `34` Gradle files",
        detail:
          "Without explicit `CLAUDE.md` or `.windsurfrules` instructions, coding agents frequently scaffold `compileSdk 34` and legacy Accompanist system-UI controllers that Google Play Console immediately blocks on new app uploads."
      },
      {
        title: "Silent injection of restricted permissions to 'fix' file picker or notification prompts",
        detail:
          "Ask an AI agent to 'let users pick a profile photo and set daily reminders', and it will often add `READ_MEDIA_IMAGES` and `USE_EXACT_ALARM` to `AndroidManifest.xml` — both of which trigger hard Play Console Special Access rejections when Photo Picker and `WorkManager` should be used."
      },
      {
        title: "R8 reflection crashes hidden by testing only `assembleDebug` in the terminal",
        detail:
          "Agents routinely run `./gradlew assembleDebug` to verify compilation, missing `MissingClasses` or stripped `kotlinx.serialization` / `Retrofit` / `Gson` models that crash instantly when `isMinifyEnabled = true` runs on `bundleRelease`."
      },
      {
        title: "Unpinned transitive native AARs failing 16 KB (`0x4000`) ELF alignment",
        detail:
          "Agents pulling older ML, PDF, or SQLCipher versions from memorized Maven coordinates introduce 4 KB aligned `.so` binaries that fail Android 15/16 bundle checks."
      }
    ],
    sections: [
      {
        heading: "Codifying Google Play Policy Inside `CLAUDE.md` and `.windsurfrules`",
        paragraphs: [
          "The secret to shipping production-grade Android apps with **Claude Code** and **Windsurf Cascade** is shifting Google Play compliance *left* into your repository's agent rule files (`CLAUDE.md` and `.windsurfrules`). Coding agents excel when given crisp, verifiable CLI constraints — and stumble when left to guess Play Console's 2026 policy rules from older open-source GitHub examples.",
          "Pin four non-negotiable rules in your workspace prompt: (1) use Android's zero-permission `PickVisualMedia` Photo Picker instead of `READ_MEDIA_IMAGES`, (2) use `WorkManager` instead of `FOREGROUND_SERVICE_DATA_SYNC` or `USE_EXACT_ALARM`, (3) verify every release build with `bundletool build-apks --mode=universal` + `llvm-readelf -l` 16 KB checks, and (4) keep Data Safety documentation updated whenever adding Gradle or npm dependencies.",
          "Before starting your 14-day closed test, run `/tools/play-store-data-safety-sdk-mapper` against your lockfile so every SDK added by your AI pair-programmer is accurately disclosed inside Play Console."
        ],
        bullets: [
          "Commit `CLAUDE.md` and `.windsurfrules` with explicit API 35/36 and permission blocklists.",
          "Require `./gradlew bundleRelease` (with R8 enabled) in CI rather than debug-only compilation.",
          "Diff merged `AndroidManifest.xml` output via `bundletool dump manifest` on every PR."
        ]
      },
      {
        heading: "Agentic CI/CD & MCP Workflows During Your 14-Day Closed Testing Window",
        paragraphs: [
          "Fast agentic iteration becomes a superpower *during* your 14-day Google Play closed testing campaign. When human closed testers report an edge-to-edge keyboard overlap or dark-theme contrast bug on `versionCode 1` (Day 3), Claude Code or Windsurf can reproduce, patch, write a regression test, increment `versionCode 2`, and trigger GitHub Actions in twenty minutes.",
          "Wire your GitHub Actions workflow directly to GOOtester's scoped CI Release Bridge (`POST https://gootester.com/api/v1/ci/release` with `Authorization: Bearer gt_live_example_token_12345`) or inspect `/openapi.json` so every newly rolled-out `.aab` automatically registers inside your GOOtester campaign timeline without sharing any Play Console credentials."
        ]
      },
      {
        heading: "Pairing Rapid AI Code Velocity with Human Cohort + ARM64 Hardware Truth",
        paragraphs: [
          "AI agents can write 5,000 lines of Kotlin or Dart in an afternoon, yet they cannot legally opt into Google Play as human closed testers or feel touch-latency jitter on a budget MediaTek handset. Google Play requires at least 12 real consented humans opted in continuously for 14 consecutive days — and Google Play alone decides Production Access.",
          "Combine GOOtester's human closed testing cohorts ($6 Basic: 12 testers / 14d; $12 Standard: 15 testers / 16d; $20 Premium: 25 testers / 24d, clock starting strictly after verified `gootester-community@googlegroups.com` setup) with Standard/Premium's separate physical-device ARM64 ADB QA so every AI-authored release is battle-tested on real silicon."
        ]
      }
    ],
    faqs: [
      {
        question: "Can Claude Code or an MCP agent automatically upload `.aab` updates to Closed Testing?",
        answer:
          "Yes — after you manually upload `versionCode 1` once in the Play Console web UI and complete initial App Content setup, CI pipelines can publish `versionCode 2+` to your Closed Testing track via Google Play's Android Publisher API and notify GOOtester via `/api/v1/ci/release`."
      },
      {
        question: "How do I check if Windsurf or Claude Code accidentally added restricted permissions?",
        answer:
          "Run `bundletool dump manifest --bundle=app-release.aab --xpath=/manifest/uses-permission` in your terminal and compare every output line against your `App content -> Data safety` and Special Access declarations."
      },
      {
        question: "Why did my AI-generated release APK crash on launch when Debug worked fine?",
        answer:
          "Almost always R8 obfuscation stripping data classes serialized via reflection (`Gson`, `Jackson`, `Moshi` without codegen, or JNI callbacks). Annotate serialized DTOs with `@Keep` / `@Serializable` and test the R8-minified `.aab` via `bundletool` before rollout."
      }
    ],
    relatedBlogSlugs: [
      "shipping-google-ai-studio-cursor-claude-code-apps-to-google-play",
      "automating-closed-testing-releases-github-actions-ci-bridge",
      "install-and-test-android-aab-locally-bundletool-guide"
    ]
  },
  {
    slug: "bolt-new-to-google-play",
    stackName: "Bolt.new",
    badge: "Web-to-AAB",
    title: "Bolt.new to Google Play Store Playbook: Packaging Vite/React Apps into Compliant AABs",
    subtitle:
      "Convert a browser-built Bolt.new prototype into a native Capacitor or TWA Android App Bundle — clearing Google Play's WebView Minimum Functionality filter, fixing mobile viewport UX, and running 12-tester QA.",
    metaTitle: "Bolt.new to Google Play Store & Closed Testing Guide — GOOtester",
    metaDescription:
      "Convert Bolt.new web apps into signed Google Play Android App Bundles (.aab). Pass Minimum Functionality review, configure Capacitor, and run 12-tester QA.",
    canonicalPath: "/frameworks/bolt-new-to-google-play",
    directAnswer:
      "Publishing a Bolt.new Vite/React application to Google Play requires exporting the project from WebContainers, wrapping compiled static assets via Capacitor 6/7 (`npx cap add android`) targeting API 35/36, adding offline state persistence and native system-bar integration to pass Google's Minimum Functionality policy, and completing 14-day closed testing.",
    configFile: "capacitor.config.json & android/variables.gradle",
    packageIdField: "appId in capacitor.config.json",
    buildCommand: "npm install && npm run build && npx cap sync android && cd android && ./gradlew bundleRelease",
    configSnippet: {
      language: "groovy",
      filename: "android/variables.gradle",
      code: `ext {
    minSdkVersion = 24
    compileSdkVersion = 36
    targetSdkVersion = 35
    androidxActivityVersion = '1.9.3'
    androidxAppCompatVersion = '1.7.0'
    androidxCoordinatorLayoutVersion = '1.2.0'
    androidxCoreVersion = '1.15.0'
    androidxFragmentVersion = '1.8.5'
    coreSplashScreenVersion = '1.0.1'
    androidxWebkitVersion = '1.12.1'
}`
    },
    gotchas: [
      {
        title: "Using PWABuilder/TWA without deploying Play App Signing SHA-256 to `assetlinks.json`",
        detail:
          "If you wrap a live Bolt.new Netlify/Cloudflare URL as a Trusted Web Activity (TWA) instead of Capacitor and forget to add Play Console's App Signing SHA-256 to `/.well-known/assetlinks.json`, Chrome renders a permanent browser URL bar across the top — triggering immediate Play review rejection."
      },
      {
        title: "Browser-only `alert()`, `window.confirm()`, and text-selection blue highlights",
        detail:
          "Raw web apps exported from Bolt.new feel broken on Android when tapping navigation tabs highlights text in blue (`user-select: text`) or native hardware Back presses immediately exit the app from nested screens instead of popping route history."
      },
      {
        title: "Client-side `localStorage` data loss vs. persistent Capacitor Preferences / SQLite",
        detail:
          "Relying solely on unbacked browser storage for critical user state without clear export/sync options risks data-loss complaints from closed testers when OS WebView caches clear under memory pressure."
      },
      {
        title: "Default Bolt favicon shipped as a stretched 512x512 Play Store hi-res icon",
        detail:
          "Upscaling a 32x32 SVG/PNG favicon or forgetting Android adaptive foreground/background icon layers (`mipmap-anydpi-v26`) fails Store Listing visual quality checks."
      }
    ],
    sections: [
      {
        heading: "Capacitor Local Bundle vs. Trusted Web Activity (TWA): Choosing the Right Path",
        paragraphs: [
          "Developers exporting a finished **Bolt.new** project face an immediate architectural fork: wrap the hosted web URL inside a **Trusted Web Activity (TWA / Bubblewrap)** or package the compiled `dist/` bundle locally inside **Capacitor (`@capacitor/android`)**. For 90% of solo Bolt.new utilities, trackers, calculators, and AI tools, **Capacitor** is substantially safer during Google Play review.",
          "Why? Because Capacitor bundles your HTML, CSS, TypeScript, and icons directly inside the `.aab` binary, works offline out of the box, exposes native plugins (`@capacitor/haptics`, `@capacitor/share`, `@capacitor/status-bar`, `@capacitor/preferences`), and never flashes a Chrome Custom Tabs address bar if DNS or `assetlinks.json` hiccups.",
          "After downloading your Bolt.new ZIP or syncing to GitHub, initialize Capacitor with a permanent reverse-DNS `appId` (`com.example.boltapp`), generate adaptive icons with `@capacitor/assets`, and wire `@capacitor/app`'s `backButton` listener to your React Router history."
        ],
        bullets: [
          "Disable `user-select` on buttons/navbars and add `viewport-fit=cover` in `index.html`.",
          "Wire `App.addListener('backButton', ...)` so hardware Back navigates within React routes cleanly.",
          "Generate proper adaptive launcher icons and Android 12+ `SplashScreen` drawables before building."
        ]
      },
      {
        heading: "Clearing Google Play's 'Minimum Functionality & WebView Spam' Policy",
        paragraphs: [
          "Google Play enforced heightened **Minimum Functionality** standards in late 2024–2026 specifically targeting broken, zero-value wrappers and static single-page sites repackaged as apps. An app exported from Bolt.new that simply displays static marketing copy, crashes when Airplane Mode is toggled on, or opens external affiliate links in system browsers will be rejected.",
          "Ensure your Bolt.new Android build delivers genuine interactive utility, caches core state locally so Airplane Mode renders a responsive offline state rather than `net::ERR_INTERNET_DISCONNECTED`, and removes all dead footer links ('Pricing', 'Cookie Policy popup', 'Download for iOS') that scream 'unmodified website'."
        ]
      },
      {
        heading: "Running a Disciplined 14-Day Closed Test on Your Bolt.new Build",
        paragraphs: [
          "Once your signed Capacitor `.aab` clears initial Closed Testing review and `gootester-community@googlegroups.com` is verified on your track (which is when GOOtester's service clock begins), let 12, 15, or 25 consented human testers ($6 Basic / $12 Standard / $20 Premium) stress-test real mobile touch ergonomics across diverse screen ratios.",
          "Use human usability reports plus Standard/Premium's separate physical-device ARM64 ADB QA (`dumpsys gfxinfo` WebView scroll jank & RAM PSS) to ship two iterative `versionCode` updates before submitting your Production Access application."
        ]
      }
    ],
    faqs: [
      {
        question: "Do I need a Mac to compile a Bolt.new project into a Google Play `.aab`?",
        answer:
          "No! Android Studio and Gradle compile `.aab` bundles natively on Windows, macOS, and Linux — or completely in the cloud for free using a 30-line GitHub Actions workflow (`ubuntu-latest` + `actions/setup-java@v4`)."
      },
      {
        question: "How do I increment `versionCode` when pushing updates to my Bolt.new Capacitor app?",
        answer:
          "Open `android/app/build.gradle` inside `defaultConfig` and increment `versionCode` by 1 (for example `1` -> `2` -> `3`) and update `versionName` (`\"1.0.1\"`) before running `npm run build && npx cap sync android && ./gradlew bundleRelease`."
      },
      {
        question: "Can I monetize a Bolt.new Capacitor Android app with subscriptions on Google Play?",
        answer:
          "Yes, digital features unlocked inside an Android Play Store app must use Google Play Billing (commonly integrated in Capacitor via `@revenuecat/purchases-capacitor` or `cordova-plugin-purchase` paired with Play Console License Testing during Closed Testing)."
      }
    ],
    relatedBlogSlugs: [
      "capacitor-ionic-web-to-android-google-play-closed-testing",
      "twa-bubblewrap-pwa-google-play-closed-testing",
      "shipping-google-ai-studio-cursor-claude-code-apps-to-google-play"
    ]
  },
  {
    slug: "lovable-supabase-android",
    stackName: "Lovable + Supabase",
    badge: "Full-Stack AI",
    title: "Lovable + Supabase to Google Play Playbook: RLS Security, Deep-Link Auth & Account Deletion",
    subtitle:
      "Package full-stack Lovable (React + Tailwind + shadcn/ui + Supabase) apps into Google Play `.aab` releases — mastering OAuth deep-link callbacks, Row-Level Security audits, reviewer bypass logins, and Edge Function account deletion.",
    metaTitle: "Lovable + Supabase Google Play Closed Testing Guide — GOOtester",
    metaDescription:
      "Ship Lovable + Supabase apps to Google Play. Configure Capacitor OAuth deep links, audit Supabase RLS, add account deletion, and pass 14-day closed testing.",
    canonicalPath: "/frameworks/lovable-supabase-android",
    directAnswer:
      "Shipping a Lovable + Supabase app to Google Play requires wrapping the Vite/React build via Capacitor, configuring verified custom/HTTPS deep links for Supabase Auth callbacks, enforcing strict Postgres Row-Level Security (`RLS`) on every table reachable by your public `anon` key, deploying an account-deletion Edge Function, and completing 14-day closed testing.",
    configFile: "capacitor.config.ts & supabase/functions/delete-account/index.ts",
    packageIdField: "appId in capacitor.config.ts",
    buildCommand: "npm run build && npx cap sync android && cd android && ./gradlew bundleRelease",
    configSnippet: {
      language: "typescript",
      filename: "src/lib/supabaseMobileAuth.ts",
      code: `import { createClient } from "@supabase/supabase-js";
import { App } from "@capacitor/app";

// Safe ONLY when every Postgres table enforces strict Row Level Security (RLS)!
export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  { auth: { flowType: "pkce", detectSessionInUrl: false, persistSession: true } }
);

// Exchange PKCE code when Android App Link returns from Google OAuth / Magic Link:
App.addListener("appUrlOpen", async ({ url }) => {
  if (url.includes("code=")) {
    const parsed = new URL(url);
    const code = parsed.searchParams.get("code");
    if (code) await supabase.auth.exchangeCodeForSession(code);
  }
});`
    },
    gotchas: [
      {
        title: "Supabase OAuth / Magic Links redirecting to `localhost:3000` inside mobile Chrome",
        detail:
          "Leaving Supabase Auth's Site URL or `redirectTo` set to `http://localhost:3000` causes Google Sign-In and password-reset links on Android phones to fail with `ERR_CONNECTION_REFUSED`. Register an Android App Link (`https://app.example.com/auth/callback`) backed by `assetlinks.json` + PKCE exchange."
      },
      {
        title: "Bundling `VITE_SUPABASE_ANON_KEY` while a Postgres table has RLS disabled",
        detail:
          "Your Supabase `anon` key is extractable from every shipped APK by design; if even a single Lovable-generated migration forgot `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`, anyone can read or wipe all user rows via REST."
      },
      {
        title: "Client-side `supabase.auth.signOut()` pretending to be 'Delete Account'",
        detail:
          "Google Play's Account Deletion policy requires permanently erasing the user's `auth.users` record and personal rows — which requires invoking a server-side Supabase Edge Function holding `SUPABASE_SERVICE_ROLE_KEY` (`supabaseAdmin.auth.admin.deleteUser(user.id)`), never shipping the service-role key inside the APK!"
      },
      {
        title: "Magic-link-only login blocking Google Play `App access` human reviewers",
        detail:
          "Reviewers cannot click magic links sent to your inbox. Enable standard Email + Password login in Supabase Auth alongside Magic Links/OAuth so you can give Play Console a static `support@example.com` demo account."
      }
    ],
    sections: [
      {
        heading: "Hardening Supabase Auth, PKCE Deep Links, and RLS Before Uploading Your AAB",
        paragraphs: [
          "**Lovable** paired with **Supabase** has become one of the most productive full-stack workflows for indie founders — automatically generating React + Tailwind UI, Postgres schemas, authentication, and Edge Functions from natural language. Moving that web app onto Google Play requires tightening three mobile-specific seams: **PKCE Deep-Link Auth**, **Row-Level Security (`RLS`)**, and **Dual-Surface Account Deletion**.",
          "First, audit your Supabase Security Advisor dashboard to confirm `0` tables lack RLS policies and `0` Edge Functions accidentally expose `SUPABASE_SERVICE_ROLE_KEY` to client code. Second, configure Android App Links (`/.well-known/assetlinks.json` containing both your Play App Signing SHA-256 and local upload SHA-256 via `/tools/digital-asset-links-assetlinks-generator`) so Supabase PKCE OAuth callbacks reopen your native app cleanly instead of stranding users in a mobile browser tab.",
          "Third, enable Email + Password authentication in Supabase and seed a dedicated, non-expiring demo account (`support@example.com`) with realistic sample data so Google Play reviewers clear `App content -> App access` on the very first pass."
        ],
        bullets: [
          "Verify `0` RLS warnings in Supabase Security Advisor before cutting `versionCode 1`.",
          "Never bundle `SUPABASE_SERVICE_ROLE_KEY` inside `VITE_*` — keep admin calls inside Edge Functions.",
          "Add your Play App Signing SHA-1/SHA-256 to Google Cloud OAuth and `assetlinks.json`."
        ]
      },
      {
        heading: "Implementing True Supabase Account Deletion (In-App + Web URL)",
        paragraphs: [
          "Every Lovable + Supabase app supporting user sign-up triggers Google Play's mandatory dual-surface Account Deletion rule under `App content -> Data safety`. Inside your app's Settings screen, wire a `Delete My Account` confirmation dialog that calls an authenticated Supabase Edge Function (`delete-account`), verifies the caller's JWT (`supabaseClient.auth.getUser()`), cascades personal storage/row cleanup, and invokes `supabaseAdmin.auth.admin.deleteUser(uid)`.",
          "Alongside that in-app button, deploy a public, login-free HTTPS web deletion page (`https://example.com/delete-account`, easily generated via `/tools/google-play-privacy-policy-data-deletion-generator`) so users who have already uninstalled your Android app can still request complete account and data erasure."
        ]
      },
      {
        heading: "Stress-Testing Multi-Tenant Flows Across 12–25 Human Closed Testers",
        paragraphs: [
          "Database RLS bugs and race conditions often stay invisible when you test solely as `User #1` on your laptop, then break immediately when 15 concurrent external testers sign up with independent accounts on Day 1 of Closed Testing!",
          "Once your Closed Testing track is live and `gootester-community@googlegroups.com` is verified (starting GOOtester's service clock), let 12, 15, or 25 consented human testers ($6/$12/$20 one-time) exercise real multi-user onboarding while Standard/Premium's separate physical-device ARM64 ADB QA verifies startup performance and 0 crashes."
        ]
      }
    ],
    faqs: [
      {
        question: "Is it safe that `VITE_SUPABASE_ANON_KEY` is visible inside my compiled Android `.aab`?",
        answer:
          "Yes — Supabase designed the `anon` public key specifically for client apps, PROVIDED every table, view, and Storage bucket in your `public` schema enables Row Level Security (`RLS`) with strict `auth.uid() = user_id` policies."
      },
      {
        question: "What Data Safety checkboxes does Supabase Auth + Postgres require in Play Console?",
        answer:
          "Declare `Personal info -> Email address` and `User IDs` (`Collected`, `Required`, `App functionality` / `Account management`), plus any domain data stored in Postgres (such as photos, messages, or fitness logs), TLS encryption in transit, and your HTTPS Account Deletion URL."
      },
      {
        question: "Should closed testers share my `support@example.com` reviewer login?",
        answer:
          "No. Keep `support@example.com` reserved exclusively for Google Play's automated and human reviewers so its seeded sample workspace stays pristine, while letting GOOtester's human closed testers register normal independent user accounts."
      }
    ],
    relatedBlogSlugs: [
      "google-play-privacy-policy-account-deletion-url-compliance",
      "otp-phone-oauth-test-credentials-google-play-app-access",
      "testing-android-app-links-assetlinks-json-closed-testing"
    ]
  },
  {
    slug: "lynx-js-android",
    stackName: "Lynx (Cross-Platform)",
    badge: "Native UI",
    title: "Lynx (ReactLynx) Android Google Play Playbook: Dual-Thread Native UI, 16 KB ELF & R8 Rules",
    subtitle:
      "Ship high-frame-rate Lynx (`@lynx-js/react`) Android apps through Google Play Closed Testing — auditing C++ `liblynx.so` / `libprimjs.so` 16 KB page alignment, R8 JNI keep rules, and ARM64 frame telemetry.",
    metaTitle: "Lynx (ReactLynx) Android Google Play & 16 KB Guide — GOOtester",
    metaDescription:
      "Publish Lynx and ReactLynx apps to Google Play. Verify 16 KB ELF alignment on liblynx.so, configure R8 JNI keep rules, and profile ARM64 14-day closed tests.",
    canonicalPath: "/frameworks/lynx-js-android",
    directAnswer:
      "Shipping a Lynx (`ReactLynx`) Android application to Google Play requires embedding compiled Lynx bundles inside a host Android Gradle module targeting API 35/36, verifying 16 KB (`0x4000`) ELF page alignment across all bundled C++ `.so` engines (`liblynx.so`, `libprimjs.so`), preserving JNI reflection entrypoints under R8, and completing 14-day closed testing.",
    configFile: "lynx.config.ts & android/app/build.gradle.kts",
    packageIdField: "applicationId in android/app/build.gradle.kts",
    buildCommand: "npx rspeedy build && cd android && ./gradlew :app:bundleRelease",
    configSnippet: {
      language: "kotlin",
      filename: "android/app/build.gradle.kts",
      code: `android {
    namespace = "com.example.lynxapp"
    compileSdk = 36
    ndkVersion = "28.0.13004108"

    defaultConfig {
        applicationId = "com.example.lynxapp"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
        ndk {
            abiFilters += listOf("arm64-v8a", "x86_64")
        }
    }

    packaging {
        jniLibs {
            useLegacyPackaging = false
        }
    }
}`
    },
    gotchas: [
      {
        title: "Prebuilt C++ engine `.so` binaries failing Android 15/16 16 KB (`0x4000`) page alignment",
        detail:
          "Because Lynx executes a custom C++ layout/rendering pipeline alongside the PrimJS JavaScript engine (`liblynx.so`, `libprimjs.so`, image/SVG decoders), older prebuilt native AARs compiled with 4 KB `LOAD` alignment trigger Play Console API 35+ 16 KB compliance errors unless upgraded to 16 KB-aligned Lynx SDK artifacts and AGP 8.5.1+."
      },
      {
        title: "R8 stripping `@LynxMethod` / `@LynxProp` native module Java/Kotlin bridges",
        detail:
          "Custom native modules and UI elements registered dynamically with `LynxEnv.inst()` rely on reflection annotations; omitting Lynx consumer ProGuard/R8 `-keep` rules causes silent blank screens or `NoSuchMethodError` crashes exclusively in release `.aab` builds."
      },
      {
        title: "Loading dev-server Rspeedy bundle URLs instead of packaged `assets/main.lynx.bundle`",
        detail:
          "Pointing `LynxView.renderTemplateUrl()` at a local `http://10.0.2.2:3000` Rspeedy dev server works on an emulator and renders an instant blank view for Google Play reviewers and closed testers. Package `main.lynx.bundle` into Android `src/main/assets/`."
      },
      {
        title: "Bloated universal APK/AAB size from shipping `x86` 32-bit debug symbols in production",
        detail:
          "Restrict `abiFilters` cleanly (`arm64-v8a`, plus `armeabi-v7a` if supporting legacy 32-bit handsets and `x86_64` for Pre-Launch emulators) and upload native debug symbol `.zip` archives separately to Play Console."
      }
    ],
    sections: [
      {
        heading: "Packaging ReactLynx Bundles & Auditing 16 KB ELF Native Alignment",
        paragraphs: [
          "**Lynx** (`@lynx-js/react` + Rspeedy) brings web-familiar CSS styling and dual-threaded main-thread interactivity (`main-thread:bindtap`) directly onto native Android UI views without a browser DOM. Because Lynx relies heavily on compiled C++ shared libraries (`jniLibs/arm64-v8a/*.so`) rather than the system Android WebView, native binary hygiene is your #1 pre-submission priority for Google Play.",
          "Before uploading your first host `.aab` to Google Play Console, run `/tools/android-15-16kb-bundle-auditor` or inspect every `.so` inside `base/lib/arm64-v8a/` with `llvm-readelf -l` to confirm `LOAD` segment alignment equals `0x4000` (16 KB) or higher. Simultaneously, ensure `packaging.jniLibs.useLegacyPackaging = false` in `build.gradle.kts` under AGP 8.5.1+ so uncompressed shared libraries align on 16 KB zip boundaries.",
          "Embed your production Rspeedy output (`main.lynx.bundle`) inside `android/app/src/main/assets/` with cryptographic checksum or version pinning before rolling out to your Closed Testing track."
        ],
        bullets: [
          "Audit every `.so` in `base/lib/arm64-v8a/` for `0x4000` (16 KB) ELF alignment.",
          "Keep `@LynxMethod`, `@LynxUIMethod`, and custom `LynxModule` classes protected in `proguard-rules.pro`.",
          "Upload native debug symbols (`native-debug-symbols.zip`) so Play Console Android Vitals symbolicates C++ `backtrace` crashes."
        ]
      },
      {
        heading: "Profiling Dual-Thread Frame Pacing (`gfxinfo`) on Real ARM64 Silicon",
        paragraphs: [
          "Lynx's architectural promise is instant First-Frame Rendering (IFR) and zero-jank main-thread gesture handling while heavy state reconciliations execute asynchronously on the background PrimJS thread. Validating that dual-thread separation on a real mid-range ARM64 handset — rather than a MacBook M-series emulator — catches oversized image decoding spikes and custom shadow/filter overdraw early.",
          "On GOOtester Standard ($12) and Premium ($20) plans, separate automated physical-device ARM64 ADB QA runs capture `adb shell dumpsys gfxinfo <package> framestats` (`<= 16.67ms` 60 Hz frame budget) and `dumpsys meminfo` native heap + graphics RAM PSS — tracked strictly in your Automated QA panel and never counted toward your 12-to-25 human closed testers."
        ]
      },
      {
        heading: "Iterating Safely Through Your 14-Day Closed Testing Window",
        paragraphs: [
          "Note that Google Play policy prohibits downloading executable code dynamically to bypass store review, so ship Lynx template updates cleanly as versioned `.aab` increments (`versionCode 1` -> `2` -> `3`) during your 14-day closed test. Remember GOOtester's service clock starts only after verified `gootester-community@googlegroups.com` track setup, and Google Play alone decides Production Access."
        ]
      }
    ],
    faqs: [
      {
        question: "Does Lynx count as a WebView app under Google Play's Minimum Functionality policy?",
        answer:
          "Lynx renders genuine native Android view hierarchies (`ViewGroup` / custom native drawing surfaces) rather than wrapping `android.webkit.WebView` around a website, though every app must still provide complete, crash-free standalone functionality to pass Google Play review."
      },
      {
        question: "Why should I include `x86_64` alongside `arm64-v8a` in my Lynx `.aab`?",
        answer:
          "While nearly all modern consumer Android phones run `arm64-v8a`, Google Play's automated Pre-Launch Report (Firebase Test Lab virtual devices) and Chromebook Android subsystems frequently boot `x86_64` images — including `x86_64` in your `.aab` costs zero extra download bytes for ARM64 users thanks to Play App Signing ABI splits!"
      },
      {
        question: "How do I debug a blank `LynxView` reported only on Play-signed Closed Testing builds?",
        answer:
          "Install the exact Play-like split APKs locally with `bundletool build-apks` + `bundletool install-apks`, then inspect `adb logcat | grep -iE 'lynx|AndroidRuntime'` — 9 out of 10 release-only blank views stem from missing R8 `-keep` rules on `LynxModule` or `TemplateProvider` classes."
      }
    ],
    relatedBlogSlugs: [
      "android-15-target-sdk-35-16kb-page-size-closed-testing-checklist",
      "profiling-android-ram-pss-and-ui-frame-jank-on-real-devices",
      "install-and-test-android-aab-locally-bundletool-guide"
    ]
  },
  {
    slug: "jetpack-compose-ai-studio",
    stackName: "Jetpack Compose + AI Studio",
    badge: "Modern Android",
    title: "Jetpack Compose + Google AI Studio Playbook: Gemini Security, Baseline Profiles & Closed Testing",
    subtitle:
      "Take a modern Kotlin 2.1+ & Jetpack Compose Material 3 app powered by Gemini / Firebase AI Logic from Android Studio to Google Play Production — locking down API keys with Play Integrity, generating Baseline Profiles, and running 12-tester QA.",
    metaTitle: "Jetpack Compose + AI Studio Google Play Guide — GOOtester",
    metaDescription:
      "Ship Jetpack Compose + Google AI Studio (Gemini) apps to Google Play. Lock API keys with Play Integrity, add Baseline Profiles, and pass 14-day closed testing.",
    canonicalPath: "/frameworks/jetpack-compose-ai-studio",
    directAnswer:
      "Publishing a Jetpack Compose and Gemini-powered Android app to Google Play requires replacing raw `local.properties` `GEMINI_API_KEY` strings with Firebase AI Logic (protected by Play Integrity App Check) or an authenticated backend proxy, generating ART Baseline Profiles to eliminate Compose cold-start jank, adding AI output reporting, and completing 14-day closed testing.",
    configFile: "app/build.gradle.kts & gradle/libs.versions.toml",
    packageIdField: "applicationId in app/build.gradle.kts",
    buildCommand: "./gradlew :app:generateBaselineProfile :app:bundleRelease",
    configSnippet: {
      language: "kotlin",
      filename: "app/src/main/java/com/example/composeai/AiBootstrap.kt",
      code: `import android.app.Application
import com.google.firebase.Firebase
import com.google.firebase.appcheck.appCheck
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory
import com.google.firebase.initialize

class ComposeAiApp : Application() {
    override fun onCreate() {
        super.onCreate()
        Firebase.initialize(this)
        // Enforce hardware-backed Play Integrity before calling Firebase AI Logic (Gemini):
        Firebase.appCheck.installAppCheckProviderFactory(
            PlayIntegrityAppCheckProviderFactory.getInstance()
        )
    }
}`
    },
    gotchas: [
      {
        title: "Shipping Google AI Studio `AIza...` Gemini API keys inside `BuildConfig` via Secrets Gradle Plugin",
        detail:
          "Google's own AI Studio quickstart templates put `GEMINI_API_KEY` in `local.properties` for 5-minute prototyping — explicitly warning NOT to ship client keys in production! Bots scan Play Store APKs continuously and drain exposed `AIza` Gemini quotas within hours. Migrate to Firebase AI Logic + App Check or a backend Worker."
      },
      {
        title: "Play Integrity App Check failing on Closed Testing builds due to missing Play Signing SHA-256",
        detail:
          "Enabling `PlayIntegrityAppCheckProviderFactory` blocks your own closed testers with `403 App attestation failed` if you registered only your debug/upload SHA-256 in Firebase instead of copying the **App signing key certificate SHA-256** from `Play Console -> Setup -> App signing`."
      },
      {
        title: "Severe first-launch Compose scroll jank on mid-range ARM64 phones without Baseline Profiles",
        detail:
          "Jetpack Compose compiles as unbundled Kotlin bytecode rather than precompiled OS framework `View` classes; without `androidx.profileinstaller` and Baseline Profiles, ART JIT-compiles thousands of Compose lambdas on first launch, spiking `dumpsys gfxinfo` slow frames past 50%."
      },
      {
        title: "Forgetting `enableEdgeToEdge()` and `imePadding()` on AI chat prompt inputs",
        detail:
          "Targeting API 35/36 enforces edge-to-edge system bars; omitting `Modifier.imePadding().navigationBarsPadding()` on bottom prompt text fields hides the user's typing cursor behind the soft keyboard."
      }
    ],
    sections: [
      {
        heading: "Graduating From AI Studio Prototype Key to Play Integrity Attestation",
        paragraphs: [
          "Google AI Studio and Gemini in Android Studio make prototyping multimodal Kotlin + **Jetpack Compose** apps remarkably fast: drop an image, stream structured JSON from `gemini-2.5-flash`, and render Material 3 cards in 80 lines of code. Yet the exact pattern used in starter templates (`GenerativeModel(apiKey = BuildConfig.apiKey)`) is unsafe for any APK uploaded to Google Play.",
          "Before cutting your Closed Testing release, migrate your Gemini client either to **Firebase AI Logic** enforced by **Firebase App Check (`PlayIntegrityAppCheckProviderFactory`)** or behind your own Cloudflare Worker / Cloud Run proxy verifying user tokens + Play Integrity verdicts (`MEETS_DEVICE_INTEGRITY`). Crucially, copy your **Play App Signing SHA-256** fingerprint from Play Console into Firebase Project Settings so Play-signed Closed Testing splits pass attestation seamlessly.",
          "Simultaneously, add a 1-tap `Flag / Report AI Response` icon on every generated Compose card to satisfy `/declarations/ai-generated-content-policy`, and disclose prompt/media transmission inside `/declarations/data-safety-and-account-deletion`."
        ],
        bullets: [
          "Confirm `strings classes.dex | grep AIza` returns zero leaked Google AI Studio keys (note standard Firebase Google-Services restricted keys still require App Check + API restrictions).",
          "Register BOTH Upload Key SHA-256 and Play App Signing SHA-256 in Firebase Project Settings.",
          "Add `Modifier.imePadding()` and `Scaffold` `innerPadding` consumption across every Compose route."
        ]
      },
      {
        heading: "Eliminating Compose Cold-Start & Scroll Jank with ART Baseline Profiles",
        paragraphs: [
          "On a flagship Pixel 9 Pro, unoptimized Jetpack Compose lazy lists feel effortless; on a budget Cortex-A55 handset during Closed Testing or Play Pre-Launch crawls, first-run JIT compilation and unnecessary recompositions (`List<T>` unstable collection parameters without Strong Skipping / `@Immutable`) cause visible stutter.",
          "Enable Kotlin 2.0+ Compose Compiler Strong Skipping (on by default in modern Kotlin), attach `androidx.profileinstaller:profileinstaller`, and package a Baseline Profile (`baseline-prof.txt`) inside your `.aab` so Play Store Cloud Profiles ahead-of-time (AOT) compile critical startup and chat-scroll paths at install time."
        ]
      },
      {
        heading: "Proving Native Quality Across 14 Days of Human + ARM64 ADB QA",
        paragraphs: [
          "Once your Compose `.aab` is approved on Closed Testing and `gootester-community@googlegroups.com` is verified (starting GOOtester's service clock), run a 12-tester ($6 Basic), 15-tester ($12 Standard), or 25-tester ($20 Premium) human cohort alongside Standard/Premium's isolated physical-device ARM64 ADB QA (`dumpsys gfxinfo` frame percentiles + `meminfo` PSS).",
          "Shipping `versionCode 2` and `versionCode 3` with measurable frame-time and UX improvements builds clear, truthful engineering evidence for your Production Access submission (decided solely by Google Play)."
        ]
      }
    ],
    faqs: [
      {
        question: "Why do my Firebase AI Logic calls fail in Play Pre-Launch Reports when App Check is enforced?",
        answer:
          "Automated virtual test harnesses in Play Pre-Launch Reports sometimes fail strict hardware `MEETS_DEVICE_INTEGRITY` attestation. Handle `FirebaseAppCheck` / network errors gracefully with a clean user-facing retry message (never an unhandled `RuntimeException` crash!) and configure App Check debug tokens strictly in non-shipping local test builds."
      },
      {
        question: "Does pure Kotlin + Jetpack Compose still need 16 KB ELF page alignment checks?",
        answer:
          "Pure Kotlin/Java DEX bytecode is architecture-independent, so if your `.aab` contains zero `.so` native libraries it passes automatically. However, adding CameraX, ML Kit, Media3, SQLite/Room bundled NDK, or Firebase C++ libraries pulls native `.so` files into `lib/arm64-v8a/` — so always run a quick `bundletool` / 16 KB check to verify modern library versions."
      },
      {
        question: "Can I prepare my Compose app for Android 16 `AppFunctions` during Closed Testing?",
        answer:
          "Yes! Compiling against `compileSdk = 36` lets you annotate structured capabilities for Android 16's system-level AI agent `AppFunctions` integration while preserving `minSdk = 24` or `26` compatibility for your closed testers."
      }
    ],
    relatedBlogSlugs: [
      "kotlin-compose-multiplatform-google-play-closed-testing",
      "securing-ai-api-keys-play-integrity-firebase-app-check",
      "android-16-appfunctions-ai-agent-readiness-indie-apps"
    ]
  }
]);


/* ============================================================================
 * 4. WAVE 7 EXACT-MATCH PLAY CONSOLE & CERTIFIED ANDROID OS ERRORS (6 ITEMS)
 * ========================================================================== */

export const WAVE7_PLAY_ERRORS = deepFreeze([
  {
    slug: "testers-opted-in-count-stuck-at-zero",
    errorBannerText: "Closed testing -> Testers: 0 testers opted-in (despite email list or Google Group saved)",
    severity: "Blocker",
    surface: "Closed Testing -> Testers",
    title: "Fix Google Play '0 Testers Opted-In' Despite Adding Emails or Google Group",
    subtitle:
      "Understand why saving 20 emails or `gootester-community@googlegroups.com` in Play Console still shows `0 opted-in` — fixing unsubmitted Publishing Overview edits, web consent vs. list membership, and multi-account browser traps.",
    metaTitle:
      "Fix Play Console '0 Testers Opted-In' Closed Testing — GOOtester",
    metaDescription:
      "Fix Google Play Console Closed Testing showing 0 testers opted-in after saving emails or Google Groups. Clear Publishing Overview holds and opt-in traps.",
    canonicalPath: "/errors/testers-opted-in-count-stuck-at-zero",
    directAnswer:
      "Adding email addresses or a Google Group inside Google Play Console only grants *eligibility* — your opted-in counter stays at `0` until eligible users open your web/Android testing link while signed into that exact Google account, click 'Become a tester', and your track changes clear `Publishing overview` review.",
    rootCauses: [
      {
        title: "Confusing 'Added to Email List / Google Group' with 'Clicked Become a Tester'",
        detail:
          "Google Play never auto-enrolls someone without explicit consent. Typing 15 emails into an email list or adding a Google Group leaves `Opted-in = 0` until each individual opens `https://play.google.com/apps/testing/<package>` and clicks the blue `Become a tester` button."
      },
      {
        title: "Saved Google Group or Country edits still sitting unsubmitted in `Publishing overview`",
        detail:
          "Clicking `Save` on the `Closed testing -> Testers` tab stages a pending configuration change; until you send queued changes for review in `Publishing overview` (and release Managed Publishing holds), testers opening your link hit 'App not available'."
      },
      {
        title: "Initial Closed Testing `.aab` release is still 'In review' or stuck in 'Draft'",
        detail:
          "Unlike Internal Testing (which activates in seconds), your very first Closed Testing `.aab` requires initial Google Play policy review (typically 1–5 days) before the opt-in URL becomes live for external accounts."
      },
      {
        title: "Testers opening the opt-in link inside an in-app browser signed into a different Gmail account",
        detail:
          "Tapping a testing URL inside Discord, Slack, or Reddit opens a custom tab often logged into a secondary work Google account rather than the Google account belonging to your authorized group."
      }
    ],
    fixSteps: [
      {
        title: "Verify your Closed Testing release badge says 'Available to selected testers'",
        detail:
          "Open `Test and release -> Testing -> Closed testing` and confirm at least one release has finished Google review and is actively rolled out (never `Draft` or `In review`)."
      },
      {
        title: "Switch from static CSV Email Lists to Google Groups (`gootester-community@googlegroups.com`)",
        detail:
          "Under `Closed testing -> Manage track -> Testers`, select `Google Groups`, enter `gootester-community@googlegroups.com`, click `Save changes`, and avoid manual CSV email typos that require re-saving on every tester swap."
      },
      {
        title: "Enable global availability under `Closed testing -> Countries / regions`",
        detail:
          "Add all target countries (170+ regions recommended for closed testing) on the Closed track itself so international participants can both opt in and install the binary."
      },
      {
        title: "Send all queued edits for review inside `Publishing overview`",
        detail:
          "Open `Publishing overview` in the left navigation bar; if any `Closed testing` or `App content` items sit queued, submit them immediately and turn off Managed Publishing holds during initial setup."
      },
      {
        title: "Share ONLY the `Copy link` Web Opt-In URL (`play.google.com/apps/testing/<package>`)",
        detail:
          "Copy the exact `Join on the web` URL from `How testers join your test` (never the regular `details?id=` Store URL alone, which fails until `Become a tester` consent is recorded first)."
      }
    ],
    diagnosticSnippet: {
      language: "text",
      filename: "closed-testing-url-anatomy.txt",
      code: `# CORRECT URL for Testers to Click First (Records Opt-In Consent):
https://play.google.com/apps/testing/com.example.app

# WRONG URL to Share Before Opt-In (Shows "Item not found" until opted in!):
https://play.google.com/store/apps/details?id=com.example.app

# Play Console State Required Before GOOtester Service Clock Starts:
1. Release Status: "Available to selected testers" (Closed Testing track)
2. Testers Tab: Google Groups -> gootester-community@googlegroups.com [Saved]
3. Publishing Overview: 0 unsubmitted / held changes`
    },
    sections: [
      {
        heading: "Eligibility vs. Opt-In vs. Install: Three Separate Play Console Metrics",
        paragraphs: [
          "Google Play Console tracks three completely distinct stages on a Closed Testing track, and mixing them up causes endless Day-1 confusion. **Stage 1 (Eligibility)** is who *may* join — defined by your Google Group (`gootester-community@googlegroups.com`) or email list. **Stage 2 (Opted-in)** increments only after an eligible human opens `https://play.google.com/apps/testing/<package>` and clicks `Become a tester`. **Stage 3 (Installed audience)** increments once that opted-in user taps `Download it on Google Play` and installs the split APK onto an Android device.",
          "Google's 14-day readiness gate checks that at least **12 testers remain Opted-in continuously for 14 consecutive days**, while Google's human Production Access reviewer checks Stage 3 (real device installs, `versionCode` updates, and Vitals stability) at the end of those 14 days."
        ]
      },
      {
        heading: "Why Sharing `store/apps/details?id=` Directly Causes 100% Opt-In Failure",
        paragraphs: [
          "Until a pre-launch app is live on Production, its standard Play Store listing URL (`https://play.google.com/store/apps/details?id=com.example.app`) is invisible to the public — AND invisible even to members of your Google Group *until* they first accept the testing invitation! Sending testers straight to `details?id=` shows `We're sorry, the requested URL was not found on this server` and leaves your `Opted-in` count frozen at `0`.",
          "Always distribute the `Join on the web` testing link (`https://play.google.com/apps/testing/com.example.app`), which authenticates group membership, records the opt-in flag on Google's backend, and then surfaces the direct Play Store download link."
        ]
      },
      {
        heading: "How GOOtester Protects Your Window Until Opt-In Readiness Is Verified",
        paragraphs: [
          "Because initial Google Play track review and `Publishing overview` propagation routinely trip up solo developers, GOOtester never starts your 14-to-24-day service clock at Dodo Payments checkout. Instead, our preflight check verifies your Closed Testing track and `gootester-community@googlegroups.com` alignment first — starting human recruitment (12 testers on $6 Basic, 15 on $12 Standard, 25 on $20 Premium) only when testers can genuinely opt in."
        ]
      }
    ],
    faqs: [
      {
        question: "How fast does Play Console update the 'Opted-in' tester number after someone clicks 'Become a tester'?",
        answer:
          "Even after a real tester clicks `Become a tester` and installs your app, Play Console's `Testers` count and `Dashboard` readiness card update via periodic backend rollups that typically lag live actions by several hours up to 24–48 hours."
      },
      {
        question: "Does clicking 'Leave the program' immediately drop my Opted-in count by 1?",
        answer:
          "Yes — if a volunteer clicks `Leave the program` on the testing URL (or is removed from your email list/Google Group) and drops your active opted-in total from 12 down to 11 across a UTC evaluation boundary, your 14-day consecutive streak stalls or resets. Using 15 testers ($12 Standard) or 25 testers ($20 Premium) prevents single-user dropouts from breaking quorum."
      },
      {
        question: "Can I add my own personal Gmail to test whether the opt-in URL works?",
        answer:
          "Yes! Creating a small test Google Group or adding a secondary test Gmail account lets you open `https://play.google.com/apps/testing/<package>` in a clean browser profile to confirm you see the `Become a tester` screen rather than `App not available`."
      }
    ],
    relatedBlogSlugs: [
      "fix-google-play-closed-testing-item-not-found-404-error",
      "google-groups-vs-email-lists-play-console-closed-testing",
      "google-play-publishing-overview-managed-publishing-traps"
    ]
  },
  {
    slug: "developer-identity-payments-profile-name-mismatch",
    errorBannerText: "Couldn't verify your identity: The name or address on your document doesn't match your Google Payments profile",
    severity: "Blocker",
    surface: "Account Verification",
    title: "Fix Google Play 'Couldn't Verify Your Identity: Document Doesn't Match Google Payments Profile'",
    subtitle:
      "Resolve Play Console KYC identity and address verification rejections before exhausting retry attempts — aligning legal names, middle initials, transliteration, country locks, and utility bills.",
    metaTitle:
      "Fix Play Console Identity & Payments Name Mismatch — GOOtester",
    metaDescription:
      "Fix Google Play Console 'Couldn't verify your identity: document doesn't match Google Payments profile'. Align legal names, addresses, and KYC documents.",
    canonicalPath: "/errors/developer-identity-payments-profile-name-mismatch",
    directAnswer:
      "Google Play Console rejects developer identity verification whenever the legal name, country, or residential street address inside `payments.google.com` differs from your uploaded government ID or 90-day address proof. Before retrying (retry attempts are strictly limited!), align your Payments profile character-for-character with your ID and submit uncropped color scans.",
    rootCauses: [
      {
        title: "Brand/Studio handle typed into the Google Payments 'Legal Name' field on a Personal account",
        detail:
          "Entering `PixelCraft Studios` as the Payments profile legal name on an Individual Play Console account while uploading a personal passport for `Alex Morgan` causes an instant KYC mismatch."
      },
      {
        title: "Omitted middle names, reversed family-name order, or non-matching Latin transliteration",
        detail:
          "If your national ID prints three full given/middle/family names and your Google Payments profile lists only a shortened first + last nickname, automated OCR reconciliation flags a mismatch."
      },
      {
        title: "Immutable Google Payments country mismatch against foreign passport / residency address",
        detail:
          "Google Payments locks country of residence per payment profile; uploading a proof-of-address utility bill from Country B against a Payments profile registered in Country A fails address verification."
      },
      {
        title: "Cropped corners, glare, black-and-white PDFs, PO Boxes, or statements older than 90 days",
        detail:
          "Cropping any of the four physical corners of a driver's license/passport, uploading a screenshot of a mobile banking app instead of an official PDF/paper statement, or using a PO Box triggers document rejection."
      }
    ],
    fixSteps: [
      {
        title: "STOP and do NOT re-upload the exact same document repeatedly (Attempt Cap Warning!)",
        detail:
          "Google Play enforces a strict limit on failed verification attempts before locking publishing privileges on the account. Diagnose the exact field discrepancy in `payments.google.com` before clicking Retry."
      },
      {
        title: "Inspect `payments.google.com -> Settings` under the Account Owner Google login",
        detail:
          "Compare `Name and address` inside your linked Google Payments profile line-by-line against both your unexpired government photo ID and your proof-of-address document."
      },
      {
        title: "Keep 'Public Developer Name' separate from 'Payments Legal Name'",
        detail:
          "On a Personal Play Console account, your legal name on `payments.google.com` MUST be your exact personal legal name as printed on your ID, while your indie studio brand belongs in `Developer page -> Developer name`."
      },
      {
        title: "Capture full-frame, glare-free color photos showing all 4 corners of physical IDs",
        detail:
          "Place your passport, national ID card, or driver's license flat on a dark matte surface in natural light with all 4 outer edges clearly visible, zero finger obstruction, and zero digital cropping or watermarks."
      },
      {
        title: "Upload an official proof-of-address dated within 90 days matching the exact street line",
        detail:
          "Use a full-page official bank statement, government tax/voter letter, or utility bill (electricity, water, broadband) issued within the last 90 days printing your identical legal name and physical residential street address."
      }
    ],
    diagnosticSnippet: {
      language: "text",
      filename: "kyc-pre-upload-diff-checklist.txt",
      code: `[1] Account Type Check:
    Personal Account -> Payments Legal Name == Personal Passport / National ID Name
    Organization Account -> Payments Legal Name == Exact D-U-N-S Registered Legal Entity Name

[2] Exact Character & Country Diff:
    Government ID Full Name   === payments.google.com Legal Name (incl. middle names)
    Utility/Bank Street Line  === payments.google.com Address Line 1 & Postal Code
    Document Country          === payments.google.com Country (Cannot mix countries!)

[3] Document Hygiene:
    - All 4 physical corners of ID card/passport visible in color photo
    - Address document dated <= 90 days ago (NO PO Boxes, NO mobile screenshots)`
    },
    sections: [
      {
        heading: "Why Developers Confuse 'Developer Name' with 'Legal Payments Identity'",
        paragraphs: [
          "During the $25 Google Play Console signup wizard, solo developers worried about privacy often type their app brand or studio alias into the Google Payments legal name box. Months later, when Google Play's **Account Verification** prompt asks for a government-issued photo ID, the verification engine compares the human name on your passport against the studio alias locked in Google Payments — and rejects the upload immediately.",
          "Remember how Google Play separates public branding from KYC identity: on an Individual/Personal account, your public Play Store listing displays your chosen **Developer Name** (e.g., `Example Labs`), while Google verifies your **Legal Name** privately (note that EU DSA Trader accounts also display verified trader details to EEA users; developers wanting corporate separation use an LLC + D-U-N-S Organization account)."
        ]
      },
      {
        heading: "Resolving Locked Payments Profile Names & Cross-Border Moves",
        paragraphs: [
          "If `payments.google.com -> Settings` prevents editing your legal name (or if you relocated to a new country since opening an old Google account), do not upload mismatched documents hoping a reviewer will overlook the difference. For legal name updates or spelling corrections on an locked Payments profile, follow Google Payments' official legal-name edit support flow first — or, if you moved countries permanently before creating an app, ensure you bind a Payments profile created in your current legal country of residence.",
          "If your verification attempts are already exhausted with an appeal banner showing inside Play Console, submit Google Play's official **Developer Account Verification Appeal** form attaching both your ID and a clear explanation of the Payments profile correction."
        ]
      },
      {
        heading: "Finish KYC Verification Before Starting Your 14-Day Closed Test",
        paragraphs: [
          "Unverified Play Console accounts cannot roll out releases to Production — and missed verification deadlines freeze Closed Testing updates too. Complete identity, phone, and email verification *before* starting your 14-day GOOtester human closed test ($6 Basic, $12 Standard, or $20 Premium; service clock starting strictly after verified `gootester-community@googlegroups.com` setup) so administrative holds never interrupt your launch."
        ]
      }
    ],
    faqs: [
      {
        question: "Can I use an LLC bank statement to verify a Personal Google Play Console account?",
        answer:
          "No. A Personal Play Console account must be verified with the individual account owner's personal government photo ID and personal residential address proof. To verify under a company LLC/Ltd name, you must register (or create) an Organization Play Console account backed by a Dun & Bradstreet D-U-N-S number."
      },
      {
        question: "What if I live with family or in university housing and don't have a utility bill in my name?",
        answer:
          "Official monthly bank statements, credit-card statements (with sensitive card numbers masked only if permitted, though standard full-page official bank PDFs showing name + residential address work best), government tax correspondence, or official government-issued ID cards displaying your current residential address (where accepted in your country) are standard alternatives."
      },
      {
        question: "How many days does Google Play take to review identity verification documents?",
        answer:
          "Clean, matching photo ID and address submissions typically clear within 24 to 72 hours, whereas manual escalations or appeals during peak periods can take 5 to 10 business days."
      }
    ],
    relatedBlogSlugs: [
      "google-play-account-verification-deadlines-identity-duns-checklist",
      "google-play-eu-trader-status-dsa-address-privacy-indie-devs",
      "google-play-personal-vs-organization-developer-account-duns"
    ]
  },
  {
    slug: "unverified-developer-install-blocked-brazil-indonesia-thailand",
    errorBannerText: "App not installed: This app's developer hasn't been verified by Google (Certified Android OS Block)",
    severity: "Blocker",
    surface: "Certified Android OS (2026/2027)",
    title: "Fix Certified Android 'Unverified Developer Install Blocked' (Brazil, Indonesia, Singapore & Thailand 2026/2027)",
    subtitle:
      "Resolve OS-level APK installation blocks enforced on Certified Android devices starting September 2026 in Brazil, Indonesia, Singapore & Thailand (and globally in 2027) under Google's Android Developer Verification mandate.",
    metaTitle:
      "Fix Unverified Developer Install Blocked (2026/2027) — GOOtester",
    metaDescription:
      "Fix Certified Android 'unverified developer' install blocks in Brazil, Indonesia, Singapore, Thailand (2026) and globally (2027). Register SHA-256 keys.",
    canonicalPath: "/errors/unverified-developer-install-blocked-brazil-indonesia-thailand",
    directAnswer:
      "Starting September 2026 on Certified Android devices in Brazil, Indonesia, Singapore, and Thailand — and expanding globally in 2027 — Android blocks installing apps whose developer identity, `applicationId`, and SHA-256 signing certificate are unregistered with Google. Resolve this by completing Google developer identity verification and distributing betas via Play App Signing Closed Testing.",
    rootCauses: [
      {
        title: "Distributing raw APKs signed with an unregistered local keystore in Phase-1 enforced markets",
        detail:
          "Sharing direct `.apk` downloads via Telegram, WhatsApp, GitHub Releases, or Firebase App Distribution signed with a key whose SHA-256 certificate and `applicationId` were never registered in Google's Android Developer Console or Play Console triggers Certified Android's OS-level verification block."
      },
      {
        title: "Signing release APKs with Android Studio's auto-generated `~/.android/debug.keystore`",
        detail:
          "Debug certificates are strictly for local USB `adb install` engineering sessions and cannot be registered as verified public distribution certificates across Certified Android devices."
      },
      {
        title: "Unfinished KYC / D-U-N-S verification on your Google Play or Android Developer Console account",
        detail:
          "Creating a developer console account without completing government photo ID, address, phone/email, or organization D-U-N-S verification leaves your signing certificates unverified."
      },
      {
        title: "Mismatched `applicationId` or rotated keystore not added to your registered package record",
        detail:
          "Changing `applicationId` (e.g. `com.example.app.beta`) or signing CI builds with a fresh keystore without registering the new package + SHA-256 digest causes Certified Android's Play Protect verifier to block installation."
      }
    ],
    fixSteps: [
      {
        title: "Complete Developer Identity Verification in Google Play Console (or Android Developer Console)",
        detail:
          "Submit legal identity, residential/corporate address, and D-U-N-S (for organizations) so your developer entity holds active `Verified` standing with Google."
      },
      {
        title: "Route pre-launch beta cohorts through Google Play Closed Testing (`gootester-community@googlegroups.com`) instead of raw APKs",
        detail:
          "Uploading an `.aab` to Google Play Closed Testing signs split APKs automatically with your verified Play App Signing certificate AND counts toward your mandatory 12-tester, 14-day Production Access requirement."
      },
      {
        title: "Register off-Play `applicationId` + SHA-256 certificates if distributing direct enterprise/web APKs",
        detail:
          "If you also distribute APKs outside Google Play (direct web downloads or third-party stores), register your exact `applicationId` and production keystore `SHA-256` fingerprint inside Google's Android Developer Console."
      },
      {
        title: "Inspect your APK's actual signing certificate with `apksigner verify --print-certs`",
        detail:
          "Confirm the exact SHA-256 digest embedded in your distributed `.apk` matches the SHA-256 registered in your verified developer console character-for-character."
      },
      {
        title: "Use USB/Wireless `adb install` exclusively for local engineering iteration",
        detail:
          "Keep unverified scratch packages strictly on local USB-connected test phones rather than emailing raw debug APKs to remote testers in Brazil, Indonesia, Singapore, or Thailand."
      }
    ],
    diagnosticSnippet: {
      language: "bash",
      filename: "verify-apk-signing-sha256.sh",
      code: `#!/usr/bin/env bash
set -euo pipefail
APK_PATH="app-release.apk"

echo "[1/2] Printing v2/v3 APK signing certificate SHA-256 digest:"
apksigner verify --verbose --print-certs "\${APK_PATH}" | grep -E "Signer #1 certificate (DN|SHA-256)"

echo "[2/2] Ensure CN!=Android Debug and SHA-256 is registered in Play Console / Android Developer Console!"`
    },
    sections: [
      {
        heading: "Why Certified Android OS Blocks Unverified APKs Starting Sept 2026",
        paragraphs: [
          "Google's multi-year **Android Developer Verification** rollout fundamentally changes how Android treats app installation outside the Play Store on Certified Android devices (phones shipping with Google Play Services and Play Protect). Following massive waves of sideloaded banking and government-impersonation malware in high-growth mobile markets, Google introduced mandatory cryptographic accountability: every app installed on a Certified Android handset must trace back to a verified developer identity and registered `applicationId` + signing key.",
          "Enforcement begins in **September 2026 across Brazil, Indonesia, Singapore, and Thailand**, followed by **worldwide enforcement across Certified Android devices in 2027**. While Google does not review the *content* of off-Play sideloaded apps during this check, any APK lacking a verified developer key binding is blocked at install time by the OS."
        ]
      },
      {
        heading: "Why Google Play Closed Testing Is Now Strictly Superior to Sideloaded Betas",
        paragraphs: [
          "Previously, indie developers frequently sent raw `app-release.apk` files over Discord or WhatsApp to beta testers in Jakarta, São Paulo, or Bangkok to 'test quickly before setting up Play Console'. Today, that workflow hits a double wall: Certified Android blocks unverified APKs at the OS level, AND zero sideloaded installs count toward Google Play's **12-tester, 14-consecutive-day Closed Testing** requirement!",
          "Uploading your `.aab` directly to a Google Play **Closed Testing** track solves both problems cleanly. Google Play App Signing signs every split APK with your verified Google-managed certificate (trusted natively across Brazil, Indonesia, Singapore, Thailand, and all 170+ countries) while simultaneously advancing your 14-day Production Access eligibility."
        ]
      },
      {
        heading: "Coordinating Verified Global Closed Testers Safely on GOOtester",
        paragraphs: [
          "Check your readiness timeline in `/tools/android-developer-verification-2027-checker`, complete Play Console identity verification, and add `gootester-community@googlegroups.com` to your Closed Testing track. GOOtester's service clock starts only after verified track setup — coordinating 12 ($6 Basic), 15 ($12 Standard), or 25 ($20 Premium) consented human testers through official Google Play opt-in links alongside separate physical-device ARM64 ADB QA on Standard/Premium."
        ]
      }
    ],
    faqs: [
      {
        question: "Does this OS install block affect users downloading my app from Google Play Closed Testing?",
        answer:
          "Once your Google Play Console developer identity is verified and your `.aab` is distributed via Google Play App Signing on Closed Testing or Production, Certified Android automatically trusts your Play-distributed builds in Brazil, Indonesia, Singapore, Thailand, and worldwide."
      },
      {
        question: "What if I distribute both on Google Play AND as a direct APK download on my website?",
        answer:
          "Because Google Play App Signing signs Play Store downloads with Google's cloud-managed App Signing key while your website APK is signed with your own self-managed release keystore, ensure your self-managed off-Play release keystore SHA-256 is also registered under your verified developer identity in the Android Developer Console."
      },
      {
        question: "Are AOSP devices without Google Play Services affected by Certified Android Developer Verification?",
        answer:
          "Google's enforcement applies specifically to **Certified Android devices** (devices certified with Google Mobile Services / Play Protect, which represent the vast majority of consumer smartphones outside mainland China)."
      }
    ],
    relatedBlogSlugs: [
      "google-play-account-verification-deadlines-identity-duns-checklist",
      "google-play-closed-testing-country-availability-region-locks",
      "install-and-test-android-aab-locally-bundletool-guide"
    ]
  },
  {
    slug: "health-apps-declaration-organization-account-required",
    errorBannerText: "Health apps policy: Selected health features require an Organization developer account",
    severity: "Policy Rejection",
    surface: "App Content -> Health Apps",
    title: "Fix 'Selected Health Features Require an Organization Developer Account' in Play Console",
    subtitle:
      "Resolve Google Play Health Apps rejections on Personal developer accounts — correcting accidental clinical checkbox selections on wellness trackers or migrating regulated medical apps to a D-U-N-S Organization account.",
    metaTitle:
      "Fix Health Apps Organization Account Required Error — GOOtester",
    metaDescription:
      "Fix Google Play 'Selected health features require an Organization developer account'. Rescope wellness trackers or migrate medical apps to D-U-N-S accounts.",
    canonicalPath: "/errors/health-apps-declaration-organization-account-required",
    directAnswer:
      "Google Play blocks personal developer accounts from publishing apps declared under regulated clinical, medical-device, disease-management, or human-subject research health categories. If your app is a non-medical fitness, nutrition, or sleep tracker, uncheck regulated medical boxes and add wellness disclaimers; if genuinely clinical, transfer to a verified D-U-N-S Organization account.",
    rootCauses: [
      {
        title: "Over-checking clinical or disease-management boxes for a simple lifestyle/fitness tracker",
        detail:
          "Solo developers building a workout log, fasting timer, or hydration reminder mistakenly check 'Disease and condition management' or 'Medical reference' in `App content -> Health apps`, triggering an Organization-account block."
      },
      {
        title: "Store Listing screenshots or app UI claiming to diagnose, treat, or monitor medical conditions",
        detail:
          "Even if you uncheck clinical boxes on the form, phrases like 'Detect arrhythmia', 'Manage diabetes insulin dosing', or 'Clinical depression therapy' in your Store Listing cause human reviewers to classify the app as regulated healthcare."
      },
      {
        title: "Connecting to regulated external medical hardware or clinical EHR portals on an Individual account",
        detail:
          "Apps acting as companions to FDA/CE-cleared medical sensors (glucometers, pulse oximeters for clinical monitoring, digital stethoscopes) or hospital EHRs strictly require verified Organization developer accounts."
      },
      {
        title: "Requesting clinical Android Health Connect (`MEDICAL_DATA`) permissions on a Personal account",
        detail:
          "Declaring Personal Health Record (`PHR` / immunization / lab result) medical permissions in `AndroidManifest.xml` restricts eligibility to verified healthcare organizations."
      }
    ],
    fixSteps: [
      {
        title: "Determine honestly whether your product is General Wellness vs. Regulated Clinical/Medical",
        detail:
          "Review `/declarations/health-apps-declaration`. General fitness, workout, macro/calorie logging, meditation, and sleep-habit journals can stay on Personal accounts; clinical/diagnostic products cannot."
      },
      {
        title: "Path A (Wellness App): Edit `App content -> Health apps` to select ONLY non-clinical categories",
        detail:
          "Uncheck every clinical, medical-device, healthcare-services, and human-research option; select only accurate wellness boxes such as `Activity and fitness`, `Nutrition and weight management`, or `Stress management, relaxation, mental acuity`."
      },
      {
        title: "Path A (Wellness App): Scrub diagnostic medical claims & add an in-app informational disclaimer",
        detail:
          "Remove disease-treatment language from your app UI and Store Listing (`Main store listing`), add a visible 'For general wellness/informational purposes only; not medical advice' notice, and upload an updated `.aab` if UI copy changed."
      },
      {
        title: "Path B (Genuine Medical App): Register a legal entity, obtain D-U-N-S, and open an Organization account",
        detail:
          "If your app genuinely delivers clinical care, telemedicine, or regulated device telemetry, incorporate (LLC/Corp), obtain a free Dun & Bradstreet D-U-N-S number, verify an Organization Play Console account, and transfer or recreate the app there."
      },
      {
        title: "Submit updated App Content + Store Listing edits together inside `Publishing overview`",
        detail:
          "Always send both your revised `Health apps` declaration and updated Store Listing copy together in one `Publishing overview` batch so reviewers evaluate the aligned state simultaneously."
      }
    ],
    diagnosticSnippet: {
      language: "xml",
      filename: "AndroidManifest-wellness-audit.xml",
      code: `<!-- SAFE on Personal Accounts (when paired with visible fitness UI & Privacy Policy): -->
<uses-permission android:name="android.permission.health.READ_STEPS" />
<uses-permission android:name="android.permission.health.READ_EXERCISE" />

<!-- REMOVE on Personal Wellness Apps (Clinical PHR / Medical Records trigger Org blocks!): -->
<uses-permission
    android:name="android.permission.health.READ_MEDICAL_DATA_VACCINES"
    tools:node="remove" />`
    },
    sections: [
      {
        heading: "Why Google Play Enforces Institutional KYC on Clinical Health Apps",
        paragraphs: [
          "Health misinformation and unvalidated smartphone 'diagnostic' apps pose acute physical safety risks to users. Rather than banning health software outright, Google Play drew a bright regulatory boundary inside `App content -> Health apps`: **consumer wellness and lifestyle fitness** remain open to verified individual indie developers, whereas **regulated clinical, diagnostic, medical-device, and research software** requires corporate D-U-N-S verification so regulatory accountability attaches to a legal organization.",
          "Roughly 80% of solo developers who hit this error are not actually building hospital software — they built a clean intermittent-fasting timer, Kegel exercise coach, or gym rep tracker and checked extra health boxes 'just to be thorough'. Rescoping checkboxes and copy accurately resolves those false-positive rejections cleanly."
        ]
      },
      {
        heading: "Words & Features That Push a Wellness App Across the Clinical Line",
        paragraphs: [
          "Be careful not to create a contradiction between your revised `Health apps` checkboxes and your app's visible screens! Even if you select only `Stress management, relaxation, mental acuity`, a mindfulness app whose onboarding asks PHQ-9 clinical depression screening scores and outputs 'Moderate Clinical Depression Detected' will still be rejected as unverified clinical software.",
          "Keep wellness apps focused on user-logged habits, timers, general educational articles citing reputable public health sources, and non-diagnostic progress charts — accompanied by an explicit recommendation to consult a qualified healthcare professional before making medical decisions."
        ]
      },
      {
        heading: "Testing Rescoped Wellness Apps Across Your 14-Day Closed Testing Window",
        paragraphs: [
          "Once your updated `Health apps` declaration clears Google review on your Closed Testing track and `gootester-community@googlegroups.com` is verified, GOOtester's service clock starts — routing 12 ($6 Basic), 15 ($12 Standard), or 25 ($20 Premium) consented human testers to validate your onboarding disclaimers, permission prompts, and usability alongside separate ARM64 ADB QA (Standard/Premium)."
        ]
      }
    ],
    faqs: [
      {
        question: "If I transfer my app from a Personal account to a new D-U-N-S Organization account, do I still need 12 testers?",
        answer:
          "Verified Organization Google Play Console accounts (backed by a D-U-N-S number) are exempt from the personal-account 12-tester, 14-day mandatory closed testing gate — though running closed testing and physical-device QA before public launch remains strongly recommended for stability."
      },
      {
        question: "Can a water-drinking reminder or Pomodoro stretch timer select 'No health features'?",
        answer:
          "If an app tracks hydration, nutrition, sleep, or physical exercise habits, selecting the corresponding non-clinical wellness category (`Activity and fitness` or `Nutrition and weight management`) is more accurate than selecting 'none' and is permitted on Personal accounts."
      },
      {
        question: "Does an AI symptom checker require an Organization developer account?",
        answer:
          "Yes — symptom checkers, differential diagnosis tools, and clinical triage bots fall squarely under regulated medical/clinical decision categories that require an Organization developer account and strict clinical validation disclosures."
      }
    ],
    relatedBlogSlugs: [
      "restricted-categories-health-finance-vpn-closed-testing",
      "transfer-android-app-personal-to-organization-play-console",
      "google-play-personal-vs-organization-developer-account-duns"
    ]
  },
  {
    slug: "webview-spam-minimum-functionality-rejection",
    errorBannerText: "Violation of Minimum Functionality / Spam and Minimum Functionality policy (WebView wrapper)",
    severity: "Policy Rejection",
    surface: "Production & Closed Review",
    title: "Fix Google Play 'Minimum Functionality / WebView Spam' Rejection for Capacitor, TWA & Hybrid Apps",
    subtitle:
      "Turn a rejected WebView, Capacitor, Bubblewrap TWA, or vibe-coded web wrapper into a native-grade Android release with local asset bundling, offline resilience, verified App Links, and mobile-native UX.",
    metaTitle:
      "Fix Google Play WebView & Minimum Functionality Rejection — GOOtester",
    metaDescription:
      "Fix Google Play 'Violation of Minimum Functionality / WebView spam' rejections on Capacitor, TWA, and React web wrappers with offline UI and native polish.",
    canonicalPath: "/errors/webview-spam-minimum-functionality-rejection",
    directAnswer:
      "Google Play rejects hybrid and WebView apps under its Minimum Functionality and Spam policies when an `.aab` simply loads a remote URL inside `android.webkit.WebView`, breaks completely offline with Chromium error screens, shows a TWA browser URL bar, or wraps static web pages without standalone mobile app utility.",
    rootCauses: [
      {
        title: "Bare `WebView.loadUrl(\"https://...\")` wrapper with zero local assets or offline handling",
        detail:
          "Reviewers routinely test hybrid apps under degraded or Airplane-Mode network conditions; rendering Android's raw dino/Chromium `net::ERR_INTERNET_DISCONNECTED` page signals a prohibited thin website wrapper."
      },
      {
        title: "Trusted Web Activity (TWA) displaying Chrome's top URL bar due to broken `assetlinks.json`",
        detail:
          "Packaging a PWA with PWABuilder/Bubblewrap while omitting your Play App Signing SHA-256 certificate from `/.well-known/assetlinks.json` degrades the app into an obvious Chrome Custom Tab browser window."
      },
      {
        title: "Unmodified desktop/marketing website chrome inside the Android viewport",
        detail:
          "Leaving 'Download on the App Store', 'Accept GDPR Cookies', 4-column SaaS marketing footers, pinch-zoom horizontal overflow, or dead `mailto:`/`target=\"_blank\"` popups inside your app triggers Webviews & Affiliate Spam rejection."
      },
      {
        title: "Broken hardware Back button, broken file/camera inputs, or single-screen static content",
        detail:
          "Apps consisting solely of static text/PDFs, wallpaper galleries with zero interactive tooling, or web shells where pressing Android's Back button kills the process from sub-pages fail Minimum Functionality."
      }
    ],
    fixSteps: [
      {
        title: "Bundle compiled HTML/JS/CSS assets locally inside the `.aab` via Capacitor (`webDir: \"dist\"`)",
        detail:
          "Stop loading your UI shell over `https://` on cold boot! Compile your React/Vue/Svelte bundle into `android/app/src/main/assets/public` via Capacitor so screens render instantaneously at 60fps even with zero cell signal."
      },
      {
        title: "Build a native-styled offline state & local persistence layer (`IndexedDB` / SQLite / Preferences)",
        detail:
          "Listen to `@capacitor/network` (or `navigator.onLine`) to display a polished in-app offline banner and allow users to view cached records or queue edits offline without ever seeing a raw browser error code."
      },
      {
        title: "Integrate native Android navigation, system bars, haptics, and share sheets",
        detail:
          "Wire `@capacitor/app` `backButton` routing, edge-to-edge `StatusBar` / `SystemBars` safe areas (`viewport-fit=cover`), native OS share dialogs (`@capacitor/share`), and mobile touch states (`-webkit-tap-highlight-color: transparent`)."
      },
      {
        title: "Strip all web marketing headers, cookie banners, and external browser escape links",
        detail:
          "Boot mobile builds directly into the authenticated/functional app workspace rather than a SaaS landing page, and remove website footer links or unowned third-party frames."
      },
      {
        title: "If using TWA, verify Play App Signing SHA-256 in `assetlinks.json` via `pm get-app-links`",
        detail:
          "For genuine offline-capable PWAs using Bubblewrap TWA, include BOTH your Play App Signing SHA-256 and Upload Key SHA-256 in `https://example.com/.well-known/assetlinks.json` (`HTTP 200`, zero redirects) so the URL bar stays 100% hidden."
      }
    ],
    diagnosticSnippet: {
      language: "typescript",
      filename: "src/nativeShellHardening.ts",
      code: `import { App } from "@capacitor/app";
import { Network } from "@capacitor/network";

// 1. Native Android Back-button route pop (prevents instant app exit from nested views):
App.addListener("backButton", ({ canGoBack }) => {
  if (canGoBack || window.history.length > 1) {
    window.history.back();
  } else {
    App.exitApp();
  }
});

// 2. Intercept connectivity loss before any raw WebView network error can appear:
Network.addListener("networkStatusChange", (status) => {
  document.documentElement.dataset.offline = String(!status.connected);
});`
    },
    sections: [
      {
        heading: "Does Google Play Ban Capacitor, Ionic, or Cordova? (Myth vs. Reality)",
        paragraphs: [
          "Every week on developer forums, someone claims 'Google Play banned WebView apps!'. That claim is false: thousands of production banking, retail, fitness, and indie SaaS apps on Google Play run on **Capacitor, Ionic, Tauri Mobile, and TWA**. What Google Play's strengthened **Minimum Functionality** and **Webviews and Affiliate Spam** policies actually ban are **zero-effort URL bookmarks** (wrapping a third-party or static website in a 10-line `WebView.loadUrl()` shell) and **broken half-finished prototypes**.",
          "When your hybrid app bundles its UI assets inside the APK, launches straight into interactive mobile functionality, handles Airplane Mode gracefully, respects Android's hardware Back gesture and edge-to-edge system bars, and owns the domain/content it serves, it stands on solid policy ground."
        ]
      },
      {
        heading: "The Airplane-Mode Acid Test Every Hybrid Developer Should Run",
        paragraphs: [
          "Before uploading `versionCode 2` to recover from a Minimum Functionality rejection, perform the exact 30-second test Google Play reviewers run: install your release `.aab` via `bundletool`, turn **Airplane Mode ON**, cold-launch your app icon, tap every bottom-navigation tab, and press the system Back gesture three times.",
          "If you see a white screen, an infinite unlabelled spinner, Android's dead-dino `Webpage not available` error, or a Chrome Custom Tabs toolbar, do NOT submit yet — fix offline rendering and local asset packaging first!"
        ]
      },
      {
        heading: "Demonstrating Mobile-Native Iteration Across 14-Day Closed Testing",
        paragraphs: [
          "After upgrading your hybrid shell from a thin URL wrapper to a locally bundled app, roll out the updated `versionCode` to your Closed Testing track. On GOOtester ($6 Basic, $12 Standard, $20 Premium; clock starting after verified `gootester-community@googlegroups.com` setup), consented human testers catch leftover webisms (tiny tap targets, keyboard overlap, broken back-navigation) while Standard/Premium's separate ARM64 ADB QA measures real WebView RAM PSS and `gfxinfo` scroll smoothness."
        ]
      }
    ],
    faqs: [
      {
        question: "Can I appeal a Webviews Spam rejection if I wrapped my own blog or company brochure site?",
        answer:
          "Appealing without adding interactive app functionality almost always fails, even when you 100% own the domain! Google Play explicitly states that apps whose primary purpose is driving affiliate traffic or rendering a static website/content brochure without native app value violate Minimum Functionality."
      },
      {
        question: "Why did my TWA show a browser URL bar on Google Play when it had no URL bar on my test phone?",
        answer:
          "Because your local test APK was signed with your local keystore, whereas Google Play re-signed your `.aab` with your **Play App Signing certificate**. Add the SHA-256 fingerprint from `Play Console -> Setup -> App signing` into `/.well-known/assetlinks.json` using `/tools/digital-asset-links-assetlinks-generator`."
      },
      {
        question: "Should I switch from Capacitor to Flutter or React Native just to pass Google Play review?",
        answer:
          "You do not need to rewrite a working Capacitor app in Dart or Kotlin just to clear review — bundling static assets locally, handling offline states, removing web marketing clutter, and wiring native back/inset behaviors resolves hybrid UX rejections cleanly (see `/compare/webview-capacitor-twa-vs-expo-flutter-play-review`)."
      }
    ],
    relatedBlogSlugs: [
      "capacitor-ionic-web-to-android-google-play-closed-testing",
      "twa-bubblewrap-pwa-google-play-closed-testing",
      "testing-android-app-links-assetlinks-json-closed-testing"
    ]
  },
  {
    slug: "play-app-signing-key-upgrade-lost-keystore-reset",
    errorBannerText: "Your Android App Bundle is signed with the wrong key. Ensure that your App Bundle is signed with the correct signing key",
    severity: "Blocker",
    surface: "Setup -> App Signing",
    title: "How to Reset a Lost Upload Keystore in Google Play Console (48-Hour PEM Recovery Guide)",
    subtitle:
      "Lost `upload-keystore.jks`, forgot your keystore password, or wiped your laptop mid-14-day closed test? Recover cleanly via Play App Signing's official `upload_certificate.pem` reset without losing your `applicationId` or testers.",
    metaTitle:
      "Reset Lost Upload Keystore in Google Play Signing — GOOtester",
    metaDescription:
      "Lost your Android upload keystore or password? Generate a new 2048-bit RSA upload_certificate.pem and reset your key in Google Play App Signing in 48 hours.",
    canonicalPath: "/errors/play-app-signing-key-upgrade-lost-keystore-reset",
    directAnswer:
      "Because all modern `.aab` apps enroll in Google Play App Signing, losing your local `.jks` upload keystore or password is NOT fatal to your app or active 14-day closed test. Generate a new 2048-bit RSA keystore, export `upload_certificate.pem`, and submit an Upload Key Reset inside `Setup -> App signing` (activating after a 48-hour security cooldown).",
    rootCauses: [
      {
        title: "Unbacked local `upload-keystore.jks` lost after laptop OS reinstall or disk failure",
        detail:
          "Developers generate a release keystore in Android Studio (`~/keystores/upload.jks`), omit it from git (correctly!), forget to back it up to a password manager vault, and lose it when switching computers."
      },
      {
        title: "Switching between local Gradle builds and Expo EAS / CI cloud-generated keystores",
        detail:
          "Uploading `versionCode 1` manually from Android Studio binds Keystore A, then running `eas build` and letting EAS generate a brand-new remote Keystore B triggers an instant SHA-1 upload-key mismatch error."
      },
      {
        title: "Confusing 'Upload Key Reset' (Recoverable!) with 'App Signing Key Upgrade' (Annual Rotation)",
        detail:
          "Inside `Setup -> App signing`, clicking `Request key upgrade` rotates Google's cloud distribution key for new installs rather than fixing a lost local upload `.jks` — you must click **`Request upload key reset`** instead!"
      },
      {
        title: "Generating an Elliptic Curve (EC) or 1024-bit upload key rejected by Play Console's PEM validator",
        detail:
          "Play Console's upload key reset workflow strictly expects a standard **2048-bit (or 4096-bit) RSA** X.509 certificate exported in RFC-compliant `.pem` format with multi-decade validity (`-validity 9125`+)."
      }
    ],
    fixSteps: [
      {
        title: "First check if EAS or CI still holds a copy (`npx eas-cli credentials -p android`)",
        detail:
          "Before triggering a 48-hour reset cooldown, verify whether Expo EAS Credentials, GitHub Actions Secrets, or 1Password/Bitwarden already stores the original `.jks` matching Play Console's expected `SHA-1`."
      },
      {
        title: "Generate a brand-new 2048-bit RSA upload keystore (`upload-keystore-new.jks`)",
        detail:
          "Run `keytool -genkeypair -v -storetype PKCS12 -keystore upload-keystore-new.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000` and save the keystore + passphrase immediately in an encrypted password vault."
      },
      {
        title: "Export ONLY the public X.509 certificate (`upload_certificate.pem`) — NEVER send the `.jks`",
        detail:
          "Run `keytool -export -rfc -keystore upload-keystore-new.jks -alias upload -file upload_certificate.pem` to create the ASCII `-----BEGIN CERTIFICATE-----` public certificate file."
      },
      {
        title: "Submit `Request upload key reset` as the Play Console Account Owner",
        detail:
          "Log into Play Console as the **Account Owner**, open `Test and release -> Setup -> App signing`, click `Request upload key reset`, select 'I lost my upload key', upload `upload_certificate.pem`, and confirm."
      },
      {
        title: "Wait out Google's 48-hour security cooldown, then upload `versionCode + 1` signed with the new key",
        detail:
          "Google enforces an automated ~48-hour security delay (notifying account admins to prevent hostile hijack) before activating the new upload key; once active, build and upload your next `.aab`."
      }
    ],
    diagnosticSnippet: {
      language: "bash",
      filename: "generate-new-upload-key-pem.sh",
      code: `#!/usr/bin/env bash
set -euo pipefail

# 1. Generate new PKCS12 2048-bit RSA upload keystore (back this file + password up in your vault!):
keytool -genkeypair -v \\
  -storetype PKCS12 \\
  -keystore upload-keystore-new.jks \\
  -alias upload \\
  -keyalg RSA -keysize 2048 -validity 10000

# 2. Export RFC PEM public certificate to upload in Play Console -> Setup -> App signing:
keytool -export -rfc \\
  -keystore upload-keystore-new.jks \\
  -alias upload \\
  -file upload_certificate.pem

# 3. Print new SHA-1 / SHA-256 for verification:
keytool -list -v -keystore upload-keystore-new.jks -alias upload | grep -E "SHA1:|SHA256:"`
    },
    sections: [
      {
        heading: "Why Losing an Upload Key Does NOT Break Existing Testers or Firebase Auth",
        paragraphs: [
          "In the pre-2021 APK era, losing your signing `.keystore` was catastrophic: you could never update that `applicationId` again and had to publish a brand-new app from zero installs. **Google Play App Signing** completely eliminated that single point of failure by splitting signing into two keys: (1) your local **Upload Key**, used solely to authenticate `.aab` uploads between your machine and Google Play Console, and (2) Google's cloud-vaulted **App Signing Key**, which actually signs the APKs delivered to users' phones.",
          "Because resetting your Upload Key does **not** change your Google-managed App Signing Key, none of your active Closed Testing participants get logged out, over-the-air Play updates continue seamlessly on the same `applicationId`, and your production Firebase OAuth / `assetlinks.json` SHA-256 fingerprint stays 100% unchanged!"
        ]
      },
      {
        heading: "Upload Key Reset vs. App Signing Key Upgrade: Never Click the Wrong Button",
        paragraphs: [
          "Look very carefully inside `Test and release -> Setup -> App signing`, because Google places two similarly named links on the same page. **`Request upload key reset`** (under the *Upload key certificate* card at the bottom) fixes a lost or compromised local `.jks` keystore in 48 hours with zero impact on installed users.",
          "**`Request key upgrade`** (under the top *App signing key certificate* card) is an advanced cryptographic rotation feature limited to once per year that issues a brand-new distribution key for new installs — which requires updating Firebase, Google Cloud OAuth, Facebook Login, Maps API keys, and `assetlinks.json` with dual SHA-1/SHA-256 hashes! When you simply lost your laptop `.jks`, always use **Upload key reset**."
        ]
      },
      {
        heading: "Managing a 48-Hour Key Reset During an Active 14-Day Closed Test",
        paragraphs: [
          "What if you lose your upload keystore on Day 6 of an active 14-day closed testing campaign? Don't panic and don't pause your Closed Testing track! Your currently published `versionCode 1` remains live for all opted-in testers while Google's 48-hour upload-key cooldown ticks down, so your 14-day consecutive opt-in counter keeps advancing uninterrupted.",
          "On GOOtester Standard ($12, 15 testers / 16d incl. 2 buffer days) and Premium ($20, 25 testers / 24d incl. 3 buffer days), built-in schedule buffer days easily absorb a 48-hour key reset so you can still ship `versionCode 2` signed with your new upload key on Day 8 and run separate physical-device ARM64 ADB QA before Production Access."
        ]
      }
    ],
    faqs: [
      {
        question: "How many times per year does Google Play allow resetting a lost Upload Key?",
        answer:
          "Google Play typically permits one self-serve Upload Key Reset per year per app via the Console UI (additional emergency resets require contacting Google Play Developer Support directly), so store your newly generated `.jks` and passphrase in two independent encrypted backups immediately!"
      },
      {
        question: "Why is 'Request upload key reset' greyed out in my Google Play Console?",
        answer:
          "Only the **Account Owner** of the Google Play Console developer account (not Admin or Release Manager sub-users) has permission to initiate an Upload Key Reset — sign in with the primary Account Owner Google email."
      },
      {
        question: "How do I import my new `.jks` back into Expo EAS after Play Console approves the reset?",
        answer:
          "Run `npx eas-cli credentials --platform android`, select your `production` build profile -> `Keystore: Manage everything needed to build your project` -> `Set up a new keystore`, and upload `upload-keystore-new.jks` with its exact alias (`upload`) and passwords."
      }
    ],
    relatedBlogSlugs: [
      "google-play-app-signing-upload-key-reset-aab-errors",
      "fix-google-sign-in-firebase-auth-sha1-mismatch-play-signing",
      "zero-credential-security-never-share-play-console-login-or-keystore"
    ]
  }
]);


/* ============================================================================
 * 5. WAVE 7 HIGH-INTENT COMPARISON GUIDES (4 ITEMS)
 * ========================================================================== */

export const WAVE7_COMPARE_GUIDES = deepFreeze([
  {
    slug: "gootester-vs-reddit-r-androidclosedtesting-swaps",
    canonicalPath: "/compare/gootester-vs-reddit-r-androidclosedtesting-swaps",
    title: "GOOtester ($6–$20 One-Time) vs. Reddit r/AndroidClosedTesting Reciprocal Swaps",
    subtitle:
      "An engineering breakdown of free subreddit 'test-for-test' screenshot swaps versus dedicated 12-to-25 consented human cohorts — comparing binomial Day-10 dropout math, developer hours, phone hygiene, and Production Access evidence.",
    metaTitle:
      "GOOtester vs. Reddit r/AndroidClosedTesting Swaps — GOOtester",
    metaDescription:
      "Compare GOOtester ($6–$20 one-time) vs Reddit r/AndroidClosedTesting swaps: Day-10 attrition math, developer hours, phone security, and Production Access.",
    directAnswer:
      "Reddit's `r/AndroidClosedTesting` community costs $0 in cash yet typically consumes 10–16 hours of reciprocal app installs, daily screenshot replies, and dropout replacement because swap partners uninstall your app once their own 14-day clock finishes. GOOtester ($6/$12/$20 one-time) aligns consented human testers to your full campaign window with zero reciprocal chores.",
    verdictSummary:
      "Use `r/AndroidClosedTesting` if you have zero budget, own a dedicated secondary burner Android phone for installing 25+ unvetted APKs, and are comfortable recruiting 30+ swap partners to survive 40%+ mid-window uninstallation churn. Choose GOOtester ($6 Basic, $12 Standard, or $20 Premium one-time) if your coding hours are worth more than $1/hour and you want synchronized 14–24 day human retention plus versioned QA evidence.",
    matrix: {
      headers: [
        "Evaluation Factor",
        "GOOtester Managed Cohort ($6 / $12 / $20)",
        "Reddit r/AndroidClosedTesting Reciprocal Swaps"
      ],
      rows: [
        [
          "Direct Cash Price",
          "$6 (12 testers), $12 (15 testers + ADB QA), or $20 (25 testers + ADB QA) one-time",
          "$0 cash outlay"
        ],
        [
          "Developer Labor Required",
          "~15 minutes Play Console Google Group setup + normal coding",
          "10–16 hours commenting, installing 25+ stranger apps & posting daily screenshots"
        ],
        [
          "Schedule Synchronization",
          "All 12–25 testers aligned to YOUR dedicated 14–24 day window",
          "Desynchronized: peers on Day 12 graduate in 48h and bulk-uninstall your app"
        ],
        [
          "Binomial 14-Day Quorum Survival (at N=12, 3%/day churn)",
          "Mitigated via compensated commitment + 15/25-tester buffers (87.6%–97.6%+)",
          "0.60% at exact N=12 (requires over-recruiting 25–35 Redditors to survive)"
        ],
        [
          "Personal Smartphone Security",
          "Zero stranger pre-release apps installed on your personal phone",
          "High exposure unless isolated onto a wiped secondary test handset"
        ],
        [
          "Quality of Bug & UX Feedback",
          "Structured observations bound to exact `versionCode` (`1 -> 2 -> 3`)",
          "Mostly 'Installed bro, here is home screenshot, test mine back'"
        ],
        [
          "Hardware Telemetry (`meminfo` / `gfxinfo`)",
          "Included separately via physical ARM64 ADB QA on Standard ($12) & Premium ($20)",
          "None — informal comment screenshots only"
        ],
        [
          "Production Access Guarantee",
          "None — Google Play alone decides Production Access",
          "None — Google Play alone decides Production Access"
        ]
      ]
    },
    sections: [
      {
        heading: "Why Subreddit 'Screenshot-for-Screenshot' Swaps Fail Around Day 9",
        paragraphs: [
          "Subreddits like `r/AndroidClosedTesting` and `r/TestersCommunity` grew organically out of developer solidarity after Google Play introduced the 20-tester (now 12-tester) 14-day personal account gate. Every morning, dozens of indie developers post their Google Group link and `play.google.com/apps/testing/<package>` link, promising to install your app for 14 days if you reply with a screenshot of theirs.",
          "The structural problem isn't malice — it is **asymmetric graduation**. Half the developers replying to your thread on Monday started *their* closed test ten days earlier. By Thursday, Google approves their Production Access application. Relieved to reclaim 4 GB of storage from 30 test apps cluttering their launcher, they bulk-uninstall all test apps or leave Google Groups — dropping your opted-in count below 12 mid-stream.",
          "Because binomial probability punishes zero-margin cohorts (`0.97^14 = 65.3%` individual retention; `0.653^12 = 0.60%` cohort survival at `N = 12`), surviving a Reddit swap reliably requires recruiting 25 to 35 strangers and opening 25 to 35 apps every day for two weeks."
        ],
        bullets: [
          "Exact `N = 12` uncompensated swaps almost always dip to 10–11 testers mid-window.",
          "Reciprocal screenshot threads optimize for opening the splash screen for 3 seconds, not finding real bugs.",
          "Installing 30 unreviewed APKs onto your primary banking/2FA phone creates avoidable security risk."
        ]
      },
      {
        heading: "What Google Play Reviewers Actually Read on Day 15",
        paragraphs: [
          "Getting Play Console's dashboard counter to `14 of 14 days` only unlocks the `Apply for production` button; a human review step still evaluates your 3 questionnaire answers, release cadence, and engagement signals. When all 20 swap replies in your Reddit thread simply pasted a screenshot of your login screen without creating an account or reporting a single usability issue, writing an honest, specific answer to Question 2 (*'What changes did you make based on tester feedback?'*) becomes extraordinarily difficult.",
          "On GOOtester, human tester feedback attaches directly to the `versionCode` tested so you can fix concrete UI/onboarding friction in `versionCode 2` and `versionCode 3`, while Standard ($12) and Premium ($20) add isolated physical-device ARM64 ADB QA (`dumpsys meminfo`, `gfxinfo`, `logcat` crash/ANR checks) that never inflates human tester counts."
        ]
      },
      {
        heading: "Can You Combine Organic Subreddit Testers with GOOtester?",
        paragraphs: [
          "Absolutely! This isn't an ideological binary. Because Google Play Console lets you authorize multiple Google Groups or combine `gootester-community@googlegroups.com` with your own community testers on the same Closed Testing track, many builders lock in a $12 Standard GOOtester cohort (15 consented humans + 2 buffer days, service clock starting strictly after verified track setup) to secure uninterrupted quorum floor while sharing their app casually with genuine target users in niche subreddits."
        ]
      }
    ],
    faqs: [
      {
        question: "Is posting on `r/AndroidClosedTesting` against Google Play Terms of Service?",
        answer:
          "Recruiting real human peer testers on Reddit or forums is permitted by Google Play — provided you NEVER trade, buy, or incentivize fake 5-star public Play Store reviews. The drawback of subreddit swaps is purely operational: high mid-window dropout rates, 12+ hours of manual reciprocal labor, and shallow feedback."
      },
      {
        question: "If I already have 6 testers from Reddit, can I add GOOtester to reach 15+ safely?",
        answer:
          "Yes. Add `gootester-community@googlegroups.com` under `Closed testing -> Testers -> Google Groups` alongside your existing group/list, publish the change in `Publishing overview`, and verify your setup in GOOtester to layer a dedicated 12, 15, or 25-tester cohort onto your active track."
      },
      {
        question: "Why doesn't GOOtester charge a monthly subscription like 'tester club' apps?",
        answer:
          "Solo Android developers ship per app, not on a recurring monthly retainer. Charging a transparent one-time $6, $12, or $20 USD per app via Dodo Payments ensures zero surprise renewals while your app sits in Google review."
      }
    ],
    relatedBlogSlugs: [
      "why-test-for-test-exchange-apps-fail-day-9-dropout-crisis",
      "how-to-get-12-testers-for-google-play-free-vs-paid-methods",
      "economics-of-indie-android-publishing-cost-of-14-day-delays"
    ]
  },
  {
    slug: "gootester-vs-fiverr-upwork-testers",
    canonicalPath: "/compare/gootester-vs-fiverr-upwork-testers",
    title: "GOOtester ($6–$20) vs. Fiverr & Upwork '12/20 Google Play Testers' Gigs",
    subtitle:
      "Protect your Play Console developer identity from Associated Account contagion bans, 1-PC BlueStacks emulator farms, 3-day gig auto-completion traps, and prohibited '5-star review' bundles.",
    metaTitle:
      "GOOtester vs. Fiverr & Upwork Google Play Testers — GOOtester",
    metaDescription:
      "Compare GOOtester ($6–$20 one-time) vs Fiverr and Upwork 12/20 Google Play tester gigs: Play Integrity emulator detection, admin ban risks, and 14-day safety.",
    directAnswer:
      "Many low-cost Fiverr and freelance '20 testers' gigs endanger your Google Play Console account by cycling throwaway accounts across desktop emulators behind one IP, asking for `Users and permissions` invites that trigger Associated Account contagion bans, or bundling prohibited 5-star reviews. GOOtester routes consented humans strictly via `gootester-community@googlegroups.com` with zero console access.",
    verdictSummary:
      "Hiring a dedicated senior QA engineer on Upwork ($35–$80/hr) is great for deep bespoke exploratory auditing on 1–2 devices, whereas cheap '$5–$25 for 20 testers' marketplace gigs pose severe account-termination and `More testing required` risks due to emulator cloning and console permission sharing. For fulfilling the 12-tester, 14-day Closed Testing cohort safely at indie pricing ($6/$12/$20), GOOtester delivers zero-credential Google Group routing, full 14–24 day alignment, and strict provenance separation.",
    matrix: {
      headers: [
        "Security & QA Dimension",
        "GOOtester ($6 / $12 / $20 One-Time)",
        "Cheap Fiverr '12–20 Testers' Gigs ($10–$35)",
        "Individual Upwork QA Freelancers ($25–$75/hr)"
      ],
      rows: [
        [
          "Play Console Credentials / Invites",
          "NEVER requested — `gootester-community@googlegroups.com` Google Group only",
          "Often requests `Users and permissions` email invite (Ban risk!)",
          "Sometimes requested for release uploads (Use caution)"
        ],
        [
          "Device & Account Authenticity",
          "Consented human participants on independent Android phones",
          "Frequently 1 seller cycling 15–20 accounts on LDPlayer / 2 rooted phones",
          "Genuine single human QA engineer (1–3 test devices, not 12+)"
        ],
        [
          "Play Integrity Signal",
          "Authentic Play Store opt-ins across diverse devices & networks",
          "Fails `MEETS_DEVICE_INTEGRITY` on emulators / single-IP farms",
          "Passes on 1–2 devices (still short of 12 distinct testers)"
        ],
        [
          "14-Day Window vs. Escrow Timer",
          "Full 14d, 16d (14+2), or 24d (21+3) starting AFTER setup check",
          "Fiverr orders often auto-close in 3–5 days before Day 14",
          "Billed hourly across 2+ weeks ($200–$600+ if coordinating 12 people)"
        ],
        [
          "Public 5-Star Review Policy Compliance",
          "100% compliant — private closed testing feedback only",
          "Routinely bundles prohibited 'guaranteed 5-star reviews'",
          "Compliant professional bug tickets"
        ],
        [
          "Automated Hardware Telemetry Honesty",
          "Isolated in separate Automated QA panel (never counted as humans)",
          "ADB scripts frequently disguised as 'human daily opens'",
          "Manual logcat / screen recordings"
        ],
        [
          "All-In Cost per App",
          "$6 Basic / $12 Standard / $20 Premium USD one-time",
          "$10–$45 + hidden 'keep 14 days' gig-extra upsells",
          "$150–$500+ for multi-week coverage"
        ]
      ]
    },
    sections: [
      {
        heading: "Why 'Invite Me to Users & Permissions' Can Permanently Ban Your Identity",
        paragraphs: [
          "Search any freelance marketplace for `Google Play 12 testers` and you will quickly encounter sellers saying: *'Send me an Admin or Release Manager invite to your Play Console and I will handle everything for $15.'* Accepting that offer is one of the most irreversible mistakes an Android developer can make.",
          "Google Play enforces **Associated Developer Account** graph terminations. If that freelancer holds `Users and permissions` access across 80 client Play Consoles and three of those clients upload policy-violating gambling, spyware, or copyright-infringing APKs that get banned, Google's anti-abuse graph links every associated console operator — risking lifetime termination of *your* verified personal Play Console account.",
          "GOOtester operates on a strict **Zero-Credential Architecture**: you never share passwords, never invite anyone to `Users and permissions`, and never upload signing keys. You simply authorize `gootester-community@googlegroups.com` as a non-privileged Google Group on your Closed Testing track."
        ],
        bullets: [
          "Never add any third-party vendor to `Play Console -> Users and permissions`.",
          "Never buy gigs advertising 'Guaranteed Production Approval' or 'Free 5-Star Play Store Reviews'.",
          "Verify that your testing provider's service clock spans all 14+ consecutive days after track readiness."
        ]
      },
      {
        heading: "Play Integrity Attestation vs. Desktop Emulator Farms",
        paragraphs: [
          "How can an individual seller sitting in one room offer '20 daily active testers for $10' delivered in two hours? Usually by cloning twenty aged Gmail accounts across BlueStacks/Nox instances on one desktop PC or swapping accounts on two rooted phones over one residential Wi-Fi router.",
          "Because Google controls `com.android.vending` (Play Store), Google Play Services, and hardware-backed Play Integrity attestation (`MEETS_DEVICE_INTEGRITY`), twenty logins sharing identical motherboard/GPU fingerprints, identical ASN IP addresses, and robotic 10-second launches stick out immediately — leading to ignored engagement signals and `More testing required` rejections after 14 wasted days."
        ]
      },
      {
        heading: "When Upwork QA Engineers Complement GOOtester Cleanly",
        paragraphs: [
          "Individual QA specialists on Upwork are terrific when you want one experienced human tester to spend four hours writing deep accessibility or localization tickets on a single Samsung Galaxy phone — they simply can't be 12 separate Google Play users by themselves! Pairing your own testing (or a specialist UX review) with a $12 Standard or $20 Premium GOOtester cohort gives you 15–25 consented human closed testers, 2–3 buffer days, and separate physical-device ARM64 ADB QA at predictable indie cost."
        ]
      }
    ],
    faqs: [
      {
        question: "What if I already invited a freelancer to `Users and permissions` — should I remove them?",
        answer:
          "Yes, remove unnecessary external users from `Play Console -> Users and permissions` immediately if they don't belong to your permanent core company team, and verify 2-Step Verification on your Account Owner login."
      },
      {
        question: "Why do marketplace gigs promise '100% Guaranteed Google Play Production Approval'?",
        answer:
          "Because marketplace search algorithms reward bold titles, and unscrupulous sellers bank on the order auto-completing in 3–7 days before Google Play's Day-15 review decision even happens. In reality, Google LLC alone controls Production Access decisions."
      },
      {
        question: "How does GOOtester handle automated ADB testing differently from device-farm gigs?",
        answer:
          "Transparency and strict provenance separation: GOOtester runs physical-device ARM64 ADB diagnostics (`meminfo`, `gfxinfo`, `logcat` crash/ANR telemetry) on Standard ($12) and Premium ($20) plans purely as supplemental engineering QA, isolated in a dedicated Automated QA panel and NEVER counted toward your 12-to-25 human testers."
      }
    ],
    relatedBlogSlugs: [
      "why-buying-cheap-fiverr-bot-testers-risks-play-console-termination",
      "zero-credential-security-never-share-play-console-login-or-keystore",
      "human-closed-testers-vs-automated-physical-device-adb-qa"
    ]
  },
  {
    slug: "closed-testing-vs-open-testing-vs-internal-testing",
    canonicalPath: "/compare/closed-testing-vs-open-testing-vs-internal-testing",
    title: "Google Play Closed Testing vs. Open Testing vs. Internal Testing (2026 Track Matrix)",
    subtitle:
      "Which Google Play Console testing track actually unlocks Production Access for personal developer accounts? Compare review speed, tester caps, Google Groups, public visibility, and 14-day clock rules.",
    metaTitle:
      "Closed Testing vs. Open Testing vs. Internal Testing — GOOtester",
    metaDescription:
      "Compare Google Play Closed Testing vs Open Testing vs Internal Testing tracks in 2026. See why ONLY Closed Testing counts toward the 12-tester, 14-day gate.",
    directAnswer:
      "For personal Google Play Console accounts created after November 13, 2023, ONLY **Closed Testing** satisfies the mandatory 12-tester, 14-consecutive-day Production Access requirement. **Internal Testing** rolls out in minutes to up to 100 testers without counting toward the 14-day clock, while **Open Testing** remains locked until Production Access is granted first.",
    verdictSummary:
      "Use all three tracks in their intended engineering sequence rather than as interchangeable substitutes: use **Internal Testing** on Day 0 to verify Play App Signing SHA-1s and Play Billing on your own phone in 60 seconds; run your mandatory 12-to-25 human cohort on **Closed Testing** for 14+ consecutive days to unlock Production Access; and use **Open Testing** (or staged Production rollouts) only *after* Google grants Production Access.",
    matrix: {
      headers: [
        "Play Console Track Property",
        "Internal Testing",
        "Closed Testing (Alpha / Custom)",
        "Open Testing (Public Beta)"
      ],
      rows: [
        [
          "Counts Toward 12-Tester / 14-Day Gate?",
          "NO — 0 days ever count toward Production Access",
          "YES — The ONLY track that increments the 14-day counter",
          "LOCKED on new personal accounts until Production Access passes!"
        ],
        [
          "Available Before Production Access?",
          "Yes (immediately upon app creation)",
          "Yes (after App Content + Store Listing + initial review)",
          "No on restricted personal accounts (unlocked post-approval)"
        ],
        [
          "Google Play Policy Review Time",
          "None / Seconds (instant Play Signing distribution)",
          "1–5 days on initial build; faster on incremental updates",
          "1–5 days full Google Play review"
        ],
        [
          "Maximum Tester Capacity",
          "Up to 100 testers via email list",
          "Virtually unlimited via Google Groups (`gootester-community@googlegroups.com`)",
          "Unlimited (discoverable on Play Store or via opt-in link)"
        ],
        [
          "Tester Access Mechanism",
          "Manual email list ONLY (Google Groups not supported)",
          "Google Groups OR Email Lists + Web/Android Opt-In URL",
          "Public Play Store 'Join Beta' card or Web URL"
        ],
        [
          "Generates Play Pre-Launch Report?",
          "No (unless promoted to Closed/Open track)",
          "Yes — triggers automated Firebase Robo crawler diagnostics",
          "Yes"
        ],
        [
          "Feedback Routing (Ratings vs. Private)",
          "Private testing feedback (never affects public star score)",
          "Private developer feedback in Play Console (zero public stars)",
          "Private beta feedback visible only to developer"
        ],
        [
          "Ideal Engineering Role",
          "Day-0 developer smoke check (OAuth SHA-1, Billing, App Links)",
          "Mandatory 14-day human validation & `versionCode` iteration",
          "Post-launch v2.0 public beta previews at scale"
        ]
      ]
    },
    sections: [
      {
        heading: "Why Two Giant Misconceptions Trap Indie Developers Every Day",
        paragraphs: [
          "**Misconception #1: 'I'll put 15 friends on Internal Testing because it goes live in 2 minutes!'** Internal Testing intentionally skips Google Play's full policy review so engineers can test Play-signed split APKs immediately. Because it skips policy review, Google Play assigns **zero credit** to Internal Testing toward the 12-tester, 14-consecutive-day Production Access gate. Leaving 15 testers on Internal Testing for two weeks leaves your Dashboard readiness counter at `0 of 14 days`.",
          "**Misconception #2: 'Why pay or recruit for Closed Testing when I can just launch an Open Beta?'** On personal Play Console accounts subject to the November 2023+ testing policy, **Open Testing is locked right alongside Production**! Google prevents bypassing the closed cohort gate via public open betas — you must complete Closed Testing (`>= 12` testers for `14` consecutive days) and pass Production Access review before Open Testing unlocks."
        ],
        bullets: [
          "Day 0: Upload `versionCode 1` to **Internal Testing** first to verify Google Sign-In SHA-1 and `assetlinks.json` on your own phone in 5 minutes.",
          "Day 1–14+: Promote `versionCode 1` to **Closed Testing**, add `gootester-community@googlegroups.com`, publish in `Publishing overview`, and run your human cohort.",
          "Post-Approval: Promote your battle-tested `versionCode 3` from Closed Testing to **Production** (starting at a 20%–50% staged rollout if desired)."
        ]
      },
      {
        heading: "Watch Out for Multi-Track `versionCode` Shadowing!",
        paragraphs: [
          "A subtle gotcha bites developers who use both Internal Testing and Closed Testing simultaneously: if your own Gmail address belongs to *both* your `Internal testing` email list (`versionCode 8`) and your `Closed testing` Google Group (`versionCode 3`), Google Play always serves each user the **highest `versionCode` they are entitled to**.",
          "Conversely, if you upload an experimental `versionCode 9` exclusively to `Internal testing` and forget to promote fixes to `Closed testing`, your 12–25 external closed testers remain stuck on `versionCode 3`! Use `/tools/aab-version-code-abi-scheme-calculator` to keep track promotions clean and monotonic."
        ]
      },
      {
        heading: "Running Closed Testing Smoothly Without Day-1 False Starts",
        paragraphs: [
          "Once you promote your verified Internal Testing build onto your `Closed testing` track (`Alpha` or custom), enable 170+ countries, authorize `gootester-community@googlegroups.com`, and flush `Publishing overview`. GOOtester verifies live track readiness before starting your 14-to-24-day service clock ($6 Basic: 12 testers / 14d; $12 Standard: 15 testers / 16d + separate ARM64 ADB QA; $20 Premium: 25 testers / 24d + separate ARM64 ADB QA)."
        ]
      }
    ],
    faqs: [
      {
        question: "Should I use the built-in 'Closed testing - Alpha' track or create a new custom Closed track?",
        answer:
          "Either works identically for satisfying Google Play's 12-tester, 14-day rule! Using the default `Closed testing - Alpha` track is simplest because keeping all 12–25 testers concentrated on a single active Closed Testing track avoids splitting headcount across two tracks."
      },
      {
        question: "When Closed Testing finishes and Production Access is approved, do I have to rebuild my `.aab`?",
        answer:
          "No! Inside Play Console's `Closed testing` release view, you can click **`Promote release -> Production`** to roll out the exact binary (`versionCode`) already verified by your closed testers straight to Production (unless you need to swap AdMob demo ad units for live production ad units in a fresh build)."
      },
      {
        question: "Should I pause or delete my Closed Testing track immediately after applying for Production Access?",
        answer:
          "NEVER pause or remove testers from your Closed Testing track while your Production Access application is still under Google review! Wait until Production Access is formally approved and your first Production release is live before pausing old testing tracks."
      }
    ],
    relatedBlogSlugs: [
      "google-play-closed-testing-vs-internal-testing-vs-open-testing",
      "how-to-remove-or-pause-closed-testing-after-production-access",
      "google-play-staged-rollout-after-closed-testing"
    ]
  },
  {
    slug: "webview-capacitor-twa-vs-expo-flutter-play-review",
    canonicalPath: "/compare/webview-capacitor-twa-vs-expo-flutter-play-review",
    title: "Capacitor & TWA Web Wrappers vs. Expo (React Native) & Flutter in Google Play Review",
    subtitle:
      "Compare how Google Play's Minimum Functionality policy, Android 15/16 16 KB ELF alignment rules, RAM PSS footprints, and 60/120 Hz UI frame budgets treat WebView/Capacitor, TWA, Expo, and Flutter `.aab` builds.",
    metaTitle:
      "Capacitor & TWA vs. Expo & Flutter Play Store Review — GOOtester",
    metaDescription:
      "Compare Capacitor & TWA web wrappers vs Expo React Native and Flutter in Google Play review: Minimum Functionality risks, 16 KB ELF rules, and ARM64 QA.",
    directAnswer:
      "Google Play bans zero frameworks by name, yet review friction varies by architecture: TWAs and bare WebViews risk Minimum Functionality and offline-error rejections unless hardened; Capacitor passes reliably when bundling local `dist/` assets with native UX polish; while Expo and Flutter avoid WebView spam flags yet require 16 KB (`0x4000`) native `.so` alignment.",
    verdictSummary:
      "If converting an existing React/Vite/Bolt/Lovable web codebase rapidly, choose **Capacitor with locally bundled assets** (much safer in review than a bare remote-URL WebView or misconfigured TWA). If starting a mobile-first consumer product from scratch where 120 Hz gesture fluidity, camera/BLE pipelines, and native feel matter most, choose **Expo (React Native)** or **Flutter** — and verify NDK r28 / 16 KB ELF alignment before Day 1.",
    matrix: {
      headers: [
        "Engineering & Review Factor",
        "Bare WebView / Bubblewrap TWA",
        "Capacitor 6/7 (Local `dist/` Bundle)",
        "Expo / React Native (Hermes + Fabric)",
        "Flutter (Impeller Native Engine)"
      ],
      rows: [
        [
          "Minimum Functionality Rejection Risk",
          "High (if offline fails or TWA URL bar shows)",
          "Low-to-Moderate (Low once local assets + native Back/insets wired)",
          "Very Low (renders genuine Android native `View` widgets)",
          "Very Low (compiled ARM64 machine code + Impeller engine)"
        ],
        [
          "Android 15/16 `16 KB (0x4000)` ELF Risk",
          "Very Low (zero custom `.so` binaries unless plugins added)",
          "Low (pure Java/Kotlin core; check native camera/SQLite plugins)",
          "Moderate (must use Expo SDK 52/53+ & check third-party JSI libs)",
          "Moderate (must use Flutter 3.27+ / AGP 8.5.1+ & audit old plugins)"
        ],
        [
          "Airplane-Mode Offline Resilience",
          "Fails immediately unless Service Worker caches 100% of routes",
          "Strong — HTML/CSS/JS packaged locally inside APK `assets/`",
          "Strong — Hermes bytecode packaged locally inside APK",
          "Strong — AOT `libapp.so` packaged locally inside APK"
        ],
        [
          "Typical Cold-Start & 60 Hz Jank Profile",
          "Dependent on Chrome/System WebView init + network RTT",
          "Fast local load; heavy DOM lists can spike WebView `gfxinfo` >16.6ms",
          "Fast Hermes TTID; watch JS-to-Native bridge serialization spikes",
          "Sub-8ms 120 Hz capable; test Impeller Vulkan on budget MediaTek GPUs"
        ],
        [
          "Typical Base AAB Download Footprint",
          "~1–3 MB (relies on OS Chrome / System WebView)",
          "~3–8 MB (relies on OS Android System WebView)",
          "~16–28 MB after Play App Signing ABI splits",
          "~14–24 MB after Play App Signing ABI splits"
        ],
        [
          "Play Billing Subscriptions Integration",
          "Play Billing Digital Goods API (TWA) or restricted",
          "Mature via `@revenuecat/purchases-capacitor`",
          "First-class via `react-native-purchases` / `react-native-iap`",
          "First-class via `in_app_purchase` / `purchases_flutter`"
        ],
        [
          "12-Tester / 14-Day Closed Test Required?",
          "Yes — identical rule on personal Play Console accounts",
          "Yes — identical rule on personal Play Console accounts",
          "Yes — identical rule on personal Play Console accounts",
          "Yes — identical rule on personal Play Console accounts"
        ]
      ]
    },
    sections: [
      {
        heading: "Why Reviewers Reject Weak Web Wrappers — Not Web Tech Itself",
        paragraphs: [
          "When a developer posts 'Google Play rejected my React app for Minimum Functionality!', inspecting the APK almost always reveals one of three avoidable mistakes: (1) calling `webView.loadUrl(\"https://example.com\")` with zero offline shell so Airplane Mode displays Chromium's dead-dino error page, (2) shipping a Bubblewrap TWA whose `/.well-known/assetlinks.json` omitted Play Console's **App Signing SHA-256** (leaving Chrome's URL bar stuck across the top of the screen), or (3) wrapping a static marketing website with zero interactive app utility.",
          "Switch that exact same React/Tailwind codebase to **Capacitor** with compiled `dist/` assets bundled inside the `.aab`, native Android Back-button history handling, edge-to-edge `SafeArea` padding, and offline state caching, and Google Play evaluates it on equal footing with any other functional utility app."
        ],
        bullets: [
          "Never ship `WebView.loadUrl()` pointing straight at a marketing website.",
          "If shipping a TWA, verify `pm get-app-links` prints `verified` with your Play App Signing SHA-256.",
          "If shipping Capacitor, bundle `dist/` locally and test Airplane Mode cold launch before uploading."
        ]
      },
      {
        heading: "Where Expo & Flutter Trade Policy Risk for Native Binary Engineering",
        paragraphs: [
          "**Expo (React Native)** and **Flutter** bypass WebView wrapper pitfalls completely because neither uses `android.webkit.WebView` to draw UI — Expo drives native Android `ViewGroup` primitives via Hermes + Fabric JSI, while Flutter compiles Dart ahead-of-time into `libapp.so` ARM64 machine code rendered via Impeller.",
          "Instead, Expo and Flutter developers face **native binary ingestion gates**: specifically Android 15/16's **16 KB (`0x4000`) ELF page alignment** requirement across bundled C++ `.so` libraries (`libhermes.so`, `libflutter.so`, plus third-party camera/ML/SQLite plugins) and R8 reflection keep rules that only manifest on release `.aab` builds."
        ]
      },
      {
        heading: "Benchmarking Whichever Stack You Ship Across 14 Days of Closed Testing",
        paragraphs: [
          "Regardless of whether your `.aab` was built with Capacitor, Bubblewrap TWA, Expo EAS, or Flutter, personal Google Play Console accounts must complete the exact same 12-tester, 14-consecutive-day closed test — and Google Play alone grants or denies Production Access.",
          "Pairing GOOtester's human closed testing cohorts ($6 Basic: 12 testers / 14d; $12 Standard: 15 testers / 16d; $20 Premium: 25 testers / 24d, clock starting strictly after verified `gootester-community@googlegroups.com` setup) with Standard/Premium's isolated physical-device ARM64 ADB QA catches stack-specific defects — whether WebView CSS clipping in Capacitor or Impeller/JSI native crashes in Flutter and Expo — early enough to fix in `versionCode 2`."
        ]
      }
    ],
    faqs: [
      {
        question: "Can an AI-coded app from Bolt.new, Lovable, or Replit pass Google Play review using Capacitor?",
        answer:
          "Yes! Bundling compiled Vite/React assets locally via Capacitor, securing all LLM/Supabase service keys on a backend server, wiring native Back/safe-area behaviors, and providing working `App access` + Account Deletion URLs clears review reliably without rewriting in Kotlin or Dart."
      },
      {
        question: "Does Google Play's 16 KB page-size rule break Capacitor apps?",
        answer:
          "Standard Capacitor projects without custom C/C++ NDK plugins contain pure Java/Kotlin DEX code plus HTML/JS assets (zero `.so` files), so they pass 16 KB checks automatically. Only audit `.so` alignment if you add native C++ Capacitor plugins (like barcode scanners, SQLCipher, or WebRTC)."
      },
      {
        question: "Do TWA apps allow Stripe web checkout inside the app on Google Play?",
        answer:
          "No — under Google Play's Payments policy, digital goods, Pro SaaS unlocks, and subscriptions consumed inside a Play-distributed app (including Capacitor and TWA builds!) must use Google Play Billing (or eligible user-choice billing programs where enrolled), whereas Stripe/external cards are permitted only for physical goods and real-world services."
      }
    ],
    relatedBlogSlugs: [
      "capacitor-ionic-web-to-android-google-play-closed-testing",
      "twa-bubblewrap-pwa-google-play-closed-testing",
      "expo-react-native-eas-build-google-play-closed-testing-guide"
    ]
  }
]);

/* ============================================================================
 * 6. FAST SLUG LOOKUP HELPERS
 * ========================================================================== */

const DECLARATIONS_BY_SLUG = Object.freeze(
  Object.fromEntries(APP_CONTENT_DECLARATIONS.map((item) => [item.slug, item]))
);

const WAVE7_TOOLS_BY_SLUG = Object.freeze(
  Object.fromEntries(WAVE7_FREE_TOOLS.map((item) => [item.slug, item]))
);

const WAVE7_FRAMEWORKS_BY_SLUG = Object.freeze(
  Object.fromEntries(WAVE7_FRAMEWORKS.map((item) => [item.slug, item]))
);

const WAVE7_ERRORS_BY_SLUG = Object.freeze(
  Object.fromEntries(WAVE7_PLAY_ERRORS.map((item) => [item.slug, item]))
);

const WAVE7_COMPARE_BY_SLUG = Object.freeze(
  Object.fromEntries(WAVE7_COMPARE_GUIDES.map((item) => [item.slug, item]))
);

export function getDeclarationBySlug(slug) {
  const clean = normalizeLookupKey(slug).replace(/^declarations\//, "");
  if (!clean || !Object.prototype.hasOwnProperty.call(DECLARATIONS_BY_SLUG, clean)) {
    return null;
  }
  return DECLARATIONS_BY_SLUG[clean] || null;
}

export function getWave7ToolBySlug(slug) {
  const clean = normalizeLookupKey(slug).replace(/^tools\//, "");
  if (!clean || !Object.prototype.hasOwnProperty.call(WAVE7_TOOLS_BY_SLUG, clean)) {
    return null;
  }
  return WAVE7_TOOLS_BY_SLUG[clean] || null;
}

export function getWave7FrameworkBySlug(slug) {
  const clean = normalizeLookupKey(slug).replace(/^frameworks\//, "");
  if (!clean || !Object.prototype.hasOwnProperty.call(WAVE7_FRAMEWORKS_BY_SLUG, clean)) {
    return null;
  }
  return WAVE7_FRAMEWORKS_BY_SLUG[clean] || null;
}

export function getWave7PlayErrorBySlug(slug) {
  const clean = normalizeLookupKey(slug).replace(/^errors\//, "");
  if (!clean || !Object.prototype.hasOwnProperty.call(WAVE7_ERRORS_BY_SLUG, clean)) {
    return null;
  }
  return WAVE7_ERRORS_BY_SLUG[clean] || null;
}

export function getWave7CompareGuideBySlug(slug) {
  const clean = normalizeLookupKey(slug).replace(/^compare\//, "");
  if (!clean || !Object.prototype.hasOwnProperty.call(WAVE7_COMPARE_BY_SLUG, clean)) {
    return null;
  }
  return WAVE7_COMPARE_BY_SLUG[clean] || null;
}
