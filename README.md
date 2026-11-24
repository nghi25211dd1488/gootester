# gootester.com — Enterprise Google Play 12-Tester / 14-Day SaaS & Hardware Engine (v11.0)

Production Cloudflare Edge Worker + Cloudflare D1 + Dodo Payments Live + AI Studio / CI Bridge + Physical Android Automation Engine (`agent/`).

## Live Deployment
- **Landing Page:** https://totentung.tech/ (and https://gootester.totentung.tech/)
- **Developer Console (Server-Side Auth Protected):** https://totentung.tech/app
- **Super-Admin RBAC Portal (Server-Side RBAC Protected):** https://totentung.tech/admin
- **Dodo Payments Standard Webhook (`whsec_`):** `https://totentung.tech/api/webhooks/dodopayments`
- **AI Studio / CI Release Webhook (`gt_live_`):** `https://totentung.tech/api/v1/ci/release`

## Repository Structure
- `src/worker.js` — Cloudflare Edge Worker v11.0:
  - Server-side route guards on `/app` and `/admin` (`run_worker_first` before static assets).
  - Strict `Origin` CSRF validation + allowlisted CORS.
  - Verified Google & GitHub OAuth 2.0 + PBKDF2-SHA256 email authentication.
  - Campaign-bound **Dodo Payments Live** checkout (`live.dodopayments.com/checkouts`) + dual payment verification (`whsec_` Standard Webhooks + active server-to-server `/api/app/checkout/verify`).
  - Smart AI Studio / Capacitor / Expo / Gradle config parser (`/api/app/parse-config`) and SHA-256 `gt_live_` developer API keys (`/api/v1/ci/release` & `/api/v1/ci/status`).
  - HMAC-SHA256 hardware bridge (`/api/worker/*`) with 60s anti-replay window and self-healing lease queue.
- `schema.sql` — Cloudflare D1 production schema (`gootester-db`, zero plaintext secrets in DB).
- `public/` — Cohesive editorial UI (`styles/editorial.css`, `index.html`, `login.html`, `app.html`, `admin.html`).
- `agent/` — Modular Python physical Android runner:
  - `agent/adb_core.py` — Standardized `(rc, stdout, stderr)` ADB wrapper, UI XML dumper, and Android Vitals collector (`dumpsys meminfo`, `gfxinfo`, `logcat -b crash`).
  - `agent/app_runner.py` — Play Store closed-track opt-in/update checker, optional multilingual Google OAuth picker, universal UI graph explorer, and `proof_sha256` generator.
  - `agent/cloud_daemon.py` — HMAC-SHA256 signed daemon syncing `TINNO P780` (`cdaa0854`) with Cloudflare D1.

## Operations
```bash
# 1. Apply D1 schema (first-time setup only)
npx wrangler d1 execute gootester-db --remote --file=schema.sql

# 2. Deploy Cloudflare Worker & static assets
npx wrangler deploy

# 3. Verify physical hardware heartbeat & poll once (reads WORKER_HMAC_SECRET from .env.agent)
python3 -m agent.cloud_daemon --once

# 4. Run continuous physical hardware daemon
python3 -m agent.cloud_daemon --interval 25
```
