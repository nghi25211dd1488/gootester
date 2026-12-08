#!/usr/bin/env node
/**
 * Generates 72 vivid, topic-tailored SVG illustrations (36 hero illustrations + 36 inline
 * technical workflow diagrams) in `frontend/public/assets/blog/` for GOOtester's 36 SEO/GEO
 * engineering blog guides.
 *
 * CSP-Safe: Pure static SVG geometry (<svg>, <rect>, <circle>, <path>, <g>, <text>, <line>, <polygon>)
 * with zero inline <script>, zero <style>, zero style="..." attributes, and zero event handlers.
 */

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync } from "node:child_process";
import { BLOG_ARTICLES } from "../src/lib/blog_articles.js";

const OUT_DIR = path.resolve(process.cwd(), "frontend/public/assets/blog");
const OG_OUT_DIR = path.resolve(process.cwd(), "frontend/public/assets/og");
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(OG_OUT_DIR, { recursive: true });

function esc(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const ARTICLE_VISUAL_SPECS = [
  // Cluster 1: Policy & Compliance
  {
    num: "01",
    slug: "google-play-12-testers-14-days-complete-guide",
    cluster: "policy",
    badge: "2026 COMPLIANCE BLUEPRINT",
    headline: "12 Testers · 14 Consecutive Days",
    subline: "Personal Account Closed Testing Architecture",
    metricA: { label: "Minimum Opt-Ins", value: "12 Humans", tone: "lime" },
    metricB: { label: "Standard Buffer", value: "15 Testers / 16d", tone: "green" },
    metricC: { label: "Play Console Access", value: "Zero Credentials", tone: "blue" },
    stages: [
      { step: "01", title: "Register Package", sub: "Gradle / Expo / Flutter" },
      { step: "02", title: "Google Group", sub: "gootester-community@googlegroups.com" },
      { step: "03", title: "14-Day Continuity", sub: "12-25 Human Testers" },
      { step: "04", title: "Production Access", sub: "3-Question Evidence Kit" }
    ]
  },
  {
    num: "02",
    slug: "google-play-20-testers-changed-to-12-testers-policy-history",
    cluster: "policy",
    badge: "POLICY EVOLUTION",
    headline: "20 Testers → 12 Testers Mandate",
    subline: "Lower Headcount Floor, Higher Telemetry Scrutiny",
    metricA: { label: "Nov 2023 Rule", value: "20 Testers / 14d", tone: "amber" },
    metricB: { label: "Dec 2024 Update", value: "12 Testers / 14d", tone: "lime" },
    metricC: { label: "Recommended Safe Pool", value: "15-25 Testers", tone: "green" },
    stages: [
      { step: "01", title: "Nov 2023 Mandate", sub: "20 Testers Required" },
      { step: "02", title: "Dec 2024 Revision", sub: "Reduced to 12 Testers" },
      { step: "03", title: "Engagement Shift", sub: "Multi-Release Telemetry" },
      { step: "04", title: "Dropout Buffer", sub: "15+ Testers Protected" }
    ]
  },
  {
    num: "03",
    slug: "google-play-personal-vs-organization-developer-account-duns",
    cluster: "policy",
    badge: "ACCOUNT ARCHITECTURE",
    headline: "Personal vs. Organization (D-U-N-S)",
    subline: "Cost, Privacy & Time-to-Market Comparison",
    metricA: { label: "Personal Account", value: "14-Day Closed Test", tone: "lime" },
    metricB: { label: "Organization Account", value: "D-U-N-S + Public Info", tone: "blue" },
    metricC: { label: "Per-App Testing Cost", value: "$6 - $20 USD", tone: "green" },
    stages: [
      { step: "01", title: "Account Selection", sub: "Personal vs LLC D-U-N-S" },
      { step: "02", title: "Identity Verification", sub: "Gov ID vs Business Docs" },
      { step: "03", title: "Closed Track Gate", sub: "12 Testers for Personal" },
      { step: "04", title: "Store Publication", sub: "Full Production Rollout" }
    ]
  },
  {
    num: "04",
    slug: "google-play-closed-testing-vs-internal-testing-vs-open-testing",
    cluster: "policy",
    badge: "TRACK COMPARISON",
    headline: "Internal vs. Closed vs. Open Tracks",
    subline: "Why Only Closed Testing Counts for the 14-Day Clock",
    metricA: { label: "Internal Track", value: "0 Days Credited", tone: "red" },
    metricB: { label: "Closed Track", value: "100% Clock Credit", tone: "green" },
    metricC: { label: "Open Track", value: "Locked Until Prod", tone: "amber" },
    stages: [
      { step: "01", title: "Internal Smoke Test", sub: "Fast QA (No 14d Credit)" },
      { step: "02", title: "Promote to Closed", sub: "Add Google Group" },
      { step: "03", title: "14-Day Closed Clock", sub: "12+ Testers Opted In" },
      { step: "04", title: "Unlock Production", sub: "Promote Signed AAB" }
    ]
  },
  {
    num: "05",
    slug: "how-google-play-counts-14-consecutive-days-opt-in-clock",
    cluster: "policy",
    badge: "CLOCK STATE MACHINE",
    headline: "The 14-Consecutive-Day Opt-In Clock",
    subline: "Daily Quorum Snapshots, Dropouts & Buffer Math",
    metricA: { label: "Required Quorum", value: ">= 12 Every Day", tone: "lime" },
    metricB: { label: "Clock Trigger", value: "Post-Setup Verified", tone: "green" },
    metricC: { label: "Buffer Window", value: "+2 to +3 Extra Days", tone: "blue" },
    stages: [
      { step: "01", title: "Setup Accepted", sub: "Service Clock Armed" },
      { step: "02", title: "Quorum Reached", sub: "12-25 Humans Opt In" },
      { step: "03", title: "Days 01 to 14", sub: "Zero Quorum Dropouts" },
      { step: "04", title: "Buffer Protection", sub: "Days 15-16 Safe Margin" }
    ]
  },
  {
    num: "06",
    slug: "google-play-account-verification-deadlines-identity-duns-checklist",
    cluster: "policy",
    badge: "IDENTITY & COMPLIANCE",
    headline: "Account Verification & Deadlines",
    subline: "Preventing Play Console Dormancy & Verification Blocks",
    metricA: { label: "ID Match Rule", value: "Exact Legal Name", tone: "blue" },
    metricB: { label: "2FA Requirement", value: "Mandatory Security", tone: "green" },
    metricC: { label: "Account Safety", value: "Zero Shared Logins", tone: "lime" },
    stages: [
      { step: "01", title: "Reserve Deadline", sub: "Play Console Banner" },
      { step: "02", title: "Verify Payment Profile", sub: "Match ID & Address" },
      { step: "03", title: "Upload First AAB", sub: "Prevent Dormancy" },
      { step: "04", title: "Complete 14d Test", sub: "Unlock Store Listing" }
    ]
  },

  // Cluster 2: Troubleshooting
  {
    num: "07",
    slug: "fix-google-play-closed-testing-item-not-found-404-error",
    cluster: "troubleshooting",
    badge: "ERROR DIAGNOSTICS",
    headline: "Fixing 'Item Not Found' & HTTP 404",
    subline: "7 Root Causes When Closed Testing Opt-In Links Fail",
    metricA: { label: "Symptom", value: "Opt-In URL 404", tone: "red" },
    metricB: { label: "Top Root Cause", value: "Unpublished Group", tone: "amber" },
    metricC: { label: "Verified State", value: "200 OK Opt-In Ready", tone: "green" },
    stages: [
      { step: "01", title: "Add Google Group", sub: "gootester-community@googlegroups.com" },
      { step: "02", title: "Enable Countries", sub: "All Global Regions" },
      { step: "03", title: "Publishing Overview", sub: "Send Changes for Review" },
      { step: "04", title: "Preflight Check", sub: "Opt-In Link Live" }
    ]
  },
  {
    num: "08",
    slug: "google-groups-vs-email-lists-play-console-closed-testing",
    cluster: "troubleshooting",
    badge: "ACCESS ARCHITECTURE",
    headline: "Google Groups vs. Static Email Lists",
    subline: "Dynamic Tester Routing Without Sharing Credentials",
    metricA: { label: "Google Group Mode", value: "Dynamic Roster", tone: "green" },
    metricB: { label: "CSV Email Lists", value: "Manual Re-Reviews", tone: "amber" },
    metricC: { label: "Managed Group", value: "gootester-community@googlegroups.com", tone: "lime" },
    stages: [
      { step: "01", title: "Closed Track Testers", sub: "Select Google Groups" },
      { step: "02", title: "Bind Managed Group", sub: "gootester-community@googlegroups.com" },
      { step: "03", title: "Save & Publish", sub: "One-Time Track Review" },
      { step: "04", title: "Instant Replacements", sub: "Zero Console Edits" }
    ]
  },
  {
    num: "09",
    slug: "google-play-publishing-overview-managed-publishing-traps",
    cluster: "troubleshooting",
    badge: "PLAY CONSOLE WORKFLOW",
    headline: "Publishing Overview & Managed Traps",
    subline: "Why Saved Track Changes Stay Invisible to Testers",
    metricA: { label: "Draft Trap", value: "Saved != Published", tone: "amber" },
    metricB: { label: "Managed Publishing", value: "Manual Release Hold", tone: "red" },
    metricC: { label: "Live Track State", value: "Sent for Review", tone: "green" },
    stages: [
      { step: "01", title: "Save Track Edits", sub: "Groups & Countries" },
      { step: "02", title: "Open Publishing Overview", sub: "Check Pending Queue" },
      { step: "03", title: "Send for Review", sub: "Trigger Google Check" },
      { step: "04", title: "Disable Hold", sub: "Auto-Publish Approved" }
    ]
  },
  {
    num: "10",
    slug: "google-play-closed-testing-country-availability-region-locks",
    cluster: "troubleshooting",
    badge: "GLOBAL DISTRIBUTION",
    headline: "Country Availability & Region Locks",
    subline: "Eliminating Geo-Blocked Play Store Download Failures",
    metricA: { label: "Single-Country Lock", value: "Blocks Global Pool", tone: "red" },
    metricB: { label: "Track Inheritance", value: "Production vs Closed", tone: "blue" },
    metricC: { label: "Best Practice", value: "170+ Countries Active", tone: "green" },
    stages: [
      { step: "01", title: "Open Closed Track", sub: "Countries / Regions Tab" },
      { step: "02", title: "Select All Regions", sub: "170+ Play Store Markets" },
      { step: "03", title: "Sync Track Override", sub: "Verify Active Status" },
      { step: "04", title: "Global Opt-In Pass", sub: "Zero Geo-Block Errors" }
    ]
  },
  {
    num: "11",
    slug: "google-play-app-signing-upload-key-reset-aab-errors",
    cluster: "troubleshooting",
    badge: "CRYPTOGRAPHIC SIGNING",
    headline: "Play App Signing & Upload Key Resets",
    subline: "Resolving SHA-1 Mismatches & VersionCode Conflicts",
    metricA: { label: "Upload Key", value: "Developer Keystore", tone: "blue" },
    metricB: { label: "Deployment Key", value: "Google Managed HSM", tone: "green" },
    metricC: { label: "Version Rule", value: "Monotonic versionCode", tone: "lime" },
    stages: [
      { step: "01", title: "Verify SHA-1 Fingerprint", sub: "keytool -list -v" },
      { step: "02", title: "Increment versionCode", sub: "Strictly Increasing Int" },
      { step: "03", title: "Sign Release AAB", sub: "jarsigner / Gradle" },
      { step: "04", title: "Upload to Closed Track", sub: "Play Signing Verified" }
    ]
  },
  {
    num: "12",
    slug: "google-play-paid-apps-in-app-purchases-closed-testing-license-testers",
    cluster: "troubleshooting",
    badge: "MONETIZATION QA",
    headline: "Testing Paid Apps & In-App Billing",
    subline: "Removing Paywall Barriers for 14-Day Closed Testers",
    metricA: { label: "Paid Upfront Trap", value: "Blocks Free Opt-In", tone: "red" },
    metricB: { label: "Promo / Free Window", value: "100% Tester Access", tone: "green" },
    metricC: { label: "Billing Sandbox", value: "License Testers List", tone: "blue" },
    stages: [
      { step: "01", title: "Remove Upfront Paywall", sub: "Free or Promo Codes" },
      { step: "02", title: "Configure Billing v7", sub: "Sandbox Test Cards" },
      { step: "03", title: "14-Day Tester Access", sub: "Frictionless Install" },
      { step: "04", title: "Verify Purchase Flows", sub: "Zero Real Charges" }
    ]
  },

  // Cluster 3: Rejection Recovery
  {
    num: "13",
    slug: "fix-google-play-production-access-rejected-more-testing-required",
    cluster: "rejection",
    badge: "REJECTION RECOVERY",
    headline: "Fixing 'More Testing Required'",
    subline: "Forensic Playbook After a Production Access Rejection",
    metricA: { label: "Rejection Cause #1", value: "Mid-Window Dropouts", tone: "red" },
    metricB: { label: "Rejection Cause #2", value: "Zero AAB Updates", tone: "amber" },
    metricC: { label: "Recovery Protocol", value: "15-25 Testers + 3 Builds", tone: "green" },
    stages: [
      { step: "01", title: "Audit Rejection Notice", sub: "Identify Telemetry Gap" },
      { step: "02", title: "Expand Tester Buffer", sub: "15-25 Consented Humans" },
      { step: "03", title: "Ship Iterative AABs", sub: "2-3 Versioned Releases" },
      { step: "04", title: "Submit Evidence Report", sub: "Audit-Backed Answers" }
    ]
  },
  {
    num: "14",
    slug: "how-to-answer-google-play-production-access-3-mandatory-questions",
    cluster: "rejection",
    badge: "QUESTIONNAIRE GUIDE",
    headline: "Answering Google's 3 Mandatory Prompts",
    subline: "Evidence-Backed Templates for Production Access Approval",
    metricA: { label: "Prompt 1", value: "Recruitment & Profile", tone: "blue" },
    metricB: { label: "Prompt 2", value: "Feedback & Bug Fixes", tone: "lime" },
    metricC: { label: "Prompt 3", value: "Production Readiness", tone: "green" },
    stages: [
      { step: "01", title: "Document Recruitment", sub: "Consented Group Cohort" },
      { step: "02", title: "Cite Feedback Lineage", sub: "Bug ID -> Fix versionCode" },
      { step: "03", title: "Prove Stability", sub: "Human QA + Physical ADB" },
      { step: "04", title: "Submit Play Console", sub: "Consistent Telemetry" }
    ]
  },
  {
    num: "15",
    slug: "meaningful-tester-engagement-telemetry-what-google-play-reviews",
    cluster: "rejection",
    badge: "REVIEW TELEMETRY",
    headline: "What Google Play Reviewers Inspect",
    subline: "Opt-In Continuity, Device Diversity & Release Cadence",
    metricA: { label: "Install Continuity", value: "14 Consecutive Days", tone: "green" },
    metricB: { label: "Release Lineage", value: "2-3 AAB Iterations", tone: "lime" },
    metricC: { label: "Hardware Integrity", value: "Real Physical Devices", tone: "blue" },
    stages: [
      { step: "01", title: "Opt-In Graph Check", sub: ">=12 Active Every Day" },
      { step: "02", title: "Device Attestation", sub: "Play Integrity Signals" },
      { step: "03", title: "Release Velocity", sub: "Changelog Progression" },
      { step: "04", title: "Vitals Cross-Check", sub: "Crash/ANR Under Limit" }
    ]
  },
  {
    num: "16",
    slug: "how-many-app-updates-to-ship-during-14-day-closed-testing",
    cluster: "rejection",
    badge: "RELEASE CADENCE",
    headline: "Shipping 2–3 Updates During 14 Days",
    subline: "Turning Closed Testing Into an Iterative Engineering Loop",
    metricA: { label: "Day 01 Baseline", value: "v1.0.0 (Code 1)", tone: "blue" },
    metricB: { label: "Day 06 Iteration", value: "v1.0.1 (Code 2)", tone: "lime" },
    metricC: { label: "Day 11 Polish", value: "v1.0.2 (Code 3)", tone: "green" },
    stages: [
      { step: "01", title: "Day 1: Baseline AAB", sub: "Initial Tester Opt-Ins" },
      { step: "02", title: "Days 2-5: Triage", sub: "Collect UI/UX Feedback" },
      { step: "03", title: "Day 6: Fix Release", sub: "Ship versionCode + 1" },
      { step: "04", title: "Day 11: Final RC", sub: "Verify Zero Crashes" }
    ]
  },
  {
    num: "17",
    slug: "google-play-closed-testing-review-time-and-production-approval-timeline",
    cluster: "rejection",
    badge: "2026 TIMELINE BENCHMARKS",
    headline: "Closed Testing & Approval Timelines",
    subline: "Day-by-Day Schedule From First AAB to Google Play Store",
    metricA: { label: "Initial Track Review", value: "1 - 4 Business Days", tone: "blue" },
    metricB: { label: "Closed Test Window", value: "14 - 16 Consecutive Days", tone: "lime" },
    metricC: { label: "Production Decision", value: "2 - 7 Business Days", tone: "green" },
    stages: [
      { step: "01", title: "Phase 1: Track Review", sub: "24h - 96h Google Check" },
      { step: "02", title: "Phase 2: 14d Clock", sub: "12-25 Testers Opted In" },
      { step: "03", title: "Phase 3: Application", sub: "2-7d Reviewer Decision" },
      { step: "04", title: "Phase 4: Store Live", sub: "Production AAB Rollout" }
    ]
  },
  {
    num: "18",
    slug: "second-attempt-closed-testing-audit-trail-after-rejection",
    cluster: "rejection",
    badge: "SECOND-ATTEMPT AUDIT",
    headline: "Winning Production on Attempt #2",
    subline: "Building an Undeniable Delta Between Attempt 1 and Attempt 2",
    metricA: { label: "Attempt 1 Gap", value: "Thin Evidence / Churn", tone: "amber" },
    metricB: { label: "Attempt 2 Upgrade", value: "15-25 Testers + Fixes", tone: "lime" },
    metricC: { label: "Audit Lineage", value: "Versioned Delta Proof", tone: "green" },
    stages: [
      { step: "01", title: "Preserve Attempt 1", sub: "Keep Existing Track" },
      { step: "02", title: "Add Buffer Testers", sub: "Upgrade to 15-25 Pool" },
      { step: "03", title: "Ship New Release", sub: "Resolve Cited Issues" },
      { step: "04", title: "Cite Attempt Delta", sub: "Prove Measurable Fixes" }
    ]
  },

  // Cluster 4: Indie Frameworks & Vibe Coding
  {
    num: "19",
    slug: "shipping-google-ai-studio-cursor-claude-code-apps-to-google-play",
    cluster: "frameworks",
    badge: "VIBE CODING TO PLAY STORE",
    headline: "Shipping AI Studio & Cursor Apps",
    subline: "Packaging AI-Generated Apps Into Signed Android Bundles",
    metricA: { label: "Config Importer", value: "Auto-Parse Package ID", tone: "lime" },
    metricB: { label: "Artifact Format", value: "Signed Release .aab", tone: "blue" },
    metricC: { label: "14-Day Compliance", value: "12-25 Human Testers", tone: "green" },
    stages: [
      { step: "01", title: "Wrap Web / Native", sub: "Capacitor / Expo / Flutter" },
      { step: "02", title: "Set applicationId", sub: "Unique Reverse-DNS ID" },
      { step: "03", title: "Build Signed AAB", sub: "Upload Keystore" },
      { step: "04", title: "Run 14d Closed Test", sub: "GOOtester Coordination" }
    ]
  },
  {
    num: "20",
    slug: "expo-react-native-eas-build-google-play-closed-testing-guide",
    cluster: "frameworks",
    badge: "EXPO & REACT NATIVE",
    headline: "Expo EAS Build Closed Testing Guide",
    subline: "app.json Package IDs, Auto-Increment & Hermes Stability",
    metricA: { label: "Config Source", value: "app.json / eas.json", tone: "blue" },
    metricB: { label: "Version Strategy", value: "autoIncrement: true", tone: "lime" },
    metricC: { label: "Engine Target", value: "Hermes + API 35", tone: "green" },
    stages: [
      { step: "01", title: "Configure app.json", sub: "expo.android.package" },
      { step: "02", title: "Run EAS Production", sub: "eas build -p android" },
      { step: "03", title: "Upload AAB to Closed", sub: "Bind gootester-community@googlegroups.com" },
      { step: "04", title: "Sync CI Releases", sub: "2-3 Iterative Builds" }
    ]
  },
  {
    num: "21",
    slug: "flutter-appbundle-google-play-closed-testing-12-testers-guide",
    cluster: "frameworks",
    badge: "FLUTTER ENGINEERING",
    headline: "Flutter AppBundle Closed Testing",
    subline: "pubspec.yaml Versioning, Impeller Profiling & Symbol Uploads",
    metricA: { label: "Build Command", value: "flutter build appbundle", tone: "blue" },
    metricB: { label: "Renderer QA", value: "Impeller Frame Jank", tone: "lime" },
    metricC: { label: "Crash Symbols", value: "Split Debug Info", tone: "green" },
    stages: [
      { step: "01", title: "Bump pubspec.yaml", sub: "version: 1.0.2+3" },
      { step: "02", title: "Build Release AAB", sub: "Obfuscate & Symbols" },
      { step: "03", title: "Physical Device QA", sub: "Verify Impeller <16ms" },
      { step: "04", title: "14-Day Human Cohort", sub: "Track Release Feedback" }
    ]
  },
  {
    num: "22",
    slug: "capacitor-ionic-web-to-android-google-play-closed-testing",
    cluster: "frameworks",
    badge: "CAPACITOR & WEB-TO-APP",
    headline: "Capacitor Apps on Google Play",
    subline: "Passing Minimum Functionality & 14-Day Closed Testing",
    metricA: { label: "Config File", value: "capacitor.config.json", tone: "blue" },
    metricB: { label: "Policy Guard", value: "Offline & Native UX", tone: "amber" },
    metricC: { label: "Bundle Output", value: "./gradlew bundleRelease", tone: "green" },
    stages: [
      { step: "01", title: "Set Unique appId", sub: "capacitor.config.json" },
      { step: "02", title: "Add Offline UX", sub: "Avoid WebView Spam Flag" },
      { step: "03", title: "Sync & Bundle AAB", sub: "npx cap sync android" },
      { step: "04", title: "14-Day Human Test", sub: "Collect Mobile UX Notes" }
    ]
  },
  {
    num: "23",
    slug: "unity-godot-indie-mobile-games-google-play-closed-testing",
    cluster: "frameworks",
    badge: "UNITY & GODOT GAMES",
    headline: "Indie Mobile Games Closed Testing",
    subline: "IL2CPP ARM64, 16 KB Alignment & Thermal Frame Profiling",
    metricA: { label: "Architecture", value: "ARM64 + 16KB Pages", tone: "blue" },
    metricB: { label: "Hardware QA", value: "RAM PSS & Jank %", tone: "lime" },
    metricC: { label: "Human Gameplay", value: "12-25 Real Testers", tone: "green" },
    stages: [
      { step: "01", title: "Export IL2CPP AAB", sub: "ARM64 + PAD Assets" },
      { step: "02", title: "Physical ADB Profile", sub: "Check RAM & Thermal" },
      { step: "03", title: "14-Day Gameplay Test", sub: "12-25 Human Players" },
      { step: "04", title: "Ship Balance Patch", sub: "Document v1.1 Fixes" }
    ]
  },
  {
    num: "24",
    slug: "automating-closed-testing-releases-github-actions-ci-bridge",
    cluster: "frameworks",
    badge: "CI/CD AUTOMATION",
    headline: "GitHub Actions & Scoped CI Bridge",
    subline: "Automating Multi-Release Sync via /api/v1/ci/release",
    metricA: { label: "Token Scope", value: "ci:release / ci:read", tone: "lime" },
    metricB: { label: "Artifact Proof", value: "SHA-256 AAB Digest", tone: "blue" },
    metricC: { label: "Idempotency", value: "Zero Duplicate Builds", tone: "green" },
    stages: [
      { step: "01", title: "Git Tag Push", sub: "v1.0.2 Workflow Trigger" },
      { step: "02", title: "Build & Hash AAB", sub: "sha256sum app-release" },
      { step: "03", title: "POST /api/v1/ci/release", sub: "Scoped Bearer Key" },
      { step: "04", title: "Bind Tester Feedback", sub: "Lineage Recorded" }
    ]
  },

  // Cluster 5: Android Vitals & Physical-Device QA
  {
    num: "25",
    slug: "human-closed-testers-vs-automated-physical-device-adb-qa",
    cluster: "vitals",
    badge: "PROVENANCE SEPARATION",
    headline: "Human Testers vs. Physical ADB QA",
    subline: "Why GOOtester Tracks Human Opt-Ins & Hardware QA Separately",
    metricA: { label: "Human Cohort", value: "12-25 Real People", tone: "green" },
    metricB: { label: "Physical ADB Lab", value: "RAM / Jank / Crash QA", tone: "blue" },
    metricC: { label: "Conflation Policy", value: "Strictly Separated", tone: "lime" },
    stages: [
      { step: "01", title: "Consented Humans", sub: "Play Store Opt-In Quorum" },
      { step: "02", title: "Physical ADB Hardware", sub: "dumpsys meminfo/gfxinfo" },
      { step: "03", title: "Separate Dashboards", sub: "Zero Conflated Counters" },
      { step: "04", title: "Combined Proof Kit", sub: "UX + Stability Evidence" }
    ]
  },
  {
    num: "26",
    slug: "android-vitals-crash-rate-anr-thresholds-production-access",
    cluster: "vitals",
    badge: "ANDROID VITALS THRESHOLDS",
    headline: "Crash Rate & ANR Bad-Behavior Limits",
    subline: "Keeping Stability Below 1.09% Crashes & 0.47% ANRs",
    metricA: { label: "Crash Threshold", value: "< 1.09% Sessions", tone: "green" },
    metricB: { label: "ANR Threshold", value: "< 0.47% Sessions", tone: "blue" },
    metricC: { label: "Per-Device Limit", value: "< 8.00% on Any Model", tone: "amber" },
    stages: [
      { step: "01", title: "Detect Main-Thread I/O", sub: "StrictMode & ADB Logs" },
      { step: "02", title: "Upload Debug Symbols", sub: "R8 Mapping & NDK .so" },
      { step: "03", title: "Fix Closed Test Bugs", sub: "Ship Patched versionCode" },
      { step: "04", title: "Clean Vitals Report", sub: "Pass Production Review" }
    ]
  },
  {
    num: "27",
    slug: "google-play-pre-launch-report-firebase-robo-crawler-fixes",
    cluster: "vitals",
    badge: "PRE-LAUNCH REPORT",
    headline: "Mastering Play Pre-Launch Reports",
    subline: "Fixing Robo Crawler Auth Walls, Touch Targets & Non-SDK Calls",
    metricA: { label: "Robo Auth Config", value: "Test Account Creds", tone: "blue" },
    metricB: { label: "Touch Target Rule", value: ">= 48dp x 48dp", tone: "lime" },
    metricC: { label: "Contrast Minimum", value: "WCAG 4.5:1 Ratio", tone: "green" },
    stages: [
      { step: "01", title: "Upload Closed AAB", sub: "Trigger Robo Crawler" },
      { step: "02", title: "Supply Test Login", sub: "Pass Auth Wall" },
      { step: "03", title: "Fix UI & SDK Warnings", sub: "48dp Targets & Contrast" },
      { step: "04", title: "Green Pre-Launch Run", sub: "Zero Crawler Crashes" }
    ]
  },
  {
    num: "28",
    slug: "android-15-target-sdk-35-16kb-page-size-closed-testing-checklist",
    cluster: "vitals",
    badge: "ANDROID 15 & 16KB PAGES",
    headline: "Target SDK 35 & 16 KB Page Readiness",
    subline: "Edge-to-Edge Insets, Native ELF Alignment & Foreground Services",
    metricA: { label: "Target API Level", value: "API 35 (Android 15)", tone: "blue" },
    metricB: { label: "Memory Alignment", value: "16 KB ELF Segments", tone: "lime" },
    metricC: { label: "Window Layout", value: "Mandatory Edge-to-Edge", tone: "green" },
    stages: [
      { step: "01", title: "Set targetSdk 35", sub: "build.gradle Configuration" },
      { step: "02", title: "Align Native .so", sub: "16 KB Page Size Check" },
      { step: "03", title: "Handle WindowInsets", sub: "Safe Area Padding" },
      { step: "04", title: "Verify on Real Hardware", sub: "14-Day Closed Test" }
    ]
  },
  {
    num: "29",
    slug: "profiling-android-ram-pss-and-ui-frame-jank-on-real-devices",
    cluster: "vitals",
    badge: "HARDWARE TELEMETRY",
    headline: "Profiling RAM PSS & UI Frame Jank",
    subline: "Real-Device dumpsys meminfo & gfxinfo Diagnostics",
    metricA: { label: "Memory Metric", value: "Total RAM PSS (MB)", tone: "blue" },
    metricB: { label: "60fps Frame Budget", value: "16.67 ms / Frame", tone: "lime" },
    metricC: { label: "Target Jank Rate", value: "< 2.0% Slow Frames", tone: "green" },
    stages: [
      { step: "01", title: "Install Signed AAB", sub: "Physical Android Device" },
      { step: "02", title: "Sample RAM PSS", sub: "dumpsys meminfo <pkg>" },
      { step: "03", title: "Measure Frame Times", sub: "dumpsys gfxinfo" },
      { step: "04", title: "Attach Evidence SHA", sub: "Signed QA Manifest" }
    ]
  },
  {
    num: "30",
    slug: "google-play-data-safety-permissions-policy-rejections-guide",
    cluster: "vitals",
    badge: "POLICY & PERMISSIONS",
    headline: "Data Safety & Permission Compliance",
    subline: "Preventing Photo Picker, Foreground Service & SDK Blocks",
    metricA: { label: "Media Access", value: "Android Photo Picker", tone: "green" },
    metricB: { label: "Foreground Service", value: "Declared FGS Type", tone: "blue" },
    metricC: { label: "Account Deletion", value: "Web + In-App URL", tone: "lime" },
    stages: [
      { step: "01", title: "Audit Merged Manifest", sub: "Remove Unused Perms" },
      { step: "02", title: "Complete Data Safety", sub: "Disclose SDK Telemetry" },
      { step: "03", title: "Add Deletion Link", sub: "Play Console App Content" },
      { step: "04", title: "Pass Initial Review", sub: "Start 14-Day Clock Fast" }
    ]
  },

  // Cluster 6: Strategy, Comparisons & Security
  {
    num: "31",
    slug: "how-to-get-12-testers-for-google-play-free-vs-paid-methods",
    cluster: "strategy",
    badge: "2026 RECRUITMENT MATRIX",
    headline: "How to Get 12 Testers: Free vs. Managed",
    subline: "Comparing Reddit, P2P Exchange Apps, Freelancers & GOOtester",
    metricA: { label: "DIY / P2P Effort", value: "15 - 25 Hours Chasing", tone: "amber" },
    metricB: { label: "Managed Basic Plan", value: "$6 USD / 12 Testers", tone: "lime" },
    metricC: { label: "Managed Standard", value: "$12 USD / 15 Testers", tone: "green" },
    stages: [
      { step: "01", title: "Compare 5 Channels", sub: "Time vs Dropout Risk" },
      { step: "02", title: "Select Per-App Plan", sub: "$6 / $12 / $20 One-Time" },
      { step: "03", title: "Verify Google Group", sub: "gootester-community@googlegroups.com" },
      { step: "04", title: "14-Day Managed Run", sub: "Export Evidence Report" }
    ]
  },
  {
    num: "32",
    slug: "why-test-for-test-exchange-apps-fail-day-9-dropout-crisis",
    cluster: "strategy",
    badge: "RETENTION MATHEMATICS",
    headline: "Why 'Test-for-Test' Pools Fail on Day 9",
    subline: "How Reciprocal Uninstalling Resets Your 14-Day Play Clock",
    metricA: { label: "P2P Day-9 Churn", value: "35% - 50% Dropouts", tone: "red" },
    metricB: { label: "11/12 Quorum Dip", value: "Clock Reset to Day 0", tone: "amber" },
    metricC: { label: "GOOtester Buffer", value: "15-25 Retained Humans", tone: "green" },
    stages: [
      { step: "01", title: "Asymmetric Timelines", sub: "Peers Finish Early" },
      { step: "02", title: "Mass Uninstall Wave", sub: "Quorum Drops Below 12" },
      { step: "03", title: "Managed Retention", sub: "Dedicated Cohort Window" },
      { step: "04", title: "Buffer Margin", sub: "15 Testers / 16 Days" }
    ]
  },
  {
    num: "33",
    slug: "why-buying-cheap-fiverr-bot-testers-risks-play-console-termination",
    cluster: "strategy",
    badge: "ANTI-FRAUD & INTEGRITY",
    headline: "Why Device-Farm Bot Gigs Fail Review",
    subline: "Play Integrity Signals vs. Real Consented Human Testers",
    metricA: { label: "Bot Farm Pattern", value: "20 Accounts / 1 Phone", tone: "red" },
    metricB: { label: "Google Detection", value: "Play Integrity Graph", tone: "amber" },
    metricC: { label: "GOOtester Standard", value: "100% Real Humans", tone: "green" },
    stages: [
      { step: "01", title: "Reject Emulator Farms", sub: "Avoid Multi-Account Spoof" },
      { step: "02", title: "Recruit Real Humans", sub: "Unique Physical Devices" },
      { step: "03", title: "Separate Hardware QA", sub: "Distinct ADB Telemetry" },
      { step: "04", title: "Truthful Audit Report", sub: "Zero Fabricated Metrics" }
    ]
  },
  {
    num: "34",
    slug: "zero-credential-security-never-share-play-console-login-or-keystore",
    cluster: "strategy",
    badge: "ZERO-CREDENTIAL SECURITY",
    headline: "Never Share Play Console Admin Access",
    subline: "Preventing Associated-Account Termination Cascades",
    metricA: { label: "Invited Admin Risk", value: "Contagious Account Ban", tone: "red" },
    metricB: { label: "Google Group Model", value: "Zero Console Permissions", tone: "green" },
    metricC: { label: "Keystore Custody", value: "100% Developer Owned", tone: "blue" },
    stages: [
      { step: "01", title: "Keep Console Private", sub: "Zero Third-Party Users" },
      { step: "02", title: "Add Google Group Email", sub: "gootester-community@googlegroups.com" },
      { step: "03", title: "Share Only Opt-In URL", sub: "Public Testing Link" },
      { step: "04", title: "100% Isolation", sub: "Zero Association Risk" }
    ]
  },
  {
    num: "35",
    slug: "economics-of-indie-android-publishing-cost-of-14-day-delays",
    cluster: "strategy",
    badge: "INDIE PUBLISHING ROI",
    headline: "The Real Cost of a 28-Day Launch Delay",
    subline: "Comparing 20 Hours of DIY Tester Chasing vs. $6–$20 Per App",
    metricA: { label: "Rejected DIY Cycle", value: "28 - 35 Lost Days", tone: "red" },
    metricB: { label: "One-Time Basic/Std", value: "$6 - $12 USD / App", tone: "lime" },
    metricC: { label: "Subscription Fees", value: "$0 Recurring Forever", tone: "green" },
    stages: [
      { step: "01", title: "Value Engineering Time", sub: "Focus on Core Product" },
      { step: "02", title: "Eliminate Churn Risk", sub: "15-25 Tester Buffer" },
      { step: "03", title: "Ship 2-3 Fast Updates", sub: "CI Bridge Automation" },
      { step: "04", title: "Launch on Schedule", sub: "First-Pass Approval" }
    ]
  },
  {
    num: "36",
    slug: "pre-flight-checklist-before-starting-14-day-google-play-closed-test",
    cluster: "strategy",
    badge: "25-POINT PRE-FLIGHT AUDIT",
    headline: "The Ultimate 25-Point Pre-Flight Checklist",
    subline: "Verify Every Play Console Setting Before Day 1 Starts",
    metricA: { label: "Store & Policy Checks", value: "10 Core Verifications", tone: "blue" },
    metricB: { label: "Closed Track Setup", value: "8 Routing Checks", tone: "lime" },
    metricC: { label: "Build & QA Readiness", value: "7 Stability Checks", tone: "green" },
    stages: [
      { step: "01", title: "Policy & Data Safety", sub: "Privacy URL & SDK Form" },
      { step: "02", title: "Signed AAB & API 35", sub: "16KB Page Alignment" },
      { step: "03", title: "Group & 170+ Countries", sub: "Publishing Overview Sent" },
      { step: "04", title: "Launch 14-Day Window", sub: "GOOtester Clock Starts" }
    ]
  },

  // Cluster 7: 2026 Platform Updates & Multi-App Rules (#37-#42)
  {
    num: "37",
    slug: "target-api-36-android-16-google-play-closed-testing",
    cluster: "vitals",
    badge: "TARGET API 36 · ANDROID 16",
    headline: "Target API 36 (Android 16) Readiness",
    subline: "Adaptive Layouts, Predictive Back & Edge-to-Edge Enforcement",
    metricA: { label: "Target SDK", value: "API 36 (Android 16)", tone: "blue" },
    metricB: { label: "Large Screens", value: "Adaptive Orientation", tone: "lime" },
    metricC: { label: "Hardware QA", value: "Real Device Verified", tone: "green" },
    stages: [
      { step: "01", title: "Upgrade targetSdk 36", sub: "Gradle / AGP Update" },
      { step: "02", title: "Adaptive Resizing", sub: "Foldables & Tablets" },
      { step: "03", title: "Predictive Back", sub: "OnBackInvokedCallback" },
      { step: "04", title: "14-Day Closed Test", sub: "Zero API 36 Regressions" }
    ]
  },
  {
    num: "38",
    slug: "do-i-need-12-testers-for-every-app-google-play",
    cluster: "policy",
    badge: "MULTI-APP PORTFOLIO RULE",
    headline: "12 Testers Required for Every New App?",
    subline: "Per-App Closed Testing Evaluation on Personal Play Accounts",
    metricA: { label: "Evaluation Scope", value: "Per Individual App", tone: "amber" },
    metricB: { label: "App #2 & App #3", value: "12 Testers / 14d Each", tone: "lime" },
    metricC: { label: "Per-App Cost", value: "$6 - $20 One-Time", tone: "green" },
    stages: [
      { step: "01", title: "Create New App ID", sub: "Play Console Draft" },
      { step: "02", title: "Per-App Gate", sub: "12 Testers Triggered" },
      { step: "03", title: "14-Day Cohort", sub: "gootester-community@googlegroups.com" },
      { step: "04", title: "Unlock App Production", sub: "Independent Approval" }
    ]
  },
  {
    num: "39",
    slug: "twa-bubblewrap-pwa-google-play-closed-testing",
    cluster: "frameworks",
    badge: "TWA & BUBBLEWRAP PWAs",
    headline: "Trusted Web Activity (TWA) Closed Testing",
    subline: "Fixing URL Bar Leaks, assetlinks.json & Offline States",
    metricA: { label: "Digital Asset Links", value: "Play Signing SHA-256", tone: "blue" },
    metricB: { label: "URL Bar Leak", value: "0 Chrome Header Flash", tone: "green" },
    metricC: { label: "Offline Guard", value: "ServiceWorker Fallback", tone: "lime" },
    stages: [
      { step: "01", title: "Bubblewrap Build", sub: "twa-manifest.json" },
      { step: "02", title: "Publish assetlinks", sub: "App Signing SHA-256" },
      { step: "03", title: "Verify Fullscreen", sub: "Physical Device Check" },
      { step: "04", title: "14-Day Human Test", sub: "Pass Minimum UX Rule" }
    ]
  },
  {
    num: "40",
    slug: "install-aab-locally-bundletool-android-testing",
    cluster: "troubleshooting",
    badge: "LOCAL AAB PRE-FLIGHT",
    headline: "Testing .aab Locally With bundletool",
    subline: "Catching Split-APK & R8 Bugs Before Play Console Upload",
    metricA: { label: "CLI Tool", value: "bundletool build-apks", tone: "blue" },
    metricB: { label: "Device Spec", value: "--connected-device", tone: "lime" },
    metricC: { label: "R8 Crash Catch", value: "Pre-Upload Verified", tone: "green" },
    stages: [
      { step: "01", title: "Build Release AAB", sub: "Signed Release Mode" },
      { step: "02", title: "Generate .apks", sub: "bundletool build-apks" },
      { step: "03", title: "Install via ADB", sub: "bundletool install-apks" },
      { step: "04", title: "Upload to Play", sub: "Zero Day-1 Crashes" }
    ]
  },
  {
    num: "41",
    slug: "how-to-end-or-remove-closed-testing-after-production-access",
    cluster: "policy",
    badge: "POST-APPROVAL LIFECYCLE",
    headline: "Pausing Closed Testing After Approval",
    subline: "Transitioning Testers Cleanly Once Production Unlocks",
    metricA: { label: "Production Track", value: "Higher versionCode", tone: "green" },
    metricB: { label: "Closed Track State", value: "Safe Pause / Staging", tone: "blue" },
    metricC: { label: "Live Store Users", value: "Zero Disruption", tone: "lime" },
    stages: [
      { step: "01", title: "Approval Granted", sub: "Production Unlocked" },
      { step: "02", title: "Promote Release", sub: "Rollout to Production" },
      { step: "03", title: "Pause Closed Track", sub: "Or Keep Beta Channel" },
      { step: "04", title: "Public Store Live", sub: "Seamless Upgrade" }
    ]
  },
  {
    num: "42",
    slug: "wear-os-android-tv-tablet-closed-testing-guide",
    cluster: "frameworks",
    badge: "MULTI-FORM-FACTOR QA",
    headline: "Wear OS, Android TV & Tablet Testing",
    subline: "Form-Factor Tracks, Opt-In Rules & Quality Checklists",
    metricA: { label: "Form Factors", value: "Wear / TV / Tablet", tone: "blue" },
    metricB: { label: "Track Binding", value: "Form-Factor Opt-In", tone: "lime" },
    metricC: { label: "UI Audit", value: "DPad / Watch Rotary", tone: "green" },
    stages: [
      { step: "01", title: "Enable Form Factor", sub: "Play Console Advanced" },
      { step: "02", title: "Upload Screenshots", sub: "Device-Specific Assets" },
      { step: "03", title: "Closed Track Test", sub: "14-Day Continuity" },
      { step: "04", title: "Form-Factor Review", sub: "Pass Dedicated Gate" }
    ]
  },

  // Cluster 8: Advanced Builds, Signing & Restricted Categories (#43-#48)
  {
    num: "43",
    slug: "restricted-categories-health-finance-vpn-closed-testing",
    cluster: "policy",
    badge: "RESTRICTED APP CATEGORIES",
    headline: "Health, Finance & VPN Closed Testing",
    subline: "Clearing High-Scrutiny Play Console Declarations Before Day 1",
    metricA: { label: "Health Connect", value: "Granular Scopes Form", tone: "blue" },
    metricB: { label: "Financial Apps", value: "Policy Declaration", tone: "amber" },
    metricC: { label: "VPNService", value: "Encrypted Tunnel Only", tone: "green" },
    stages: [
      { step: "01", title: "App Content Forms", sub: "Health / Finance / VPN" },
      { step: "02", title: "Submit Demo Video", sub: "Permission Walkthrough" },
      { step: "03", title: "Pass Track Review", sub: "3-7d Extended Check" },
      { step: "04", title: "Run 14-Day Cohort", sub: "12-25 Human Testers" }
    ]
  },
  {
    num: "44",
    slug: "kotlin-compose-multiplatform-google-play-closed-testing",
    cluster: "frameworks",
    badge: "KMP & COMPOSE MULTIPLATFORM",
    headline: "Kotlin & Compose Multiplatform Guide",
    subline: "Gradle Conventions, R8 Serialization Rules & Frame Profiling",
    metricA: { label: "Shared Module", value: "commonMain + Android", tone: "blue" },
    metricB: { label: "R8 Keep Rules", value: "kotlinx.serialization", tone: "lime" },
    metricC: { label: "Compose UI Jank", value: "Baseline Profiles", tone: "green" },
    stages: [
      { step: "01", title: "Configure androidApp", sub: "applicationId & Sign" },
      { step: "02", title: "Add Baseline Profile", sub: "Eliminate JIT Jank" },
      { step: "03", title: "Bundle Release AAB", sub: "./gradlew bundleRelease" },
      { step: "04", title: "14-Day Closed Test", sub: "Human + Physical ADB" }
    ]
  },
  {
    num: "45",
    slug: "google-play-developer-api-automated-track-uploads",
    cluster: "frameworks",
    badge: "PLAY DEVELOPER API v3",
    headline: "Automating edits.tracks & Fastlane",
    subline: "Zero-Click Closed Track Uploads + Scoped CI Lineage Sync",
    metricA: { label: "Google API", value: "androidpublisher v3", tone: "blue" },
    metricB: { label: "GOOtester Sync", value: "/api/v1/ci/release", tone: "lime" },
    metricC: { label: "Key Isolation", value: "Developer Owned CI", tone: "green" },
    stages: [
      { step: "01", title: "First Manual AAB", sub: "Initialize Package ID" },
      { step: "02", title: "Fastlane / Edits API", sub: "Upload to Closed Track" },
      { step: "03", title: "Sync CI Bridge", sub: "Record SHA-256 & Code" },
      { step: "04", title: "Collect Feedback", sub: "Version-Bound Triage" }
    ]
  },
  {
    num: "46",
    slug: "fix-google-sign-in-firebase-auth-sha1-mismatch-play-signing",
    cluster: "troubleshooting",
    badge: "OAUTH SHA-1 DIAGNOSTICS",
    headline: "Fixing Google Sign-In Code 10 Error",
    subline: "Why Play App Signing Breaks OAuth Unless Both SHA-1s Are Added",
    metricA: { label: "Failure Symptom", value: "ApiException: 10", tone: "red" },
    metricB: { label: "Missing Cert", value: "App Signing SHA-1", tone: "amber" },
    metricC: { label: "Fix Time", value: "5-Min Console Update", tone: "green" },
    stages: [
      { step: "01", title: "Open Play Signing", sub: "Copy App Signing SHA-1" },
      { step: "02", title: "Add to Firebase/GCP", sub: "Keep Upload SHA-1 Too" },
      { step: "03", title: "Refresh google-services", sub: "Verify OAuth Client" },
      { step: "04", title: "Testers Sign In", sub: "100% Login Success" }
    ]
  },
  {
    num: "47",
    slug: "testing-android-app-links-assetlinks-json-closed-testing",
    cluster: "troubleshooting",
    badge: "DEEP LINKS & APP LINKS",
    headline: "Verifying assetlinks.json on Google Play",
    subline: "Preventing Disambiguation Dialogs Under Play App Signing",
    metricA: { label: "Well-Known Path", value: "/.well-known/assetlinks", tone: "blue" },
    metricB: { label: "Fingerprint Source", value: "Play Signing SHA-256", tone: "lime" },
    metricC: { label: "ADB Verification", value: "pm get-app-links", tone: "green" },
    stages: [
      { step: "01", title: "Set autoVerify=true", sub: "AndroidManifest Intent" },
      { step: "02", title: "Serve assetlinks.json", sub: "HTTPS 200 JSON Array" },
      { step: "03", title: "Verify via ADB", sub: "Domain State: verified" },
      { step: "04", title: "Closed Tester Flows", sub: "Direct Deep-Link Open" }
    ]
  },
  {
    num: "48",
    slug: "android-app-bundle-size-r8-shrinking-play-feature-delivery",
    cluster: "vitals",
    badge: "BUNDLE SIZE OPTIMIZATION",
    headline: "Shrinking .aab Size Below 200 MB",
    subline: "R8 Full Mode, WebP Conversion & Play Feature Delivery",
    metricA: { label: "Base Limit", value: "< 200 MB Download", tone: "blue" },
    metricB: { label: "Code Shrinker", value: "R8 + shrinkResources", tone: "lime" },
    metricC: { label: "Install Conversion", value: "+25% Faster Opt-Ins", tone: "green" },
    stages: [
      { step: "01", title: "Enable R8 Full Mode", sub: "isMinifyEnabled = true" },
      { step: "02", title: "Convert PNG to WebP", sub: "Strip Unused Locales" },
      { step: "03", title: "Split ABI & Density", sub: "Automatic Play Delivery" },
      { step: "04", title: "Upload Mapping.txt", sub: "Readable Crash Traces" }
    ]
  },

  // Cluster 9: Post-Launch Rollouts, Monetization & AI Security (#49-#54)
  {
    num: "49",
    slug: "google-play-staged-rollout-after-closed-testing",
    cluster: "rejection",
    badge: "PRODUCTION ROLLOUT PLAYBOOK",
    headline: "Mastering Production Staged Rollouts",
    subline: "10% → 50% → 100% Ramp-Up & Emergency Halt Protocols",
    metricA: { label: "Day 1 Production", value: "10% Staged Cohort", tone: "blue" },
    metricB: { label: "Vitals Gate", value: "< 1.09% Crash Rate", tone: "green" },
    metricC: { label: "Full Launch", value: "100% Global Markets", tone: "lime" },
    stages: [
      { step: "01", title: "Start 10% Rollout", sub: "Monitor Live Vitals" },
      { step: "02", title: "Expand to 50%", sub: "Check Device Matrix" },
      { step: "03", title: "Halt & Patch Ready", sub: "If Regression Appears" },
      { step: "04", title: "100% Full Release", sub: "Protected Store Rating" }
    ]
  },
  {
    num: "50",
    slug: "fix-google-play-store-listing-metadata-screenshot-rejections",
    cluster: "troubleshooting",
    badge: "STORE LISTING COMPLIANCE",
    headline: "Preventing Store Metadata Rejections",
    subline: "Avoiding Keyword Spam, Superlative Claims & Asset Blocks",
    metricA: { label: "App Title Limit", value: "30 Characters Clean", tone: "blue" },
    metricB: { label: "Feature Graphic", value: "1024 x 500 px Required", tone: "lime" },
    metricC: { label: "Policy Cleanliness", value: "Zero '#1/Best' Claims", tone: "green" },
    stages: [
      { step: "01", title: "Audit Title & Short", sub: "No Competitor Brands" },
      { step: "02", title: "Prepare 4-8 Screens", sub: "16:9 or 9:16 Clean UI" },
      { step: "03", title: "Match App Content", sub: "Consistent Screenshots" },
      { step: "04", title: "Approve Store Listing", sub: "Zero Metadata Delays" }
    ]
  },
  {
    num: "51",
    slug: "advertising-id-admob-families-policy-closed-testing",
    cluster: "policy",
    badge: "ADMOB & AD_ID POLICY",
    headline: "Advertising ID & Target Audience Rules",
    subline: "Preventing Accidental Families Policy Locks & AD_ID Errors",
    metricA: { label: "Safe Age Target", value: "18+ (Unless Kids App)", tone: "green" },
    metricB: { label: "AD_ID Declaration", value: "Match Merged Manifest", tone: "blue" },
    metricC: { label: "AdMob Verification", value: "app-ads.txt Hosted", tone: "lime" },
    stages: [
      { step: "01", title: "Declare AD_ID Usage", sub: "Analytics / Ads SDKs" },
      { step: "02", title: "Set Target Age 18+", sub: "Avoid Kids SDK Bans" },
      { step: "03", title: "Host app-ads.txt", sub: "Root Domain Verified" },
      { step: "04", title: "Test Ads in Closed", sub: "Test Device IDs Active" }
    ]
  },
  {
    num: "52",
    slug: "in-app-updates-api-immediate-vs-flexible-closed-testing",
    cluster: "rejection",
    badge: "IN-APP UPDATES API",
    headline: "Keeping All 12+ Testers on Latest Build",
    subline: "Using Play Core In-App Updates During 14-Day Closed Testing",
    metricA: { label: "Play Library", value: "app-update-ktx v2.1+", tone: "blue" },
    metricB: { label: "Upgrade Speed", value: "24h Cohort Convergence", tone: "lime" },
    metricC: { label: "Telemetry Proof", value: "Active Version Adoption", tone: "green" },
    stages: [
      { step: "01", title: "Integrate AppUpdate", sub: "Flexible / Immediate" },
      { step: "02", title: "Push versionCode + 1", sub: "Closed Testing Track" },
      { step: "03", title: "Prompt Active Testers", sub: "Seamless Upgrade Flow" },
      { step: "04", title: "Verify Version Shift", sub: "Strong Play Telemetry" }
    ]
  },
  {
    num: "53",
    slug: "collecting-high-signal-in-app-feedback-during-closed-testing",
    cluster: "rejection",
    badge: "HIGH-SIGNAL FEEDBACK UX",
    headline: "Capturing Structured Tester Feedback",
    subline: "Turning Tester Notes Into Audit-Ready Production Access Answers",
    metricA: { label: "Feedback Fields", value: "Task + Expected/Actual", tone: "lime" },
    metricB: { label: "Version Binding", value: "Linked to versionCode", tone: "blue" },
    metricC: { label: "Resolution Proof", value: "Verified in Next Build", tone: "green" },
    stages: [
      { step: "01", title: "Define 3 Test Tasks", sub: "Onboarding & Core Flow" },
      { step: "02", title: "Log Severity & Device", sub: "Structured Bug Reports" },
      { step: "03", title: "Ship Targeted Fixes", sub: "Bind Fix Release ID" },
      { step: "04", title: "Export Evidence Kit", sub: "Answer Prompt #2 Fast" }
    ]
  },
  {
    num: "54",
    slug: "securing-ai-api-keys-play-integrity-firebase-app-check",
    cluster: "strategy",
    badge: "AI APP SECURITY",
    headline: "Securing AI Keys With Play Integrity",
    subline: "Protecting Gemini & OpenAI Endpoints in Vibe-Coded Android Apps",
    metricA: { label: "APK Secret Rule", value: "Zero Embedded Keys", tone: "red" },
    metricB: { label: "Edge Proxy", value: "Cloudflare Worker Gate", tone: "blue" },
    metricC: { label: "Device Proof", value: "Play Integrity Token", tone: "green" },
    stages: [
      { step: "01", title: "Remove Client Keys", sub: "Never Ship in .aab" },
      { step: "02", title: "Enable Play Integrity", sub: "Link GCP Project" },
      { step: "03", title: "Verify at Edge Proxy", sub: "Attest Real App + User" },
      { step: "04", title: "Safe 14-Day Testing", sub: "Zero Quota Abuse" }
    ]
  }
];

const CATEGORY_TO_CLUSTER = {
  "policy-compliance": "policy",
  "play-console-troubleshooting": "troubleshooting",
  "rejection-recovery": "rejection",
  "frameworks-vibe-coding": "frameworks",
  "android-vitals-qa": "vitals",
  "strategy-comparisons": "strategy"
};

const existingSlugs = new Set(ARTICLE_VISUAL_SPECS.map((s) => s.slug));
for (const art of BLOG_ARTICLES) {
  if (existingSlugs.has(art.slug)) continue;
  const cluster = CATEGORY_TO_CLUSTER[art.category] || "policy";
  const shortHeadline = String(art.title).split(":")[0].slice(0, 44);
  const stepSource =
    art.sections?.find((sec) => Array.isArray(sec.numberedSteps) && sec.numberedSteps.length >= 4)
      ?.numberedSteps || [];
  const stages = [0, 1, 2, 3].map((idx) => {
    const st = stepSource[idx];
    const cleanSub = st
      ? String(st.detail)
          .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+/g, "testers group")
          .slice(0, 24)
      : "Verified Play Rule";
    return {
      step: String(idx + 1).padStart(2, "0"),
      title: st ? String(st.title).slice(0, 22) : `Checkpoint ${idx + 1}`,
      sub: cleanSub
    };
  });
  ARTICLE_VISUAL_SPECS.push({
    num: String(art.guideNumber).padStart(2, "0"),
    slug: art.slug,
    cluster,
    badge: `GUIDE #${String(art.guideNumber).padStart(2, "0")} · 2026 PLAYBOOK`,
    headline: shortHeadline,
    subline: String(art.categoryLabel || "Google Play Closed Testing").slice(0, 52),
    metricA: { label: "Minimum Opt-Ins", value: "12+ Humans", tone: "lime" },
    metricB: { label: "Continuity Window", value: "14-24 Days", tone: "green" },
    metricC: { label: "Play Credentials", value: "Zero Shared", tone: "blue" },
    stages
  });
}

