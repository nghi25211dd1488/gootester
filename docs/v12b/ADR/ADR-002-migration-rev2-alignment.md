# ADR-002: Additive V12-B Migration Numbering (`0004`) and V12-A Rev 2 Alignment

- **Status**: Accepted
- **Date**: 2026-11-24
- **Author**: `uxb-lead`

## Context
Owner issued `GOOtester-V12A-Engineering-Kit` (Revision 2), which supersedes conflicting mockup details and introduces `migrations/0003_v12a_rev2_domain_contracts.sql` on `fix/v12-security-data-integrity` alongside invariants `INV-01`–`INV-12` (including `INV-05` verified human tester capacity gate before sales, `INV-06` continuity break on opt-out & replacement Day 0 reset, service clock separation from Google Play clock, and no forced all-countries selection).

## Decision
1. **Migration Numbering (`0004_v12b_ops_support_feedback.sql`)**:
   - Number the V12-B additive migration `0004_v12b_ops_support_feedback.sql` so it merges cleanly without filename or ledger collision alongside V12-A Rev 2's `0003_v12a_rev2_domain_contracts.sql`.
2. **Capacity Sales Gate (`INV-05`)**:
   - `/api/public/summary` computes real consented available human tester counts and returns `purchasable: boolean`, `available: boolean`, and `block_reason: "INSUFFICIENT_VERIFIED_TESTER_CAPACITY" | null` per tier (`basic` 12, `standard` 15, `premium` 25).
   - Public Pricing (`P02`) and Customer Plan Selection (`C03`) disable purchase CTAs whenever `purchasable === false` and render truthful capacity-blocked explanations.
3. **Continuity, Clock Separation & Region Compatibility (`INV-06`)**:
   - `HumanTestingSummary` separates `service_clock` (`started_at`, `elapsed_days`, never started at checkout) from `google_reported_consecutive_days` and includes `continuity_policy_note` stating opt-out breaks continuous intervals and replacements start at Day 0.
   - Setup flow (`C06`, `A05`) never mandates "All countries"; developers choose their own target regions.
4. **Compatibility Envelope**:
   - All V12-B endpoints use structured `{ ok: true, ... }` and `{ ok: false, error: { code, message, request_id, field_errors? } }` envelopes with `as_of` UTC ISO-8601 timestamps and minor-unit integer currency amounts.
