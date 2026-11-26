# GOOtester V13 — Gates G3 + G4 Checkpoint (`b111133`)

- **Gates:** `G3` (`V13-B` Shell & Route Parity + `V13-D/E` All 32 Screen States & 24 Rich Message Types) & `G4` (`V13-F` Client Realtime Sync, Multi-Tab & 10k Bounded Virtualization + `V13-G` CSP-Safe WAAPI Motion `M01..M15` & Accessibility)
- **Branch:** `feat/v13-conversational-workspace` (isolated worktree; zero push, zero remote mutation)
- **Anchored Baseline:** `c73a12725a44f8a835449389858a7106101cac4e`
- **Pinned Gate G0 SHA:** `b4b8749fbec249faeff5f5f98c7fac0a1c9cf3ba` (checkpoint `30531e5`)
- **Pinned Gate G1 SHA:** `aa5a968ba8816a1c998a8bab2fdc96efd41001d6` (checkpoint `96b0a17`)
- **Pinned Gate G2 SHA:** `e2420f45ec25c6a85801966335a9b5c4b9006669` (checkpoint `7e181e7`)
- **Pinned Gate G3 + G4 SHA:** `b111133fb2c1e90f8c5800c47df7ae9e54fb62f9` (`b111133`)
- **Verified UTC:** `2026-11-25T23:19:43Z`

## 1. Deliverables Landed in Gates G3 + G4 (`b111133`)
1. **Studio Chat Shell, Responsive Breakpoints & Complete Route Parity (`V13-B`)**
   - `frontend/src/workspace/WorkspaceApp.tsx`, `WorkspaceRouteGate.tsx`, `workspace.css`, `i18n.ts`, `frontend/src/app/router.tsx`, `frontend/vite.config.ts`.
   - Exact Studio Chat geometry (`64px` Navigation Rail, `264px` Sidebar, `72px` Header with `Sandbox` pill strictly gated on `payment_environment === 'test'`, fluid `860px` max Canvas, sticky Suggestion Chips & multiline Composer, optional `344px` Context Inspector hidden by default; Tablet drawer/overlay and Mobile `60px` Header + `60px + env(safe-area-inset-bottom)` Bottom Tab Bar with `visualViewport` virtual-keyboard support).
   - Full 29-route parity (`docs/v13/ROUTE_PARITY.csv`) plus `/app/workspace/:conversationId` with zero nested shells, query preservation (`?plan`, `?tier`, `?intent`, `?checkout=return`, `?order_id`, `?view=classic`), and fail-closed classic V12.2 fallback on `?view=classic`, `403 WORKSPACE_DISABLED`, `503 WORKSPACE_CONFIG_UNAVAILABLE`, or `WorkspaceErrorBoundary`.
   - English default + pilot Vietnamese (`vi`) & Japanese (`ja`) UI strings and slash command aliases.

2. **All 24 Rich Message Types (`M01..M24`) & All 32 Screen States (`S01..S32`) (`V13-D`, `V13-E`)**
   - `frontend/src/api/client.ts` (`W01..W14`, `fetchArtifactBlob`, `uploadCampaignReleaseBinaryWithProgress`), `frontend/src/workspace/types.ts`, `MessageCardRenderer.tsx`, `WorkspacePanels.tsx`, `WorkspaceModals.tsx`, `security.ts`.
   - Strict discriminated-union card renderer with automatic `M20` safe downgrade (`actions: []`) for unknown `kind` or `schema_version > 1` (`V13-146`).
   - Full commerce flow (`S01..S09`) reusing authoritative V12.2 server endpoints: live `/api/app/plans` quotes (unavailable disabled), collapsed promo disclosure, versioned terms checkbox, expired quote terms reset + `Refresh quote`, `$0` promo redemption with zero Dodo call, neutral `S02`/`S03` pending/review cards with zero duplicate pay CTA or celebration, authoritative `verifyPurchase` on `S08`, explicit multi-entitlement selection on `S04`, and local config/APK preview + immutable package confirmation on `S09`.
   - Full operations & tools (`S10..S32`): manual Play setup (`testers@gootester.com`), dedicated secure Play Auto-Sync modal outside chat (clears Service Account JSON on submit/close/unmount/logout), honest service-window vs human-participation vs supplemental hardware QA separation (`Not measured` never shown as `0`), authorized redacted Evidence Lightbox (`403/404` safe fallback), streaming binary `.apk` upload (`<= 150 MiB`, real XHR byte progress, `AbortController` cancel, client secret-file blocking), Billing dual-read & refund review, Support inbox/thread with explicit `Support team` vs `System update` badges, Developer Tools (webhooks/pairing/MCP/CI), One-Time Secret modal outside chat, Multi-app keyboard pin reorder, Production guidance (zero Google form auto-submit), Command Palette (`⌘K`/`Ctrl+K`), Offline/Session-Expired/Error recovery (`S27..S29`), and Security/Theme/Reduce-Movement settings (`S24`).
   - Client 8-category pre-flight secret detector blocking PEM keys, Service Account JSON, API/webhook/GitHub/Google/JWT tokens, `password=` assignments, and Luhn payment cards BEFORE any network transmission (`V13-165..167`).

