# GOOtester V12 — Traceability & Official Vendor Documentation References (`WP0`)

## 1. Official Vendor & Platform Documentation Verified (Access Date: `2026-11-24`)

All third-party protocol fields, limits, and semantics used in GOOtester V12 were checked against official documentation on `2026-11-24` (no vendor field semantics assumed):

| Vendor / Platform | Official Documentation Reference | Access Date | Key Contract / Constraint Applied in V12 |
|---|---|---|---|
| **Dodo Payments** | Checkout Sessions, Payments API & Webhooks (`https://docs.dodopayments.com/`) & Standard Webhooks Specification (`https://www.standardwebhooks.com/`) | `2026-11-24` | Hosted checkout via `/checkouts` returning `checkout_url`; webhooks follow Standard Webhooks (`webhook-id`, `webhook-timestamp`, `webhook-signature`, `whsec_` base64 signing key over `${webhook_id}.${webhook_timestamp}.${raw_body}`). Fulfillment MUST rely on authoritative settlement (`payment.succeeded` / server-side `/payments/{id}` `status === "succeeded"`), NOT browser return URLs or `checkout.completed` alone. Handles `refund.succeeded` and dispute events. |
| **Cloudflare Workers & D1** | Cloudflare Workers Static Assets `run_worker_first` (`https://developers.cloudflare.com/workers/static-assets/routing/`), Cloudflare D1 Migrations & Batching (`https://developers.cloudflare.com/d1/`), Workers Web Crypto API (`https://developers.cloudflare.com/workers/runtime-apis/web-crypto/`) | `2026-11-24` | `run_worker_first = true` routes all requests through Worker before static assets so auth/CSP cannot be bypassed. D1 supports transactional `env.DB.batch([...])` and file-based `migrations/`. **Critical Runtime Limit:** Cloudflare Workers production Web Crypto PBKDF2 enforces a hard cap of **100,000 iterations** (higher values fail with `NotSupportedError` on edge); V12 versions KDF as `pbkdf2_sha256$v2$100000$<salt>$<hash>`. |
| **Google OAuth 2.0 / OpenID Connect** | Google Identity OpenID Connect & OAuth 2.0 (`https://developers.google.com/identity/protocols/oauth2/openid-connect`) | `2026-11-24` | `sub` is the unique, immutable user identifier (used as `user_identities.provider_subject`); `email_verified` boolean must be strictly `true` before treating email as verified; supports RFC 7636 PKCE (`S256`). |
| **GitHub OAuth Apps** | GitHub REST API Users & Emails / OAuth PKCE (`https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps`) | `2026-11-24` | Numeric `user.id` from `GET /user` is immutable (never use mutable `user.login` as identity key); `user:email` scope + `GET /user/emails` provides `primary` & `verified` flags; synthetic `@users.noreply.github.com` is rejected as email-ownership proof for account linking; supports PKCE `S256`. |
| **Google Play Console Closed Testing** | Google Play Console Help — Testing requirements for new personal developer accounts (`https://support.google.com/googleplay/android-developer/answer/14151465`) | `2026-11-24` | Personal developer accounts created on or after Nov 13, 2023 must run a closed test with at least **12 unique testers opted in continuously for at least 14 days**, followed by manual review of production access application by Google. Automated device runs do NOT satisfy human closed-testing participation and approval is never guaranteed. |

## 2. Acceptance Matrix Coverage Plan (All 68 IDs)

| Category | IDs | Count | Primary Work Package | Planned Test Suite(s) | Notes |
|---|---|---|---|---|---|
| Auth & Identity | `A01`–`A06` | 6 | WP2 + WP7 | `test/wp2_wp3_auth_payments.test.mjs`, `test/wp7_full_integration_e2e.test.mjs` | Synthetic accounts, mocked Google/GitHub OAuth |
| XSS & CSP | `X01`–`X03` | 3 | WP2 + WP6 + WP7 | `scripts/lint_and_scan.mjs`, `test/wp6_xss_csp_ui.test.mjs`, `test/wp7_full_integration_e2e.test.mjs` | Static scan + safe DOM + HTTP header/403 tests |
| Authz, Keys & PII | `S01`–`S03` | 3 | WP2 + WP7 | `scripts/lint_and_scan.mjs`, `test/wp2_wp3_auth_payments.test.mjs`, `test/wp7_full_integration_e2e.test.mjs` | Route variants, scoped `gt_live_` keys, redacted scan |
| Payment Integrity | `P01`–`P10` | 10 | WP3 + WP7 | `test/wp2_wp3_auth_payments.test.mjs`, `test/wp7_full_integration_e2e.test.mjs` | Deterministic Dodo fake provider + concurrency race |
| DB Migrations | `D01`–`D06` | 6 | WP1 + WP7 | `test/wp1_migrations.test.mjs`, `scripts/migrate_reconcile.mjs` | Local SQLite V11->V12 migration, quarantine, restore |
| QA Evidence | `E01`–`E10` | 10 | WP4 + WP7 | `test/wp4_wp5_evidence_queue.test.mjs`, `test/wp7_full_integration_e2e.test.mjs` | No fake verified states; human vs automated split |
| Hardware Runner | `H01`–`H06` | 6 | WP5 | `tests_py/test_agent_v12.py` | Fake ADB subprocess runner + fixture telemetry |
| Physical Smoke | `H07` | 1 | WP5 (Conditional) | **BLOCKED** (requires separate owner device/app authorization) | Honestly marked `BLOCKED`, never faked |
| Queue & HMAC v2 | `Q01`–`Q09` | 9 | WP5 + WP7 | `test/wp4_wp5_evidence_queue.test.mjs`, `tests_py/test_agent_v12.py`, `test/wp7_full_integration_e2e.test.mjs` | Shared JS/Python canonical vectors + concurrency |
| API Contracts | `B01`–`B06` | 6 | WP2/4/6/7 | `test/wp2_wp3_auth_payments.test.mjs`, `test/wp4_wp5_evidence_queue.test.mjs`, `test/wp7_full_integration_e2e.test.mjs` | Error envelope, fail-closed RL, CORS/CSRF, CI idempotency |
| Frontend UX & A11y | `U01`–`U03` | 3 | WP6 + WP7 | `test/wp6_xss_csp_ui.test.mjs`, local headless Chrome viewport captures | Synthetic fixtures, 320–1280px, truthful states |
| CI & Governance | `C01`–`C03`, `C05` | 4 | WP0 + WP7 | GitHub Actions `.github/workflows/ci.yml`, `npm run test:all`, `docs/v12/*` | Clean checkout, env guard, full review package |
| Staging Rehearsal | `C04` | 1 | WP7 (Conditional) | **BLOCKED** (requires owner-provisioned isolated staging Worker/D1) | Honestly marked `BLOCKED`, never faked |
| **Total** | **68 IDs** | **68** | WP0–WP7 | Full local/CI verification: **66 runnable**, **2 conditional (`H07`, `C04`)** | Final counts verified in `V12-RELEASE-REPORT.md` |
