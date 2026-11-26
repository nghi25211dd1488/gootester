# GOOtester V13 — Gate G6 Staging Rehearsal, Physical Device QA & Progressive Production Canary Rollout Report

> **Date:** `2026-11-26`
> **Authorizations:** All 7 Owner Decisions `O01..O07` explicitly **`APPROVED` (`2026-11-26`)** (`docs/v13/handoff/DECISIONS.csv`) + Gate G7 Round 2 Independent Auditor Sign-Off (`ACCEPT_FOR_G6_AND_CANARY_ROLLOUT` at `0c60e04` / `737e5d3`).
> **Rollout State:** Both **Staging (`gootester-staging`)** and **Production (`gootester`)** are live in **Progressive Canary Mode (`v13_workspace_enabled = 'canary'`, `10%`, `v13_ai_adapter_enabled = 'false'`)** with Wave 7 SEO (`273` canonical URLs), strict CSP (`0` inline styles, `0` web storage), and classic V12.2 fallback (`?view=classic`) 100% preserved.

---

## 1. Isolated Cloudflare Staging Infrastructure & Gate G6.1 (`V13-212 = PASS`)

### 1.1 Provisioned Staging Resources (Zero Production Sharing)
- **Cloudflare Worker:** `gootester-staging` (cron `0 */6 * * *`, `V13_WORKSPACE_ENABLED = "false"` default, `V13_AI_ADAPTER_ENABLED = "false"`).
- **Custom Domains (Active Edge TLS):**
  - Public SEO/GEO: `https://staging.gootester.com`
  - Customer Dashboard & V13 Workspace: `https://staging-dashboard.gootester.com`
  - Admin Console: `https://staging-admin.gootester.com`
- **Isolated D1 Database:** `gootester-db-staging` (`bffbeae2-9793-4d74-8e8b-a630d7ab7460`, APAC).
- **Isolated R2 Bucket:** `gootester-evidence-staging` (APAC, Standard).
- **Isolated Staging Secrets:** Fresh random staging-only `WORKER_HMAC_SECRET` and `DODO_PAYMENTS_TEST_WEBHOOK_KEY` (`whsec_` Standard Webhooks key; zero production secrets reused).

### 1.2 Pre-Migration Backup, Additive Migration `0011` & Integrity Checks
- **Pre-`0011` Staging Backup:** `<scratch>/backups/gootester_staging_pre_v13_0011.sql`
  - **Bytes:** `81,624`
  - **SHA-256:** `b4c5f840a346024a2cd67bd33d6ef486fb7c4d3c1a5835afdffa4bc7cd75c3b7`
- **Explicit Migration Execution:** Applied `migrations/0001..0010` + `migrations/0011_v13_conversational_workspace.sql` (`SHA-256 = 0a402ea3f4a02bb087ba084b763fa2b00edf3f049a37af3f2a455e59f75136c7`) explicitly via `wrangler d1 execute --file=` (never `migrations apply --remote`).
- **Schema & FK Verification:** `schema_migrations = 11` (`0001..0011`), `PRAGMA foreign_key_check = 0` violations.

### 1.3 End-to-End Staging Verification & `<60s` Instant Rollback Rehearsal
- **Stage 0 (`v13_workspace_enabled = 'false'`):**
  - `GET https://staging.gootester.com/` -> `200`, strict CSP (`default-src 'self'`, `0` `unsafe-inline`), `/sitemap.xml` -> `200`, `/.well-known/mcp.json` -> `200`.
  - `/app?view=classic` -> `301 https://staging-dashboard.gootester.com/app?view=classic`; `/admin` -> `302 https://staging-admin.gootester.com/admin`.
  - `W01` (`GET /api/app/workspace/bootstrap`) across admin, allowlist, and holdout accounts -> `403 WORKSPACE_DISABLED` (`fallback_route: "/app?view=classic"`), while classic `/api/app/overview` (`200`), `/api/app/plans` (`200`), and `/api/admin/overview` (`200`) remained 100% operational.