3. **Client Realtime Sync, Multi-Tab & 10k Bounded Virtualization (`V13-F`)**
   - `frontend/src/workspace/sync.ts`, `MessageList.tsx`, `frontend/src/hooks/useAuth.tsx`.
   - Incremental `W05` polling (12–18s jittered when visible & online; pauses on `visibilityState === 'hidden'` or `offline`; immediate single catch-up on focus/visible/online; honors `429 Retry-After` capped at 60s; immediate halt on `401` triggering `S28`; full resync on `410 CURSOR_RESET_REQUIRED`).
   - Tenant-opaque `BroadcastChannel('gootester_v13_sync')` carrying invalidation hints only (ignores foreign tenant tags and post-logout events).
   - Central `purgeAllWorkspaceSessionState()` wired into `useAuth.tsx` on logout, logout-all, and cross-tenant user ID switches — immediately clearing TanStack Query cache, workspace stores, ObjectURLs, BroadcastChannel listeners, and aborting in-flight XHR uploads (`V13-148`, `V13-168`, `V13-169`).
   - CSP-safe bounded windowed `MessageList` (`WORKSPACE_WINDOW_SIZE = 60`): renders 10,000-message threads in `< 1,500` DOM nodes (`<= 60` mounted rows, `0` inline styles) with synchronous `useLayoutEffect` scroll-anchor preservation on history prepend (`V13-144..145`), `<= 96px` bottom stickiness / `"New update ↓"` pill (`V13-188`), and single polite `aria-live` region (`V13-191`).

4. **CSP-Safe WAAPI Motion `M01..M15` & Accessibility (`V13-G`)**
   - `frontend/src/workspace/motion.tsx` (`MOTION_TOKENS` synchronized with `design/tokens.json`, analytical spring `stiffness: 360, damping: 34, mass: 0.8`, bounded LRU `Set` max 500 preventing virtual-scroll remount re-animation, instant `.cancel()` on reduced-motion / hidden tab / offline / logout / unmount / `?settle=1`, `WaapiProgressBar` using WAAPI `scaleX`, `GraphemeStreamText` via `Intl.Segmenter` with `.ws-sr-only` single complete text + `Skip` button, once-per-grant `M06` checkmark + `<= 500ms` SVG burst).
   - IME `isComposing` / `keyCode === 229` composer guard (`V13-187`), `⌘K` focus restore on Escape (`V13-184..185`), Dark & Light theme `axe-core` WCAG 2.1 AA audits with `0` violations.

## 2. Strict CSP, Storage & Bundle Budget Proof (`b111133`)
| Check | Result | Measured Value / Evidence |
| --- | --- | --- |
| Strict `style-src 'self'` build check | **PASS** | `scripts/postbuild_v12b.mjs` -> `{"ok":true,"spa_shell":"dist/v12b-app.html","csp_checked":true}` |
| Static CSP/Storage grep on `frontend/src/workspace/` | **PASS** | `0` inline `style=`, `0` `.style.*`, `0` `dangerouslySetInnerHTML`/`innerHTML`, `0` `localStorage`/`sessionStorage`/`IndexedDB` |
| V13 Workspace JS bundle delta (`<= 200 KiB` gzip budget) | **PASS** | `chunk-workspace-Co2OBFs2.js`: **`55.63 kB` gzip** (`207.98 kB` raw) |
| V13 Workspace CSS bundle | **PASS** | `chunk-workspace-BkIhzVk-.css`: **`5.20 kB` gzip** (`23.22 kB` raw) |
| Combined V13 Workspace gzip delta | **PASS** | **`60.83 kB` gzip** (`30.4%` of `200 KiB` budget) |

