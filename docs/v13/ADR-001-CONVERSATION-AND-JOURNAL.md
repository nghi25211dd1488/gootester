# ADR-001: Conversational Workspace Persistence, Durable Event Journal & Action Engine

- **Status:** Accepted for Gate G1 / Implemented in Gate G2
- **Date:** 2026-11-26
- **Scope:** `migrations/0011_v13_conversational_workspace.sql`, `src/lib/workspace_v13.js`, `src/worker.js`
- **Invariants Covered:** `I01..I18`

---

## 1. Context & Problem Statement
GOOtester V13 replaces the default Customer Console UX at `dashboard.gootester.com` with a chat-first conversational operating workspace while preserving 100% of V12-A/B/C/D/E/F and V12.2 commerce/evidence/security invariants.

Inspecting baseline commit `c73a127` revealed three architectural gaps that prevent building V13 on top of existing read endpoints alone:
1. **Finite, Lossy Event Feed (`src/lib/webhooks_v12f.js:648-874`):** `getCampaignUnifiedEventsFeed` pulls capped windows (`LIMIT 30` sync/QA/checkins, `LIMIT 20` webhooks), performs cursor lookup inside that finite window, swallows source DB failures in `try/catch`, and emits a one-shot SSE text snapshot rather than a durable journal.
2. **No Durable Conversation / Receipt / Draft Layer:** Chat messages, per-thread monotonic sequences, read markers, safe workflow drafts, user workspace preferences (dark/light theme, reduced motion — required server-side since `localStorage`/`sessionStorage` are banned by `scripts/lint_and_scan.mjs`), and action execution receipts have no dedicated tenant-scoped tables.
3. **Bootstrap Priority Drift (`src/lib/commerce_v122.js:2960-3079`):** Default overview action can surface "Buy a plan" even for customers with active or completed campaigns; V13 requires strictly prioritized contextual guidance without default upselling active/completed customers.

---

## 2. Decisions

### Decision 1: Strictly Additive Schema (`migrations/0011_v13_conversational_workspace.sql`)
Add 7 tenant-scoped tables with `ON DELETE RESTRICT` foreign keys, bounded payload `CHECK` constraints, and zero destructive DDL (`I13`):
1. `workspace_threads`: One `account_guide` per user (`scope_id = 'account'`), one `campaign` thread per owned campaign (`scope_id = campaign_id`), one `support` thread per owned support ticket (`scope_id = ticket_id`), enforced by `UNIQUE(user_id, kind, scope_id)`. Carries `last_seq INTEGER NOT NULL DEFAULT 0` and `revision INTEGER NOT NULL DEFAULT 1`.
2. `workspace_messages`: Append-only message envelopes conforming to `contracts/message.schema.json` (`M01..M22`), bounded `LENGTH(safe_text) <= 8192` and `LENGTH(payload_json) <= 16384`, `UNIQUE(thread_id, seq)`, partial `UNIQUE(thread_id, source_event_id, template_key)` for idempotent event projection, and partial `UNIQUE(thread_id, client_message_id)` for concurrent user message deduplication.
3. `workspace_events`: Append-only durable outbox/journal with `cursor INTEGER PRIMARY KEY AUTOINCREMENT`, `id TEXT UNIQUE`, `user_id`, `thread_id`, `source_kind`, `source_id`, `source_revision`, `event_type`, `payload_json`, `dedup_key`, `UNIQUE(user_id, dedup_key)`, indexed by `(user_id, cursor)`.
4. `workspace_action_receipts`: Durable server receipt per `(user_id, request_key)` storing `action_id`, `action_type`, `entity_kind`, `entity_id`, `payload_digest`, `state`, `expected_revision`, `confirmation_mode`, `confirmation_nonce`, `result_json`, `error_code`, `error_message`, `expires_at`, `revision`.
5. `workspace_read_states`: `PRIMARY KEY(user_id, thread_id)` with monotonic `last_read_seq` updates (`MAX(last_read_seq, ?)`).
6. `workspace_drafts`: Short-lived safe workflow drafts (`UNIQUE(user_id, id)`, `LENGTH(safe_fields_json) <= 32768`, strict field whitelist, zero secrets).
7. `workspace_preferences`: `user_id PRIMARY KEY` storing `theme` (`'dark'|'light'|'system'`, default `'dark'`), `reduced_motion` (`0|1`), `inspector_open` (`0|1`), `sidebar_pins_json`, `ai_opt_in` (default `0`), `revision`.

