# Current state (V13.2 Comprehensive UX & Operational Retention Upgrade Verified Local + Gate G6 10% Canary Live)
Expected baseline: `c73a12725a44f8a835449389858a7106101cac4e` -> synced with latest `origin/main` `f512911` (`b8cd669`, SEO/GEO Wave 7: 273 canonical URLs, 15 locales, 60 reciprocal guides, `/declarations` silo, 16 tools, 80 blog guides, Speculation-Rules & MCP manifest).
Branches: `feat/v13-conversational-workspace` holds verified **V13.2 UX & Operational Retention Upgrade** commits on top of Gate G6 (`07327db`); production/staging remain on Gate G6 `d3356f2` (`10%` canary) until independent `@v132-ux-verifier` sign-off and authorized rollout.
Latest verified G0 SHA: `b4b8749fbec249faeff5f5f98c7fac0a1c9cf3ba` (checkpoint `30531e5`).
Latest verified G1 SHA: `aa5a968ba8816a1c998a8bab2fdc96efd41001d6` (checkpoint `96b0a17`).
Latest verified G2 SHA: `e2420f45ec25c6a85801966335a9b5c4b9006669` (checkpoint `7e181e7`).
Latest verified G3+G4 SHA: `b111133fb2c1e90f8c5800c47df7ae9e54fb62f9` (`b111133`).
Latest verified G5 + G7-Round-1-Fixes SHA: `d6f71b65a78f37e439af771a12b52be4541b1f49` (`d6f71b6`, docs `b2b6d33`).
Latest `origin/main` (`f512911`) Merge SHA: `b8cd669`.
Gate G7 Round 2 Signed-Off SHA (`#156`): `0c60e04` (`737e5d3`).
Gate G6 Staging & Canary Code SHA: `d3356f2103d5d90f148a1a3538dc263d7ee57355` (`d3356f2`, docs `07327db`).
**Latest Verified V13.2 Operational UX Code SHA:** `60092f604809bc804a2716aea7ee7e341c40fb93` (`60092f6`, implementing `c2e3252`..`60092f6`, including all Round 2 audit fixes from `#170` & `#171`).

## V13.2 Operational UX & Retention Upgrade Summary (`60092f6`)
- **Pillar A — Adaptive Collapsible & Scroll-Aware Auto-Hide Composer:**
  - Mobile (`390x844` & `360x800`) idle composer reduced from `~210px` (V13.1) to **`56px`** (**`154px` reclaimed immediately**; `Basic $6` `Choose Basic` CTA visible above the fold at `bottom = 587px <= 844px`).
  - Passive scroll-down auto-hides composer (`0px`), auto-compacts HUD (`41px`), unlocks **`81.9%`** unobstructed canvas (`691px / 844px` on `390x844`; **`80.9%`** / `647px / 800px` on `360x800`), and floats a `>= 44×44px` `Ask GOO` FAB; scroll-up or FAB tap restores smoothly (`Escape` / `ChevronDown` collapses even with draft text, preserving & previewing the draft in `.ws-compose-trigger`).
  - Desktop (`1440x900`) sleek **`50px`** single-row idle composer using a single persistent `<textarea>` DOM node (zero focus drop or VI/JA IME abort across `>68` chars, `Shift+Enter`, or backspacing) + 1-click Hide/Show Focus Mode (`Ctrl/Cmd+.`) + secret-guard shield popover replacing the 2-line static footnote (full red alert preserved on secret paste).
- **Pillar B — Server-Truth "Mission Control HUD" (`WorkspaceMissionHud.tsx`):**
  - Compact 6-step Play Production Track (`Plan -> Pay -> Connect -> Play Setup -> 14-Day Test -> Production`) derived strictly from authoritative server state (`bootstrap.next_action` & counts evaluated strictly before message fallbacks; live `campaignDetailQuery` hydrated on both Campaign Threads and Account Guide sharing `["v13","campaign",id]`; `counts_toward_human_testers: false`; zero fake telemetry; clean mobile telemetry wrapping with `0` clipped pills; full EN/VI/JA localization).
  - Stage-aware 1-click actions (`Choose Plan ($6+)`, `Verify Payment`, `Connect App Now`, 1-click `Copy testers@gootester.com` + `Play Auto-Sync` + `Complete Setup`, strictly separated active telemetry pills + `QA & Evidence` / `Upload APK` / `Production Kit`, and `Final Report` / `Test Next App`).
