# GOOtester V12.2 — Gate G1 Physical Schema, API & Route Contract Map

---

## 1. Physical Schema Map (`migrations/0010_v122_purchase_first.sql`)

### 1.1 Additive Columns on Existing Tables
| Table | Column | Type & Constraints | Purpose |
|---|---|---|---|
| `payment_orders` | `order_flow` | `TEXT NOT NULL DEFAULT 'legacy_campaign' CHECK(order_flow IN ('legacy_campaign', 'purchase_first_v1'))` | Authoritative versioned flow marker |
| `payment_orders` | `purchase_intent_id` | `TEXT` (unique partial index when not null) | Links canonical order to consumed `purchase_intents.id` |
| `payment_orders` | `refund_hold_state` | `TEXT NOT NULL DEFAULT 'none' CHECK(refund_hold_state IN ('none', 'refund_pending', 'disputed', 'review_required', 'refunded', 'partially_refunded'))` | Order-level refund/dispute hold axis |
| `payment_orders` | `order_revision` | `INTEGER NOT NULL DEFAULT 1` | Optimistic concurrency token on order |
| `v12b_support_tickets` | `order_id` | `TEXT REFERENCES payment_orders(id) ON DELETE RESTRICT` | Allows customer support tickets for unbound orders without `campaign_id` |

### 1.2 New Additive Tables
| Logical Entity | Physical Table | Primary Key | Critical Uniqueness & Foreign Key Constraints |
|---|---|---|---|
| `PurchaseIntent` | `purchase_intents` | `id` | `user_id -> users(id)`, `plan_snapshot_id -> plan_snapshots(id)`, `order_id -> payment_orders(id)` (`UNIQUE` partial when non-null); `status IN ('open','consuming','consumed','expired','cancelled')`; `revision >= 1`; `expires_at` |
| `SettlementReceipt` | `order_settlement_receipts` | `id` | `UNIQUE(order_id)` referencing `payment_orders(id)`; partial `UNIQUE(provider, environment, provider_payment_id)` where `provider_payment_id IS NOT NULL`; `source_type IN ('dodo_paid','promo_100','legacy_backfill')` |
| `ServiceEntitlement` | `service_entitlements` | `id` | `UNIQUE(order_id)` referencing `payment_orders(id)`; `user_id -> users(id)`; `plan_snapshot_id -> plan_snapshots(id)`; `state IN ('available','bound','in_service','completed','revoked','expired')`; `hold_state IN ('none','refund_pending','disputed','review_required')`; `revision >= 1` |
| `Binding` | `entitlement_bindings` | `id` | `UNIQUE(entitlement_id)` -> `service_entitlements(id)`; `UNIQUE(order_id)` -> `payment_orders(id)`; `UNIQUE(campaign_id)` -> `campaigns(id)`; `application_id -> applications(id)`; `user_id -> users(id)` |
| `PromoReceipt` (unbound) | `order_promo_claims` | `id` | `UNIQUE(order_id)` -> `payment_orders(id)`; `UNIQUE(purchase_intent_id)` -> `purchase_intents(id)`; `UNIQUE(idempotency_key)`; `promo_code_id -> promo_codes(id)`; `user_id -> users(id)` |
| `RefundRequest` (order-level) | `order_refund_requests` | `id` | `order_id -> payment_orders(id)`; `entitlement_id -> service_entitlements(id)`; `campaign_id -> campaigns(id)` (nullable); `user_id -> users(id)`; `UNIQUE(idempotency_key)` when non-null; `status IN ('requested','reviewing','approved','denied','refund_pending','refunded','partially_refunded','canceled')` |

---

## 2. API Contract Map (`API01..API20`)

All customer mutations require verified session + same-origin CSRF check + bounded input validation + tenant ownership (`user.id` derived strictly from session). All admin mutations require verified admin session + `verifyAdminStepUp` + audit reason. Error envelope: `{ ok: false, code, message, request_id, field_errors? }`.