const TONE_PALETTE = {
  lime: { bg: "#C1FA45", border: "#151A16", text: "#151A16", dot: "#151A16" },
  green: { bg: "#E9F5E4", border: "#237A2A", text: "#151A16", dot: "#237A2A" },
  blue: { bg: "#E9F0FF", border: "#2456B5", text: "#151A16", dot: "#2456B5" },
  amber: { bg: "#FFF1CF", border: "#8A5700", text: "#151A16", dot: "#8A5700" },
  red: { bg: "#FEECE8", border: "#B42318", text: "#151A16", dot: "#B42318" }
};

const CLUSTER_ACCENTS = {
  policy: { primary: "#C1FA45", secondary: "#237A2A", tint: "#EBF9CC", label: "PLAY CONSOLE POLICY" },
  troubleshooting: { primary: "#2456B5", secondary: "#C1FA45", tint: "#E9F0FF", label: "DIAGNOSTICS & SETUP" },
  rejection: { primary: "#8A5700", secondary: "#237A2A", tint: "#FFF1CF", label: "REJECTION RECOVERY" },
  frameworks: { primary: "#237A2A", secondary: "#C1FA45", tint: "#E9F5E4", label: "FRAMEWORKS & CI/CD" },
  vitals: { primary: "#2456B5", secondary: "#237A2A", tint: "#E9F0FF", label: "ANDROID VITALS & ADB QA" },
  strategy: { primary: "#151A16", secondary: "#C1FA45", tint: "#EBF9CC", label: "STRATEGY & SECURITY" }
};