### Decision 2: Race-Free Atomic `seq` Allocation (Zero `MAX(seq)+1` Race)
In Cloudflare D1 / SQLite, computing `SELECT MAX(seq) + 1` followed by `INSERT` races under concurrent requests. Instead, every message append executes:
```sql
UPDATE workspace_threads
   SET last_seq = last_seq + 1,
       revision = revision + 1,
       last_activity_at = ?,
       updated_at = ?
 WHERE id = ? AND user_id = ?
RETURNING last_seq
```
and inserts `workspace_messages` with the returned `seq` (checking pre-existing dedup keys inside the transactional flow and compensating/returning the existing row on `UNIQUE` constraint hits). This guarantees strictly monotonic, gap-free per-thread ordering under 20-way parallel concurrency (`V13-127`, `V13-137`).

### Decision 3: Authoritative Domain Delegation & Single Source of Truth (`I02–I08`)
- `workspace_messages` and `workspace_events` are **projections**, never authoritative financial or QA truth.
- Server `ActionRegistry` (`A01..A32`) validates session ownership, entity scope, payload schema, `expected_revision` (`409 STALE_ACTION_REVISION`), single-use `confirmation_nonce` (for explicit/step-up mutations `V13-177`), and request idempotency (`request_key` + SHA-256 `payload_digest`), then delegates directly to existing domain functions (`commerce_v122.js`, `v12b_routes.js`, `evidence_qa.js`, `human_testers_v12a.js`, `play_console_sync_v12f.js`, `webhooks_v12f.js`, `agent_api_v12e.js`, `auth_security.js`).
- A projector failure after a committed payment/bind/redeem NEVER rolls back the domain write; subsequent reconciliation replays idempotently via `(user_id, dedup_key)` and `(thread_id, source_event_id, template_key)` (`V13-132`).

### Decision 4: Durable Reconciliation, Cursor Gap Detection & Partial Failure Honesty
- `GET /api/app/workspace/bootstrap` (`W01`) and `GET /api/app/workspace/events` (`W05`) run bounded idempotent reconciliation from authoritative tables (`payment_orders`, `service_entitlements`, `entitlement_bindings`, `campaigns`, `qa_runs`, `qa_artifacts` where `redacted=1 AND artifact_status='present'`, `v12b_tester_feedback`, `report_versions`, `v12b_support_tickets`/`v12b_support_messages` where `internal_note=0`, `play_track_sync_events`, `webhook_deliveries`) without any 30/20-row truncation ceiling (`V13-129`).
- If any individual source table query fails during reconciliation, the error is captured into `partial: true` + `degraded_sources: [...]` instead of returning empty truth (`V13-133`).
- `W05` computes tenant-scoped `earliest_cursor` and `latest_cursor` (plus optional retention floor `workspace_events_min_cursor` in `system_settings`). If a client supplies an `after` cursor owned by another tenant (`workspace_events.user_id != user.id`), the server rejects `403 FORBIDDEN` (`V13-131`). If `after < earliest_cursor`, the server returns `reset_required: true`, `code: "CURSOR_RESET_REQUIRED"`, `earliest_cursor`, and a fresh watermark so the client performs an explicit resync with zero silent event loss (`V13-130`).

### Decision 5: Defense-in-Depth Secret Scanner, URL Sanitizer & Feature Flag Kill-Switch
- Every text ingress (`W04` messages, `W10` drafts, and `E20` support messages) runs a deterministic secret scanner rejecting PEM private keys, service-account JSON (`"private_key"` / `"private_key_id"`), API tokens (`gt_live_*`, `gt_test_*`, `sk_live_*`, `ghp_*`, `AIza*`, `whsec_*`), Luhn-valid 13–19 digit payment card numbers, and `password=` credentials with HTTP `422 SECRET_MATERIAL_REJECTED` — zero storage, zero raw logging (`V13-165..167`).
- Card action URLs and external redirects enforce strict local-path or Dodo hosted checkout host allowlists, blocking `javascript:`, `data:`, and arbitrary external hosts (`V13-158..159`).
- Feature flag `v13_workspace_enabled` is evaluated from `system_settings` (with `env.V13_WORKSPACE_ENABLED` override). Any DB config read error fails **closed** (`enabled: false`), routing cleanly to authenticated classic V12.2 routes without deleting workspace rows or interrupting webhooks (`V13-207..209`).
- Optional AI intent suggestion adapter is strictly **OFF by default** (`ai_opt_in = 0` + server `v13_ai_adapter_enabled = false`), bounded by token/call budget, receives only minimized tenant-scoped DTOs (never secrets/artifacts), and can emit only registered intent suggestions — never direct tool execution (`V13-220..221`).

---

## 3. Consequences
- **Positive:** Zero duplicate billing/QA ledgers, race-proof concurrent ordering under D1 semantics, complete cursor auditability, clean instant rollback via feature flag, zero new Cloudflare infrastructure required (`O04`).
- **Trade-offs:** Reconciling domain sources on bootstrap/events performs indexed D1 reads proportional to active tenant entities; mitigated via incremental `source_revision` checks and adaptive polling documented in `COST_MODEL.md`.
