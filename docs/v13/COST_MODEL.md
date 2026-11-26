# GOOtester V13 — Infrastructure Cost Model & Resource Envelope (`V13-219`)

- **Model Version:** `1.1` (Updated `2026-11-26` with Owner Approvals `O02`, `O03`, `O04`; re-measure with live staging telemetry at Gate G6)
- **Cloudflare Infrastructure Change:** **ZERO** new paid services added (Owner Decision **`O04` APPROVED `2026-11-26`** — reuses existing Cloudflare Workers, D1 `gootester-db`, and R2 `QA_ARTIFACTS_BUCKET`; Durable Objects = `OFF`; Optional AI = `OFF`, **`O03` APPROVED `2026-11-26`**, `$0.00/mo`).
- **Reference Pricing Basis:** Cloudflare Workers Paid ($5/mo base: 10M requests included, $0.30/M extra), D1 Paid (25B rows read/mo included, 50M rows written/mo included, 5 GB storage included; overages $0.001/M reads, $1.00/M writes, $0.75/GB-mo), R2 (10 GB storage, 1M Class A, 10M Class B included; zero egress fees). *Disclaimer: Verify exact active Cloudflare account billing tier before production rollout (free tier is NOT guaranteed to fit production scale).*

---

## 1. Per-Request Measured Query Budget (Indexed D1 Operations)

| Endpoint | Frequency / Trigger | Indexed D1 Rows Read (Est.) | D1 Rows Written (Est.) | Payload Ceiling |
|---|---|---:|---:|---:|
| `W01` `GET /workspace/bootstrap` | 1× per session start / full reload | `~35` (threads, prefs, overview, latest events watermark) | `0–4` (only on first-ever visit / new domain event) | `<= 64 KiB` |
| `W03` `GET /workspace/threads/:id/messages` | 1× per thread open / older page scroll | `50` (indexed `(user_id, thread_id, seq)`) | `0` | `<= 128 KiB` |
| `W04` `POST /workspace/threads/:id/messages` | User command / message send | `~6` (auth, thread ownership, dedup check) | `2–4` (thread `last_seq`, message, optional event) | `<= 16 KiB` |
| `W05` `GET /workspace/events?after=cursor` | Adaptive poll (`15s` active, `45s` idle, `0s` hidden/offline) | `~12` (index scan `(user_id, cursor) > ?` + lightweight change watermark) | `0` (steady state) / `1–3` (when domain changes) | `<= 32 KiB` |
| `W06` / `W07` Action preview & execute | Explicit user click only | `~10–20` | `2–6` (receipt + delegated domain write) | `<= 32 KiB` |
| `W09` `POST /workspace/threads/:id/read` | On thread focus / new read seq | `2` | `1` (monotonic upsert) | `<= 1 KiB` |
| `W10` `PUT /workspace/drafts/:id` | Debounced (`>= 2s`) while typing form | `2` | `1` | `<= 32 KiB` |
| `W14` `GET /workspace/search` | Explicit search query (`>= 180ms` debounce) | `<= 120` (bounded per-tenant `LIMIT 25`) | `0` | `<= 32 KiB` |

---

## 2. Explicit Cost Equations

Let:
- $U$ = monthly active authenticated customers (MAU)
- $D$ = active days per user per month (assumed `10` days/mo during 14-day testing cycle)
- $M$ = active foreground browser minutes per active day (assumed `12` min/day; hidden tabs paused via Page Visibility API)
- $P$ = effective polls/minute in foreground (`4` polls/min at `15s` active cadence; `1` leader tab via BroadcastChannel)
- $R_{\text{poll}}$ = average indexed D1 rows read per incremental `W05` poll (`15` rows conservative upper bound)
- $R_{\text{session}}$ = bootstrap + thread/message/search reads per active session (`250` rows)
- $W_{\text{session}}$ = messages + read markers + drafts + action receipts written per active session (`25` rows)

$$\text{Monthly Polls} = U \times D \times M \times P$$
$$\text{Monthly D1 Rows Read} = U \times D \times \left(M \times P \times R_{\text{poll}} + R_{\text{session}}\right)$$
$$\text{Monthly D1 Rows Written} = U \times D \times W_{\text{session}}$$
$$\text{Monthly Worker Requests} = U \times D \times \left(M \times P + 18\right)$$
$$\text{Cumulative V13 D1 Storage (12 mo)} = U \times 120\text{ msgs/user} \times 1.2\text{ KiB/row (incl. indexes)} \approx 0.14\text{ MiB/user}$$