function renderRightVisualPanel(spec) {
  const idx = Number(spec.num);
  const variant = idx % 4;

  if (variant === 1) {
    // 14-Day Calendar Continuity Grid + Live Quorum Counter
    const tiles = [];
    for (let d = 1; d <= 14; d++) {
      const col = (d - 1) % 7;
      const row = Math.floor((d - 1) / 7);
      const tx = 458 + col * 42;
      const ty = 132 + row * 52;
      tiles.push(
        `<rect x="${tx}" y="${ty}" width="36" height="42" rx="8" fill="#E9F5E4" stroke="#237A2A" stroke-width="1.5"/>`,
        `<text x="${tx + 18}" y="${ty + 16}" text-anchor="middle" fill="#151A16" font-family="Inter, system-ui, sans-serif" font-size="10" font-weight="700">D${d}</text>`,
        `<circle cx="${tx + 18}" cy="${ty + 29}" r="6" fill="#237A2A"/>`,
        `<path d="M${tx + 15} ${ty + 29}L${tx + 17.2} ${ty + 31.2}L${tx + 21.5} ${ty + 26.8}" stroke="#FFFFFF" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`
      );
    }
    return [
      `<rect x="440" y="70" width="324" height="258" rx="20" fill="#FFFFFF" stroke="#151A16" stroke-width="2"/>`,
      `<rect x="458" y="88" width="168" height="26" rx="13" fill="#EBF9CC" stroke="#151A16" stroke-width="1"/>`,
      `<circle cx="473" cy="101" r="4.5" fill="#237A2A"/>`,
      `<text x="485" y="105" fill="#151A16" font-family="Inter, system-ui, sans-serif" font-size="11" font-weight="700">14-DAY CONTINUITY MATRIX</text>`,
      `<text x="744" y="105" text-anchor="end" fill="#237A2A" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700">15/12 OPT-INS</text>`,
      ...tiles,
      `<rect x="458" y="246" width="288" height="62" rx="12" fill="#161E19"/>`,
      `<text x="474" y="268" fill="#C1FA45" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700">STATUS: QUORUM VERIFIED (+2 BUFFER DAYS)</text>`,
      `<rect x="474" y="280" width="256" height="10" rx="5" fill="#212D25"/>`,
      `<rect x="474" y="280" width="256" height="10" rx="5" fill="#C1FA45"/>`
    ].join("\n  ");
  }

  if (variant === 2) {
    // Play Console Diagnostic & Google Group Routing Card
    return [
      `<rect x="440" y="70" width="324" height="258" rx="20" fill="#FFFFFF" stroke="#151A16" stroke-width="2"/>`,
      `<rect x="458" y="88" width="288" height="32" rx="8" fill="#F0F1E8" stroke="#D5D9CE" stroke-width="1.5"/>`,
      `<circle cx="474" cy="104" r="5" fill="#237A2A"/>`,
      `<text x="488" y="108" fill="#151A16" font-family="JetBrains Mono, monospace" font-size="11" font-weight="600">play.google.com/apps/testing/...</text>`,
      `<rect x="458" y="132" width="288" height="54" rx="12" fill="#E9F5E4" stroke="#237A2A" stroke-width="1.5"/>`,
      `<circle cx="482" cy="159" r="13" fill="#237A2A"/>`,
      `<path d="M477 159L480.5 162.5L487.5 155.5" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
      `<text x="504" y="154" fill="#151A16" font-family="Inter, system-ui, sans-serif" font-size="12" font-weight="700">Google Group Authorized</text>`,
      `<text x="504" y="172" fill="#525D54" font-family="JetBrains Mono, monospace" font-size="11">gootester-community@googlegroups.com · 170+ Regions</text>`,
      `<rect x="458" y="196" width="138" height="54" rx="12" fill="#EBF9CC" stroke="#151A16" stroke-width="1.5"/>`,
      `<text x="472" y="218" fill="#525D54" font-family="Inter, system-ui, sans-serif" font-size="10" font-weight="600">PUBLISHING OVERVIEW</text>`,
      `<text x="472" y="236" fill="#151A16" font-family="Inter, system-ui, sans-serif" font-size="13" font-weight="800">Changes Live</text>`,
      `<rect x="608" y="196" width="138" height="54" rx="12" fill="#E9F0FF" stroke="#2456B5" stroke-width="1.5"/>`,
      `<text x="622" y="218" fill="#2456B5" font-family="Inter, system-ui, sans-serif" font-size="10" font-weight="700">RELEASE LINEAGE</text>`,
      `<text x="622" y="236" fill="#151A16" font-family="JetBrains Mono, monospace" font-size="13" font-weight="800">v1.0.3 (Code 4)</text>`,
      `<rect x="458" y="260" width="288" height="50" rx="12" fill="#161E19"/>`,
      `<text x="474" y="282" fill="#F5F7F1" font-family="Inter, system-ui, sans-serif" font-size="12" font-weight="700">Zero Play Console Credentials Shared</text>`,
      `<text x="474" y="298" fill="#C1FA45" font-family="JetBrains Mono, monospace" font-size="10">HTTP 200 · Opt-In Active · Preflight Passed</text>`
    ].join("\n  ");
  }

  if (variant === 3) {
    // Physical-Device ADB Telemetry + Human Cohort Split Panel
    return [
      `<rect x="440" y="70" width="324" height="258" rx="20" fill="#161E19" stroke="#151A16" stroke-width="2"/>`,
      `<text x="462" y="98" fill="#C1FA45" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700">SEPARATE TELEMETRY PANELS (INV-04)</text>`,
      `<rect x="458" y="110" width="288" height="66" rx="12" fill="#212D25" stroke="#237A2A" stroke-width="1.5"/>`,
      `<text x="474" y="132" fill="#F5F7F1" font-family="Inter, system-ui, sans-serif" font-size="12" font-weight="700">Panel A: Consented Human Testers</text>`,
      `<text x="474" y="152" fill="#C1FA45" font-family="JetBrains Mono, monospace" font-size="13" font-weight="800">15 / 12 Opted-In · 16 Days Coverage</text>`,
      `<text x="474" y="167" fill="#B8C4B9" font-family="Inter, system-ui, sans-serif" font-size="10">Counts toward Google Play Production Access requirement</text>`,
      `<rect x="458" y="186" width="288" height="82" rx="12" fill="#212D25" stroke="#2456B5" stroke-width="1.5"/>`,
      `<text x="474" y="206" fill="#F5F7F1" font-family="Inter, system-ui, sans-serif" font-size="12" font-weight="700">Panel B: Physical-Device ADB Hardware QA</text>`,
      `<path d="M474 244 L504 236 L534 241 L564 226 L594 232 L624 222 L654 228 L684 218 L724 224" stroke="#C1FA45" stroke-width="2.5" fill="none" stroke-linecap="round"/>`,
      `<text x="474" y="259" fill="#B8C4B9" font-family="JetBrains Mono, monospace" font-size="10">RAM PSS: 138 MB · Jank: 0.6% · Crashes: 0 · ANR: 0</text>`,
      `<rect x="458" y="278" width="288" height="34" rx="8" fill="#C1FA45"/>`,
      `<text x="602" y="299" text-anchor="middle" fill="#151A16" font-family="Inter, system-ui, sans-serif" font-size="12" font-weight="800">EVIDENCE KIT READY FOR PLAY CONSOLE</text>`
    ].join("\n  ");
  }

  // Variant 0: Release Lineage & CI/CD / Strategy Retention Chart
  return [
    `<rect x="440" y="70" width="324" height="258" rx="20" fill="#FFFFFF" stroke="#151A16" stroke-width="2"/>`,
    `<text x="462" y="98" fill="#151A16" font-family="Inter, system-ui, sans-serif" font-size="12" font-weight="800">MULTI-RELEASE &amp; RETENTION LINEAGE</text>`,
    `<rect x="462" y="112" width="280" height="44" rx="10" fill="#F7F6EF" stroke="#D5D9CE" stroke-width="1.5"/>`,
    `<circle cx="484" cy="134" r="10" fill="#C1FA45" stroke="#151A16" stroke-width="1.5"/>`,
    `<text x="484" y="138" text-anchor="middle" fill="#151A16" font-family="JetBrains Mono, monospace" font-size="10" font-weight="800">v1</text>`,
    `<text x="504" y="130" fill="#151A16" font-family="Inter, system-ui, sans-serif" font-size="12" font-weight="700">Day 01 · Baseline Release (.aab)</text>`,
    `<text x="504" y="146" fill="#525D54" font-family="JetBrains Mono, monospace" font-size="10">15 Human Opt-Ins Confirmed · Clock Started</text>`,
    `<rect x="462" y="166" width="280" height="44" rx="10" fill="#F7F6EF" stroke="#D5D9CE" stroke-width="1.5"/>`,
    `<circle cx="484" cy="188" r="10" fill="#E9F0FF" stroke="#2456B5" stroke-width="1.5"/>`,
    `<text x="484" y="192" text-anchor="middle" fill="#2456B5" font-family="JetBrains Mono, monospace" font-size="10" font-weight="800">v2</text>`,
    `<text x="504" y="184" fill="#151A16" font-family="Inter, system-ui, sans-serif" font-size="12" font-weight="700">Day 06 · UX &amp; Edge-to-Edge Fix</text>`,
    `<text x="504" y="200" fill="#525D54" font-family="JetBrains Mono, monospace" font-size="10">6 Feedback Items Resolved · ADB Verified</text>`,
    `<rect x="462" y="220" width="280" height="44" rx="10" fill="#E9F5E4" stroke="#237A2A" stroke-width="1.5"/>`,
    `<circle cx="484" cy="242" r="10" fill="#237A2A"/>`,
    `<text x="484" y="246" text-anchor="middle" fill="#FFFFFF" font-family="JetBrains Mono, monospace" font-size="10" font-weight="800">v3</text>`,
    `<text x="504" y="238" fill="#151A16" font-family="Inter, system-ui, sans-serif" font-size="12" font-weight="700">Day 12 · Release Candidate AAB</text>`,
    `<text x="504" y="254" fill="#237A2A" font-family="JetBrains Mono, monospace" font-size="10" font-weight="700">0 Crashes · 0 ANRs · Day 14 Complete</text>`,
    `<rect x="462" y="276" width="280" height="36" rx="10" fill="#161E19"/>`,
    `<text x="602" y="298" text-anchor="middle" fill="#C1FA45" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700">PRODUCTION ACCESS REPORT EXPORTED</text>`
  ].join("\n  ");
}

