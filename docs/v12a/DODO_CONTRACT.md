# GOOtester V12-A Revision 2 — Dodo Payments Provider Contract (`docs/v12a/DODO_CONTRACT.md`)

- **Verified Against Official Documentation Date:** `2026-11-24`
- **Primary Sources:**
  - `https://docs.dodopayments.com/`
  - `https://github.com/dodopayments/dodopayments-typescript`
  - `https://github.com/dodopayments/skills/tree/main/dodo-payments/checkout-integration`
- **Sandbox Execution Status:** Local adapter & signed webhook vectors verified (`PASS`); live remote Dodo sandbox API check remains `BLOCKED` (`OPS-06` / `O03`) pending owner sandbox API key, webhook key, and product ID provisioning.

---

## 1. Environments & Base URLs (Strict Isolation — `INV-03`, `P10`, `C03`)
| Runtime `APP_ENV` | Resolved `DODO_ENV` | API Base URL | Policy |
|---|---|---|---|
| `local` / `test` | `test` (hard-capped) | `https://test.dodopayments.com` | Never allowed to call `live.dodopayments.com` |
| `staging` | `test` (hard-capped) | `https://test.dodopayments.com` | Strictly capped to `test`; test payments cannot settle live orders |
| `production` | `live` (or explicit `test` if configured) | `https://live.dodopayments.com` | Cross-environment webhook/order mismatch routed to `review_required` (`409`) |

---

## 2. Checkout Session Creation (`POST /checkouts`)
- **Request Headers:** `Authorization: Bearer <env_key>`, `Content-Type: application/json`, `Idempotency-Key: <scoped_key>`
- **Request Body:**
  - `product_cart`: `[{ product_id: <mapped_env_product_id>, quantity: 1 }]`
  - `customer`: `{ email, name }`
  - `return_url`: `<trusted_origin>/app?checkout=return&order_id=<internal_order_id>`
  - `metadata` (server-owned immutable snapshot):
    - `order_id`, `user_id`, `campaign_id`, `plan_tier`, `terms_version`, `target_testers`, `service_days`, `buffer_days`, `expected_amount_cents`, `currency`, `environment`
- **Server Rules:**
  - Server computes amount (`1400` / `2400` / `4900` minor USD units), currency (`USD`), and quantity (`1`) exclusively from `PRICING_PLANS_V12`.
  - Any client-supplied `amount`, `amount_cents`, `amount_usd`, `price_cents`, `price_usd`, `currency`, or `quantity` is rejected with `422 INVALID_CHECKOUT_OVERRIDE` (`PAY-03`).
  - Durable `payment_orders` row is committed (`checkout_pending`) **before** the outbound HTTP call; network timeout keeps `checkout_pending` for safe reconciliation rather than silently losing state or creating blind duplicate charges (`PAY-04` / `P07`).
  - Same `Idempotency-Key` + identical `{ campaign_id, plan_tier }` replays existing order (`PAY-01`); same key + changed tier returns `409 IDEMPOTENCY_CONFLICT` (`PAY-02`).

---

## 3. Standard Webhooks Signature Verification (`POST /api/webhooks/dodopayments`)
- **Headers:** `webhook-id`, `webhook-timestamp` (Unix epoch seconds), `webhook-signature` (`v1,<base64>`)
- **Signing Secret Format:** `whsec_<base64>` (raw decoded secret bytes, minimum 16 bytes)
- **Signed Input:** Exact raw UTF-8 bytes of `<webhook-id>.<webhook-timestamp>.` concatenated with exact raw HTTP request body bytes (bounded to `262144` bytes / `256 KiB` before JSON parsing)
- **Algorithm:** HMAC-SHA256 verified with constant-time comparison; clock skew tolerance `300s`
- **Event Inbox Deduplication (`payment_events`):**
  - `UNIQUE(provider, environment, event_id)`
  - Same `event_id` + same `payload_sha256` -> idempotent `200 { deduplicated: true }` (`PAY-08`)
  - Same `event_id` + **different** `payload_sha256` -> marks `review_required` + returns `409 EVENT_DIGEST_MISMATCH` (`PAY-09`)
  - Under maintenance pause (`PAYMENT_FULFILLMENT_PAUSED=true`) -> event is durably recorded in `payment_events` and returns retry-safe `503 PAYMENT_FULFILLMENT_PAUSED` (`OPS-03`)

---

## 4. Authoritative Settlement Semantics
- **`checkout.completed` is NOT settlement proof (`PAY-16`):** Triggers authoritative server-to-server lookup (`GET /checkouts/{session_id}` -> `GET /payments/{payment_id}`). Fulfillment only executes when authoritative payment confirms `status === "succeeded"`.
- **Mandatory Reconciliation Checks (`P03`, `P04`, `PAY-10`..`PAY-15`):**
  1. `metadata.order_id`, `metadata.user_id`, `metadata.campaign_id` all present and match immutable `payment_orders` row.
  2. `total_amount` (integer minor units) equals expected `amount_cents` (note: tax-inclusive/discount gross semantics must be confirmed against owner Dodo account settings under `O03` before enabling live billing).
  3. `currency` matches `order.currency` (`USD`).
  4. `product_cart` length `=== 1` with `product_id === order.dodo_product_id` and `quantity === order.quantity`.
  5. `order.environment === event.environment === runtime.environment`.
  - Any mismatch routes the order and event to `review_required` (`409 PAYMENT_RECONCILIATION_MISMATCH`) with zero entitlement granted.
- **Atomic Single Fulfillment (`P01`, `P05`, `P06`, `PAY-17`..`PAY-21`):**
  - Executed in a single `env.DB.batch([...])` transaction gated by unique constraints on `payment_fulfillments(order_id)`, `payment_fulfillments(provider, environment, dodo_payment_id)`, and `campaign_entitlements(campaign_id)`.
  - Late `payment.pending`, `payment.processing`, or `payment.failed` events NEVER downgrade an already `paid` order (`PAY-22`).
  - Second distinct payment on a fulfilled order or second paid order on an already-entitled campaign routes to `review_required` (`409`) without overwriting active entitlements (`PAY-19`).

---

## 5. Sanitized Synthetic Event Fixture
```json
{
  "type": "payment.succeeded",
  "data": {
    "payment_id": "pay_test_syn_0001",
    "status": "succeeded",
    "total_amount": 2400,
    "currency": "USD",
    "product_cart": [{ "product_id": "prod_test_standard", "quantity": 1 }],
    "metadata": {
      "order_id": "ord_syn_0001",
      "user_id": "usr_syn_0001",
      "campaign_id": "camp_syn_0001",
      "plan_tier": "standard",
      "terms_version": "v12a-rev2-2026-11-24",
      "expected_amount_cents": "2400",
      "currency": "USD",
      "environment": "test"
    }
  }
}
```
