# GOOtester V12-A Revision 2 — Schema Map (`SCHEMA_MAP.md`)

- **Branch:** `fix/v12-security-data-integrity`
- **Migrations:**
  - `migrations/0001_v11_baseline_safe.sql` (V11 safe non-destructive baseline)
  - `migrations/0002_v12_security_evidence_expand.sql` (V12 Rev 1 additive security, payment, evidence & queue expansion)
  - `migrations/0003_v12a_rev2_domain_contracts.sql` (V12-A Rev 2 human closed-testing, capacity gate, snapshots, outcomes, support, refunds/retests)
- **Canonical Fresh Schema:** `schema.sql` (zero destructive `DROP TABLE` / `TRUNCATE TABLE`, zero real PII/serials/seeds)
- **Local Synthetic Seed (explicit local/test ONLY):** `migrations/seed_local_synthetic.sql`

## 1. Migration 0003 New Domain Tables (13 Additive Tables)

| Table | Purpose | Key Constraints & Invariants |
|---|---|---|
| `applications` | Owner-scoped Android app identity | `UNIQUE(user_id, package_id)`, `all_countries_required INTEGER DEFAULT 0 CHECK IN (0,1)`, `allowed_countries_json` (no forced all-countries) |
| `plan_snapshots` | Immutable contractual pricing/terms snapshot at order creation (`INV-03`) | `tier IN ('basic','standard','premium')`, `amount_minor > 0`, `target_testers > 0`, `service_days > 0`, `buffer_days >= 0`, `terms_version` |
| `testers` | Real consented human tester roster (`INV-05`) | `status IN ('active','paused','withdrawn')`, `consent_state IN ('pending','consented','revoked')`, `identity_verified IN (0,1)`, `identity_fingerprint_hash`, `regions_json`, `capacity_limit CHECK(1..20)`, `provenance IN ('operator_verified','tester_self_enrolled','synthetic_local_test','legacy_unverified')` |
| `capacity_reservations` | Atomic temporary hold / committed / shortfall capacity record (`INV-05`) | `order_id UNIQUE REFERENCES payment_orders(id)`, `status IN ('held','committed','expired','released','blocked_shortfall')`, `reserved_humans > 0`, `shortfall_count >= 0` |
| `service_windows` | Contractual service clock separated from Google Play outcome (`INV-04`, `INV-06`) | `UNIQUE(campaign_id, attempt_no)`, `CHECK(started_at IS NULL OR (setup_ready_at IS NOT NULL AND recruitment_started_at IS NOT NULL))`, `retest_case_id` links Attempt 2+ without duplicating orders |
| `tester_assignments` | Real human assignment per campaign attempt (`INV-05`, `INV-06`) | `UNIQUE(campaign_id, attempt_no, tester_id)` (1 person = max 1 count per campaign attempt), `replaced_assignment_id` tracks replacement starting fresh at Day 0 |
| `tester_optin_events` | Append-only opt-in / opt-out / participation / feedback observations (`INV-06`, `INV-08`) | `event_type IN ('invited','accepted','declined','opt_in','opt_out','participation','feedback','review_note')`, `source` distinguishes `tester_self_report` vs `verified_source` vs `operator_observed`, `supersedes_event_id` for non-destructive corrections |
| `tester_feedback` | Structured real tester feedback linked to release and developer fix (`CAM-16`) | `assignment_id NOT NULL REFERENCES tester_assignments(id)`, `release_id`, `fix_release_id`, `issue_status IN ('open','acknowledged','fixed','wont_fix')`, `provenance <> 'legacy_unverified'` in verified reports |
| `google_outcomes` | Append-only independent Google Play outcome log (`INV-04`, `CAM-19`) | `state IN ('not_reported','reported_submitted','reported_approved','reported_rejected','more_testing_required','verified_outcome')`, `source`, `derived_from_service_clock = 0` |
| `support_cases` | Customer support cases including auto-opened shortfall & Google rejection cases | `category`, `status IN ('open','in_progress','waiting_customer','resolved','closed')`, `priority`, `campaign_id`, `order_id` |
| `support_messages` | Append-only customer/operator messages (`internal_only` flag for ops notes) | `case_id REFERENCES support_cases(id)`, `author_id`, `internal_only IN (0,1)` |
| `refund_retest_cases` | Audited refund & linked retest lifecycle (`PAY-24..26`, `CAM-20`) | `case_type IN ('refund','retest')`, `provider_refund_id UNIQUE`, `evidence_preserved = 1`, `linked_service_window_id`, `terms_version` |
| `report_versions` | Immutable versioned developer evidence reports (`CAM-15..17`) | `UNIQUE(campaign_id, version)`, `as_of`, `source_refs_json`, `structured_sections_json`, `markdown` |
| `campaign_events` | Append-only state transition audit trail across all dimensions | `dimension`, `from_state`, `to_state`, `actor_id`, `reason`, `request_id` |
| `idempotency_receipts` | Unified atomic idempotency receipts (`API`, `PAY`, `CAM`, `ADMIN`) | `UNIQUE(actor_scope, operation, key)`, `request_digest`, `status_code`, `response_json`, `expires_at` |

*(Plus additive columns via `scripts/migrate_reconcile.mjs` on `campaigns`, `payment_orders`, `campaign_entitlements`, `app_releases`, `payment_events`, and `qa_runs`: `application_id`, `plan_snapshot_id`, `terms_version`, `target_countries_json`, `setup_state`, `delivery_state`, `revision`, `target_testers_snapshot`, `service_days_snapshot`, `buffer_days_snapshot`, `request_key`, `request_hash`, `fulfillment_state`, `payload_sha256`.)*

## 2. Legacy Quarantine & Non-Promotion Map

- `legacy_unverified` rows in `daily_checkins`, `qa_runs`, `tester_nodes`, and `human_tester_enrollments` are NEVER deleted and NEVER promoted to verified evidence or verified human roster capacity.
- Legacy duplicate provider IDs, orphan campaign references, and anomalous rows are surfaced via `contracts/preflight_legacy.sql` and archived into `legacy_quarantine` with redacted JSON snapshots.
- Legacy raw session tokens are invalidated during `0001` backfill; only SHA-256 session hashes (`sessions.token_hash`) are accepted.