---

## 3. Scale Sensitivity Projections (AI Adapter = OFF, DO = OFF)

| Metric | 100 MAU (Early Launch) | 1,000 MAU (Growth) | 10,000 MAU (Scale) | 50,000 MAU (High Scale) |
|---|---:|---:|---:|---:|
| **Worker Requests / mo** | `498,000` | `4,980,000` | `49,800,000` | `249,000,000` |
| **D1 Rows Read / mo** | `7,450,000` | `74,500,000` | `745,000,000` | `3,725,000,000` |
| **D1 Rows Written / mo** | `25,000` | `250,000` | `2,500,000` | `12,500,000` |
| **V13 D1 Storage (12 mo)** | `~14 MiB` | `~144 MiB` | `~1.4 GiB` | `~7.2 GiB` |
| **Workers Cost / mo** | `$5.00` (base) | `$5.00` (base) | `$16.94` | `$76.70` |
| **D1 Overage Cost / mo** | `$0.00` | `$0.00` | `$0.00` | `$1.65` (storage) |
| **R2 Artifacts Delta / mo** | `$0.00` (reused) | `$0.00` (reused) | `$0.00` (reused) | `$0.00` (reused) |
| **Optional AI Adapter (OFF)** | `$0.00` | `$0.00` | `$0.00` | `$0.00` |
| **Estimated Total Incremental V13 Infra** | **`$5.00 / mo`** | **`$5.00 / mo`** | **`$16.94 / mo`** | **`$78.35 / mo`** |

---

## 4. Cost Controls & Circuit Breakers
1. **No Unbounded Table Scans:** Every V13 query uses composite tenant-first indexes (`(user_id, cursor)`, `(user_id, thread_id, seq)`, `(user_id, updated_at)`). Zero global cross-user scans per request.
2. **Visibility & Multi-Tab Polling Discipline:** Background tabs pause `W05` polling (or back off to `>= 60s` only if a checkout verification is active); `BroadcastChannel` shares invalidation hints across tabs so 5 open tabs do not multiply poll rate by 5×.
3. **429 Backoff & Hard Payload Caps:** Rate limits enforce `429 Retry-After`; client backs off exponentially up to `60s`. Hard DB `CHECK` constraints cap `safe_text <= 8 KiB`, `payload_json <= 16 KiB`, `safe_fields_json <= 32 KiB`, keeping D1 storage tightly bounded.
4. **Retention Policy (`O02` — APPROVED `2026-11-26`, Codified in `src/lib/workspace_v13.js` & `src/worker.js`):**
   - `workspace_drafts` (safe workflow drafts): **`30 days`** (`DEFAULT_DRAFT_TTL_DAYS = 30`; lazy `404 DRAFT_NOT_FOUND` deletion on `W11` + scheduled `0 */6 * * *` cron cleanup).
   - `workspace_events` & `workspace_messages`: **`180 days`** (`WORKSPACE_EVENT_RETENTION_DAYS = 180`, `WORKSPACE_MESSAGE_RETENTION_DAYS = 180`; `pruneWorkspaceRetentionV13` prunes aged events before aged leaf messages while strictly honoring `ON DELETE RESTRICT` FKs and `410 CURSOR_RESET_REQUIRED` cursor bounds).
   - **Indefinite Retention (Hard Invariant):** Financial receipts (`payment_orders`, `order_settlement_receipts`, `payment_fulfillments`, `service_entitlements`, `campaign_entitlements`, `workspace_action_receipts`) and authoritative QA/service records (`qa_runs`, `qa_artifacts`, `report_versions`, `campaigns`) are retained **indefinitely** and are never touched by retention pruning.
5. **Durable Objects / WebSocket Escalation Threshold (`O04` — APPROVED `2026-11-26`):** Keep existing Workers + D1 + R2 (`Durable Objects = OFF`). Do NOT provision Durable Objects unless measured production polling cost exceeds `$50/mo` OR customer event-latency P95 exceeds `25s` and owner signs a separate ADR + rollback plan.
6. **Optional AI Adapter Budget Cap (`O03` — APPROVED `2026-11-26`):** Remains strictly **`OFF` (`v13_ai_adapter_enabled = 'false'`, `$0.00/mo`)** and runtime-locked in `/api/admin/settings` until separate vendor/privacy/budget governance is provisioned. If ever enabled later, enforces hard per-user daily cap (`<= 20 calls/day`, `<= 500 output tokens/call`) and global monthly budget circuit breaker that fails cleanly back to the deterministic command router.
