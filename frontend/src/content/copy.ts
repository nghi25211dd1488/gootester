import type { PlanTier } from "../api/types";
import { CANONICAL_GOOGLE_GROUP } from "../../../src/lib/seo_titles.js";

export interface FaqItem {
  id: string;
  category: "eligibility" | "setup" | "payment" | "testing" | "retest";
  question: string;
  answer: string;
}

export interface LegalSection {
  id: string;
  heading: string;
  paragraphs: string[];
}

export interface LegalDocContent {
  slug: "terms" | "privacy" | "refunds";
  title: string;
  summary: string;
  lastReviewedNote: string;
  sections: LegalSection[];
}

export const BRAND_COPY = {
  name: "GOOtester",
  tagline: "Per-app Google Play Closed Testing for Indie Android & AI Studio / Vibe-Coded Apps",
  heroHeadlineLine1: "You build the app.",
  heroHeadlineLine2: "We handle the testing.",
  heroSubheading:
    "Organize real Google Play closed testing for your Android app, track verifiable human participation and automated diagnostics separately, and prepare your Production Access application — with one-time per-app pricing.",
  heroPrimaryCta: "Get started",
  heroSecondaryCta: "See how it works",
  heroSignedInCta: "Open My Apps",
  heroPills: [
    "Real human closed testing",
    "14-day testing workflow",
    "One-time payment per app"
  ],
  illustrativeBadge: "Illustrative workflow preview",
  illustrativeCaption:
    "Sample workflow layout only. Actual tester opt-ins, observed days, and automated QA measurements appear in your console only after verified events are recorded.",
  googlePolicyReferenceLabel: "Read official Google Play closed testing requirements",
  googlePolicyCheckedNote:
    "Requirements vary by Google Play developer account type (for example, personal accounts created after November 13, 2023). Always confirm current Google Play Console rules for your account."
} as const;

export const VALUE_PILLARS = [
  {
    id: "indie-focused",
    title: "Built for indie & vibe-coded apps",
    description:
      "Whether you ship from Android Studio, Google AI Studio + Capacitor, Expo, or Flutter, paste your app config to prefill package details in seconds — no enterprise contracts or device-farm setup."
  },
  {
    id: "truthful-evidence",
    title: "Verifiable evidence, zero fake counters",
    description:
      "We keep assigned slots, confirmed human opt-ins, active participation, and automated hardware QA runs strictly separate. Unknown metrics stay clearly marked as Not measured."
  },
  {
    id: "one-time-per-app",
    title: "One-time payment per app",
    description:
      "Pay once for the specific Android application you are launching. No recurring subscription traps, no surprise renewals, and clear pre-checkout totals via Dodo Payments."
  }
] as const;

export const HOW_IT_WORKS_STEPS = [
  {
    step: 1,
    id: "add-app",
    title: "Register your Android package & choose a plan",
    summary:
      "Enter your app name and Android package ID (applicationId), or paste your build.gradle, AndroidManifest.xml, app.json, or capacitor.config to prefill safely, then pick Basic, Standard, or Premium.",
    detail:
      "We never ask for your Google Play Console password, service account JSON, or signing keystore. All pricing and verified tester capacity come live from the server in USD."
  },
  {
    step: 2,
    id: "checkout",
    title: "Complete one-time checkout",
    summary:
      "Pay once per app through Dodo Payments. Campaign entitlements activate only after authoritative server-side payment verification.",
    detail:
      "Returning from the checkout page does not prematurely unlock testing. Applicable taxes are calculated at Dodo Payments checkout."
  },
  {
    step: 3,
    id: "setup-play-console",
    title: "Configure Google Play closed testing",
    summary:
      "Add our testing Google Group to your Closed testing track in Google Play Console, confirm your chosen target countries/regions, and paste your Play opt-in URL.",
    detail:
      "Our preflight check validates URL format and package alignment, reporting HTTP 404 honestly as an unauthenticated reachability observation — never as verified readiness."
  },
  {
    step: 4,
    id: "human-testing",
    title: "Observe consented human closed testing",
    summary:
      "Track assigned capacity, confirmed human opt-ins, and observed daily activity separately from supplemental automated device QA runs.",
    detail:
      "Local observed service days start after setup readiness and actual recruitment start — kept distinct from Google Play Console's consecutive day counter."
  },
  {
    step: 5,
    id: "tester-feedback",
    title: "Review real tester feedback & evidence",
    summary:
      "Inspect attributable feedback from consented human participants by release version, log your developer fix notes, and view traceable evidence rows.",
    detail:
      "Feedback is rendered safely without synthetic star ratings, and historical evidence stays bound to the exact observed release version."
  },
  {
    step: 6,
    id: "prepare-production",
    title: "Prepare your Production Access application",
    summary:
      "Review your evidence-backed summary, complete the missing-evidence checklist, and draft accurate answers for Google Play's Production Access form.",
    detail:
      "You submit the final application directly in your Google Play Console. Google makes all Production Access review decisions."
  }
] as const;