- **`O03` AI Hard Lock:** `POST https://staging-admin.gootester.com/api/admin/settings` with `v13_ai_adapter_enabled: "true"` rejected `400 INVALID_V13_AI_ADAPTER_ENABLED`.
- **Canary Cohort Gating (`'canary'`, `pct = 0`):**
  - Admin -> `200` (`mode: "canary"`, `cohort: "internal_admin"`).
  - Allowlist customer -> `200` (`mode: "canary"`, `cohort: "canary_allowlist"`).
  - Holdout customer -> `403 WORKSPACE_DISABLED` + `200` on classic `/api/app/overview`.
- **Full `W01..W14` + Commerce + R2 E2E (`'true'`):**
  - Account thread `wth_mwxj27s7_63205f4f72343f3f46ec` reconciled; `W02` threads (`200`), `W03` messages (`200`), `W04` post message (`200/201`), `W05` monotonic read (`200`), `W06` cursor events (`200`).
  - Verified `strict_pre_enrolled` blocks `409 INSUFFICIENT_VERIFIED_TESTER_CAPACITY` when real human supply is `0` (excluding `synthetic_local_test` rows).
  - Purchase intent `pint_mwxjjk3j_7e9e380c5a747937` -> `$0` `FREE100` promo preview (`A04`, `200`) & redeem (`A05`, receipt `wact_mwxjjq36_47a6a3d1dd880e62910a`, entitlement `sent_p_mwxjjqy1_dc78d8e52e8c`, `W09` receipt `200`).
  - `A08` preview + atomic campaign bind -> `camp_mwxjk075_2d8276d4a49a` (`com.gootester.v13stgmwxjjfio`).
  - `E19` live binary APK upload to R2 `gootester-evidence-staging` -> `201 Created`.
  - `W10/W11/W12` draft lifecycle -> `[200, 200, 200, 404]`; `W13` preferences -> `200`; `W14` search -> `200`; `?view=classic` -> `200`.
- **`<60s` Instant Rollback Rehearsal (`O05`):**
  - Flipped `v13_workspace_enabled = 'false'` via Admin Step-Up `POST https://staging-admin.gootester.com/api/admin/settings` and probed `W01` on `https://staging-dashboard.gootester.com`:
  - **Measured Wall-Clock Propagation:** **`1,795.96 ms` (`1.80s` < `60,000 ms` SLA)** -> `403 WORKSPACE_DISABLED`.
  - Verified bound campaign `camp_mwxjk075_2d8276d4a49a` remained 100% intact in classic `/api/app/overview` (`classic_campaign_preserved: true`).
  - Re-enabled `'canary'` (`10%`) and verified idempotent reconciliation across repeated reloads (`welcome_card_count = 1`, `0` duplicate cards).

---

## 2. Gate G6.2 Honest Dodo Sandbox Verification (`V13-213 = BLOCKED`)

- **Credential Check:** No `DODO_PAYMENTS_TEST_API_KEY` (`test.dodopayments.com` hosted checkout API key) is present in the local/staging environment (`dodo_api_key_configured: false`), and live `DODO_PAYMENTS_API_KEY` was strictly never used.
- **Verified Staging Settlement & Fail-Closed Proofs:**
  1. `A03` (`POST /api/app/workspace/actions/execute`) without `DODO_PAYMENTS_TEST_API_KEY` failed closed cleanly with **`503 PAYMENT_PROVIDER_NOT_CONFIGURED`** (`0` external charges).
  2. Forged signature `POST https://staging-dashboard.gootester.com/api/webhooks/dodopayments` failed closed with **`400 INVALID_WEBHOOK_SIGNATURE`**.
  3. Authentic Standard Webhooks `whsec_` HMAC-SHA256 signed `payment.succeeded` webhook settled pending test-mode order `ord_stg_hmac_mwxjjfio` (`200 OK`), recording durable settlement receipt `osr_mwxjku5k_99675c176885` and granting `service_entitlements` `sent_mwxjku9r_cdfb4cac2f69`!
- **Honest Ledger Status:** `V13-213` remains **`BLOCKED`** pending an external `test.dodopayments.com` sandbox API key for live hosted browser redirect checkout.

---

## 3. Production Backup, Additive Migration `0011` & Progressive Canary (`10%`) Rollout (`O05`)

