# GOOtester V12-B Policy & Commercial Copy Verification (`POLICY-COPY.md`)

- **Google Play Closed Testing Policy Source Checked**: https://support.google.com/googleplay/android-developer/answer/14151465
- **Last Checked Date**: `2026-11-24`
- **Applicability Summary**:
  - Personal Google Play developer accounts created after November 13, 2023 must run a closed test with at least **12 testers continuously opted in for at least 14 days** before applying for Production Access.
  - Other eligibility criteria and Google Play review apply. Google Play exclusively evaluates and decides Production Access.

## Enforced Commercial Guardrails (`specs/02_PRODUCT.md` + V12-A Rev 2 `01_PRODUCT_AND_INVARIANTS.md`)
1. **Server-Derived Pricing Baseline** (never hardcoded differently or paired with unverified strikethrough discounts):
   - `Basic`: `$14 USD / app` — 12 testers target, 14 service days, 0 buffer days.
   - `Standard`: `$24 USD / app` — 15 testers target, 14 service days, 2 buffer days.
   - `Premium`: `$49 USD / app` — 25 testers target, 21 service days, 3 buffer days (service package duration, NOT claimed as a Google requirement).
2. **Capacity Sales Gate (`INV-05`)**:
   - Plans are purchasable ONLY when verified consented human tester supply meets the plan target. Unavailable tiers disable checkout with `INSUFFICIENT_VERIFIED_TESTER_CAPACITY`.
3. **Zero Fabricated Claims**:
   - Prohibited: "Guaranteed approval", "100% approval rate", "2,400+ apps", "4.9/5 stars", strikethrough `$29/$49/$99`, "Production access or your money back", forced "All countries" requirement, fake testimonials, or Google partnership implications.
4. **Evidence & Clock Separation (`INV-06`)**:
   - Assigned capacity != Confirmed human opt-in != Active participation != Automated device QA runs.
   - Local service window clock (starts only after setup ready + recruitment start, never at checkout) != Google Play Console consecutive-day counter.
   - Opt-out breaks continuous duration; replacement testers start fresh at Day 0.
5. **Legal Document Approval Gate (`P06`, `C15`, `A11`)**:
   - Terms, Privacy, and Refund/Retest policy documents carry explicit `v12-draft-pending-owner-approval` version banners until the repository owner approves final legal text prior to live sales.