export const VIBE_CODER_FRAMEWORK_GUIDES = [
  {
    id: "ai-studio-capacitor",
    stack: "AI Studio / Web App + Capacitor",
    configFile: "capacitor.config.json or android/app/build.gradle",
    packageHint: "Look for `appId` in `capacitor.config.json` (e.g. `com.yourstudio.myapp`).",
    aabCommand: "npx cap sync android && cd android && ./gradlew bundleRelease",
    tip: "Avoid leaving default `com.example.*` IDs — Google Play rejects reserved example namespaces."
  },
  {
    id: "expo-react-native",
    stack: "Expo / React Native",
    configFile: "app.json or app.config.ts",
    packageHint: "Look for `expo.android.package` (e.g. `com.indiedev.habittracker`).",
    aabCommand: "eas build --platform android --profile production",
    tip: "Increment `android.versionCode` for every closed-testing upload so release evidence stays version-specific."
  },
  {
    id: "flutter",
    stack: "Flutter",
    configFile: "android/app/build.gradle.kts & pubspec.yaml",
    packageHint: "Look for `applicationId` inside `defaultConfig` and `version:` in `pubspec.yaml`.",
    aabCommand: "flutter build appbundle --release",
    tip: "Never paste `key.properties` or signing passwords into any web form."
  },
  {
    id: "native-android",
    stack: "Native Android (Kotlin / Java)",
    configFile: "app/build.gradle.kts or AndroidManifest.xml",
    packageHint: "Check `applicationId`, `versionName`, and `versionCode` in your module `build.gradle.kts`.",
    aabCommand: "./gradlew :app:bundleRelease",
    tip: "Upload your signed `.aab` to Play Console -> Testing -> Closed testing before pasting your opt-in URL."
  }
] as const;

export const SERVICE_BOUNDARIES = {
  whatYouProvide: [
    "A signed Android App Bundle (.aab) uploaded to your own Google Play Console Closed testing track.",
    "Adding our designated Google Group to your closed track tester list and publishing changes in Play Console.",
    "Your valid Play Console opt-in URL matching the registered Android package ID.",
    "Reviewing tester feedback, fixing reported crashes or usability issues, and submitting your own Production Access form in Play Console."
  ],
  whatWeDoNotDo: [
    "We NEVER ask for your Google Play Console login, password, 2FA codes, or app signing keystore.",
    "We do NOT guarantee Google Play Production Access approval — Google independently evaluates every app.",
    "We do NOT use emulators, device scripts, or automated QA runs to impersonate human testers.",
    "We do NOT auto-submit Play Console forms or fabricate fake 5-star reviews or synthetic check-in counters."
  ]
} as const;

export const TIER_DESCRIPTIONS: Record<
  PlanTier,
  {
    badge: string;
    subtitle: string;
    note: string;
    highlights: (testers: number, days: number, buffer: number) => string[];
  }
