# GOOtester V12-A Revision 2 — Architectural Decision Register (ADRs)

| ADR | Topic | Affected Invariants | Owner Approval Required | Status |
|---|---|---|---|---|
| ADR-001 | Zero-dependency Node.js `node:test` + `node:sqlite` LocalD1 harness + Python `unittest` | INV-09, INV-10 | No (engineering default) | Approved |
| ADR-002 | Modular Cloudflare Worker + D1 architecture (`src/worker.js` + `src/lib/*.js`) without infrastructure rewrite | INV-01..INV-12 | No (engineering default) | Approved |
| ADR-003 | Dual-compatible V12-A Rev 2 response envelope `{ok:true, data, meta:{request_id, as_of, next_cursor?}}` retaining accurate top-level compatibility fields | INV-01, INV-12 | No (engineering default) | Approved |
| ADR-004 | Additive migration `0003_v12a_rev2_domain_contracts.sql` preserving all V11 + V12 Rev 1 tables without destructive DDL | INV-10 | No (local/branch); Yes for prod (`O09`) | Approved (local) / Pending (`O09`) |
| ADR-005 | Capacity Sales Gate (`INV-05`): fail closed (`409 INSUFFICIENT_VERIFIED_TESTER_CAPACITY`) when consented human roster `< target_testers` | INV-03, INV-05, INV-12 | Yes for commercial supply (`O01`) | Enforced in code / Pending (`O01`) |
| ADR-006 | Contractual Plan Snapshot (`terms_version = 'v12a-rev2-2026-11-24'`, `price_cents`, `target_testers`, `service_days`, `buffer_days`) immutable on order creation | INV-03, INV-10 | Yes for final commercial terms (`O02`) | Enforced in code / Pending (`O02`) |
| ADR-007 | Strict Individual Tester Continuity (`INV-06`) & Independent Clocks (`service_clock` vs `google_outcome`) | INV-05, INV-06, INV-12 | Yes for service-start policy (`O02`) | Enforced in code / Pending (`O02`) |
| ADR-008 | Checkout Idempotency (`Idempotency-Key` replay / `409` payload mismatch) + Client Price/Currency Override Rejection (`422`) + Event Digest Mismatch Conflict (`409`) | INV-03 | Yes for live Dodo mapping (`O03`) | Enforced in code / Pending (`O03`) |
| ADR-009 | Region-compatible tester assignment (developer-selected target countries; zero forced "All countries" requirement) | INV-05, INV-12 | No (core product contract) | Approved |
| ADR-010 | Operator-managed real human tester roster MVP (`GET/POST /api/admin/testers`, `assignments`, `observations`) with pseudonymous customer-facing aliases | INV-05, INV-11 | Yes for real consent process (`O01`, `O07`) | Enforced in code / Pending (`O01`, `O07`) |
| ADR-011 | Refund & Retest Case Management with step-up finance approval and provider execution gating (`refund_pending` until provider confirms) | INV-03, INV-12 | Yes for refund policy & provider execution (`O02`, `O03`) | Enforced in code / Pending (`O02`, `O03`) |
| ADR-012 | Explicit Runtime Capability Feature Flags failing closed when dependencies/capacity are absent | INV-11, INV-12 | Yes for production enablement (`O09`) | Enforced in code / Pending (`O09`) |

---

## Detailed ADR Summaries

### ADR-001 — Deterministic Local D1 Runtime Harness
- **Problem:** Cloudflare Workers + D1 require real SQLite constraint enforcement (`PRAGMA foreign_keys = ON`, `CHECK`, `UNIQUE`, transactional `.batch()`) in offline/CI environments without remote D1 mutations.
- **Decision:** Keep zero external npm dependencies (`package-lock.json` locked with 0 vulnerabilities) and run all SQLite/D1 tests against real `node:sqlite` (`DatabaseSync`) wrapped in `test/helpers/local_d1.mjs` (`LocalD1Database`) executing actual `src/worker.js` `fetch()` handlers.
- **Risk & Mitigation:** Subtle Cloudflare D1 edge semantics vs local SQLite must still be rehearsed in isolated staging (`OPS-05` / `C04` remains `BLOCKED` until owner provisions staging D1).

### ADR-003 — Canonical V12-A Rev 2 Response Envelope with Accurate Compatibility Adapter
- **Problem:** `08_API_AND_FRONTEND_BRIDGE.md` requires `{ok:true, data:<typed DTO>, meta:{request_id, as_of, next_cursor?}}` and `{ok:false, error:{code, message, request_id, field_errors?}}`, while standalone Rev 1 UI and 82 Rev 1 regression tests also read accurate top-level properties.
- **Decision:** Emit `{ ok: true, data: <typedDTO>, meta: { request_id, as_of, next_cursor? }, request_id, ...compatibleTopLevelFields }` on V12 endpoints, documenting all fields in `docs/openapi.v12.json` and `docs/v12a/API_CONTRACT.openapi.json`. Zero inaccurate or synthetic fields are ever retained.

### ADR-005 — Capacity Sales Gate & Post-Payment Shortfall Protection
- **Problem:** Selling `$14/$24/$49` plans (`12/15/25` target humans) when real consented human supply is unavailable fabricates service obligations.
- **Decision:** Compute real available consented human supply minus active reservations/assignments via `getPlanAvailability(env)`. Expose `purchasable` and `capacity_status` per plan in `/api/public/summary`. Block `POST /api/app/checkout/dodo` with `409 INSUFFICIENT_VERIFIED_TESTER_CAPACITY` when supply `< target_testers`. Hold temporary reservation on checkout; if capacity disappears before settlement completes, keep the paid order and entitlement intact and mark fulfillment `blocked_shortfall` with operator alert rather than creating phantom assignments.

### ADR-007 — Continuity & Three Independent Clocks
- **Problem:** Conflating checkout time, automated device runs, and Play Console 14-day opt-in eligibility misleads developers and violates Google Play policy.
- **Decision:** Track (1) `service_clock` (starts only on explicit setup-ready + recruitment-start event, never at checkout), (2) `human_summary` (observed consented humans with individual intervals broken by any `opt_out` event; replacements start fresh at day 0), and (3) `google_outcome` (reported/verified Play Console status with mandatory source & timestamp).
