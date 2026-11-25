# GOOtester V13 — Gate G2 Checkpoint (`e2420f4`)

- **Gate:** `G2` (`V13-C` + `V13-D` Backend + `V13-E` Backend Compat + `V13-F` Server Event Journal & Projector)
- **Branch:** `feat/v13-conversational-workspace` (isolated worktree; zero push, zero remote mutation)
- **Anchored Baseline:** `c73a12725a44f8a835449389858a7106101cac4e`
- **Pinned Gate G0 SHA:** `b4b8749fbec249faeff5f5f98c7fac0a1c9cf3ba` (checkpoint `30531e5`)
- **Pinned Gate G1 SHA:** `aa5a968ba8816a1c998a8bab2fdc96efd41001d6` (checkpoint `96b0a17`)
- **Pinned Gate G2 SHA:** `e2420f45ec25c6a85801966335a9b5c4b9006669` (`e2420f4`)
- **Verified UTC:** `2026-11-25T22:39:11Z`

## 1. Deliverables Landed in Gate G2 (`e2420f4`)
1. **Additive Migration `0011` & Reconciliation (`migrations/0011_v13_conversational_workspace.sql`, `schema.sql`, `scripts/migrate_reconcile.mjs`)**
   - Strictly additive DDL (`0` destructive `DROP`/`TRUNCATE` statements; SHA-256 `0a402ea3f4a02bb087ba084b763fa2b00edf3f049a37af3f2a455e59f75136c7`).
   - Added 7 tenant-scoped tables with `ON DELETE RESTRICT` FKs, bounded payload `CHECK` constraints, and partial deduplication indexes:
     `workspace_threads`, `workspace_messages`, `workspace_events`, `workspace_action_receipts`, `workspace_read_states`, `workspace_drafts`, `workspace_preferences`.
   - Zero mutation to `system_settings` or any historical commerce/campaign/entitlement row (`legacy_checksum_equal: true`, `0` FK violations, interrupted-migration resume + idempotent rerun + SQLite backup/restore parity verified).

2. **Durable Event Journal, Projector & Action Engine (`src/lib/workspace_v13.js`, `src/worker.js`, `src/lib/crypto_utils.js`)**
   - Feature flag `v13_workspace_enabled` (fail-closed `503 WORKSPACE_CONFIG_UNAVAILABLE` on DB config error; clean `403 WORKSPACE_DISABLED` + `fallback_route` when disabled while classic `/api/app/*` routes remain live).
   - Full `W01..W14` workspace endpoints wired under authenticated + CSRF-protected `/api/app/workspace/*` with OpenAPI parity (`docs/openapi.v12.json` & `docs/v12a/API_CONTRACT.openapi.json` synchronized at 127 paths / 30 schemas).
   - Idempotent domain reconciler projecting all 10 domain sources without `LIMIT 30`/`LIMIT 20` truncation, atomic `workspace_threads.last_seq` `RETURNING` allocation, explicit `earliest_cursor`/`next_cursor`/`has_more`/`partial`/`410 CURSOR_RESET_REQUIRED`/`403 FOREIGN_CURSOR_FORBIDDEN`, and projector fault isolation (`projection_degraded: true` never reverses committed domain writes).
   - Complete server `ActionRegistry` (`A01..A32`) delegating directly to `commerce_v122.js`, `v12b_routes.js`, `play_console_sync_v12f.js`, `webhooks_v12f.js`, `agent_api_v12e.js`, and `auth_security.js` with `409 STALE_ACTION_REVISION`, single-use `confirmation_nonce` (`409 CONFIRMATION_NONCE_INVALID`), and idempotent `workspace_action_receipts`.
   - Deterministic EN/VI/JA command router + prompt-injection guard + optional OFF-by-default bounded AI intent adapter (`V13-220`, `V13-221`, `V13-178`).
   - Local dev server (`scripts/v12b_local_server.mjs`) updated with `V13_WORKSPACE_ENABLED` and fresh customer seed `dev_fresh@example.test / DemoPass!123` for Stage 2 Frontend E2E.