function buildHeroSvg(spec) {
  const accent = CLUSTER_ACCENTS[spec.cluster] || CLUSTER_ACCENTS.policy;
  const mA = TONE_PALETTE[spec.metricA.tone] || TONE_PALETTE.lime;
  const mB = TONE_PALETTE[spec.metricB.tone] || TONE_PALETTE.green;
  const mC = TONE_PALETTE[spec.metricC.tone] || TONE_PALETTE.blue;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450" width="800" height="450" fill="none" role="img" aria-label="${esc(spec.headline)} — ${esc(spec.subline)}">
  <!-- Background Canvas -->
  <rect width="800" height="450" rx="24" fill="#F7F6EF"/>
  <rect x="12" y="12" width="776" height="426" rx="20" fill="#F0F1E8" stroke="#D5D9CE" stroke-width="2"/>

  <!-- Ambient Decorative Accent Shapes -->
  <circle cx="710" cy="84" r="110" fill="${accent.tint}" opacity="0.75"/>
  <circle cx="430" cy="370" r="95" fill="#EBF9CC" opacity="0.6"/>

  <!-- Top Brand & Guide Badge Bar -->
  <rect x="36" y="34" width="136" height="30" rx="15" fill="#161E19"/>
  <circle cx="54" cy="49" r="5" fill="#C1FA45"/>
  <text x="67" y="53" fill="#F5F7F1" font-family="JetBrains Mono, monospace" font-size="11" font-weight="700">GUIDE #${esc(spec.num)} · GEO</text>

  <rect x="182" y="34" width="234" height="30" rx="15" fill="${accent.tint}" stroke="#151A16" stroke-width="1.5"/>
  <text x="299" y="53" text-anchor="middle" fill="#151A16" font-family="Inter, system-ui, sans-serif" font-size="11" font-weight="800">${esc(spec.badge)}</text>

  <!-- Left Editorial Headline & Architecture Summary -->
  <rect x="36" y="82" width="384" height="246" rx="20" fill="#FFFFFF" stroke="#151A16" stroke-width="2"/>
  <rect x="56" y="102" width="88" height="8" rx="4" fill="#C1FA45"/>
  <text x="56" y="138" fill="#151A16" font-family="Inter, system-ui, sans-serif" font-size="22" font-weight="800">${esc(spec.headline)}</text>
  <text x="56" y="164" fill="#525D54" font-family="Inter, system-ui, sans-serif" font-size="13" font-weight="600">${esc(spec.subline)}</text>

  <!-- Mini Step Checklist inside Left Card -->
  <rect x="56" y="182" width="344" height="36" rx="10" fill="#F7F6EF" stroke="#D5D9CE" stroke-width="1"/>
  <circle cx="76" cy="200" r="8" fill="#C1FA45" stroke="#151A16" stroke-width="1.2"/>
  <text x="76" y="203" text-anchor="middle" fill="#151A16" font-family="JetBrains Mono, monospace" font-size="9" font-weight="800">1</text>
  <text x="94" y="198" fill="#151A16" font-family="Inter, system-ui, sans-serif" font-size="12" font-weight="700">${esc(spec.stages[0].title)}</text>
  <text x="94" y="211" fill="#525D54" font-family="JetBrains Mono, monospace" font-size="10">${esc(spec.stages[0].sub)}</text>

  <rect x="56" y="226" width="344" height="36" rx="10" fill="#F7F6EF" stroke="#D5D9CE" stroke-width="1"/>
  <circle cx="76" cy="244" r="8" fill="#E9F5E4" stroke="#237A2A" stroke-width="1.2"/>
  <text x="76" y="247" text-anchor="middle" fill="#237A2A" font-family="JetBrains Mono, monospace" font-size="9" font-weight="800">2</text>
  <text x="94" y="242" fill="#151A16" font-family="Inter, system-ui, sans-serif" font-size="12" font-weight="700">${esc(spec.stages[1].title)}</text>
  <text x="94" y="255" fill="#525D54" font-family="JetBrains Mono, monospace" font-size="10">${esc(spec.stages[1].sub)}</text>

  <rect x="56" y="270" width="344" height="38" rx="10" fill="#EBF9CC" stroke="#151A16" stroke-width="1.2"/>
  <circle cx="76" cy="289" r="8" fill="#237A2A"/>
  <path d="M72.5 289L75 291.5L79.5 286.5" stroke="#FFFFFF" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
  <text x="94" y="286" fill="#151A16" font-family="Inter, system-ui, sans-serif" font-size="12" font-weight="800">${esc(spec.stages[2].title)} → ${esc(spec.stages[3].title)}</text>
  <text x="94" y="300" fill="#237A2A" font-family="JetBrains Mono, monospace" font-size="10" font-weight="700">${esc(spec.stages[2].sub)} · ${esc(spec.stages[3].sub)}</text>

  <!-- Right Dynamic Technical Visual Panel -->
  ${renderRightVisualPanel(spec)}

  <!-- Bottom 3 KPI Metric Cards -->
  <rect x="36" y="346" width="232" height="68" rx="16" fill="${mA.bg}" stroke="${mA.border}" stroke-width="2"/>
  <circle cx="56" cy="368" r="5" fill="${mA.dot}"/>
  <text x="68" y="372" fill="#525D54" font-family="Inter, system-ui, sans-serif" font-size="11" font-weight="700">${esc(spec.metricA.label.toUpperCase())}</text>
  <text x="56" y="396" fill="${mA.text}" font-family="Inter, system-ui, sans-serif" font-size="17" font-weight="800">${esc(spec.metricA.value)}</text>

  <rect x="284" y="346" width="232" height="68" rx="16" fill="${mB.bg}" stroke="${mB.border}" stroke-width="2"/>
  <circle cx="304" cy="368" r="5" fill="${mB.dot}"/>
  <text x="316" y="372" fill="#525D54" font-family="Inter, system-ui, sans-serif" font-size="11" font-weight="700">${esc(spec.metricB.label.toUpperCase())}</text>
  <text x="304" y="396" fill="${mB.text}" font-family="Inter, system-ui, sans-serif" font-size="17" font-weight="800">${esc(spec.metricB.value)}</text>

  <rect x="532" y="346" width="232" height="68" rx="16" fill="${mC.bg}" stroke="${mC.border}" stroke-width="2"/>
  <circle cx="552" cy="368" r="5" fill="${mC.dot}"/>
  <text x="564" y="372" fill="#525D54" font-family="Inter, system-ui, sans-serif" font-size="11" font-weight="700">${esc(spec.metricC.label.toUpperCase())}</text>
  <text x="552" y="396" fill="${mC.text}" font-family="Inter, system-ui, sans-serif" font-size="17" font-weight="800">${esc(spec.metricC.value)}</text>
</svg>
`;
}

function buildDiagramSvg(spec) {
  const accent = CLUSTER_ACCENTS[spec.cluster] || CLUSTER_ACCENTS.policy;
  const stageCards = spec.stages.map((st, i) => {
    const x = 32 + i * 188;
    const isLast = i === 3;
    const cardBg = isLast ? "#EBF9CC" : "#FFFFFF";
    const strokeColor = isLast ? "#237A2A" : "#151A16";
    const badgeBg = isLast ? "#237A2A" : i === 0 ? "#C1FA45" : "#161E19";
    const badgeFg = isLast ? "#FFFFFF" : i === 0 ? "#151A16" : "#C1FA45";

    const arrow =
      i < 3
        ? [
            `<line x1="${x + 170}" y1="172" x2="${x + 186}" y2="172" stroke="#151A16" stroke-width="2.5" stroke-linecap="round"/>`,
            `<polygon points="${x + 188},172 ${x + 181},167 ${x + 181},177" fill="#151A16"/>`
          ].join("\n  ")
        : "";

    return [
      `<rect x="${x}" y="96" width="170" height="152" rx="16" fill="${cardBg}" stroke="${strokeColor}" stroke-width="2"/>`,
      `<rect x="${x + 16}" y="114" width="66" height="24" rx="12" fill="${badgeBg}"/>`,
      `<text x="${x + 49}" y="130" text-anchor="middle" fill="${badgeFg}" font-family="JetBrains Mono, monospace" font-size="11" font-weight="800">STEP ${esc(st.step)}</text>`,
      `<text x="${x + 16}" y="166" fill="#151A16" font-family="Inter, system-ui, sans-serif" font-size="14" font-weight="800">${esc(st.title)}</text>`,
      `<text x="${x + 16}" y="188" fill="#525D54" font-family="Inter, system-ui, sans-serif" font-size="11" font-weight="600">${esc(st.sub)}</text>`,
      `<rect x="${x + 16}" y="214" width="138" height="18" rx="9" fill="#F0F1E8"/>`,
      `<circle cx="${x + 27}" cy="223" r="4" fill="${isLast ? "#237A2A" : "#151A16"}"/>`,
      `<text x="${x + 37}" y="227" fill="#151A16" font-family="JetBrains Mono, monospace" font-size="9" font-weight="700">${isLast ? "VERIFIED OUTPUT" : "CHECKPOINT PASS"}</text>`,
      arrow
    ].join("\n  ");
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 300" width="800" height="300" fill="none" role="img" aria-label="Technical workflow diagram for ${esc(spec.headline)}">
  <rect width="800" height="300" rx="20" fill="#F7F6EF" stroke="#D5D9CE" stroke-width="2"/>

  <!-- Header Bar -->
  <rect x="32" y="24" width="736" height="50" rx="14" fill="#161E19"/>
  <circle cx="56" cy="49" r="6" fill="${accent.primary === "#151A16" ? "#C1FA45" : accent.primary}"/>
  <text x="74" y="46" fill="#F5F7F1" font-family="Inter, system-ui, sans-serif" font-size="13" font-weight="800">ENGINEERING WORKFLOW DIAGRAM — ${esc(spec.headline.toUpperCase())}</text>
  <text x="74" y="63" fill="#B8C4B9" font-family="JetBrains Mono, monospace" font-size="10">GOOtester V12 Architecture · ${esc(spec.metricA.value)} · ${esc(spec.metricB.value)} · ${esc(spec.metricC.value)}</text>

  <!-- 4 Workflow Stages -->
  ${stageCards.join("\n  ")}

  <!-- Footer Verification Note -->
  <text x="400" y="276" text-anchor="middle" fill="#525D54" font-family="JetBrains Mono, monospace" font-size="11" font-weight="600">gootester.com/blog/${esc(spec.slug)} · Truthful Evidence Lineage &amp; Zero Play Console Credential Sharing</text>
