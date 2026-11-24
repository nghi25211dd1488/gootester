# GOOtester V12-B Baseline Audit (`G0`)

- **Repository**: `hello-tako/gootester` (private)
- **Original Audit Baseline SHA (`main`)**: `1ad9e911dbf014e109465f1928dd8d62cb9b1467`
- **V12-A Core Branch Base SHA (`fix/v12-security-data-integrity`)**: `73bbe81f9ddd73ee92465b731269064b3c3442115`
- **V12-B Worktree & Branch**: `/Users/tunbee27/Projects/gootester-v12b-uxui` on branch `feat/v12b-closed-testing-ux`
- **Core V12-A Verification on Base SHA**:
  - `npm run lint`: PASS (`ok: true`, 0 errors, 0 warnings)
  - `npm run test:baseline` (WP0): 11/11 PASS
  - `npm run test:migrations` (WP1): 5/5 PASS
  - `npm run test:unit` (WP2-WP5): 34/34 PASS
  - `npm run test:ui` (WP6): 11/11 PASS
  - `npm run test:integration` (WP7): 4/4 PASS
  - `npm run test:py` (Python hardware agent): 17/17 PASS
  - **Total V12-A Suite**: 82/82 PASS, 0 P0 open.

## Runtime & Tooling Inventory
- Node.js `v25.9.0`, npm `11.12.1`, Python 3 (`unittest`)
- Headless Browser Availability: Chromium (`chromium-1254`, `chromium-1243`, `chromium-1194`), Firefox (`firefox-1543`), WebKit (`webkit-2359`, `webkit-2215`) cached in `~/Library/Caches/ms-playwright`, plus local Google Chrome. Real Playwright E2E and runtime browser screenshot captures are supported locally.
- Remote Cloudflare / Live Dodo / Live Google Play Console / Live Hardware Devices: **NOT TOUCHED / GOVERNANCE-BLOCKED** (local/isolated fixtures only; no production mutations, no live payments, no `wrangler deploy`, no `main` merge).

## Pricing & Commercial Baseline (from `src/lib/payments_dodo.js`)
| Tier | Price (USD/app) | Minor Units | Testers Target | Duration Days | Buffer Days |
|---|---:|---:|---:|---:|---:|
| Basic | $14 | 1400 | 12 | 14 | 0 |
| Standard | $24 | 2400 | 15 | 14 | 2 |
| Premium | $49 | 4900 | 25 | 21 | 3 |

## Governance & Scope Boundary
- GOOtester is a **one-time per-app Google Play Closed Testing service for independent Android developers & vibe coders**.
- Zero approval guarantees, zero fabricated social proof/ratings/revenue, zero `null -> 0` coercion, zero `+1 Day` synthetic check-ins, and strict separation of Assigned Capacity vs Confirmed Human Opt-In vs Active Participation vs Automated Device QA, and Local Service Observed Days vs Google Reported Consecutive Days.
- Legacy V12-A `public/` files remain preserved so `test/wp6_xss_csp_ui.test.mjs` and `test/wp7_full_integration_e2e.test.mjs` pass 100%, while V12-B compiles to `dist/` served through `src/worker.js` with `run_worker_first = true` and strict CSP (`script-src 'self'`, zero `unsafe-inline`/`unsafe-eval`).
