# GOOtester V12-A Revision 2 — Environment & Binding Matrix

> **Governance:** Placeholder and boolean presence metadata ONLY. Zero real secrets, zero API keys, zero personal emails, zero hardware serials. Never execute `wrangler deploy` or `wrangler d1 ... --remote` without explicit owner approval (`O09`).

## 1. Environments & Cloudflare Bindings

| Setting / Binding | Local (`[env.local]` / Tests) | Staging (`[env.staging]`) | Production (default) | Notes |
|---|---|---|---|---|
| `name` | `gootester-local` | `gootester-staging` | `gootester` | Separate Workers; zero shared state |
| `APP_ENV` | `local` / `test` | `staging` | `production` | Controls fail-closed caps & TLS enforcement |
| `workers_dev` | `true` | `false` | `false` | Disabled outside local |
| `assets.run_worker_first` | `true` | `true` | `true` | Guarantees authz & strict CSP on all HTML/assets |
| `d1_databases[0].binding` | `DB` (`gootester-db-local`) | `DB` (`gootester-db-staging`) | `DB` (`gootester-db`) | Staging ID placeholder awaits owner (`O08`/`C04`) |
| `migrations_dir` | `migrations` | `migrations` | `migrations` | Additive `0001`, `0002`, `0003` only |
| `DODO_ENV` / `DODO_ENVIRONMENT` | `test` (enforced cap) | `test` (enforced cap) | `live` | Non-production envs strictly capped to `test` |
| `ALLOWED_ORIGINS` | `http://127.0.0.1:8787,http://localhost:8787` | `https://staging.gootester.totentung.tech` | `https://totentung.tech,https://gootester.totentung.tech` | Localhost / `*.workers.dev` stripped outside local/test |
| `WORKER_PROTOCOL_MIN_VERSION` | `v2` | `v2` | `v2` | Legacy v1 permanently returns `426` |
| `crons` | Manual trigger in tests | `0 */6 * * *` | `0 */6 * * *` | Watchdog + orphan payment reconciliation |

---

## 2. Secret Bindings Presence & Requirements (No Values)

| Secret / Config Name | Required For | Local Test Fixture | Staging Status | Production Status | Owner Gate |
|---|---|---|---|---|---|
| `DODO_PAYMENTS_TEST_API_KEY` | Dodo test checkout/lookup | Synthetic mock (`__TEST_FETCH`) | `NOT_PROVISIONED` (placeholder) | N/A | `O03` |
| `DODO_PAYMENTS_TEST_WEBHOOK_KEY` | Dodo test `whsec_` HMAC | Synthetic `whsec_` test vector | `NOT_PROVISIONED` (placeholder) | N/A | `O03` |
| `DODO_PAYMENTS_API_KEY` | Dodo live checkout/lookup | Unused (capped to `test`) | Unused (capped to `test`) | Owner Cloudflare Secret | `O03`, `O09` |
| `DODO_PAYMENTS_WEBHOOK_KEY` | Dodo live `whsec_` HMAC | Unused (capped to `test`) | Unused (capped to `test`) | Owner Cloudflare Secret | `O03`, `O09` |
| `DODO_PRODUCT_BASIC` / `STANDARD` / `PREMIUM` | Tier -> product mapping | Synthetic `prod_test_*` | Owner sandbox products | Owner live products | `O03` |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google OIDC login | Synthetic mock (`__TEST_FETCH`) | Placeholder | Owner Cloudflare Secret | `O04`, `O05` |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | GitHub OAuth login | Synthetic mock (`__TEST_FETCH`) | Placeholder | Owner Cloudflare Secret | `O04`, `O05` |
| `CF_ACCESS_AUD` / `CF_ACCESS_TEAM_DOMAIN` | Admin Cloudflare Access step-up | Optional mock | Owner Access App | Owner Access App | `O04` |
| `EMAIL_DELIVERY_HOOK` / Outbound Email Provider | Verification & reset emails | Local capture hook | `NOT_CONFIGURED` (gated) | Owner Email Provider | `O04` |
| `WORKER_DEVICE_KEYS_JSON` | Per-device HMAC v2 secrets | Synthetic per-device map | Owner staging device keys | Owner prod device keys | `O06` |
| `R2_EVIDENCE_BUCKET` (Optional) | Immutable QA artifact blobs | Local metadata + SHA-256 verification | Optional (`O08`) | Optional (`O08`) | `O07`, `O08` |

---

## 3. Runtime Safety Feature Flags (Default Fail-Closed When Unconfigured)

| Flag Env Var | Default Behavior | Fail-Closed Rule |
|---|---|---|
| `SALES_ENABLED` | Enabled only when verified consented human roster `>= plan.target_testers` AND flag `!== 'false'` | Returns `409 INSUFFICIENT_VERIFIED_TESTER_CAPACITY` or `503 SALES_PAUSED` |
| `CAMPAIGN_LAUNCH_ENABLED` | Enabled unless `'false'` | Returns `503 LAUNCH_PAUSED` while preserving paid entitlements |
| `PAYMENT_FULFILLMENT_PAUSED` | `'false'` (maintenance freeze when `'true'`) | Accepts & durably records signed webhook events (`payment_events` inbox, retry-safe `503`/`202`) without mutating fulfillments during maintenance (`OPS-03`) |
| `HARDWARE_DISPATCH_ENABLED` | Enabled only when approved active registered devices `> 0` AND flag `!== 'false'` | Keeps QA queue honest (`awaiting_device_capacity` / `503 HARDWARE_DISPATCH_DISABLED`) |
| `REFUND_EXECUTION_ENABLED` | `'false'` by default (requires owner policy `O02`/`O03`) | Refund intake & step-up review work; outbound provider execution stays gated (`awaiting_owner_policy_approval`) unless explicitly enabled |