- **Pillar C — Zero-Duplication Controls & 5-Tab App Operations Hub:**
  - Header upgraded to explicit `Search 🔍` (`⌘K` desktop pill), explicit `Details` toggle, and real `Quick Menu ⋯` (`Dark/Light Theme`, live `EN/VI/JA` via `?lang=` zero-storage URL param preserved across all internal navigation without resetting active Inspector tabs, `Hide/Show Chat Bar`, `Classic Dashboard`).
  - Removed duplicate `⚡ Tools` inside composer; upgraded `+` to Smart Contextual Action Popover; dynamically deduplicated chips (`S10` `App settings` chip opens `campaign_settings`); eliminated duplicate `Plans` chat card spam; upgraded mobile bottom bar to 4 jobs (`Workspace | My Apps [count badge] | Plans | Hub`).
  - Upgraded Campaign Inspector (`420px` on `>= 1280px`) with sticky 5-tab App Operations Hub (`QA & Status | Evidence | Upload APK | Production Kit | Report & Settings`), 1-click `Copy` (`Copy -> Copied ✓` + polite toast) across `testers@gootester.com`, `package_id`, Opt-in URL, Order/Plan IDs, MCP snippets, and individual + `Copy All Answers` in Production Kit (`S32`), plus `S10` 1→2→3 Play Setup Speed-Run Stepper.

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

## Verification Summary (`60092f6`)
- `npm run lint`: **PASS** (`595` files scanned, `0` errors, `0` warnings).
- `npm run typecheck:frontend`: **PASS** (`0` TypeScript errors).
- `npm run build`: **PASS** (`dist/v12b-app.html`, `csp_checked: true`, `0` inline styles, `0` web storage; `chunk-workspace` = **`68.03 kB` gzip JS + `7.14 kB` gzip CSS = `75.17 kB` gzip total** `<= 200 KiB`).
- `npm run test:all` (`225`) + `npm run test:v12b:api` (`3`) + `npm run test:v12b:ui` (`129`): **`357 / 357 PASS`** (`0` failures, `0` regressions; includes 8 new V13.2 operational UX & Round 2 regression suites in `v13_workspace_ux.test.tsx`).
- Browser E2E Matrix (`node scripts/verify_v13_browser_matrix.mjs` at `60092f6`): **`"ok": true` PASS** — `32/32` positive, `32/32` recovery, `32/32` responsive, `29/29` routes, `13/13` axe-core WCAG 2.1 AA audits = **`0` violations**, `14/14` V13.2 viewport/retention hard gates = **`PASS`** (including `mobile_390_s13_hud_telemetry_unclipped: true`), `0` overflow failures, `0` inline style violations, `0` console/page errors, WebKit `27.2` **PASS**, rAF `p95 = 16.8ms`, LCP `464ms`, CLS `0.0114`, max INP `100.9ms`, 10k DOM `1,097` nodes (`60` rows, `0` remount animations).
- Screenshot Manifest (`docs/v13/handoff/SCREENSHOT_MANIFEST.json`): **`95` real PNGs** (`82` desktop/mobile matrix pinned to `60092f6` + `9` dedicated V13.2 `v13_2_*.png` captures + `4` physical Android 11 `TINNO P780` Chrome captures; `0` missing, `0` SHA-256 mismatches).

## Acceptance Ledger Totals (`docs/v13/handoff/TEST_RESULTS.csv` & `TRACEABILITY.csv`)
- **V13 Acceptance (`222` rows):** **`218 PASS / 2 NOT_RUN / 2 BLOCKED / 0 FAIL`**.
- **V12.2 Regression Mapping (`docs/v13/V122_REGRESSION_MAP.csv`, `125` rows):** **`122 PASS / 3 BLOCKED / 0 FAIL`**.

## Next Step
Independent V13.2 Round 2 UX, A11y, CSP & Viewport Sign-Off by `@v132-ux-verifier` against pinned Code SHA `60092f6` (and this docs checkpoint), before any staging/canary promotion.