</svg>
`;
}

let generatedCount = 0;
for (const spec of ARTICLE_VISUAL_SPECS) {
  const heroPath = path.join(OUT_DIR, `${spec.slug}.svg`);
  const diagPath = path.join(OUT_DIR, `${spec.slug}-diagram.svg`);
  fs.writeFileSync(heroPath, buildHeroSvg(spec), "utf8");
  fs.writeFileSync(diagPath, buildDiagramSvg(spec), "utf8");
  generatedCount += 2;
}

// Generate 1200x630 OpenGraph SVG templates & rasterize to 1200x630 PNGs for social/Discover compatibility
const OG_CARDS = [
  {
    id: "og-blog-policy",
    eyebrow: "GOOTESTER ENGINEERING BLOG · POLICY & COMPLIANCE",
    title: "Google Play 12 Testers for 14 Days",
    subtitle: "2026 Personal Account Compliance, Track Rules & 14-Day Continuity Guides",
    pills: ["12-25 Consented Humans", "14+ Consecutive Days", "$6-$20 One-Time / App"]
  },
  {
    id: "og-blog-troubleshooting",
    eyebrow: "GOOTESTER DIAGNOSTICS · PLAY CONSOLE SETUP",
    title: "Fix Opt-In HTTP 404 & Play Signing Errors",
    subtitle: "Step-by-Step Playbooks for Google Groups, Publishing Overview & SHA-1 Certs",
    pills: ["gootester-community@googlegroups.com", "170+ Global Regions", "Zero Credentials Shared"]
  },
  {
    id: "og-blog-rejection",
    eyebrow: "GOOTESTER RECOVERY · PRODUCTION ACCESS",
    title: "Fix 'More Testing Required' Rejections",
    subtitle: "3-Question Evidence Templates, Multi-Release Lineage & Second-Attempt Audits",
    pills: ["15-25 Tester Buffer", "2-3 Iterative AABs", "Audit-Ready Report Kit"]
  },
  {
    id: "og-blog-frameworks",
    eyebrow: "GOOTESTER BUILD LAB · VIBE CODING & CI/CD",
    title: "AI Studio, Expo, Flutter, Capacitor & KMP",
    subtitle: "Packaging Modern Cross-Platform & AI-Built Apps Into Compliant Signed AABs",
    pills: ["Smart Config Importer", "Scoped CI Release API", "Target API 35 & 36"]
  },
  {
    id: "og-blog-vitals",
    eyebrow: "GOOTESTER HARDWARE LAB · ANDROID VITALS",
    title: "Physical-Device ADB QA & Android Vitals",
    subtitle: "RAM PSS Memory Profiling, UI Frame Jank, 16 KB Page Alignment & Crash Gates",
    pills: ["Real Android Hardware", "Separate From Human Count", "SHA-256 QA Manifests"]
  },
  {
    id: "og-blog-strategy",
    eyebrow: "GOOTESTER STRATEGY · SECURITY & ECONOMICS",
    title: "Indie Android Testing Strategy & Security",
    subtitle: "Comparing Free P2P Pools vs. Managed Cohorts & Zero-Credential Account Safety",
    pills: ["Zero Subscriptions", "No P2P Day-9 Churn", "100% Account Isolation"]
  },
  {
    id: "og-tools",
    eyebrow: "GOOTESTER FREE DEVELOPER TOOLS",
    title: "16 Free Google Play Closed Testing Tools",
    subtitle: "14-Day Calculator · Eligibility Checker · Opt-In Validator · 3-Question Builder · API 35/16KB Auditor",
    pills: ["100% Free · Zero Login", "Instant Browser Audit", "gootester.com/tools"]
  },
  {
    id: "og-compare",
    eyebrow: "GOOTESTER TRANSPARENT COMPARISONS",
    title: "Google Play Closed Testing Models Compared",
    subtitle: "Managed Per-App ($6-$20) vs. P2P Exchange Apps, Freelance Farms, Reddit DIY & D-U-N-S",
    pills: ["$6 Basic · $12 Standard", "Truthful Evidence Tracking", "gootester.com/compare"]
  },
  {
    id: "og-sample-reports",
    eyebrow: "GOOTESTER DELIVERABLE BLUEPRINTS",
    title: "Sample Closed Testing & ADB QA Reports",
    subtitle: "Inspect Reference 14-Day Human Continuity, Physical ADB QA & Production Access Kits",
    pills: ["Human vs Hardware Split", "Release Feedback Lineage", "gootester.com/sample-reports"]
  },
  {
    id: "og-glossary",
    eyebrow: "GOOTESTER TECHNICAL REFERENCE",
    title: "Google Play Closed Testing & QA Glossary",
    subtitle: "45 Authoritative Play Console Policy, App Signing, Android Vitals & AAB Definitions",
    pills: ["45+ Technical Terms", "Citation-Ready Reference", "gootester.com/glossary"]
  },
  {
    id: "og-i18n",
    eyebrow: "GOOTESTER GLOBAL DEVELOPER HUB",
    title: "12 Testers · 14 Days — Worldwide Support",
    subtitle: "English · Tiếng Việt · Português · Español · Bahasa Indonesia · Türkçe",
    pills: ["$6 Basic · $12 Standard · $20 Premium", "170+ Play Store Regions", "Zero Credentials Shared"]
  }
];

function buildOgSvg1200x630(card) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630" width="1200" height="630" fill="none">
  <rect width="1200" height="630" fill="#F7F6EF"/>
  <rect x="28" y="28" width="1144" height="574" rx="32" fill="#161E19" stroke="#151A16" stroke-width="4"/>
  <circle cx="1040" cy="130" r="180" fill="#C1FA45" opacity="0.14"/>
  <circle cx="980" cy="500" r="150" fill="#237A2A" opacity="0.22"/>

  <rect x="76" y="76" width="520" height="42" rx="21" fill="#212D25" stroke="#C1FA45" stroke-width="1.5"/>
  <circle cx="102" cy="97" r="7" fill="#C1FA45"/>
  <text x="122" y="103" fill="#C1FA45" font-family="JetBrains Mono, monospace" font-size="15" font-weight="700">${esc(card.eyebrow)}</text>

  <text x="76" y="215" fill="#F5F7F1" font-family="Inter, system-ui, sans-serif" font-size="52" font-weight="800">${esc(card.title)}</text>
  <text x="76" y="278" fill="#B8C4B9" font-family="Inter, system-ui, sans-serif" font-size="24" font-weight="500">${esc(card.subtitle)}</text>

  <rect x="76" y="340" width="320" height="64" rx="16" fill="#C1FA45"/>
  <text x="236" y="380" text-anchor="middle" fill="#151A16" font-family="Inter, system-ui, sans-serif" font-size="20" font-weight="800">${esc(card.pills[0])}</text>

  <rect x="416" y="340" width="330" height="64" rx="16" fill="#212D25" stroke="#B8C4B9" stroke-width="1.5"/>
  <text x="581" y="380" text-anchor="middle" fill="#F5F7F1" font-family="Inter, system-ui, sans-serif" font-size="20" font-weight="700">${esc(card.pills[1])}</text>

  <rect x="766" y="340" width="358" height="64" rx="16" fill="#212D25" stroke="#C1FA45" stroke-width="1.5"/>
  <text x="945" y="380" text-anchor="middle" fill="#C1FA45" font-family="JetBrains Mono, monospace" font-size="19" font-weight="700">${esc(card.pills[2])}</text>

  <line x1="76" y1="472" x2="1124" y2="472" stroke="#212D25" stroke-width="2"/>
  <rect x="76" y="502" width="44" height="44" rx="12" fill="#C1FA45"/>
  <text x="98" y="531" text-anchor="middle" fill="#151A16" font-family="Inter, system-ui, sans-serif" font-size="20" font-weight="900">G</text>
  <text x="136" y="523" fill="#F5F7F1" font-family="Inter, system-ui, sans-serif" font-size="22" font-weight="800">GOOtester</text>
  <text x="136" y="546" fill="#B8C4B9" font-family="JetBrains Mono, monospace" font-size="15">https://gootester.com · Independent Google Play Closed Testing Coordination</text>
</svg>`;
}

