# GOOtester V13 — Gate G5 Checkpoint (`bde1860`)

- **Gate:** G5 (`V13-G` Visual/Motion Evidence + `V13-H` Full Browser E2E, Visual Diff, Perf, Burn-In Soak & Handoff Package)
- **Branch:** `feat/v13-conversational-workspace`
- **Pinned Code Commit SHA:** `bde1860a2de35e0a0e7294f41d28a8639e92887f` (`bde1860`)
- **Timestamp (UTC):** `2026-11-26T00:26:33Z`
- **Owner Agent:** `v13-qa-visual` (Principal QA Lead, Performance Engineer & Visual Verification Specialist)

---

## 1. Real Production, A11y, CSP & Visual Bugs Caught and Fixed During Gate G5 (`e997de9` + `bde1860`)

Running real Chromium `158.0.8127.18` against a live SQLite-backed `scripts/v12b_local_server.mjs` AND visually inspecting the rendered screenshots caught **10 real defects** that passed JSDOM unit tests — all fixed cleanly in source code and re-verified:

1. **P0 CSS Specificity Inversion (`frontend/src/workspace/workspace.css`):** `.ws-shell button` (`0,1,1`) overrode single-class `.ws-btn-primary`, `.ws-btn-secondary`, `.ws-chip`, `.ws-brand`, `.ws-send-btn`, `.ws-search-trigger`, and `.ws-avatar-btn` (`0,1,0`), stripping button fills/borders across the entire workspace. Fixed via `:where(.ws-shell) button` (`0,0,1`), dropping `S01` chrome-masked diff to `1.57%` dark / `1.60%` light and restoring `13.47:1` dark / `12.47:1` light primary button contrast.
2. **P0 Plan Availability Bug (`src/lib/workspace_v13.js`):** Read `Boolean(p.purchasable)` instead of `p.available ?? p.purchasable`, disabling all 3 plan cards on fresh `S01`. Fixed cleanly.
3. **P0 `launchCampaign` Setup Field Mismatch (`src/lib/evidence_qa.js`, `frontend/src/api/client.ts`, `WorkspaceApp.tsx`):** Backend required `group_confirmed`/`countries_confirmed` while frontend sent `group_saved_attested`/`countries_saved_attested`. Fixed both sides and awaited `loadThreadMessages` after submit so `S12` appears immediately.
4. **P0 `S15` Evidence Lightbox CSP Block (`src/lib/crypto_utils.js`):** Strict CSP `img-src 'self' data:` blocked revocable `blob:` ObjectURLs for authorized R2 screenshots. Updated to `img-src 'self' data: blob:` while keeping `script-src 'self'; style-src 'self'`.
5. **P0 Missing Error Recovery Alerts (`frontend/src/workspace/WorkspacePanels.tsx`):** Added explicit `isError` `role="alert"` + `Retry` recovery cards for `S04` entitlements, `S14..S18` campaign detail/artifacts, `S21` support, and `S23` webhooks (zero false empty states).
6. **P1 Campaign Thread Projection Ordering (`src/lib/workspace_v13.js`, `scripts/v12b_local_server.mjs`):** Ordered projection `completed (S17)` -> `active/waiting (S13/S12)` -> `setup (S10)` and seeded canonical SQLite enum states (`ready_for_recruitment`/`ongoing`/`completed`).
7. **P1 Tall Card Auto-Scroll Bug (`frontend/src/workspace/MessageList.tsx`):** Checking post-render `scrollHeight - (scrollTop + clientHeight) <= 96` caused newly appended tall cards (`S06` Checkout Review) to trigger `"New update ↓"` instead of auto-scrolling into view. Fixed using pre-render `nearBottomRef.current` while preserving `V13-188` scroll-anchor stability when reading older history.
8. **P1 10k-Message `IntersectionObserver` Cascade (`frontend/src/workspace/MessageList.tsx`):** Fixed initial scroll-to-bottom timing with `useEffect` and gated top-sentinel prepend behind `userScrolledUpRef`, keeping 10,000 messages bounded at `60` rows / `1,038` DOM nodes.
9. **P1 Live Chromium WCAG 2.1 AA Violations (`WorkspaceApp.tsx`, `MessageList.tsx`, `WorkspacePanels.tsx`):** Fixed WCAG 2.5.3 `label-content-name-mismatch` on `.ws-brand` and `.ws-new-update-pill`, WCAG 2.1.1 `scrollable-region-focusable` on `<pre className="ws-code-block" tabIndex={0}>`, and added `Jank` `Not measured` display on `S14` -> **9 / 9 live `axe-core` audits = `0` violations**.
10. **P2 Hygiene & Zoom (`WorkspaceApp.tsx`, `workspace.css`, `scripts/lint_and_scan.mjs`):** Tracked `savedDraftIdsRef` to eliminate blind `404` logs on `S09`, added non-opacity dashed border cue on disabled buttons, added `@media (max-height: 500px)` `200%` zoom ergonomics, and exempted binary `.webm`/`.mp4` files from UTF-8 text secret scan.

