# Current state (Gate G6 Executed + Staging & Production Progressive 10% Canary Live)
Expected baseline: `c73a12725a44f8a835449389858a7106101cac4e` -> synced with latest `origin/main` `f512911` (`b8cd669`, SEO/GEO Wave 7: 273 canonical URLs, 15 locales, 60 reciprocal guides, `/declarations` silo, 16 tools, 80 blog guides, Speculation-Rules & MCP manifest).
Branches: `feat/v13-conversational-workspace` & `main` synced 1:1 with deployed `gootester-staging` and `gootester` Workers.
Latest verified G0 SHA: `b4b8749fbec249faeff5f5f98c7fac0a1c9cf3ba` (checkpoint `30531e5`).
Latest verified G1 SHA: `aa5a968ba8816a1c998a8bab2fdc96efd41001d6` (checkpoint `96b0a17`).
Latest verified G2 SHA: `e2420f45ec25c6a85801966335a9b5c4b9006669` (checkpoint `7e181e7`).
Latest verified G3+G4 SHA: `b111133fb2c1e90f8c5800c47df7ae9e54fb62f9` (`b111133`).
Latest verified G5 + G7-Round-1-Fixes SHA: `d6f71b65a78f37e439af771a12b52be4541b1f49` (`d6f71b6`, docs `b2b6d33`).
Latest `origin/main` (`f512911`) Merge SHA: `b8cd669`.
Gate G7 Round 2 Signed-Off SHA (`#156`): `0c60e04` (`737e5d3`).
Gate G6 Staging & Canary Code SHA: `d3356f2103d5d90f148a1a3538dc263d7ee57355` (`d3356f2`).

## Owner Decisions `O01..O07` (`2026-11-26` — ALL 7 `APPROVED` & Live)
- **`O01` (`APPROVED`):** Visual identity, 9 original CSP-safe SVGs (`frontend/src/workspace/assets/`), and all 21 documented production diffs in `docs/v13/handoff/VISUAL_DEVIATIONS.csv` approved (`APPROVED (O01 2026-11-26)`).
- **`O02` (`APPROVED` & Live):** Safe workflow drafts (`workspace_drafts`) `30`-day TTL (`DEFAULT_DRAFT_TTL_DAYS = 30`, lazy `404` cleanup on `W11`); `workspace_events` & `workspace_messages` `180`-day retention via `pruneWorkspaceRetentionV13` in `0 */6 * * *` scheduled cron (`ON DELETE RESTRICT` FK-safe); financial receipts and authoritative QA records retained **indefinitely**.
- **`O03` (`APPROVED` & Enforced):** Optional AI Adapter remains **OFF** (`v13_ai_adapter_enabled = 'false'`, `$0.00/mo`, runtime-enforced in `src/lib/workspace_v13.js` & `/api/admin/settings` — verified `400 INVALID_V13_AI_ADAPTER_ENABLED` on staging).
- **`O04` (`APPROVED`):** Reuses existing Cloudflare **Workers + D1 + R2** (`Durable Objects` **OFF**).
- **`O05` (`APPROVED` & Live in `10%` Canary):** Progressive canary rollout (`v13_workspace_enabled = 'canary'`, `10%`) active on both `gootester-staging` (`https://staging-dashboard.gootester.com`) and `gootester` (`https://dashboard.gootester.com`). `<60s` Admin Step-Up instant rollback measured at **`1,795.96 ms` (`1.80s`)** on live staging (`V13-212 = PASS`).
- **`O06` (`APPROVED`):** Verified commercial & refund terms preserved (`$6 / $12 / $20` live Dodo products + legacy `$14 / $24 / $49` historical orders untouched).
- **`O07` (`APPROVED` & Executed):**
  - `V13-212` (Staging migration, backup `b4c5f840...`, `W01..W14` + `$0 FREE100` + R2 upload, `1.80s` rollback rehearsal, prod backup `309d23a7...` & `0011` migration): **`PASS`**.
  - `V13-214` (Authorized physical `TINNO P780` `dev_tinno_p780_01` R2 patrol `job_4532fcd26fd7ee56595e` -> `run_3970ef19ad9c9f368a7f` -> `wmsg_mwxk237o_4247f3664c467bc323bc` + live R2 PNG stream `art_shot_01_launch_qa_acct_01_screenshot`): **`PASS`**.
  - `V13-213` (Dodo sandbox hosted checkout): **`BLOCKED`** (`DODO_PAYMENTS_TEST_API_KEY` absent; signed Standard Webhooks HMAC `ord_stg_hmac_mwxjjfio` -> `sent_mwxjku9r_cdfb4cac2f69` + `$0 FREE100` verified on staging).
  - `V13-218` (Physical mobile devices): **`BLOCKED`** (Physical Android 11 Chrome on `TINNO P780` `<REDACTED_USB_SERIAL>` **`PASS`** across 4 real `720x1520` PNGs; physical iOS handset not attached).
  - `V13-215` (24h soak) & `V13-216` (72h soak): **`NOT_RUN`** (`--checkpoint-path` telemetry wired for persistent 24h/72h wall-clock soak; `181.04s` real burn-in verified).

## Verification Summary
- `npm run lint`: **PASS** (`0` errors, `0` warnings).
- `npm run typecheck:frontend`: **PASS** (`0` TypeScript errors).
- `npm run build`: **PASS** (`dist/v12b-app.html`, `csp_checked: true`, `0` inline styles, `0` web storage; `chunk-workspace` = **`56.28 kB` gzip JS + `5.33 kB` gzip CSS = `61.61 kB` gzip total**).
- `npm run test:all` (`225`) + `npm run test:v12b:api` (`3`) + `npm run test:v12b:ui` (`121`): **`349 / 349 PASS`** (`0` failures, `0` regressions; includes `SUBDOMAIN-3` Wave 7 273-URL SEO, `SUBDOMAIN-4` staging host parity, `V13-O02-RETENTION`, and `V13-O05-CANARY`).
- Screenshot Manifest (`docs/v13/handoff/SCREENSHOT_MANIFEST.json`): **`86` real PNGs** (`82` desktop/mobile Chromium & WebKit + `4` physical Android 11 `TINNO P780` Chrome captures).

## Acceptance Ledger Totals (`docs/v13/handoff/TEST_RESULTS.csv` & `TRACEABILITY.csv`)
- **V13 Acceptance (`222` rows):** **`218 PASS / 2 NOT_RUN / 2 BLOCKED / 0 FAIL`**.
- **V12.2 Regression Mapping (`docs/v13/V122_REGRESSION_MAP.csv`, `125` rows):** **`122 PASS / 3 BLOCKED / 0 FAIL`**.

## Next Step
Independent Post-G6 & Production Canary Rollout Verification by `@v13-auditor-r2`, followed by Stage 2 `10%` Canary monitoring (`48h`) and persistent 24h/72h soak execution (`V13-215`/`V13-216`).
