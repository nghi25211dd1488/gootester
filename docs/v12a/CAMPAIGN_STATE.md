# GOOtester V12-A Revision 2 — Campaign State Machine, Clocks & Human Testing (`docs/v12a/CAMPAIGN_STATE.md`)

## 1. Independent State Dimensions (`contracts/state_transitions.csv`)
GOOtester Revision 2 prohibits overloading a single `campaigns.status` field to represent payment, setup, recruitment, QA runs, and Google approval simultaneously. Each dimension transitions independently through authoritative domain guards and records an append-only event in `campaign_events`:

| Dimension | Valid States | Key Guard / Invariant |
|---|---|---|
| **Order** | `created`, `checkout_pending`, `awaiting_payment`, `provider_unknown`, `paid` (`paid_verified`), `failed`, `canceled`, `expired`, `review_required` | Immutable plan snapshot + `terms_version`; verified Dodo settlement only (`INV-03`). |
| **Entitlement** | `none`, `active`, `partially_refunded`, `refunded`, `disputed`, `revoked` | Unique per order & campaign; `admin_waiver` separate from revenue (`INV-03`, `INV-04`). |
| **Capacity Reservation** | `held`, `committed`, `expired`, `released`, `blocked_shortfall` | Verified consented human supply checked before checkout (`INV-05`); shortfall after payment preserves paid order (`blocked_shortfall`). |
| **Setup** | `missing`, `attested`, `ready_for_recruitment`, `review_required` | Canonical `https://play.google.com/apps/testing/{pkg}`; Play HTTP 404 is reachability only (`eligibility: unknown`); target countries selected by developer (zero forced "All countries"). |
| **Campaign Delivery** | `draft`, `awaiting_payment`, `onboarding`, `blocked_capacity`, `recruiting`, `ongoing`, `queued`, `awaiting_device_capacity`, `review_required`, `service_window_ended`, `completed` | Launch requires active entitlement + setup + idempotency; never fabricates Day 1 check-ins (`INV-04`, `INV-12`). |
| **Tester Assignment** | `invited`, `accepted`, `declined`, `opt_in_reported`, `active_observed`, `opted_out_reported`, `withdrawn`, `ended`, `review_required` | `UNIQUE` active assignment per `(campaign_id, tester_id)` (`1 person = max 1 count`, `INV-05`). |
| **Google Outcome** | `not_reported`, `reported_submitted`, `reported_approved`, `reported_rejected` | Append-only `google_outcomes` with mandatory source & `observed_at`; NEVER inferred from elapsed days or QA runs (`INV-06`, `INV-12`). |
| **Support / Refund / Retest** | Support: `open`, `in_review`, `resolved`, `closed`; Refund: `requested`, `approved`, `refund_pending`, `refunded`, `partially_refunded`, `denied`; Retest: `requested`, `approved`, `scheduled`, `ongoing`, `completed`, `denied` | Linked to original `order_id`/`campaign_id`; retest creates separate attempt without fake paid order; refunds never delete historical QA/human evidence (`INV-03`, `INV-08`). |

---

## 2. Three Independent Clocks (`INV-06`, `06_CAMPAIGN_AND_HUMAN_TESTING.md`)
1. **`service_clock` (Contractual Service Window):**
   - `started_at` is `null` at checkout and during `setup_pending`.
   - Starts **only** when setup is confirmed ready AND actual recruitment/delivery start is recorded in `service_windows`.
   - Tracks `service_end_at` (`+14d` basic/standard, `+21d` premium), `buffer_end_at` (`+0d`/`+2d`/`+3d`), `extensions[]`, `elapsed_days|null`, and `as_of`.
2. **Observed Human Participation (`HumanSummary`):**
   - Strictly computed from consented real `testers`, `tester_assignments`, and `tester_optin_events` (NEVER from automated `qa_runs` or `registered_devices`).
   - **Continuity Rule (`INV-06`):** An `opt_out` observation immediately breaks that tester's continuous interval. Rejoining starts a fresh interval from day 0; prior disjoint intervals are never combined. A replacement tester starts at day 0 and never inherits a withdrawn tester's elapsed days. Missing observation ranges surface explicit gaps (`missing_evidence_reason`).
3. **`google_clock` / `google_outcome` (Independent Store Eligibility):**
   - Only populated from customer-reported or operator-verified Play Console outcomes (`POST /api/app/campaigns/:id/google-outcome`) with explicit provenance (`customer_reported` / `operator_verified`).
   - Defaults to `state: "not_reported"`, `reported_consecutive_days: null`, guidance `"Check Play Console directly"`.

---

## 3. Retired Legacy Controls (`INV-12`, `CAM-18`, `E10`)
- `POST /api/admin/campaigns/action` with `action: "advance_day"` permanently returns `403 UNSUPPORTED_SYNTHETIC_EVIDENCE` with zero DB mutation and records an audit event.
- `action: "dispatch_p780"` permanently returns `403 HARDCODED_DEVICE_DISPATCH_DISABLED`.
