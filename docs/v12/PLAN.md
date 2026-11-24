# GOOtester V12 — Execution Plan, Gates & Architecture Decisions (`WP0`)

## 1. Work Packages & Ownership Boundaries

| WP | Scope | Key Modules / Files | Verification Gate |
|---|---|---|---|
| **WP0** | Baseline confirmation, isolated failing repro fixtures, package manifest/lockfile, OpenAPI contract, CI scaffold, governance docs | `package.json`, `package-lock.json`, `scripts/lint_and_scan.mjs`, `test/wp0_baseline_repro.test.mjs`, `docs/v12/{BASELINE,PLAN,FINDINGS,TRACEABILITY}.md`, `docs/openapi.v12.json`, `.github/workflows/ci.yml`, `wrangler.toml`, `.gitignore`, `config.example.json`, `README.md` | **G0**: Baseline SHA confirmed, zero live touches, `test:baseline` deterministic. |
| **WP1** | Additive non-destructive D1 migrations, `legacy_unverified` provenance, deterministic backfill & reconciliation, backup/restore rehearsal | `migrations/0001_v11_baseline_safe.sql`, `migrations/0002_v12_security_evidence_expand.sql`, `migrations/seed_local_synthetic.sql`, `schema.sql`, `scripts/migrate_reconcile.mjs`, `test/helpers/local_d1.mjs`, `test/wp1_migrations.test.mjs` | **G1**: `D01`–`D06` PASS, zero `DROP TABLE` in deploy path, before/after checksums & totals reconciled. |
| **WP2** | Separated identities, verification/recovery tokens, OAuth PKCE/state/collision safety, hashed sessions, admin step-up, scoped API keys, strict CORS/CSRF, atomic fail-closed rate limit | `src/lib/crypto_utils.js`, `src/lib/auth_security.js`, `test/wp2_wp3_auth_payments.test.mjs` | **G2 (Auth)**: `A01`–`A06`, `S01`–`S03`, `B01`–`B03`, `B06` PASS. |
| **WP3** | Immutable integer-cent orders, raw-byte Dodo Standard Webhooks, shared canonical reconciliation, atomic single fulfillment, refund/dispute, audited admin waivers | `src/lib/payments_dodo.js`, `test/wp2_wp3_auth_payments.test.mjs` | **G2 (Payments)**: `P01`–`P10` PASS including concurrent webhook + browser verify race. |
| **WP4** | Evidence-driven campaign lifecycle, honest preflight, immutable `app_releases`, CI idempotency, strict `outcome` vs `evidence_status`, `null` unmeasured metrics, separate human enrollments, fact-based reporting | `src/lib/evidence_qa.js`, `test/wp4_wp5_evidence_queue.test.mjs` | **G3 (Evidence)**: `E01`–`E10`, `B04`–`B05` PASS, zero synthetic `verified` paths. |
| **WP5** | Hardware Worker Protocol `v2`, per-device credentials, JS/Python canonical signing + atomic nonce replay guard, atomic job leasing, bounded renewal, dead-letter watchdog, truthful Python ADB/runner/daemon | `src/lib/hardware_queue.js`, `agent/adb_core.py`, `agent/app_runner.py`, `agent/cloud_daemon.py`, `test/wp4_wp5_evidence_queue.test.mjs`, `tests_py/test_agent_v12.py` | **G3 (Queue/HW)**: `Q01`–`Q09`, `H01`–`H06` PASS; `H07` honestly `BLOCKED` pending owner physical device authorization. |
| **WP6** | Strict CSP (`script-src 'self'`), zero `innerHTML`/inline scripts/styles, safe DOM toolkit, truthful landing/login/console/admin UX, responsive `320`–`1280px` & keyboard a11y | `public/styles/editorial.css`, `public/js/{dom,index,login,app,admin}.js`, `public/{index,login,app,admin}.html`, `test/wp6_xss_csp_ui.test.mjs` | **G4 (UI/XSS)**: `X01`–`X03`, `U01`–`U03` PASS + synthetic browser viewport verification. |
| **WP7** | Central `src/worker.js` integration, tracked PII removal, full E2E suite across all 68 acceptance IDs, GitHub Actions CI run, 8 mandatory release deliverables & independent reviewer audit | `src/worker.js`, `test/wp7_full_integration_e2e.test.mjs`, `docs/v12/V12-*.{md,json}` | **G4 (Release)**: All local/CI mandatory gates PASS (`C01`–`C03`, `C05`), `H07`/`C04` documented `BLOCKED`, independent reviewer sign-off. **G5** remains owner-only. |