| ID | Method & Route | Auth / Guard | Request Body / Query | Key Responses & Error Codes |
|---|---|---|---|---|
| `API01` | `GET /api/app/plans` | Verified customer | `?country=...` | `200 { ok, plans: PlanQuote[], availability_mode, sales_enabled, purchase_first_enabled, terms_version, as_of }` |
| `API02` | `POST /api/app/purchase-intents` | Verified customer + CSRF + flag | `{ tier, quote_id?, terms_version? }` (rejects any app/price override!) | `201 { ok, intent: PurchaseIntent }`; `409 STALE_QUOTE / CAPACITY_UNAVAILABLE`; `422 INVALID_CHECKOUT_OVERRIDE`; `503 SALES_PAUSED / PURCHASE_FIRST_SALES_DISABLED` |
| `API03` | `GET /api/app/purchase-intents/:id` | Verified owner | none | `200 { ok, intent, order }`; `404 INTENT_NOT_FOUND` (foreign/missing) |
| `API04` | `POST /api/app/purchases/checkout` | Verified customer + CSRF + flag | `{ intent_id, revision, terms_version, accepted_terms: true, idempotency_key }` (ZERO app/campaign/price fields!) | `201/200 { ok, order, checkout_url, idempotent_replay }`; `409 STALE_INTENT_REVISION / TERMS_VERSION_MISMATCH / QUOTE_EXPIRED / IDEMPOTENCY_CONFLICT / INTENT_ALREADY_CONSUMED`; `502/504` safe provider timeout/host rejection |
| `API05` | `POST /api/app/purchases/:id/verify` | Verified owner + CSRF | `{}` | `200 { ok, order, entitlement, verified, fulfillment_state, next_action }` (authoritative Dodo lookup only; never trusts client params) |
| `API06` | `GET /api/app/purchases` | Verified customer | `?status=&flow=&limit=&offset=` | `200 { ok, items: OrderSummary[], available_entitlements: EntitlementSummary[], pagination, as_of }` |
| `API07` | `GET /api/app/purchases/:id` | Verified owner | none | `200 { ok, order, entitlement, binding, refund_requests, allowed_actions }`; `404 ORDER_NOT_FOUND` |
| `API08` | `GET /api/app/entitlements` | Verified customer | `?state=&limit=&offset=` | `200 { ok, items: EntitlementSummary[], counts, pagination, as_of }` |
| `API09` | `GET /api/app/entitlements/:id` | Verified owner | none | `200 { ok, entitlement, order, eligible_apps, eligible_drafts }`; `404 ENTITLEMENT_NOT_FOUND` |
| `API10` | `POST /api/app/entitlements/:id/bind` | Verified owner + CSRF | `{ revision, idempotency_key, existing_campaign_id? \| existing_app_id? \| (app_name, app_package), version_name?, version_code?, play_optin_url? }` | `201/200 { ok, binding, campaign_id, application_id, setup_route, idempotent_replay }`; `409 ALREADY_BOUND / ENTITLEMENT_HELD / REVISION_MISMATCH / CAMPAIGN_ALREADY_ENTITLED / IDEMPOTENCY_CONFLICT`; `422 INVALID_PACKAGE_ID` |
| `API11` | `POST /api/app/purchases/promo/preview` | Verified customer + CSRF + rate limit | `{ intent_id, code }` | `200 { ok, valid, code_hint, original_amount_cents, discount_pct, discount_cents, final_amount_cents, grants_instant_entitlement }`; zero DB mutation |
| `API12` | `POST /api/app/purchases/promo/redeem` | Verified customer + CSRF + flag + rate limit | `{ intent_id, code, revision, terms_version, accepted_terms: true, idempotency_key }` | `201/200 { ok, order, entitlement, code_hint, idempotent_replay }`; zero Dodo calls; shared `promo_codes` atomic quota |
| `API13` | `GET /api/app/overview` | Verified customer | none | `200 { ok, counts: { active_apps, action_required, available_plans }, primary_action, actionable_items, available_entitlements, pending_orders, recent_apps, as_of }` |
| `API14` | `POST /api/app/purchases/:id/refund-request` | Verified owner + CSRF | `{ reason, idempotency_key? }` | `201/200 { ok, refund_request, entitlement_hold_state }`; serializes with bind via `service_entitlements.revision`; blocks cash refund for `$0` promo |
| `API15` | `POST /api/webhooks/dodopayments` | Signed Standard Webhook raw HMAC | Raw Dodo event | Routes by stored `payment_orders.order_flow`; handles `purchase_first_v1` & `legacy_campaign`; global `order_settlement_receipts` uniqueness |
| `API16` | `POST /api/app/checkout/dodo` & `/api/app/checkout/verify` | Legacy adapter | Legacy campaign checkout | Preserved for legacy unpaid drafts; consults `order_settlement_receipts` before granting |
| `API17` | `POST /api/app/preflight`, `/api/app/launch`, setup review | Existing verified owner/admin | Existing setup/launch payload | Checks active bound entitlement (`campaign_entitlements` + `service_entitlements.hold_state = 'none'`); never auto-starts clock |
| `API18` | `GET/POST /api/app/support` | Verified customer + CSRF | `{ category, subject, message, campaign_id?, order_id? }` | Validates owner of `order_id` or `campaign_id`; supports unbound orders; internal notes strictly filtered |
| `API19` | `GET /api/admin/orders` | Verified admin | `?status=&flow=&binding_state=&hold_state=&q=&limit=&offset=` | Returns unified legacy + purchase-first orders with entitlement/binding/hold state, age, and backlog/liability summary |
| `API20` | `POST /api/admin/orders/reconcile` & `/api/admin/refunds/decision` | Verified admin + Step-Up + audit reason | `{ order_id \| refund_request_id, action, reason, idempotency_key? }` | Idempotent repair of verified-without-grant orders, authoritative refund approval/denial releasing or revoking holds; NEVER generic mark-paid |

