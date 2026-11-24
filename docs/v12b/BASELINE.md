# GOOtester V12-B Baseline Audit (`G0`)

- **Repository**: `hello-tako/gootester` (private)
- **Original Production Baseline SHA (`main`)**: `1ad9e911dbf014e109465f1928dd8d62cb9b1467` (unmodified)
- **Merged Audited V12-A Rev 2 Core SHA (`fix/v12-security-data-integrity`, PR #1)**: `e0c501e7903f1c5aeaac394b0b827732feb79336` (independent reviewer verdict: `ACCEPT FOR STAGING`, board `#64`)
- **V12-B Worktree & Branch**: `/Users/tunbee27/Projects/gootester-v12b-uxui` on branch `feat/v12b-closed-testing-ux`
- **V12-B Post-Merge Code SHA (verified by Playwright 101-PNG manifest)**: `c4d0b0e957e6e704817a25b4c29f9f72a51256aa`
- **Core V12-A Rev 2 Linked Evidence** (not duplicated; see original artifacts):
  - [docs/v12a/BASELINE.md](../v12a/BASELINE.md)
  - [docs/v12a/RELEASE_REPORT.md](../v12a/RELEASE_REPORT.md)
  - [docs/v12a/SECURITY_REPORT.md](../v12a/SECURITY_REPORT.md)
  - [docs/v12a/MIGRATION_REPORT.md](../v12a/MIGRATION_REPORT.md)
  - [docs/v12a/EVIDENCE_MANIFEST.json](../v12a/EVIDENCE_MANIFEST.json)
  - [docs/v12/V12-RELEASE-REPORT.md](../v12/V12-RELEASE-REPORT.md)

## Core V12-A Rev 2 Verification Re-run After Merge (`ad58939` / `c4d0b0e`)
- `npm run lint`: **PASS** (`ok: true`, `0` errors, `0` warnings across `243` scanned files)
- `npm run test:baseline` (WP0): **11/11 PASS**
- `npm run test:migrations` (WP1): **5/5 PASS** (including `0001`–`0004` non-destructive DDL, interruption recovery & backup/restore rehearsal)
- `npm run test:unit` (WP2–WP5): **36/36 PASS**
- `npm run test:ui` (WP6): **12/12 PASS**
- `npm run test:integration` (WP7): **4/4 PASS**
- `npm run test:r2` (Rev 2 Human/Migration + Deep Matrix + Full E2E Journey): **17/17 PASS**
- `npm run test:py` (Python hardware agent): **17/17 PASS**
- **Total Core V12-A Rev 2 Suite**: **102/102 PASS**, `0` failures, `0` skipped.

## Runtime & Tooling Inventory
- Node.js `v25.9.0`, npm `11.12.1`, Python `3.9.6` (`unittest`)
- Headless Browser Runtime: Local cached Playwright Chromium (`chromium-1254` / Google Chrome for Testing) executed against the real compiled Vite `dist/` bundle served through `src/worker.js` + `LocalD1` on `http://127.0.0.1:4187`.
- Remote Cloudflare Staging/Production, Live Dodo Payments Sandbox/Live API, Live Google Play Console, Physical Android Devices, and GitHub Actions Hosted Runners: **NOT MUTATED / EXTERNAL-BLOCKED** (documented transparently in `STAGING_REPORT.md` and `RESIDUAL_RISKS.md`).

## Pricing & Commercial Baseline (Single Source of Truth: `src/lib/payments_dodo.js` + `src/lib/human_testers_v12a.js`)
| Tier | Price (USD/app) | Minor Units | Target Consented Humans | Service Window | Schedule Buffer | Capacity Gate (`INV-05`) |
|---|---:|---:|---:|---:|---:|---|
| Basic | $14 | 1400 | 12 | 14 days | 0 days | Server-computed via `getPlanAvailability(env)` (`testers` table) |
| Standard | $24 | 2400 | 15 | 14 days | +2 days | Server-computed via `getPlanAvailability(env)` (`testers` table) |
| Premium | $49 | 4900 | 25 | 21 days | +3 days | Server-computed via `getPlanAvailability(env)` (`testers` table) |

## Governance & Scope Boundary
- GOOtester is a **one-time per-app Google Play Closed Testing service for independent Android developers & vibe coders**.
- Strict truthfulness invariants enforced in both backend DTOs and frontend UI:
  - Zero approval guarantees; zero fabricated ratings, discounts, or customer counts.
  - `null` measurements render as `— / Not measured` (never coerced to `0`).
  - Strict separation of Assigned Capacity vs Confirmed Human Opt-In vs Active Participation vs Automated Device QA.
  - Strict separation of Local Service Observed Days vs Google Play Reported Consecutive Days.
  - No `+1 Day` or `dispatch_p780` synthetic admin shortcuts.
  - Legacy `public/` assets remain preserved so `test/wp6_xss_csp_ui.test.mjs` and `test/wp7_full_integration_e2e.test.mjs` pass 100%; V12-B compiles cleanly to `dist/` served by `src/worker.js` (`run_worker_first = true`, strict CSP without `unsafe-inline`/`unsafe-eval`).
