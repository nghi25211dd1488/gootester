# GOOtester V12-A Revision 2 — Security & Threat Verification Report (`docs/v12a/SECURITY_REPORT.md`)

- **Audited Baseline:** `1ad9e911dbf014e109465f1928dd8d62cb9b1467`
- **Branch / PR:** `fix/v12-security-data-integrity` (`PR #1`)
- **Verification Scope:** Static lint/CSP/XSS/secret scanner (`scripts/lint_and_scan.mjs`), local D1 (`node:sqlite`) integration/concurrency/security suites, fake-ADB Python runner tests, and local Headless Chrome CDP verification.

---

## 1. P0 Finding Root-Cause Closure Summary

| Finding | Severity | Baseline Root Cause | V12-A Rev 2 Structural Closure | Verification Coverage |
|---|---|---|---|---|
| **P0-01** Identity Pre-Hijack & Hardcoded Admin | Critical | Unverified local credentials survived OAuth email merge; hardcoded admin allowlists. | Separated `user_identities` (`UNIQUE(provider, provider_subject)`), unverified blocked `403`, PKCE `S256` + single-use browser-bound `oauth_states`, explicit collision link confirmation (`POST /api/auth/link/confirm`) requiring fresh auth + revoking all sessions, hashed `gts_` cookies, step-up RBAC + last-admin guard, zero hardcoded admin emails. | `A01`–`A06`, `AUTH-01`–`AUTH-17`, `S01`–`S02` |
| **P0-02** Stored XSS & Permissive CSP | Critical | Raw `innerHTML` interpolation, inline scripts/styles/handlers, unescaped 403 HTML, third-party email avatars. | `escapeHtml()` on 403 HTML, zero `innerHTML`/inline scripts/styles/events enforced by `lint_and_scan.mjs`, strict CSP (`default-src 'self'; script-src 'self'; object-src 'none'; frame-ancestors 'none'`), local initials avatar badges, URL allowlist sanitization (`safeHref`). | `X01`–`X03`, `SEC-07`, `SEC-08` |
| **P0-03** Payment Mismatch, Race & Fake Waiver | Critical | Unverified signatures, missing metadata/amount/env binding, read-before-write fulfillment race, waiver wrote fake paid order. | Raw-byte `whsec_` HMAC over bounded body, `payment_events` inbox with digest conflict detection (`409 EVENT_DIGEST_MISMATCH`), immutable order/terms snapshots, client price override rejection (`422`), checkout idempotency (`409` on tier change), atomic `DB.batch` single fulfillment (`20` parallel races -> `1` grant), `staging` hard-capped to `test`, audited `admin_waiver` separate from revenue, maintenance pause durable inbox (`503`). | `P01`–`P10`, `PAY-01`–`PAY-26`, `OPS-02`, `OPS-03` |
| **P0-04** Fake Launch Proof & 404 Readiness | Critical | Launch fabricated Day 1 `verified` check-ins and `opted_in`; Play HTTP 404 claimed closed track ready. | Entitled idempotent launch creates `queued` job / `recruiting` state only (`0` check-ins, `0` fake metrics); Play HTTP 404 strictly returns `reachability: 'not_publicly_reachable'`, `eligibility: 'unknown'`. | `E01`–`E04`, `CAM-01`–`CAM-06` |
| **P0-05** Phantom Fleet & Inflated Human Counts | Critical | Static `FLAGSHIP_FLEET_PROFILES` and single serial presented as live fleet & human testers. | `FLAGSHIP_FLEET_PROFILES` & hardcoded serial removed; observed `registered_devices` only; real consented `testers` table (`1 person = max 1 count`); **Capacity Sales Gate** blocks checkout (`409 INSUFFICIENT_VERIFIED_TESTER_CAPACITY`) when roster `< target_testers`; automated QA runs never increment human counts. | `E05`–`E06`, `CAM-07`–`CAM-10`, `QA-10` |
| **P0-06** Unsupported Reports & Synthetic Day Advance | Critical | Default `83.4 MB` / `4.2%` jank, fabricated production answers, admin `advance_day` forged progress. | `advance_day` permanently disabled (`403 UNSUPPORTED_SYNTHETIC_EVIDENCE`); `legacy_unverified` isolated & excluded from verified totals; nullable telemetry (`null` vs observed `0`); opt-out breaks continuous interval; replacement starts at day 0; separate `service_clock` vs `google_outcome`; evidence-linked immutable report versions with explicit data gaps. | `E07`–`E10`, `CAM-11`–`CAM-20`, `QA-01`–`QA-09` |
| **P0-07** Destructive Production Schema | Critical | `schema.sql` contained `13 DROP TABLE` statements and PII seeds; README recommended `--remote`. | Additive migrations `0001`, `0002`, `0003` with `0 DROP/TRUNCATE` enforced by linter; `PRAGMA foreign_keys = ON`; pre/post parity & quarantine (`legacy_quarantine` + `legacy_reconciliation`); isolated backup/restore rehearsal; `preflight_legacy.sql` read-only inventory. | `D01`–`D06`, `DATA-01`–`DATA-09` |

---

## 2. Application Security & Privacy Controls (`INV-01`, `INV-11`)
- **Strict Tenant Isolation (`SEC-01`, `SEC-02`, `QA-09`):** All customer `/api/app/*` and `/api/v1/ci/*` queries bind `user_id = principal.id` server-side; caller-supplied `user_id` is ignored; cross-tenant campaign/order/artifact/support reads/writes return `403`/`404` without data leakage.
- **CORS / CSRF (`SEC-03`, `SEC-04`, `B03`):** Exact configured origin allowlist; `localhost`/`127.0.0.1`/`*.workers.dev` stripped outside `local`/`test`; `Sec-Fetch-Site: cross-site` and `Origin: null` denied; cookie-authenticated mutations require trusted Origin.
- **Atomic Fail-Closed Rate Limiting (`SEC-05`, `SEC-06`, `B02`):** Single atomic SQLite `INSERT ... ON CONFLICT DO UPDATE ... RETURNING` bucket counter tested under 20 parallel requests and simulated DB outage (`503 RATE_LIMITER_UNAVAILABLE`).
- **Redacted Secret & PII Hygiene (`SEC-09`, `S03`):** `scripts/lint_and_scan.mjs` scans all tracked text files (self-inclusive) for secret patterns, non-allowlisted email domains, prohibited tracked paths (`reports/`, `config.json`, `.env*`), and SHA-256 digests of legacy personal identifiers.

---

## 3. Residual Risks & External Gates
1. **Git History Scrubbing (`O07`):** Legacy PII removed from HEAD; rewriting git history (`git filter-repo`) and rotating any previously exposed credentials require explicit owner action.
2. **External Identity / Email / Staging Verification (`O04`, `O05`, `OPS-07`):** OAuth token exchange and email delivery hooks are tested with local deterministic fixtures; live staging callbacks and transactional email transport require owner provisioning.
3. **Dodo Live/Sandbox Vendor Contract Verification (`O03`, `OPS-06`):** Tax-inclusive/discount gross amount behavior and live/sandbox product mappings require owner sandbox execution before live billing enablement.
4. **Physical Hardware QA Smoke (`O06`, `H07`, `QA-11`):** Fake-ADB runner tests verify parsing and safety boundaries locally; physical device smoke requires owner-authorized dedicated device/app scope.
5. **Commercial Human Tester Supply (`O01`, `OPS-08`):** Capacity Sales Gate safely blocks checkout when real consented roster `< target_testers`; real-world tester consent onboarding is a business launch gate outside code.