let ogPngCount = 0;
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "gt-og-"));
const fallbackBrandPng = path.resolve(process.cwd(), "frontend/public/assets/brand/og-card.png");

for (const card of OG_CARDS) {
  const svgTmp = path.join(tmpDir, `${card.id}.svg`);
  const pngOut = path.join(OG_OUT_DIR, `${card.id}.png`);
  fs.writeFileSync(svgTmp, buildOgSvg1200x630(card), "utf8");
  try {
    execFileSync("qlmanage", ["-t", "-s", "1200", "-o", tmpDir, svgTmp], { stdio: "ignore" });
    const rendered = path.join(tmpDir, `${card.id}.svg.png`);
    if (fs.existsSync(rendered)) {
      execFileSync("sips", ["-z", "630", "1200", rendered, "--out", pngOut], { stdio: "ignore" });
      ogPngCount++;
    } else if (fs.existsSync(fallbackBrandPng)) {
      fs.copyFileSync(fallbackBrandPng, pngOut);
      ogPngCount++;
    }
  } catch {
    if (fs.existsSync(fallbackBrandPng)) {
      fs.copyFileSync(fallbackBrandPng, pngOut);
      ogPngCount++;
    }
  }
}

const ogDefaultDest = path.join(OG_OUT_DIR, "og-default.png");
if (!fs.existsSync(ogDefaultDest) && fs.existsSync(fallbackBrandPng)) {
  fs.copyFileSync(fallbackBrandPng, ogDefaultDest);
  ogPngCount++;
}

fs.rmSync(tmpDir, { recursive: true, force: true });

console.log(
  JSON.stringify({
    ok: true,
    articles: ARTICLE_VISUAL_SPECS.length,
    svg_files_generated: generatedCount,
    og_png_files_generated: ogPngCount
  })
);
