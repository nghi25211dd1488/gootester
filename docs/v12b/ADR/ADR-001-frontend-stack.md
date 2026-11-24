# ADR-001: V12-B Frontend Stack, Asset Pipeline & Security Boundary

- **Status**: Accepted
- **Date**: 2026-11-24
- **Author**: `uxb-lead`

## Context
GOOtester V12-A hardened the Cloudflare Worker backend (`src/worker.js`, `src/lib/*`, D1 migrations) and established strict CSP (`script-src 'self'`, zero `unsafe-inline`/`unsafe-eval`), server-side route guards (`run_worker_first = true`), HttpOnly host-only session cookies, and 82 automated tests (including `test/wp6_xss_csp_ui.test.mjs` validating V12-A legacy static assets in `public/`).
V12-B replaces the frontend with a 46-view Cream + Charcoal + Electric Lime experience covering Public, Auth, Customer Console, and Dark-Sidebar Operations Admin Portal.

## Decision
1. **Frontend Framework & Tooling (`frontend/`)**:
   - **React 19 + TypeScript (strict) + Vite 6 + React Router 7 + TanStack Query 5 + Zod 3 + Lucide React**.
   - Locked deterministically via `frontend/package-lock.json`.
   - Test stack: **Vitest + React Testing Library + jsdom + axe-core** for unit/component/a11y tests, and **Playwright** for real Chromium E2E and runtime screenshot verification across `320/390/768/920/1280/1440`px.
2. **Styling & Strict CSP Compatibility**:
   - Canonical CSS custom properties in `frontend/src/design/tokens.css` and `base.css` (zero Tailwind runtime/JIT overhead, zero inline `<style>`, zero `style=""` attributes in HTML, zero `unsafe-inline` / `unsafe-eval`).
   - Vite builds code-split ES modules (`vendor-react`, `vendor-data`, `vendor-icons`, `chunk-customer`, `chunk-admin`) into `dist/` with `sourcemap: false` so public landing initial JS stays minimal and admin code never loads on public routes.
3. **Coexistence & Security Preservation**:
   - `wrangler.toml` keeps `run_worker_first = true` on all environments.
   - `src/worker.js` enforces server-side auth/RBAC guards on every `/admin*`, `/app*`, `/dashboard`, `/console`, and `/login*` route BEFORE serving the SPA shell (`Cache-Control: no-store` on all auth/customer/admin HTML responses).
   - Unknown `/api/*` paths always return structured JSON `404` (`API_ROUTE_NOT_FOUND`), never HTML.
   - Unknown non-API routes return HTTP `404` with the SPA shell so client router renders screen `X01` (`404 Not Found`) while preserving truthful HTTP status codes.
   - Legacy `public/` assets remain preserved so all V12-A `wp6` and `wp7` tests continue to execute cleanly without weakening any existing security test.

## Consequences
- Zero `localStorage`/`sessionStorage` token storage; Admin Step-Up tokens live strictly in JS closure memory (`frontend/src/api/client.ts`) and are wiped on logout, user switch, or rejection.
- `dist/` is gitignored and built deterministically from clean checkout via `npm run build` (CI-verified).
- Static scanner (`scripts/lint_and_scan.mjs`) checks both V12-A backend/`public/` AND V12-B `frontend/src/` for XSS sinks (`dangerouslySetInnerHTML`, `innerHTML`, `eval`), `localStorage`/`sessionStorage`, secrets, and non-allowlisted emails.
