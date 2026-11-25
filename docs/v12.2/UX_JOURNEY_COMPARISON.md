# GOOtester V12.2 — Customer UX Journey Before vs After Comparison

- **Baseline Commit:** `043e1eea947cfc24de3c851f2c5f5ab789660722` (pre-V12.2 `main`)
- **V12.2 Branch:** `feat/v12.2-commerce-first-dashboard`
- **Browser Runtime Verified:** Headless Chromium `153.0.8010.12` against isolated `scripts/v12b_local_server.mjs` (`http://127.0.0.1:4197`, real compiled `dist/` + real `src/worker.js` + `LocalD1Database`)
- **Screenshot Manifest & SHA-256 Hashes:** [SCREENSHOT_MANIFEST.json](SCREENSHOT_MANIFEST.json) (19 real captures; **0** horizontal overflow failures; **0** console/page errors; **8/8** distinct Tab focus targets with **0** focus traps)

---

## Quantitative Friction & Information Architecture Delta

| Metric | Before (`043e1ee`, App-First V12-B) | After (V12.2 Commerce-First) | Delta / Requirement |
|---|---:|---:|---|
| Required app metadata fields before payment (`app_name`, `app_package`, etc.) | **2+ required** (`/app/new` forced before `/plan` & `/checkout`) | **0 required** (`POST /api/app/purchases/checkout` forbids app/campaign fields) | **-100%** (`I01`, `UX-001`) |
| Placeholder / dummy campaigns created before verified payment | **1+ unpaid drafts** per checkout attempt | **0** (`campaigns` & `applications` remain empty until explicit bind) | **-100%** (`I01`, `PAY-001`) |
| Repeated plan selection steps across Pricing -> Auth -> Checkout | **2** (Public `/pricing` -> `/app/new` -> `/app/campaigns/:id/plan`) | **1** (Single selection -> server `purchase_intents` -> `/app/purchases/checkout`) | **-50%** (`UX-002`, `UX-003`) |
| User-visible purchase actions after selecting plan | Multiple competing card/promo/edit controls | **1 primary action** (`Pay securely — $XX` OR `Redeem plan — $0.00`) | Focused `640px` `CommerceShell` (`UX-003`, `UX-007`) |
| Promo code field prominence on default checkout | Always expanded inline | **Collapsed by default** inside native `<details>` (`Have a promo code?`) | Zero distraction (`UX-007`, `UX-008`) |
| Customer primary sidebar navigation items | 7+ mixed nav/account/developer items | **5 calm items** (`Overview`, `My apps`, `Buy a plan`, `Billing`, `Support`) + top-right Account Avatar Menu | Calm IA (`S01..S15`) |
| Global fake max-progress `JourneyStepper` across unrelated apps | **1 global stepper** (`highestStep` across all apps) | **0** (Removed; each app renders its own independent state, clock & CTA) | Honest per-app state (`UX-016`) |
| Campaign workspace primary tabs | **8 tabs** (`Overview`, `Setup`, `Testers`, `Activity`, `Feedback`, `Report`, `Production`, `Retest`) | **3 primary tabs** (`Overview`, `Test results`, `App settings`) with full legacy deep-link compatibility | **-62.5% tab sprawl** (`UX-022`, `REG-005`) |
| Required fields on Post-Payment Connect App (`S07`) | Full add-app form with always-visible importer & version inputs | **2 required fields ONLY** (`App name` + `Android package ID`), importer collapsed inside `<details>` | Minimal connect friction (`UX-012`) |
| Progress trackers on Play Console Setup (`S08`) | Duplicate global + page 4-step steppers | **1 focused `CommerceShell` step indicator** (`Step 2 of 2 · Google Play setup`) | Zero duplicate steppers (`UX-014`) |
| Hardcoded `14-day` duration display on active campaigns | Hardcoded `"14-day"` copy | **Snapshot-driven** (`Day X of 21` for 21-day snapshots; `"Waiting for setup"` when `started_at === null`) | Truthful clock (`UX-019`, `UX-020`) |
| Empty Support screen redundancy (`S14`) | Empty card on left + always-open form on right simultaneously | **1 clean empty state + single `"New support request"` CTA**; unbound paid order selector supported | Clean intake (`UX-025`) |
| Horizontal overflow across `1440`, `1024`, `768`, `390`, `320` px | Untested at `320px` narrow mobile | **0 px overflow** across all 19 verified captures | Responsive WCAG (`UX-028`, `REG-007`) |
| Console / uncaught page errors during journey | Not continuously asserted across V12.2 flows | **0 console errors, 0 page errors** | Clean runtime (`UX-030`) |

---

## Real Captured Screens (Synthetic Local Fixtures)

All PNG files live in `docs/v12.2/screenshots/` with verified SHA-256 digests recorded in `docs/v12.2/SCREENSHOT_MANIFEST.json`:

1. **Public Pricing (`1440×900`, `390×844`):** `s00_pricing_desktop_1440x900.png`, `s00_pricing_mobile_390x844.png` — single selection routes directly to `/app/plans?tier=...&start=1` (or auth with `next` resume).
2. **Workspace Overview (`1440×900`, `1024×768`, `768×1024`, `390×844`, `320×568` + `prefers-reduced-motion`):** `s01_overview_*.png` — 3 truthful KPI cards, single prioritized action card, per-app independent rows, zero `JourneyStepper`.
3. **My Apps (`1440×900`):** `s02_my_apps_desktop_1440x900.png` — clean per-app progress & actions.
4. **Buy a Plan (`1440×900`, `390×844`):** `s03_plans_desktop_1440x900.png`, `s03_plans_mobile_390x844.png` — server-authoritative catalog, zero app fields.
5. **Focused Checkout (`1440×900`, `390×844`, `320×568`):** `s04_checkout_*.png` — focused `640px` `CommerceShell`, zero sidebar clutter, zero app fields, collapsed promo `<details>`, explicit terms version checkbox, single lime `#C1FA45` CTA (`Pay securely — $12`), verified 8-step keyboard `Tab` traversal with 0 traps.
6. **3-Tab Campaign Overview & Consolidated Test Results (`1440×900`, `390×844`):** `s09_campaign_overview_1440x900.png`, `s10_campaign_results_1440x900.png`, `s09_campaign_mobile_390x844.png` — strictly 3 primary tabs (`Overview`, `Test results`, `App settings`), separate Google Play status callout, separated Human vs Automated QA (`null` rendered as `"— Not measured"`).
7. **Billing & Support (`1440×900`):** `s12_billing_desktop_1440x900.png`, `s14_support_desktop_1440x900.png` — separated Available Plans + Orders (`$0` promo vs cash paid distinct), unbound order selector on Support.
8. **Admin Orders & Unbound Plan Queue (`1440×900`):** `s17_admin_orders_1440x900.png` — Flow / Binding / Hold filters, separated cash paid vs `$0` promo backlog summary cards, grant-delayed alert counter, Step-Up repair modal.
