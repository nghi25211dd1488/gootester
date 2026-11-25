---
title: "Shipping Google AI Studio, Cursor, Lovable & Bolt Web Apps to Google Play Store (2026 Guide)"
published: true
description: "How vibe coders package AI-built React/Vite apps into compliant Android App Bundles (.aab), isolate API keys, and pass Google Play's 12-tester closed test."
tags: ai, webdev, android, javascript
canonical_url: https://gootester.com/frameworks/google-ai-studio
cover_image: https://gootester.com/assets/landing/workflow-vibe-coding-aab.png
---

Tools like **Google AI Studio**, **Cursor**, **Claude Code**, **Lovable**, and **Bolt** make it possible to build a working React/TypeScript app in an afternoon. Turning that prototype into a public **Google Play Store** listing, however, trips up thousands of builders on four specific Play Console gates:

1. **Leaked Client-Side AI Keys (`GEMINI_API_KEY` / `OPENAI_API_KEY`)**
2. **Google Play "Minimum Functionality / WebView Spam" Rejections**
3. **Reserved `com.example.*` Package Names & Missing Edge-to-Edge Safe Areas**
4. **The Mandatory 12-Tester / 14-Day Closed Testing Gate for Personal Accounts**

---

## 1. Never Ship `GEMINI_API_KEY` Inside Vite `define` or `VITE_*` Variables

Anyone can unzip an `.aab` / `.apk` and run `strings` on `assets/public/index-*.js` in 10 seconds. Move all LLM API calls behind an authenticated Cloudflare Worker or backend proxy, and verify client authenticity with Play Integrity or App Check.

## 2. Bundle Static Assets Locally with Capacitor 6/7 (Never Use Remote `server.url`)

Pointing Capacitor's `server.url` at a hosted Vercel/Netlify website turns your `.aab` into a thin remote bookmark — violating Google Play's **Spam and Minimum Functionality** policy and crashing offline. Instead:

```bash
npm run build
npx cap sync android
cd android && ./gradlew bundleRelease --no-daemon
```

Set a permanent reverse-domain `appId` (e.g., `com.yourstudio.appname` — never `com.example.app`), configure `SystemBars` safe-area insets for Android 15/16 edge-to-edge screens, and wire hardware back-button routing via `@capacitor/app`.

## 3. Completing the 12-Tester / 14-Day Closed Testing Requirement Cleanly

Personal Google Play accounts created after November 13, 2023 must keep **12+ real testers continuously opted in for 14 consecutive days** on a Closed Testing track before applying for Production Access:

- Paste your `capacitor.config.ts`, `app.json`, or `build.gradle` into **[GOOtester](https://gootester.com)** to auto-extract your package ID (zero secrets or Play Console credentials ever requested).
- Recruit **12 to 25 consented human testers** ($6 Basic · $12 Standard · $20 Premium one-time per app) via Google Groups (`testers@gootester.com`), ship 2–3 iterative `.aab` improvements during the window, and prepare an evidence-backed Production Access submission.

---

## Full Vibe-Coding Android Playbooks

- **[Google AI Studio & Gemini Web Apps Playbook](https://gootester.com/frameworks/google-ai-studio)**
- **[Cursor, Claude Code, Lovable & Bolt Apps Playbook](https://gootester.com/frameworks/cursor-lovable-bolt)**
- **[Capacitor & Ionic Web-to-Android Playbook](https://gootester.com/frameworks/capacitor-ionic)**
