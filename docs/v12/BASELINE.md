# GOOtester V12 — Baseline Audit & Inventory (`WP0`)

## 1. Repository & Git Identity
- **Repository:** `hello-tako/gootester` (private)
- **Audited Baseline SHA:** `1ad9e911dbf014e109465f1928dd8d62cb9b1467`
- **Execution Base SHA (`main` / `origin/main`):** `1ad9e911dbf014e109465f1928dd8d62cb9b1467` (exact match; zero drift from audited baseline)
- **Working Branch:** `fix/v12-security-data-integrity`
- **Audit Date (UTC):** `2026-11-24`
- **Production Deployment / Mutation Status:** None executed (`main` untouched; zero remote D1 or Worker operations).

## 2. Architecture & Component Inventory (at Baseline `1ad9e91`)

| Layer | Files | Baseline Characteristics |
|---|---|---|
| Edge Backend | `src/worker.js` (~2,276 LOC) | Single monolithic Cloudflare Worker handling HTML route guards, auth/OAuth, Dodo webhooks & checkout verify, CI bridge, developer console API, admin API, hardware worker bridge, and 6-hour cron orchestrator. |
| Database Schema | `schema.sql` (13 tables) | `users`, `sessions`, `api_keys`, `rate_limits`, `payment_orders`, `system_settings`, `credit_ledger`, `audit_logs`, `campaigns`, `daily_checkins`, `tester_nodes`, `job_queue`, `device_heartbeats`. Contains 13 `DROP TABLE IF EXISTS` statements, zero `FOREIGN KEY` constraints, raw session tokens, non-unique `dodo_payment_id`, and PII seed rows. |
| Frontend Assets | `public/index.html`, `public/login.html`, `public/app.html`, `public/admin.html`, `public/styles/editorial.css` | Inline `<script>`, inline `<style>`, inline `on*=` attributes, raw `.innerHTML` interpolation (XSS sink in `admin.html`), third-party `dicebear` avatar seed using email addresses, unverified claims & fake fleet profiles. |
| Python Agent | `agent/__init__.py`, `agent/adb_core.py`, `agent/app_runner.py`, `agent/cloud_daemon.py` | Physical ADB wrapper, app runner, and HMAC v1 cloud daemon. Uses synthetic fallback vitals (`82.4` MB RAM / `4.2%` jank), uploads device Google account lists, defaults to live URL, and marks runs completed even on app/version failure. |
| Config & Ops | `wrangler.toml`, `README.md`, `.gitignore`, `config.json`, `reports/*` | Single production Wrangler config (`workers_dev = true`, partial `run_worker_first` array), destructive `schema.sql --remote` README command, zero `package.json`/lockfile, zero test suite, zero GitHub Actions CI, tracked `config.json` & `reports/*` containing personal account data and screenshots. |

## 3. Baseline API Endpoint Inventory & V12 Classification