> = {
  basic: {
    badge: "Essential",
    subtitle: "For solo indie developers launching their first closed testing track.",
    note: "Standard service window aligned with Google Play's baseline 12-tester, 14-day closed testing rule for eligible personal accounts.",
    highlights: (testers, days, buffer) => [
      `Target of ${testers} consented human testers`,
      `${days}-day GOOtester service testing window${buffer > 0 ? ` (+${buffer} buffer days)` : ""}`,
      "Guided Google Play Console setup & URL validation",
      "Evidence-backed testing summary & Production Access checklist"
    ]
  },
  standard: {
    badge: "Extra Margin",
    subtitle: "Adds tester and schedule margin to protect against participant dropouts.",
    note: "Includes extra target testers and buffer days as a GOOtester service safeguard — not a separate Google requirement.",
    highlights: (testers, days, buffer) => [
      `Target of ${testers} consented human testers (extra dropout margin)`,
      `${days}-day service testing window + ${buffer}-day buffer`,
      "Guided Play Console setup, feedback tracking & evidence report",
      "Supplemental automated device QA diagnostics (tracked separately)"
    ]
  },
  premium: {
    badge: "Extended Window",
    subtitle: "Extended service window and broader tester target for multi-iteration releases.",
    note: "The 21-day window + buffer is a GOOtester service offering for teams iterating across releases — Google does not mandate 21 days for standard personal accounts.",
    highlights: (testers, days, buffer) => [
      `Target of ${testers} consented human testers`,
      `${days}-day extended GOOtester service window + ${buffer}-day buffer`,
      "Multi-release feedback & evidence lineage tracking",
      "Priority support triage & Production Access preparation kit"
    ]
  }
};