### 3.1 Pre-Migration Production Backup & Snapshot (`gootester-db` `383a8b8c-09d5-4e50-8f3b-592055a9dcb0`)
- **Backup File:** `<scratch>/backups/gootester_prod_pre_v13_0011.sql` (`0600`)
  - **Bytes:** `1,281,080` (`1.28 MB`)
  - **SHA-256:** `309d23a7226c51bb58cc8d30da09eaacecd80b130b56575084b76df336b5ed0c`
- **Pre vs. Post Migration `0011` Production Invariants (`100%` Preserved):**

| Metric | Pre-`0011` | Post-`0011` | Status |
|---|---:|---:|---|
| Domain Tables (`sqlite_master`) | `75` | **`82`** (`+7` `workspace_*`) | **PASS** |
| `schema_migrations` | `10` (`0001..0010`) | **`11`** (`+0011_v13_conversational_workspace`) | **PASS** |
| `PRAGMA foreign_key_check` | `0` | **`0`** | **PASS** |
| `[DEMO]` / `@example.test` Rows | `0` | **`0`** | **PASS** |
| `users` | `6` | **`6`** | **100% Unchanged** |
| `campaigns` | `5` | **`5`** | **100% Unchanged** |
| `payment_orders` | `7` | **`7`** | **100% Unchanged** |
| `order_settlement_receipts` | `2` | **`2`** | **100% Unchanged** |
| `service_entitlements` | `2` | **`2`** | **100% Unchanged** |
| `qa_runs` (pre-G6.4) | `4` | **`4`** (`5` after G6.4 P780 run) | **100% Preserved** |
| `qa_artifacts` (pre-G6.4) | `61` | **`61`** (`77` after G6.4 P780 run) | **100% Preserved** |

### 3.2 Production Stage 0 -> Progressive `10%` Canary Verification
- **Public Wave 7 SEO & Host Routing:**
  - `https://gootester.com/` -> `200`, strict CSP (`0` `unsafe-inline`).
  - `https://gootester.com/sitemap.xml` -> `200` (**`273` canonical `<loc>` URLs**).
  - `https://gootester.com/.well-known/mcp.json` -> `200`.
  - `https://gootester.com/declarations/data-safety-and-account-deletion` -> `200`.
  - `https://totentung.tech/` -> `301 https://gootester.com/`.
  - `https://gootester.com/app?view=classic` -> `301 https://dashboard.gootester.com/app?view=classic`; `/admin` -> `302 https://admin.gootester.com/admin`.
- **Stage 0 (`v13_workspace_enabled = 'false'`):** Verified `401` unauthenticated, `403 WORKSPACE_DISABLED` on `W01` for both owner/admin and customer cohorts, and `200 OK` on classic `/api/app/overview` & `/api/admin/overview`.
- **Progressive Canary (`v13_workspace_enabled = 'canary'`, `canary_pct = 10`, `v13_ai_adapter_enabled = 'false'`):**
  - Owner/Admin (`usr_owner_03`) -> **`200 OK`** (`mode: "canary"`, `cohort: "internal_admin"`, `canary_pct: 10`, `ai_adapter_enabled: false`).
  - Holdout Customer (`usr_mwwjk93t_1519b86c4d49`, SHA-256 bucket `86 >= 10`) -> **`403 WORKSPACE_DISABLED`** (`cohort: "canary_holdout"`, `fallback_mode: "classic"`) + **`200 OK`** on classic `/api/app/overview`.

---

## 4. Physical Device QA (`V13-214 = PASS`, `V13-218 = BLOCKED`)

