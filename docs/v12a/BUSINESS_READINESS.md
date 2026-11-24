# GOOtester V12-A Revision 2 — Business Readiness & External Gate Assessment (`docs/v12a/BUSINESS_READINESS.md`)

> **Honesty Principle (`START_DEEP_V12A.md`, `review/REVIEW_GATE.md` §7):** Passing local automated tests and synthetic scenarios proves engineering correctness of state machines, invariants, and security boundaries—it does **NOT** prove commercial readiness or live real-world tester supply. All external business gates remain explicitly visible below.

---

## 1. Commercial Capability Status Matrix

| Capability | Engineering / Local Verification | External Commercial Prerequisite | Owner Decision | Launch Status |
|---|---|---|---|---|
| **Plan Sales (`$14` Basic / `$24` Standard / `$49` Premium)** | Capacity Sales Gate enforced (`409 INSUFFICIENT_VERIFIED_TESTER_CAPACITY` when consented supply `< target_testers`); immutable plan/terms snapshots (`INV-03`, `INV-05`). | Verified real consented human tester supply (`>= 12 / 15 / 25` active consented humans) + approved terms version (`O01`, `O02`). | `O01`, `O02` | **GATED (Fail-Closed)** — blocks sales on empty/insufficient roster |
| **Dodo Payments Checkout & Settlement** | Raw-byte `whsec_` HMAC, metadata/amount/currency/product/env validation, atomic `DB.batch` single fulfillment, refund/dispute handling, maintenance inbox pause. | Owner-provisioned Dodo sandbox/live API keys, webhook keys, product IDs, and confirmed tax/gross amount semantics. | `O03` | **BLOCKED (Sandbox/Live)** — local fixtures `PASS`, `OPS-06` `BLOCKED` |
| **Developer Authentication & Email Delivery** | Identity separation, OAuth PKCE/state, collision safe-linking, hashed sessions, admin step-up, fail-closed rate limiting. | Owner transactional email provider for verification/reset emails, staging OAuth callbacks, verified admin identity bootstrap (`O04`, `O05`). | `O04`, `O05` | **BLOCKED (Staging/Live)** — local fixtures `PASS`, `OPS-07` `BLOCKED` |
| **Human Closed-Testing Coordination** | Consented human roster MVP (`testers`, `tester_assignments`, `tester_optin_events`), region compatibility, continuity break on opt-out, replacement at day 0, separate `service_clock` vs `google_outcome`. | Real-world consented tester onboarding, privacy/consent legal copy, and human operator support staffing. | `O01`, `O02`, `O07` | **BLOCKED (Commercial Supply)** — `OPS-08` `BLOCKED` |
| **Optional Automated Android Device QA** | Signed Worker Protocol v2, atomic job lease/renew/complete, nullable telemetry, fake-ADB Python runner (`17/17 PASS`). | Owner authorization of dedicated physical test Android device(s), safe test app scope, and optional R2 artifact bucket. | `O06`, `O07`, `O08` | **BLOCKED (Physical Smoke)** — `H07`/`QA-11` `BLOCKED` |
| **Refund Execution & Retest Resolution** | Support/refund/retest intake, step-up finance review, linked retest attempts without fake paid orders, `refund_pending` state. | Owner-approved commercial refund/retest policy (`O02`) and explicit `REFUND_EXECUTION_ENABLED=true` authorization. | `O02`, `O03` | **GATED (Intake Ready; Provider Refund Execution Gated)** |
| **Staging & Production Deployment** | Additive migrations `0001`–`0003`, local backup/restore rehearsal, clean checkout test suite, strict `wrangler.toml` guards. | Provisioned isolated Cloudflare staging Worker/D1, GitHub Actions billing resolution (`C02`), pre-prod read-only preflight, backup bookmark, owner approval. | `O08`, `O09` | **BLOCKED (Owner Approval)** — `C02`, `C04`, `OPS-05` `BLOCKED` |

---

## 2. Truthful Public Claims Audit (`01_PRODUCT_AND_INVARIANTS.md`)
Verified across `src/` and `public/`:
- **Pricing:** Strictly `$14` Basic (`12` humans, `14d + 0 buffer`), `$24` Standard (`15` humans, `14d + 2 buffer`), `$49` Premium (`25` humans, `21d + 3 buffer`).
- **Removed / Prohibited Claims (0 occurrences):** Zero invented regular/strikethrough prices (`$29`, `$49`, `$99` discounts), zero `2,400+ apps` claims, zero invented ratings/revenue, zero unconditional approval or money-back guarantees, zero forced "All countries" requirement, zero fake device fleets.
- **Explicit Disclaimers:** Google Play independently reviews and decides production access; Android QA automation is optional operational QA and never substitutes for consenting human closed testers.
