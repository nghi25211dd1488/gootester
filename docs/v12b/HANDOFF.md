# GOOtester V12-B Repository Handoff Index (`G6`)

- **Branch**: `feat/v12b-closed-testing-ux`
- **Pull Request**: `https://github.com/hello-tako/gootester/pull/2` (base `fix/v12-security-data-integrity`, **NOT MERGED**)
- **GitHub Actions CI Run**: `https://github.com/hello-tako/gootester/actions/runs/45417934447` (**BLOCKED** — `steps: 0`, account billing/spending limit; clean `/tmp` clone verified locally `PASS`)
- **Base Core Branch (Merged)**: `fix/v12-security-data-integrity` (`e0c501e7903f1c5aeaac394b0b827732feb79336`, PR #1 — independent verdict `ACCEPT FOR STAGING`)
- **Original Mainline SHA (`main`)**: `1ad9e911dbf014e109465f1928dd8d62cb9b1467` (untouched)
- **Verified Code Commit SHA**: `c4d0b0e957e6e704817a25b4c29f9f72a51256aa`
- **Synthetic Local Test Fixtures Only**: `@example.test` accounts (`dev_demo@example.test`, `dev_other@example.test`, `ops_demo@example.test`), `[DEMO]` app names, synthetic local device secrets (`dev_sim_001`/`dev_sim_002`). Zero real PII, emails, serials, or live credentials anywhere.

## Complete Deliverable Manifest (`docs/v12b/`)

| # | Required Deliverable (`templates/HANDOFF.md`) | File Path | Status |
|---:|---|---|---|
| 1 | Baseline Audit | [BASELINE.md](./BASELINE.md) | Complete |
| 2 | Execution Plan | [PLAN.md](./PLAN.md) | Complete |
| 3 | Route Matrix | [ROUTE_MATRIX.md](./ROUTE_MATRIX.md) | Complete |
| 4 | API Contract Matrix | [API_MATRIX.md](./API_MATRIX.md) & [API_MATRIX.csv](./API_MATRIX.csv) | Complete |
| 5 | Screen Traceability & 138-Check Matrix | [SCREEN_TRACEABILITY.csv](./SCREEN_TRACEABILITY.csv) & [SCREEN_TEST_MATRIX.csv](./SCREEN_TEST_MATRIX.csv) | Complete (`46/46` routes, `138/138 PASS`) |
| 6 | Policy & Compliance Copy Draft | [POLICY-COPY.md](./POLICY-COPY.md) | Complete (pending owner approval `V12B-RR-01`) |
| 7 | Design System & Component Catalog | [COMPONENTS.md](./COMPONENTS.md) | Complete |
| 8 | Architecture Decision Records | [ADR/ADR-001-frontend-stack.md](./ADR/ADR-001-frontend-stack.md), [ADR/ADR-002-migration-rev2-alignment.md](./ADR/ADR-002-migration-rev2-alignment.md), [ADR_REGISTER.csv](./ADR_REGISTER.csv) | Complete |
| 9 | First-Party Asset Provenance Manifest | [ASSET_MANIFEST.csv](./ASSET_MANIFEST.csv) | Complete (`26` first-party assets, SHA-256) |
| 10 | Runtime Browser Screenshot Manifest | [SCREENSHOT_MANIFEST.json](./SCREENSHOT_MANIFEST.json) & `screenshots/*.png` | Complete (`101` PNGs, `100%` SHA-256 verified) |
| 11 | Visual Review Report | [VISUAL_REVIEW.md](./VISUAL_REVIEW.md) | Complete |
| 12 | Test Execution Results | [TEST_RESULTS.md](./TEST_RESULTS.md) | Complete (`102` V12-A + `81` V12-B PASS) |
| 13 | Security, Privacy & Integrity Regression | [SECURITY_REGRESSION.md](./SECURITY_REGRESSION.md) | Complete |
| 14 | Performance & Accessibility (WCAG 2.2 AA) | [PERFORMANCE_ACCESSIBILITY.md](./PERFORMANCE_ACCESSIBILITY.md) | Complete |
| 15 | Staging, Migration & Rollback Rehearsal | [STAGING_REPORT.md](./STAGING_REPORT.md) | Complete (local PASS / remote BLOCKED) |
| 16 | Deploy Runbook | [DEPLOY_RUNBOOK.md](./DEPLOY_RUNBOOK.md) | Complete |
| 17 | Rollback Runbook | [ROLLBACK_RUNBOOK.md](./ROLLBACK_RUNBOOK.md) | Complete |
| 18 | Residual Risks & Blockers | [RESIDUAL_RISKS.md](./RESIDUAL_RISKS.md) | Complete (`9` tracked items) |
| 19 | Master Implementation Report (`B01`–`B50`) | [IMPLEMENTATION_REPORT.md](./IMPLEMENTATION_REPORT.md) | Complete |
| 20 | Linked Core V12-A Rev 2 Artifacts | [docs/v12a/RELEASE_REPORT.md](../v12a/RELEASE_REPORT.md), [docs/v12/V12-RELEASE-REPORT.md](../v12/V12-RELEASE-REPORT.md) | Linked intact |

## Reproducible Verification Commands (Clean Checkout)

```bash
npm ci --prefix frontend
npm run build
npm run lint
npm run test:all
npm run test:v12b:api
npm run typecheck:frontend
npm run test:v12b:ui
npm --prefix frontend run test:e2e
node scripts/generate_v12b_docs.mjs
```

## Explicit Missing Access / Owner Gates Before Production Launch
1. **Owner Legal Sign-Off (`V12B-RR-01`)**: Approve Terms, Privacy, and Retest/Refund copy (`POLICY-COPY.md`) and update `system_settings.policy_refund_version`.
2. **Real Consented Human Tester Supply (`V12B-RR-02`)**: Onboard verified consented testers in `testers` table before enabling paid sales (`INV-05`).
3. **Cloudflare Staging Deploy & Live Rollback Drill (`V12B-RR-03`)**: Execute `DEPLOY_RUNBOOK.md` and `ROLLBACK_RUNBOOK.md` against `[env.staging]`, plus live Lighthouse scan (`V12B-RR-07`).
4. **Live Dodo Payments Sandbox Verification (`V12B-RR-05`)**: Run one real sandbox checkout + webhook settlement on staging.
5. **GitHub Actions Runner Billing (`V12B-RR-04`)**: Enable GitHub Actions minutes so `.github/workflows/ci.yml` executes remotely on PR checks.