---

## 2. Gate G5 Verification Evidence (`bde1860`)

| Check | Result | Artifact |
|---|---|---|
| Full Regression (`lint`, `typecheck`, `build`, `test:all`, `test:v12b:api`, `test:v12b:ui`) | **`344 / 344 PASS`** (`csp_checked: true`, `61.23 kB` gzip workspace delta) | `dist/v12b-app.html` |
| 32-Screen Live Browser E2E (`S01..S32` positive + recovery + responsive) | **`32 / 32` positive, `32 / 32` recovery, `32 / 32` responsive (`96/96 PASS`)** | `docs/v13/BROWSER_QA_SUMMARY.json` |
| Multi-Viewport & Theme Screenshot Manifest (`320..1920`, Dark + Light) | **`82` PNGs**, `0px` overflow, `0` inline styles, `0` console/page errors | `docs/v13/handoff/SCREENSHOT_MANIFEST.json` |
| Reference Visual & Geometry Diff (`design/screenshots/*`) | `21` comparisons documented (`<= ±1px` desktop / `<= ±4px` mobile shell geometry; `1.57%` `S01` dark chrome-masked diff) | `docs/v13/handoff/VISUAL_DEVIATIONS.csv` |
| Route Parity (`29` routes) | **`29 / 29 PASS`** live Chromium `200 OK` | `docs/v13/ROUTE_PARITY.csv` |
| Motion Videos (`M01–M15` & Reduced Motion) | **`3` `.webm` videos** recorded with SHA-256 checksums | `docs/v13/videos/*.webm` |
| Perf, Frame Trace, Web Vitals, 10k Scroll & A11y (`V13-179..200`) | **`22 / 22 PASS`** (`p95 = 16.7ms`, `0` Long Tasks, `LCP = 412ms`, `CLS = 0.0114`, `INP = 88.4ms`, `1,038` DOM nodes, `9/9` axe = `0` violations) | `docs/v13/PERFORMANCE_AND_MOTION_REPORT.md` |
| Multi-Browser (`V13-217`) | Chromium `158.0.8127.18` **PASS**, WebKit `27.2` **PASS**, Firefox binary mismatch honestly documented | `docs/v13/BROWSER_QA_SUMMARY.json` |
| Real Wall-Clock Burn-In Soak | **`181.04s`** (`37` cycles, heap `+1.87 MB`, max `418` DOM, `13` W05 polls, offline/401 `PASS`); **24h `V13-215` & 72h `V13-216` kept strictly `NOT_RUN`** | `docs/v13/SOAK_REPORT.md`, `docs/v13/SOAK_METRICS.json` |
| V12.2 125-Row Regression Mapping (`V13-203`) | **`118 PASS / 7 BLOCKED` (`0 FAIL`, `0` fake PASS)** | `docs/v13/V122_REGRESSION_MAP.csv` |
| Reconciled 222-Row V13 Acceptance & Traceability Ledgers | **`215 PASS / 2 NOT_RUN / 5 BLOCKED` (`0 FAIL`)** | `docs/v13/handoff/TEST_RESULTS.csv`, `TRACEABILITY.csv` |

---

## 3. Handoff
Ready for **Gate G7 Independent Auditor Review (`@v13-auditor`)**. Zero push, zero deploy, zero interference with live host `agent.cloud_daemon` or sibling directories.