| Baseline Route | Method(s) | V12 Classification | Key V12 Change |
|---|---|---|---|
| `/`, `/index.html` | `GET` | **KEEP (Hardened)** | Served through Worker (`run_worker_first = true`) with strict CSP + security headers; factual copy. |
| `/login`, `/login.html`, `/register` | `GET` | **KEEP (Hardened)** | CSP-clean, `Cache-Control: no-store`, email verification/reset & safe OAuth linking UI. |
| `/app`, `/app/*`, `/app.html`, `/dashboard`, `/console` | `GET` | **KEEP (Hardened)** | Case-insensitive canonical & alternate route guard + `no-store` + strict CSP. |
| `/admin`, `/admin/*`, `/admin.html` | `GET` | **KEEP (Hardened)** | Case-insensitive route guard, escaped 403 HTML (`X02`), `no-store`, strict CSP. |
| `/api/public/summary` | `GET` | **CHANGE** | Removes simulated fleet status; reports truthful platform scope, pricing in cents/USD, and observed capacity. |
| `/api/auth/me` | `GET` | **KEEP (Hardened)** | Reads hashed session only; returns `email_verified`, `stepup_verified`, and linked identities summary. |
| `/api/auth/register` | `POST` | **CHANGE** | Creates unverified `email` identity + hashed single-use `verify_email` token; blocks protected mutations until verified (`A01`). |
| `/api/auth/verify-email`, `/api/auth/resend-verification` | `POST` | **NEW (V12)** | Single-use hashed token verification & non-enumerating resend (`A01`, `A06`). |
| `/api/auth/password-reset/request`, `/api/auth/password-reset/confirm` | `POST` | **NEW (V12)** | Non-enumerating reset flow; revokes ALL user sessions on password reset (`A04`, `A06`). |
| `/api/auth/login` | `POST` | **CHANGE** | Versioned PBKDF2-SHA256 (`100,000` iterations, auto-rehash legacy V11), hashed session rotation, fail-closed rate limit. |
| `/api/auth/google/start`, `/callback` | `GET` | **CHANGE** | PKCE (`S256`), browser-bound single-use `oauth_states`, immutable `sub`, `email_verified === true`, collision-safe linking (`A02`, `A03`). |
| `/api/auth/github/start`, `/callback` | `GET` | **CHANGE** | PKCE (`S256`), immutable numeric `id` (never `login`), verified primary email (rejects synthetic `@users.noreply.github.com`), collision-safe linking (`A02`, `A03`). |
| `/api/auth/link/confirm`, `/api/auth/identities/unlink` | `POST` | **NEW (V12)** | Explicit identity linking with fresh auth & session revocation on unlink (`A02`, `A04`). |
| `/api/auth/logout`, `/api/auth/logout-all` | `POST` | **KEEP / NEW** | Revokes current hashed session or all sessions for user (`A05`). |
| `/api/webhooks/dodopayments` | `POST` | **CHANGE** | Raw-byte `whsec_` verification, append-only `payment_events`, canonical `reconcileDodoPayment`, refund/dispute handling (`P01`–`P08`). |
| `/api/v1/ci/release`, `/api/v1/ci/status` | `POST`, `GET` | **CHANGE** | Scoped `gt_live_` keys (`ci:release`, `ci:read`), no cross-tenant admin privilege inheritance, immutable `app_releases`, `Idempotency-Key` conflict detection (`S02`, `B04`). |
| `/api/app/dashboard` | `GET` | **CHANGE** | Paginated, evidence-derived aggregates, `null` metrics (`not_measured`), separate automated runs vs human enrollments, legacy provenance labels (`E06`–`E09`, `B05`). |
| `/api/app/parse-config`, `/api/app/campaigns` | `POST` | **CHANGE** | Strict JSON/size validation, immutable releases, zero prefilled fictional production answers. |
| `/api/app/checkout/dodo`, `/api/app/checkout/verify` | `POST` | **CHANGE** | Durable pending order before Dodo API call, integer cents, canonical reconciliation (never trusts client `payment_id`/`status`), atomic fulfillment (`P01`–`P09`). |
| `/api/app/preflight` | `POST` | **CHANGE** | Distinguishes HTTP reachability from closed-track readiness (`404` -> `not_listed_or_unverified` / `unknown`, `E04`). |
| `/api/app/launch` | `POST` | **CHANGE** | Entitlement-gated, idempotent; queues pending `qa_jobs` only—NEVER marks `verified`, `opted_in`, or Day 1 (`E01`–`E03`). |
| `/api/app/api-keys` | `POST`, `DELETE` | **CHANGE** | Explicit scopes (`ci:release`, `ci:read`), optional `campaign_id`, bounded `expires_at`, revoke/rotate (`S02`). |
| `/api/admin/stepup` | `POST` | **NEW (V12)** | Fresh admin step-up verification (or verified Cloudflare Access JWT when configured, fail-closed) (`A04`). |
| `/api/admin/overview` | `GET` | **CHANGE** | Paginated, redacted, real `registered_devices`, `qa_jobs`, `discrepancy_report`, `legacy_quarantine`, boolean secret presence (`B05`, `P09`). |
| `/api/admin/users/role` | `POST` | **CHANGE** | Requires step-up, blocks self-elevation & last-admin demotion, revokes all target sessions (`A04`). |
| `/api/admin/campaigns/action` | `POST` | **CHANGE** | Removes `advance_day` (`403 UNSUPPORTED_SYNTHETIC_EVIDENCE`, `E10`); replaces `waive_payment` with audited `admin_waiver` entitlement requiring step-up + reason (`P10`). |
| `/api/admin/devices`, `/api/admin/jobs/action`, `/api/admin/settings`, `/api/admin/dodo/sync` | `POST` | **CHANGE** | Step-up protected device approval/revocation, dead-letter job retry, safe non-secret settings. |
| `/api/worker/poll`, `/complete`, `/heartbeat` (v1) | `GET`, `POST` | **DEPRECATED / BLOCKED** | Returns `426 Upgrade Required` (`LEGACY_PROTOCOL_DISABLED`)—zero insecure fallback (`Q09`). |
| `/api/worker/v2/heartbeat`, `/poll`, `/renew`, `/complete` | `POST` | **NEW (V12)** | Per-device credentials, canonical v2 HMAC (method+path+sorted query+body hash+timestamp+nonce), atomic nonce table, atomic conditional job leasing, bound completion (`Q01`–`Q09`). |

## 4. Redacted Legacy Tracked PII / Sensitive Path Inventory (Git Tree)
Observed in baseline commit `1ad9e911dbf014e109465f1928dd8d62cb9b1467` (introduced in `ed56a63` and subsequent V9–V11 commits; **values redacted**):
1. `config.json` — Tracked runtime config file containing personal account/app parameters.
2. `reports/2026-11-24/proof_01_<redacted_email_1>.png` & `reports/2026-11-24/proof_01_<redacted_email_2>.png` — Tracked screenshots with personal email addresses embedded in filenames and imagery.
3. `reports/2026-11-24/summary.json`, `summary.md`, `tester_01.png`, `reports/campaign_db.json`, `reports/dashboard.html`, `reports/production_access_answers.md`, `reports/blueprints/*` — Tracked local run artifacts and synthetic/legacy reports.
4. `schema.sql` — Legacy seed SQL containing personal account emails, fake paid order seed, and physical device serial.
5. `src/worker.js` — Legacy hardcoded admin email/GitHub login allowlists and hardcoded physical device serial.
6. `README.md` — Legacy operational instructions referencing physical device serial and destructive remote `schema.sql` execution.

> **Remediation Split:** V12 removes `reports/` and `config.json` from HEAD via `git rm`, adds them to `.gitignore`, and scrubs all hardcoded PII/serials from source/docs. Rewriting historical git commits (`git filter-repo`) and rotating any exposed secrets/credentials remain owner-led actions documented in `docs/v12/V12-SECURITY-REPORT.md`.

## 5. Isolated Baseline Reproduction Suite
All P0/P1 baseline defects are deterministically reproduced against commit `1ad9e911dbf014e109465f1928dd8d62cb9b1467` in memory (using synthetic fixtures only) via:
```bash
npm run test:baseline
```
See `test/wp0_baseline_repro.test.mjs`.