## 3. Full Verification Matrix (`b111133`) — 344 / 344 PASS (0 Failures)
| Command | Result | Exact Counts |
| --- | --- | --- |
| `npm run lint` | PASS | `0` errors, `0` warnings (`70` JS, `16` PY, `13` SQL, `11` public, `544` scanned) |
| `npm run typecheck:frontend` | PASS | `0` TypeScript errors |
| `npm run build` | PASS | `dist/v12b-app.html`, `csp_checked: true` (`chunk-workspace`: `55.63 kB` JS + `5.20 kB` CSS gzip) |
| `npm run test:baseline` | PASS | `11 / 11` |
| `npm run test:migrations` | PASS | `5 / 5` |
| `npm run test:unit` | PASS | `39 / 39` |
| `npm run test:ui` | PASS | `12 / 12` |
| `npm run test:integration` | PASS | `4 / 4` |
| `npm run test:r2` | PASS | `18 / 18` |
| `npm run test:v12c` | PASS | `13 / 13` |
| `npm run test:py` | PASS | `72 / 72` |
| `npm run test:v12d` | PASS | `7 / 7` |
| `npm run test:v12e` | PASS | `7 / 7` |
| `npm run test:v12f` | PASS | `4 / 4` |
| `npm run test:v122` | PASS | `20 / 20` |
| `npm run test:v13` | PASS | `6 / 6` |
| `npm run test:seo` | PASS | `3 / 3` |
| `npm run test:v12b:api` | PASS | `3 / 3` |
| `npm run test:v12b:ui` | PASS | `120 / 120` (5 Vitest suites: `admin_routes` 25, `components` 29, `customer_routes` 36, `v122_commerce_ux` 14, `v13_workspace_ux` 16) |
| **TOTAL** | **PASS** | **`344 / 344` PASS (`0` FAIL, `0` regressions)** |

## 4. Acceptance Ledger Snapshot (`docs/v13/handoff/TEST_RESULTS.csv`)
- **PASS:** `95 / 222` (`83` G2 backend/commerce/journal/security/ops rows + `12` newly verified G3/G4 local integration rows: `V13-139..146`, `V13-148`, `V13-168..169`, `V13-206`, plus `V13-202` refreshed to `344 / 344 PASS`).
- **NOT_RUN:** `120 / 222` — strictly reserved for real-browser Playwright E2E, multi-viewport (`320/390/768/1024/1440/1920`, dark/light) screenshot manifests (`V13-001..096`), real Chromium frame-time/CLS/INP/LCP/200%-zoom/contrast traces (`V13-179..200`, annotated where jsdom/axe checks already passed), full 125-row V12.2 UI mapping (`V13-203`), and Firefox/WebKit coverage (`V13-217`). Zero inflated jsdom PASS claims!
- **BLOCKED:** `7 / 222` (`V13-212..216`, `V13-218`, `V13-222` — external staging/Dodo sandbox/physical P780/24h+72h soak/physical mobile/owner decisions `O01..O07`).

## 5. Stage 2 Browser E2E & Independent Reviewer Handoff
- Start isolated local server: `node scripts/v12b_local_server.mjs` (serves compiled `dist/` via `src/worker.js` with `V13_WORKSPACE_ENABLED=true` and `dev_fresh@example.test / DemoPass!123`, `dev_demo@example.test / DemoPass!123`, `dev_other@example.test / DemoPass!123`).
- Use `?settle=1` only for deterministic static screenshot captures; verify live WAAPI `M01..M15` frame traces without `?settle=1`.
- Verify zero console errors, zero CSP violations, `0px` horizontal overflow across `320/390/768/1024/1440/1920` and `200%` zoom, dark & light contrast, and `?view=classic` fallback.
