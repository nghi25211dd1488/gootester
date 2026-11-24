# GOOtester V12-B Implementation Plan (`G0` -> `G6`)

## Gate Schedule & Ownership
| Gate | Scope | Owner(s) | Exit Artifact |
|---|---|---|---|
| G0 | Baseline verification, worktree creation, route/API/traceability maps, ADR-001 | `uxb-lead` | `BASELINE.md`, `PLAN.md`, `ROUTE_MATRIX.md`, `API_MATRIX.md`, `SCREEN_TRACEABILITY.csv`, `ADR-001` |
| G1 | Core V12-A gate verification + additive V12-B schema (`migrations/0003_v12b_ops_support_feedback.sql`) & `src/lib/v12b_routes.js` | `uxb-lead` | All 82 V12-A tests + V12-B contract tests PASS |
| G2 | Design tokens, original SVG brand kit & mascot assets, WCAG 2.2 AA component library, shells, typed API client & SPA router | `uxb-lead`, `uxb-design` | `frontend/src/components/`, `frontend/public/assets/brand/`, `ASSET_MANIFEST.csv`, `components.test.tsx` |
| G3 | Public (P01-P06), Auth (U01-U04), Customer Console (C01-C17), System (X01) routes + truthful English copy | `uxb-customer` | `frontend/src/routes/{public,auth,customer,system}/`, `customer_routes.test.tsx` |
| G4 | Dark-sidebar Operations Admin Portal (A01-A18) with step-up, RBAC, audited actions & feature-gated transparency | `uxb-admin` | `frontend/src/routes/admin/`, `admin_routes.test.tsx` |
| G5 | Full integration, `fix/v12-security-data-integrity` sync, 138 screen test checks, Playwright E2E, runtime screenshots (1440/390 + 320/768/920/1280), accessibility/security/performance verification | `uxb-lead` | `docs/v12b/screenshots/*.png`, `SCREENSHOT_MANIFEST.json`, `VISUAL_REVIEW.md`, `TEST_RESULTS.md`, `SECURITY_REGRESSION.md`, `PERFORMANCE_ACCESSIBILITY.md` |
| G6 | Clean checkout build/rehearsal, staging runbook, rollback runbook, PR to GitHub + CI green, handoff to independent reviewer (`@uxb-auditor`) | `uxb-lead` -> `uxb-auditor` | `IMPLEMENTATION_REPORT.md`, `HANDOFF.md`, `STAGING_REPORT.md`, `DEPLOY_RUNBOOK.md`, `ROLLBACK_RUNBOOK.md`, `RESIDUAL_RISKS.md` |
| G7 | Independent review & Owner sign-off (NEVER self-merged/deployed) | `uxb-auditor` -> Owner | Review verdict |

## Non-Overlapping Directory Ownership
- `uxb-lead`: `frontend/package.json`, `frontend/src/app/`, `frontend/src/api/`, `frontend/src/design/`, `frontend/src/hooks/`, `frontend/e2e/`, `migrations/0003_v12b_ops_support_feedback.sql`, `src/lib/v12b_routes.js`, `src/worker.js`, `scripts/`, `test/`, `docs/v12b/` (except `ASSET_MANIFEST.csv`), git commits & PR.
- `uxb-design`: `frontend/src/components/`, `frontend/src/assets/`, `frontend/public/assets/brand/`, `docs/v12b/ASSET_MANIFEST.csv`, `frontend/src/tests/components.test.tsx`.
- `uxb-customer`: `frontend/src/content/`, `frontend/src/routes/public/`, `frontend/src/routes/auth/`, `frontend/src/routes/customer/`, `frontend/src/features/customer/`, `frontend/src/routes/system/`, `frontend/src/tests/customer_routes.test.tsx`.
- `uxb-admin`: `frontend/src/routes/admin/`, `frontend/src/features/ops/`, `frontend/src/tests/admin_routes.test.tsx`.
- `uxb-auditor`: Strictly read-only independent auditor across all gates.