---

## 3. Route Registry & Legacy Deep-Link Mapping (`S01..S18`)

| Screen ID | Canonical V12.2 Route | Legacy Aliases / Deep Links | Shell |
|---|---|---|---|
| `S01` | `/app` | `/dashboard`, `/console`, `/app.html` | `CustomerShell` |
| `S02` | `/app/apps` | — | `CustomerShell` |
| `S03` | `/app/plans` (and public `/pricing`) | `/app/new` (redirects to `/app/plans` unless explicit `?entitlement=` or `?draft=1`) | `CustomerShell` / `PublicShell` |
| `S04` | `/app/purchases/checkout` | `/app/campaigns/:id/checkout` (legacy draft adapter kept) | `CommerceShell` (focused `640px`) |
| `S05` | `/app/checkout/return` | `/app?checkout=return&order_id=...` | `CommerceShell` |
| `S06` | `/app/plans/owned` | — | `CustomerShell` |
| `S07` | `/app/entitlements/:id/connect` | — | `CommerceShell` |
| `S08` | `/app/campaigns/:id/setup` | same | `CommerceShell` / `CustomerShell` |
| `S09` | `/app/campaigns/:id` | same (Tab 1: `Overview`) | `CustomerShell` |
| `S10` | `/app/campaigns/:id/results` | `/testers`, `/activity`, `/feedback`, `/report` -> `Results` tab with section anchor | `CustomerShell` |
| `S11` | `/app/campaigns/:id/settings` | `/production`, `/retest` -> reachable from Settings & Results contextual links | `CustomerShell` |
| `S12` | `/app/billing` | same | `CustomerShell` |
| `S13` | `/app/billing/orders/:id` | new | `CustomerShell` |
| `S14` | `/app/support` | same | `CustomerShell` |
| `S15` | `/app/settings`, `/app/integrations` | same (linked via top-right Account Avatar Menu) | `CustomerShell` |
| `S16` | `/login`, `/register`, `/verify-email` | `/login.html`, `/register.html` (safe `next` & `plan` preservation) | `AuthShell` |
| `S17` | `/admin/orders`, `/admin/payments` | same (extended with unbound queue & backlog liability) | `AdminShell` |
| `S18` | `/403`, `/404`, `/error` | same | System pages |