3. **Security Hardening Findings Caught & Fixed During G2 Verification**
   - **`V13-173` (`src/lib/agent_api_v12e.js`, `src/worker.js`):** Added `POST` alias alongside `PUT` on `/api/app/campaigns/:id/releases/upload-binary` (`E19`) and enforced ZIP/PK magic-byte + allowed `Content-Type` validation (`422 INVALID_APK_BINARY` / `INVALID_APK_CONTENT_TYPE`) plus `413` bound check strictly BEFORE any `app_releases` insert or R2 write.
   - **`V13-174` (`src/lib/r2_storage_v12d.js`, `src/lib/workspace_v13.js`):** Hardened `fetchArtifactRawForTenant` to block downloads when `artifact_status !== 'present'` (`404 ARTIFACT_UNAVAILABLE`) in addition to blocking unredacted (`403`) and cross-tenant (`403`) access, and fixed `qa_artifacts` ownership join through `qa_runs`.
   - **`V13-165..167` (`src/lib/workspace_v13.js`, `src/worker.js`):** 8-category secret scanner (`422 SECRET_MATERIAL_REJECTED`, zero storage, zero raw echo/logging) enforced across `W04` messages, `W10` drafts, and `E20` `/api/app/support`.
   - **`V13-176` (`src/lib/workspace_v13.js`):** Strict exclusion of `v12b_support_messages.visibility = 'internal_only'` from both workspace projection and `W14` search.

## 2. Full Verification Matrix (`e2420f4`) — 328 / 328 PASS (0 Failures)
| Command | Result | Exact Counts |
| --- | --- | --- |
| `npm run lint` | PASS | `0` errors, `0` warnings (`70` JS, `16` PY, `13` SQL, `11` public, `530` scanned) |
| `npm run typecheck:frontend` | PASS | `0` TypeScript errors |
| `npm run build` | PASS | `dist/v12b-app.html`, `csp_checked: true` |
| `npm run test:baseline` | PASS | `11 / 11` |
| `npm run test:migrations` | PASS | `5 / 5` (`0001..0011`, backup/restore, interrupted resume) |
| `npm run test:unit` | PASS | `39 / 39` |
| `npm run test:ui` | PASS | `12 / 12` |
| `npm run test:integration` | PASS | `4 / 4` |
| `npm run test:r2` | PASS | `18 / 18` |
| `npm run test:v12c` | PASS | `13 / 13` |
| `npm run test:py` | PASS | `72 / 72` |
| `npm run test:v12d` | PASS | `7 / 7` |
| `npm run test:v12e` | PASS | `7 / 7` |
| `npm run test:v12f` | PASS | `4 / 4` |
| `npm run test:v122` | PASS | `20 / 20` (V12.2 commerce & 20-parallel x3 races) |
| `npm run test:v13` | PASS | `6 / 6` (`V13-G2-01..06`: bootstrap, commerce, 5x 20-parallel x3 races, event journal/10k pagination, security/secret-scanner, flag-off/0011 restore/AI adapter) |
| `npm run test:seo` | PASS | `3 / 3` |
| `npm run test:v12b:api` | PASS | `3 / 3` |
| `npm run test:v12b:ui` | PASS | `104 / 104` (4 vitest suites) |
| **TOTAL** | **PASS** | **`328 / 328` PASS (`0` FAIL, `0` regressions)** |

## 3. Acceptance Ledger Snapshot (`docs/v13/handoff/TEST_RESULTS.csv`)
- **PASS:** `83 / 222` (backend commerce, concurrency, durable journal, security, migration, ops/regression)
- **NOT_RUN:** `132 / 222` (Stage 2 Frontend screens `S01..S32`, client sync/virtualization, WAAPI motion & WCAG/a11y browser QA, V12.2 full 125-row V13 UI mapping)
- **BLOCKED:** `7 / 222` (`V13-212..216`, `V13-218`, `V13-222` — external staging/Dodo sandbox/physical P780/24h+72h soak/physical mobile/owner decisions `O01..O07`)

## 4. Stage 2 Frontend Handoff Contract
- Build against frozen Gate G1 docs (`SCREEN_STORYBOARDS_S01_S32.md`, `ADR-001`, `ADR-002`, `ASSET_MANIFEST.json`, `frontend/src/workspace/assets/*`) and frozen Gate G2 APIs (`W01..W14`, `E01..E24` incl. `E19` PUT+POST, OpenAPI schemas).
- Enforce strict CSP (`style-src 'self'`, zero inline `style=`, WAAPI `element.animate()` + CSS classes only, zero `localStorage`/`sessionStorage`/`dangerouslySetInnerHTML`).
- Local test accounts available in `scripts/v12b_local_server.mjs`: `dev_fresh@example.test / DemoPass!123` (fresh zero-plan customer) plus existing seeded customer/admin fixtures.