export const FAQ_ITEMS: FaqItem[] = [
  {
    id: "who-needs-closed-testing",
    category: "eligibility",
    question: "Who needs Google Play Closed Testing before Production Access?",
    answer:
      "Google Play requires developers with newly created personal developer accounts (created after November 13, 2023) to run a closed test with opted-in testers continuously for at least 14 days before applying for Production Access. Requirements can change and differ for organization accounts — always verify your account's exact status inside Google Play Console."
  },
  {
    id: "ai-studio-vibe-coded-apps",
    category: "eligibility",
    question: "Does GOOtester work for AI Studio, Capacitor, Expo, or Flutter apps?",
    answer:
      "Yes. As long as your project builds a valid Android App Bundle (.aab) uploaded to a Google Play Console Closed testing track with a valid Android package ID, GOOtester supports your closed testing workflow. Our Add App importer parses common Gradle, Manifest, Expo, Capacitor, and Flutter configs locally without asking for secrets."
  },
  {
    id: "do-you-need-play-console-password",
    category: "setup",
    question: "Do I need to share my Google Play Console password or API credentials?",
    answer:
      "No — never. You keep full control of your Google Play Console account. You only add our testing Google Group email to your closed testing track inside Play Console and share your public opt-in URL."
  },
  {
    id: "why-does-optin-url-return-404",
    category: "setup",
    question: "Why can a valid Google Play closed testing opt-in URL return HTTP 404?",
    answer:
      "Google Play closed testing opt-in pages often return HTTP 404 to unauthenticated requests or users not yet in the allowed Google Group. Because of this, GOOtester clearly treats HTTP 404 as an unauthenticated reachability observation — never as verified proof that your track is configured. You also confirm setup steps explicitly and our operations team reviews readiness."
  },
  {
    id: "one-time-payment-and-taxes",
    category: "payment",
    question: "Is GOOtester a subscription or a one-time payment?",
    answer:
      "GOOtester is a one-time payment per Android app campaign. Prices are displayed in USD directly from our server configuration, and Dodo Payments calculates any applicable taxes and final total on the checkout page before you pay."
  },
  {
    id: "why-payment-shows-pending",
    category: "payment",
    question: "Why does my order stay in 'Awaiting payment confirmation' right after checkout?",
    answer:
      "For billing integrity, returning to our app from the browser does not immediately grant an entitlement. We verify payment status directly with Dodo Payments and signed webhooks. Verification normally completes within seconds, and you can refresh status safely without creating duplicate charges."
  },
  {
    id: "human-vs-automated-qa",
    category: "testing",
    question: "How are human testers separated from automated device QA runs?",
    answer:
      "Human tester enrollments, confirmed opt-ins, and participant feedback are tracked in a dedicated Human Testing panel using pseudonymous participant references. Supplemental automated device QA runs (launch checks, crash/ANR counts, RAM/jank diagnostics when measured) are shown in a separate Automated QA section and are NEVER counted as human testers."
  },
  {
    id: "local-days-vs-google-days",
    category: "testing",
    question: "Does GOOtester's observed day counter equal Google Play's 14-day timer?",
    answer:
      "No. Only Google Play Console computes Google's official consecutive opted-in day counter. GOOtester displays observed service days separately from any Google-reported day count you record, so you always know the exact provenance of every number."
  },
  {
    id: "approval-guarantee",
    category: "retest",
    question: "Does GOOtester guarantee Google Play Production Access approval?",
    answer:
      "No. Google Play makes every Production Access decision independently based on app quality, policy compliance, closed-testing engagement, and your questionnaire responses. GOOtester helps you organize closed testing, gather verifiable evidence, and draft honest evidence-backed notes."
  },
  {
    id: "retest-refund-policy",
    category: "retest",
    question: "What happens if Google Play asks for more testing or rejects Production Access?",
    answer:
      "Retest and refund eligibility depends on our service terms and manual review of your campaign evidence and Google Play's feedback. You can record your Google Play decision in the Production Access tab and submit a retest or refund review request directly from your campaign without guessing."
  },
  {
    id: "12-vs-20-testers-rule",
    category: "eligibility",
    question: "Did Google Play change the closed testing requirement from 20 testers to 12 testers for 14 days?",
    answer:
      "Yes. Google Play originally introduced a 20-tester, 14-day closed testing requirement for personal developer accounts created after November 13, 2023, and updated the baseline requirement to at least 12 testers continuously opted-in for 14 consecutive days. Our Basic plan ($6) targets 12 testers for 14 days, while Standard ($12, 15 testers + 2 buffer days) and Premium ($20, 25 testers for 21 days + 3 buffer days) add extra participant margin against dropouts."
  },
  {
    id: "production-access-questionnaire-answers",
    category: "retest",
    question: "How do I answer Google Play's 3 Production Access questions and avoid 'Testers were not engaged' rejection?",
    answer:
      "Google Play reviewers evaluate three core questions: (1) how you recruited testers, (2) what feedback you received and what changes you shipped across releases, and (3) how you verified production readiness. GOOtester tracks attributable human feedback by release version, separate physical-device QA metrics, and observed opt-in days so you can export an honest, evidence-backed report draft before submitting your Production Access application."
  },
  {
    id: "closed-testing-vs-internal-testing",
    category: "eligibility",
    question: "What is the difference between Google Play Closed Testing vs Internal Testing for the 12 testers / 14 days rule?",
    answer:
      "Google Play Internal Testing supports rapid distribution to up to 100 testers without review wait times, but Internal Testing does NOT count toward the mandatory 12-tester, 14-day Production Access requirement for new personal developer accounts. You must run your 12+ opted-in testers on a Closed Testing track for 14 consecutive days."
  },
  {
    id: "closed-testing-item-not-found-review-time",
    category: "setup",
    question: "Why does my Google Play closed testing link show 'Item not found' and how long is Google Play review time?",
    answer:
      `A closed testing link shows 'Item not found' or 'App not available' if the Google Group (${CANONICAL_GOOGLE_GROUP}) or target countries were not published in Play Console -> Publishing Overview, or if the initial release is still in Google Play review (typically 1–7 days). After 14 consecutive days of 12+ opted-in testers, Google Play's Production Access review typically takes 2–7 days.`
  }
];

