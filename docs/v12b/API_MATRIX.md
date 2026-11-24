# GOOtester V12-B API Integration Matrix

Tracks all V12-A existing endpoints and additive V12-B endpoints (`src/lib/v12b_routes.js` + `migrations/0003_v12b_ops_support_feedback.sql`).

| Old Route | V12-B Route | Method | Role | Authz & Step-Up | Idempotency | Compatibility / Notes |
|---|---|---|---|---|---|---|
| `/api/public/summary` | `/api/public/summary` | GET | Public | None (no PII) | Safe GET | Preserved; adds `policy_versions`, `support_channel`, server pricing |
| `/api/auth/me` | `/api/auth/me` | GET | Authenticated | Session cookie | Safe GET | Returns `user`, `stepup_verified`, linked `identities` |
| `/api/auth/*` | `/api/auth/*` | POST/GET | Public/Auth | CSRF + rate limit + PKCE | Single-use tokens | Preserved from V12-A (`register`, `verify-email`, `resend-verification`, `password-reset/*`, `login`, `google/*`, `github/*`, `link/confirm`, `identities/unlink`, `logout`, `logout-all`) |
| `/api/app/dashboard` | `/api/app/dashboard` | GET | Verified Customer | Session + strict tenant | Safe GET | Preserved + adds V12-B `CampaignSummary` derived fields |
| `/api/app/parse-config` | `/api/app/parse-config` | POST | Verified Customer | CSRF + 32KiB cap | Pure parse | Preserved; zero arbitrary URL fetch |
| `/api/app/campaigns` | `/api/app/campaigns` | POST | Verified Customer | CSRF + tenant | Idempotent upsert | Preserved; prevents paid tier mutation |
| — | `/api/app/campaigns/:id/detail` | GET | Verified Customer | Strict tenant owner | Safe GET | Unified V12-B read model (`CampaignSummary`, `HumanTestingSummary`, `QASummary`, `Evidence`, `day_calendar`, `honest_report_draft`) |
| — | `/api/app/campaigns/:id/feedback` | GET/POST | Verified Customer | Strict tenant owner + CSRF | Idempotent status update | Real tester feedback rows (`tester_feedback`) |
| — | `/api/app/campaigns/:id/production-status` | POST | Verified Customer | Strict tenant owner + CSRF | Append-only decision log | Records customer-reported Google Play decision with timestamp & source |
| — | `/api/app/campaigns/:id/retest-refund` | GET/POST | Verified Customer | Strict tenant owner + CSRF | Idempotency-Key / single open request | Policy-gated retest/refund request (no auto-refund) |
| — | `/api/app/support` | GET/POST | Verified Customer | Strict tenant owner + CSRF | Ticket create/reply | Strictly filters `visibility = 'customer_visible'` (internal admin notes never returned!) |
| — | `/api/app/account` | POST | Verified Customer | Strict tenant + CSRF | Safe update | Display name update + audit log |
| `/api/app/checkout/dodo` | `/api/app/checkout/dodo` | POST | Verified Customer | CSRF + rate limit | Idempotent order | Preserved from V12-A (server-owned amount/currency) |
| `/api/app/checkout/verify` | `/api/app/checkout/verify` | POST | Verified Customer | CSRF + rate limit | Reconcile | Preserved from V12-A |
| `/api/app/preflight` | `/api/app/preflight` | POST | Verified Customer | CSRF + tenant | Safe check | Preserved from V12-A (404 = unknown, never verified) |
| `/api/app/launch` | `/api/app/launch` | POST | Verified Customer | CSRF + paid entitlement | Idempotent launch | Preserved from V12-A (queues QA without fake Day 1) |
| `/api/app/api-keys*` | `/api/app/api-keys*` | POST/DELETE | Verified Customer | CSRF + tenant | One-time raw key | Preserved from V12-A |
| `/api/admin/overview` | `/api/admin/overview` | GET | Verified Admin | RBAC + rate limit | Safe GET | Preserved + adds V12-B queue counters |
| `/api/admin/stepup` | `/api/admin/stepup` | POST | Verified Admin | RBAC + password/CF Access | Single-use 10m token | Preserved from V12-A |
| — | `/api/admin/pipeline` | GET | Verified Admin | RBAC | Safe GET | Paginated stage board & server stage counts |
| — | `/api/admin/orders` | GET | Verified Admin | RBAC | Safe GET | Paginated searchable orders list |
| — | `/api/admin/campaigns/:id` | GET | Verified Admin | RBAC | Safe GET | Full admin campaign detail + legacy provenance |
| `/api/admin/campaigns/action` | `/api/admin/campaigns/action` | POST | Verified Admin | RBAC + Step-Up (waiver) | Audited | Preserved; permanently rejects `advance_day` (403) |
| — | `/api/admin/setup-queue` | GET/POST | Verified Admin | RBAC + Step-Up on review | Audited | Setup verification queue & review decision |
| — | `/api/admin/testers` | GET/POST | Verified Admin | RBAC + Step-Up on mutate | Race-safe assignment | Consented human tester registry & workload capacity |
| — | `/api/admin/activity` | GET/POST | Verified Admin | RBAC + Step-Up on mutate | Append-only evidence | Paginated QA runs, human enrollments, feedback, audit logs, quarantine |
| `/api/admin/devices` | `/api/admin/devices` | POST | Verified Admin | RBAC + Step-Up | Audited | Preserved from V12-A |
| `/api/admin/jobs/action` | `/api/admin/jobs/action` | POST | Verified Admin | RBAC + Step-Up | Idempotent retry/cancel | Preserved from V12-A |
| — | `/api/admin/alerts` | GET/POST | Verified Admin | RBAC + Step-Up on resolve | Audited | Derived real operational alerts + acknowledge/resolve |
| — | `/api/admin/retest-refund` | GET/POST | Verified Admin | RBAC + Step-Up | Idempotent decision | Retest & refund review queue (no live refund calls) |
| — | `/api/admin/support` | GET/POST | Verified Admin | RBAC | Audited | Admin support desk with separated `internal_only` vs `customer_visible` replies |
| — | `/api/admin/costs` | GET/POST | Verified Admin | RBAC + Step-Up on add | Audited | Authorized cost ledger + explicit unconfigured external billing feed flag |
| — | `/api/admin/analytics` | GET | Verified Admin | RBAC | Safe GET | Cohort & funnel KPIs computed strictly from D1 records (null when denominator=0) |
| `/api/admin/users/role` | `/api/admin/users/role` | POST | Verified Admin | RBAC + Step-Up | Audited | Preserved from V12-A |
| `/api/admin/settings` | `/api/admin/settings` | POST | Verified Admin | RBAC + Step-Up | Audited | Preserved from V12-A |
| `/api/admin/dodo/sync` | `/api/admin/dodo/sync` | POST | Verified Admin | RBAC + Step-Up | Audited | Preserved from V12-A |
| `/api/worker/v2/*` | `/api/worker/v2/*` | POST | Signed Device | HMAC-SHA256 + nonce + lease | Idempotent | Preserved from V12-A (never browser-callable) |
