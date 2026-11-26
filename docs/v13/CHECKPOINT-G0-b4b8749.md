# Checkpoint G0 — `b4b8749` (`b4b8749fbec249faeff5f5f98c7fac0a1c9cf3ba`)

- **Gate:** `G0` (Baseline Verification, CI Failure Fix `V13-201`, CSP/Route/API Audit & Pre-V13 Captures)
- **Baseline SHA:** `c73a12725a44f8a835449389858a7106101cac4e`
- **G0 Verified Code SHA:** `b4b8749fbec249faeff5f5f98c7fac0a1c9cf3ba`
- **Branch / Worktree:** `feat/v13-conversational-workspace` (`/Users/tunbee27/.gemini/antigravity/brain/b5bb71e4-567f-4929-a392-dafc5a6b01ed/scratch/gootester_v13_worktree`)
- **Recorded At (UTC):** `2026-11-26T00:00:00Z`

## What Changed & Why
1. **Reproduced & Fixed `SUBDOMAIN-3` (`V13-201`):** Confirmed `test/subdomain_seo_oauth.test.mjs:474` failed on clean checkout (`c73a127`) because `src/lib/seo_meta.js` omitted Open Graph tags and Edge SSR prerendered body when falling back to `public/index.html` (prior to `npm run build`), compounded by `.github/workflows/ci.yml` running `test:all` before `build`. Fixed `src/lib/seo_meta.js` (`injectSeoHead`) and `.github/workflows/ci.yml` with **zero** assertions weakened or deleted.
2. **Pre-V13 Baseline Captures:** Captured 5 full-page Chromium `158.0.8127.18` screenshots of `/app` at `320x568`, `390x844`, `768x1024`, `1024x768`, and `1440x900` into `docs/v13/baseline_screenshots/` (`0px` overflow across all 5 viewports; ephemeral port `4198` shut down cleanly).
3. **Audit & Inventories:** Wrote `docs/v13/BASELINE.md` (including strict CSP `style-src 'self'` -> WAAPI + CSS class motion mandate), `docs/v13/CI_FAILURES.md`, `docs/v13/ROUTE_PARITY.csv` (29 routes), `docs/v13/API_REALITY.csv` (`W01..W14` + `E01..E24`, identifying `E19` `PUT` vs `POST` alias needed in G2), `docs/v13/RISK_REGISTER.md`, and initialized `docs/v13/handoff/*`.

## Invariants Preserved
- `I01..I18` untouched at baseline; `I14` (public SEO/canonical/host routing) strengthened by ensuring fallback Edge SSR emits full route HTML + OG tags.

## Test Verification (`b4b8749`)
- `npm run lint`: PASS (`0` errors, `0` warnings, `510` files scanned)
- `npm run test:seo` (without `dist/`): `3 / 3 PASS`
- `npm run build`: PASS (`dist/v12b-app.html`, `csp_checked: true`)
- `npm run test:all`: PASS (`11` baseline + `5` migrations + `39` unit + `12` ui + `4` integration + `18` r2 + `13` v12c + `72` py + `7` v12d + `7` v12e + `4` v12f + `20` v122 + `3` seo = `215 / 215 PASS`)
- `npm run test:v12b:api`: `3 / 3 PASS`
- `npm run typecheck:frontend`: `0` TS errors
- `npm run test:v12b:ui`: `104 / 104 PASS`
- **Total:** `322 / 322 PASS`, `0 FAIL`, `0` skipped.

## Known Risks & Owner Decisions
- External gates (`G6` staging/Dodo sandbox/P780 hardware/24h–72h real browser soak) remain `NOT_RUN` / `BLOCKED` pending owner authorization (`O05`, `O07`).
- Owner decisions `O01..O07` recorded as `PENDING` in `docs/v13/handoff/DECISIONS.csv`.

## Exact Next Command / Gate
Proceed to **Gate G1 (`V13-A`)**: author `docs/v13/SCREEN_STORYBOARDS_S01_S32.md`, `docs/v13/ADR-001-CONVERSATION-AND-JOURNAL.md`, `docs/v13/ADR-002-CSP-SAFE-MOTION-AND-VIRTUALIZATION.md`, `docs/v13/COST_MODEL.md`, original brand vector SVG assets in `frontend/src/workspace/assets/`, and `docs/v13/ASSET_MANIFEST.json`.