### 4.1 `V13-214 = PASS` — Live Physical `TINNO P780` (`dev_tinno_p780_01` / `<REDACTED_USB_SERIAL>`) R2 Patrol & V13 Projection
- **Non-Interference Guardrail:** Existing host daemon (`start_p780_prod_daemon.sh`, `mitmdump` on `:8888`, `<host>/Projects/android-12tester-automation`, and Play Store `com.takolingo.app`) was **0% touched or restarted**.
- **Authorized Internal Staging Patrol Execution:**
  - Enqueued via `POST https://dashboard.gootester.com/api/app/qa-jobs` on `camp_p780_internal_qa_staging` (`com.takolingo.app.staging`, `rel_p780_takolingo_staging_v12`, `selection_mode = 'explicit_list'`, `["qa_acct_01","qa_acct_02","qa_acct_03"]`, `lifecycle_policy = 'patrol_hot_cache'`, `allow_anonymous_smoke = false`).
  - **Job ID:** `job_4532fcd26fd7ee56595e` -> **`succeeded`** (`3/3` approved identities verified & completed, `0` anonymous smoke, `0` failed).
  - **QA Run ID:** `run_3970ef19ad9c9f368a7f` (`outcome = 'passed'`, `evidence_status = 'verified'`, `ram_pss_mb = 76.37`, `crash_count = 0`, `anr_count = 0`, **`15` R2 artifacts** uploaded to `gootester-evidence`).
  - **Live V13 Workspace Projection:** Reconciled on `https://dashboard.gootester.com/api/app/workspace/threads/wth_mwxjvt3w_dc09e9962d9c759ce1fa/messages` as `M11` `qa_run` card `wmsg_mwxk237o_4247f3664c467bc323bc` with **`counts_toward_human_testers: false`**.
  - **Live R2 Screenshot Stream:** `GET https://dashboard.gootester.com/api/app/artifacts/art_shot_01_launch_qa_acct_01_screenshot/raw` returned **`200 image/png`**, **`108,466` bytes**, valid PNG header `89504e47`, SHA-256 `7bf3d4e21061480b70fb39be092979c23648c3375e48f1495a78bdbd15db5dc4`.

### 4.2 `V13-218 = BLOCKED` — Physical Mobile Browser Verification (Android 11 Chrome `PASS`; iOS Hardware Absent)
- **Physical Android 11 Chrome (`TINNO P780`, USB `<REDACTED_USB_SERIAL>`, `720x1520`):** **`PASS`** between idle daemon polls on `https://staging-dashboard.gootester.com/app`:
  - `docs/v13/screenshots/physical-p780-android11-drawer.png` (`134,236` bytes, SHA-256 `16ef6b5bd2908ae86b9a660581ee256f3aeb55be8948815e614ac41b1fb374ba`) — Mobile navigation drawer, search pill, conversations, and quick tools.
  - `docs/v13/screenshots/physical-p780-android11-workspace.png` (`192,197` bytes, SHA-256 `7fe3def3cdc14699c84844121384a9c9ed537b72bc6365b3c315fd9bedb11182`) — Conversation canvas, `$6.00 USD` checkout review card, quick-reply chips, composer, and 4-tab bottom bar (`0px` horizontal overflow).
  - `docs/v13/screenshots/physical-p780-android11-tools-sheet.png` (`90,341` bytes, SHA-256 `3a394bb0af622ebcd709dd14d21b23bff047ee0898395fd8d61c2c83b6ef3d5c`) — Mobile `Workspace tools` bottom sheet (`9` tools).
  - `docs/v13/screenshots/physical-p780-android11-keyboard.png` (`154,731` bytes, SHA-256 `0f6514163b9697ad2ac871abe2fd9b5d25f7b1585cc792cc331e32ae6c6cf7dc`) — Physical Android 11 Gboard virtual keyboard active; `visualViewport` adaptation keeps focused composer & send CTA unclipped above keyboard.
- **Physical iOS Safari (`iPhone` / `iPad`):** Not attached to host (`xcrun devicectl` absent; `adb devices -l` shows only `<REDACTED_USB_SERIAL>`). Desktop WebKit `27.2` verified locally; `V13-218` remains honestly **`BLOCKED`** until a physical iOS device is tested.

---

## 5. Long-Running Browser Soak Readiness (`V13-215` & `V13-216 = NOT_RUN`)
- `scripts/soak_v13_workspace.mjs` supports `--checkpoint-path=<path>` emitting periodic telemetry (`elapsed_sec`, `cycles_completed`, `heap_used_mb`, `dom_nodes`, `w05_poll_count`, `milestone_24h_reached` at `>=86400s`, `milestone_72h_reached` at `>=259200s`) for Coordinator's persistent 72h soak runner.
- `V13-215` (24h) and `V13-216` (72h) remain honestly marked **`NOT_RUN`** until real 24h and 72h wall-clock hours elapse (`181.04s` real burn-in soak verified `PASS`).