export const LEGAL_DOCUMENTS: Record<"terms" | "privacy" | "refunds", LegalDocContent> = {
  terms: {
    slug: "terms",
    title: "Terms of Service",
    summary:
      "Service scope, developer responsibilities, payment terms, and honest limitations for per-app Google Play Closed Testing campaigns.",
    lastReviewedNote:
      "Commercial legal terms must be reviewed and approved by the service owner before accepting live production payments.",
    sections: [
      {
        id: "scope",
        heading: "1. Service Scope & Independence from Google",
        paragraphs: [
          "GOOtester is an independent closed-testing coordination service for Android app developers. GOOtester is not affiliated with, endorsed by, or partnered with Google LLC or Google Play.",
          "Each purchased plan applies to a single Android application package ID for the stated target tester count, service window, and buffer period displayed at checkout."
        ]
      },
      {
        id: "no-approval-guarantee",
        heading: "2. No Guarantee of Google Play Approval",
        paragraphs: [
          "Google LLC exclusively controls Google Play Console counters, closed-testing eligibility rules, and Production Access approval decisions.",
          "GOOtester provides workflow coordination, evidence tracking, and preparation checklists. Completing a GOOtester service window does not guarantee that Google will grant Production Access."
        ]
      },
      {
        id: "developer-responsibilities",
        heading: "3. Developer Responsibilities & Account Safety",
        paragraphs: [
          "You retain sole ownership and administrative control of your Google Play Console account. Never share Google account passwords, 2FA codes, or signing keystores with GOOtester staff or through support messages.",
          "Your app must comply with all Google Play Developer Program Policies and applicable laws. Campaigns for malware, policy-evading apps, or deceptive software may be paused or refused."
        ]
      },
      {
        id: "billing-entitlements",
        heading: "4. Pricing, Payment Verification & Entitlements",
        paragraphs: [
          "Plan pricing is served in USD from GOOtester's billing configuration and processed by Dodo Payments. Applicable taxes are determined by the payment processor at checkout.",
          "Campaign entitlements activate only after authoritative server-side payment verification. Duplicate payments or reconciliation discrepancies are routed to operations review rather than double-provisioning."
        ]
      }
    ]
  },
  privacy: {
    slug: "privacy",
    title: "Privacy Policy",
    summary:
      "How GOOtester minimizes developer and tester personal data, protects sessions and API keys, and handles testing evidence.",
    lastReviewedNote:
      "Privacy disclosures must match the deployed infrastructure and be owner-approved prior to live launch.",
    sections: [
      {
        id: "data-collected",
        heading: "1. Data We Collect",
        paragraphs: [
          "For developer accounts, we collect account name, verified email address, authentication provider linkage metadata, app package metadata you submit, payment order references from Dodo Payments, and support messages.",
          "We do NOT collect or store payment card numbers (handled directly by Dodo Payments) and we never request Google Play Console credentials."
        ]
      },
      {
        id: "tester-privacy",
        heading: "2. Tester Pseudonymization & Consent",
        paragraphs: [
          "Human closed testers participate only with recorded consent. Customer views and exported reports display pseudonymous participant references (such as participant aliases) rather than raw personal email addresses or device serial numbers.",
          "Testing artifacts and diagnostic logs are tenant-scoped and sanitized before display."
        ]
      },
      {
        id: "security-retention",
        heading: "3. Session Security & API Keys",
        paragraphs: [
          "Sessions use HttpOnly, Secure, SameSite cookies and hashed server-side tokens. Developer CI API keys are hashed at rest and revealed only once upon creation.",
          "Audit logs record sensitive security and operations events in append-only redacted form."
        ]
      }
    ]
  },
  refunds: {
    slug: "refunds",
    title: "Retest & Refund Policy",
    summary:
      "Transparent rules for retest requests, refund review eligibility, and provider-backed refund processing.",
    lastReviewedNote:
      "Retest and refund eligibility depends on owner-approved service terms in effect at purchase time.",
    sections: [
      {
        id: "general-principle",
        heading: "1. Service-Terms Eligibility",
        paragraphs: [
          "Retest and refund eligibility depends on the active service terms, verified payment status, and documented campaign evidence. Requests are never automatically refunded by client actions and require authorized review.",
          "Because Google Play makes independent Production Access decisions, an app rejection by Google due to app crashes, policy violations, incomplete store listing, or developer setup errors does not automatically qualify for a refund."
        ]
      },
      {
        id: "retest-support",
        heading: "2. Retest Review Requests",
        paragraphs: [
          "If Google Play requests additional testing after a completed service window, or if GOOtester's observed human tester coverage fell below the plan target due to operational shortfall, you may submit a retest review request from your campaign.",
          "Operations reviews the recorded evidence lineage, Google Play feedback you provide, and tester availability before scheduling any approved retest."
        ]
      },
      {
        id: "refund-review",
        heading: "3. Refund Review & Processing",
        paragraphs: [
          "If a paid campaign cannot be fulfilled due to verified capacity unavailability or before tester recruitment begins, you may request a refund review.",
          "Approved refunds are issued through Dodo Payments back to the original payment method. Historical QA and evidence audit records remain preserved for accounting integrity."
        ]
      }
    ]
  }
};
