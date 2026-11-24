# gootester.com — Autonomous Google Play 12-Tester / 14-Day Platform

Full-stack Cloudflare Edge Worker + Cloudflare D1 + Dodo Payments Live + Physical Android Hardware Automation Engine (`TINNO P780`).

## Live Deployment
- **Production Domain:** https://totentung.tech/ (and https://gootester.totentung.tech/)
- **Developer Console:** https://totentung.tech/app
- **Super-Admin Portal:** https://totentung.tech/admin
- **Dodo Payments Live Webhook:** `https://totentung.tech/api/webhooks/dodopayments`

## Architecture
- `src/worker.js` — Cloudflare Edge Worker (PBKDF2 Auth, Google & GitHub OAuth 2.0, Dodo Payments Checkout Sessions & `whsec_` Standard Webhooks verification, Multi-Tenant Console API, RBAC Admin API, HMAC-SHA256 Hardware Bridge, and 6-hour Scheduled Cron Orchestrator).
- `schema.sql` — Cloudflare D1 database schema (`gootester-db`, ID: `383a8b8c-09d5-4e50-8f3b-592055a9dcb0`).
- `public/` — Editorial Studio frontend (`index.html`, `login.html`, `app.html`, `admin.html`, `checkout.html`).
- `p780_cloud_agent.py` — Cryptographic HMAC-SHA256 daemon connecting physical Android hardware (`TINNO P780 / cdaa0854`) to Cloudflare D1.
- `p780_hyper_engine.py` — Physical Android automation pipeline (Google Play Store account switcher, auto-install/opt-in, 5-tab curriculum & Universal Stateful UI Graph Explorer, Vitals collector, and `proof_sha256` receipt generator).

## Commands
```bash
# Deploy Cloudflare Worker & static assets
wrangler deploy

# Run physical hardware cloud sync agent
python3 p780_cloud_agent.py --url https://totentung.tech --serial cdaa0854
```