## 2. Architecture Decision Records (ADRs)

### ADR-001: Zero-Bloat Deterministic Test Runtime (`node:sqlite`, `node:test`, `unittest`)
- **Context:** Baseline lacked `package.json`, lockfile, and tests. Adding heavy Miniflare/Workerd binary toolchains creates offline/CI fragility and transitive vulnerability bloat.
- **Decision:** Build a thin D1-compatible adapter (`test/helpers/local_d1.mjs`) over Node 22.13+/24/25 built-in `node:sqlite` (`DatabaseSync` with `PRAGMA foreign_keys = ON` and transactional `.batch()`), executing real SQLite DDL, constraints, and queries with `node:test` and `python3 -m unittest`. Zero third-party npm runtime dependencies (`0 vulnerabilities`).
- **Limitation (Documented):** Local `node:sqlite` proves real SQLite relational/transactional semantics, but does not substitute for live Cloudflare Edge / D1 remote staging rehearsal (`C04`, marked `BLOCKED` until owner provisions staging resources).

### ADR-002: Cloudflare Workers Web Crypto PBKDF2 Iteration Ceiling (`100,000`)
- **Context:** Cloudflare Workers production Web Crypto (`crypto.subtle.deriveBits`) enforces a hard ceiling of `100,000` PBKDF2 iterations and throws `NotSupportedError` above that cap, whereas local runtimes accept higher values.
- **Decision:** Use versioned format `pbkdf2_sha256$v2$100000$<saltHex>$<hashHex>` with 128-bit random salt and 256-bit output, verifying legacy V11 `pbkdf2:100000:<hex>` hashes with automatic rehash on login. If Workers adds native Argon2id/scrypt in V13+, the `$v2$` prefix enables seamless forward migration.

### ADR-003: Worker Protocol `v2` Hard Cutover (No Insecure `v1` Fallback)
- **Context:** V11 `/api/worker/poll` (GET) used a shared secret, omitted query parameters and nonces from HMAC signing, and had non-atomic job claiming.
- **Decision:** Introduce `/api/worker/v2/{heartbeat,poll,renew,complete}` (all `POST`) with per-device secrets, canonical signing over `v2\n<deviceId>\n<ts>\n<nonce>\n<METHOD>\n<path>\n<sortedQuery>\n<bodySha256>`, and atomic `worker_nonces`. Legacy `/api/worker/*` v1 routes unconditionally return `426 Upgrade Required` (`LEGACY_PROTOCOL_DISABLED`) so no downgrade attack is possible.

### ADR-004: Strict Separation of Automated QA vs Human Closed-Testing Data
- **Context:** V11 conflated hardware runs, purchased plan slots, and human testers into one `tester_nodes` / `daily_checkins` pipeline and auto-wrote `verified` on launch.
- **Decision:** Store automated runs in `app_releases` -> `qa_jobs` -> `qa_runs` -> `qa_artifacts` (with independent `outcome` and `evidence_status`), and human participation strictly in `human_tester_enrollments` (with consent timestamp and provenance). Legacy records remain read-only with `provenance = 'legacy_unverified'` and are excluded from verified totals.

### ADR-005: `run_worker_first = true` + Strict CSP Enforcement
- **Context:** Partial path arrays in `wrangler.toml` risk route-casing or direct `.html` bypasses on static asset serving; inline scripts/styles blocked strict CSP.
- **Decision:** Set `run_worker_first = true` for all environments so every asset and API request passes through `src/worker.js` for canonical/case-insensitive route protection, `Cache-Control: no-store` on private pages, and strict `Content-Security-Policy` without `unsafe-inline` or `unsafe-eval`.

## 3. Immediate Production Containment Proposal (Owner Approval Only)
Because autonomous execution never mutates production, the following reversible containment actions are proposed for owner review if production is currently serving live traffic:
1. Enable a temporary maintenance / read-only checkout gate on production until V12 payment reconciliation (`P0-03`) and identity verification (`P0-01`) are deployed.
2. Disable public export/submission of V11 `buildProductionAnswersStructured()` templates and admin `advance_day` action (`P0-04`, `P0-06`).
3. Keep read-only access to truthful historical records and retain full `audit_logs` / `payment_orders` intact.
4. Rotate any credentials/secrets previously exposed in local environments or legacy git history, and schedule owner-approved `git filter-repo` cleanup after PR review.
