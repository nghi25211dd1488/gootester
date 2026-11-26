# GOOtester V13 — Complete 32-Screen Storyboards (`S01..S32`)

This specification freezes exact layout, message envelopes (`M01..M24`), typed actions (`A01..A32`), Context Inspector content, responsive mobile behavior (`320px / 390px / 768px`), loading/empty/error recovery states, and WAAPI/CSS motion choreography (`M01..M15`) for all 32 required V13 screens, including all 16 states not screenshotted in the offline prototype (`design/index.html`).

## Global Shell Invariants (Applied Across `S01..S32`)
- **Desktop (`>= 1200px`):** `64px` Navigation Rail (Chat, Apps, Plans, Billing, Tools, Support; Account avatar pinned bottom) + `264px` Conversation Sidebar (`Search ⌘K`, `GOO Assistant`, `MY APPLICATIONS` grouped by Action needed / Active / Completed, `SUPPORT` threads, `QUICK TOOLS`) + fluid Studio Chat Canvas (`header 72px`, content `max-width: 860px`, padding `28px 32px 20px`, sticky composer `min-height: 88px`) + optional Context Inspector (`344px`, **closed by default**; overlays if remaining canvas `< 520px`).
- **Tablet (`768px–1199px`):** `56px` Rail; Sidebar overlays via toggle button at `<= 1023px`; Inspector overlays as right drawer.
- **Mobile (`320px–767px`):** Full-screen canvas (`header 60px`, bottom tab bar `60px + env(safe-area-inset-bottom)`), composer sticky above tabs; Sidebar and Inspector open as full-width drawer / bottom sheet (`max-height: 82dvh`, fixed close button, focus restored on close). Touch targets `>= 44x44px`. Zero horizontal document overflow at `320px`.
- **Single Primary Emphasis:** Every screen displays at most ONE high-emphasis lime primary CTA (`--ws-accent`), zero duplicate header+card CTAs, and plain-English status labels (zero raw internal DB enums).
- **Truthfulness & Error Discipline:** Never render empty/welcome states on fetch error; preserve safe input on error; show explicit `Retry` + request ID + classic route link; never mutate committed state on render or history replay (`I10`, `I18`).

---

## Screen Matrix Coverage (Prototype vs New G1 Storyboards)

| Prototype Captured (16 states) | Newly Storyboarded in Full for G1 (16 states) |
|---|---|
| `S01` (welcome), `S02` (pending), `S06` (checkout), `S08` (paid), `S09` (connect), `S10` (setup), `S13` (active), `S14` (results), `S15` (gallery), `S17` (complete), `S18` (upload), `S19` (billing), `S22` (support), `S23` (tools), `S27` (offline), `S28` (expired) | `S03` (financial review), `S04` (owned plans), `S05` (plan picker), `S07` (promo result), `S11` (auto sync secure form), `S12` (review/recruitment), `S16` (feedback & bugs), `S20` (order detail/refund), `S21` (support inbox), `S24` (security/account), `S25` (command palette), `S26` (multi-app workspace), `S29` (loading/error/unknown), `S30` (mobile tools/inspector), `S31` (legacy route fallback), `S32` (production guidance/retest) |

---

## Detailed Storyboards (`S01..S32`)

### S01 — Welcome / No Plan
- **Route / Thread:** `/app` -> `account_guide` thread.
- **Entry Condition:** `W01` bootstrap succeeds with `0` pending/review orders, `0` available entitlements, and `0` campaigns.
- **Canvas & Message Envelopes:** `M01` (`welcome`: first-visit `welcome-illustration.svg` `<= 120px` + 2-sentence intro) + `M02` (`guidance`: *"You don't have a testing plan yet. Choose one to get started."*) + `M04` (`plan_picker`: 3 live server-priced cards — Basic, Standard recommended, Premium — from `E02`, zero app fields `I05`).
- **CTAs:** Primary: **Choose plan** (`A01`). Secondary: **Compare plans** (opens Inspector comparison), **Help** (`/help` via `A28`).
- **Context Inspector (Closed by Default):** Plan comparison table (target humans, service days, buffer days, physical QA inclusion, terms version).
- **Mobile (`320–767px`):** 1-column stacked plan cards; price/title wrap cleanly at `320px`; zero fixed card heights.
- **Loading / Empty / Error:** Skeleton bubbles + 3 card placeholders until `W01` resolves; fetch failure transitions immediately to `S29` (NEVER claims user has no plans).
- **Motion IDs:** `M01` (welcome reveal + grapheme stream capped `900ms` / `1.5s` total, instant skip button, replay instant), `M03` (plan highlight `160ms`).

### S02 — Account With Pending Order
- **Route / Thread:** `/app` -> `account_guide` thread.
- **Entry Condition:** Bootstrap finds an open/pending Dodo checkout order (`lifecycle_state IN ('created','checkout_pending','pending_provider')`).
- **Canvas & Message Envelopes:** `M06` (`payment_status`: neutral amber badge `"Checking payment"`, order reference, created timestamp, plan tier + historical price snapshot, *"We're checking your payment. You can leave this page and return later."*) + optional `M02` resume hint.
- **CTAs:** Primary: **Check payment status** (`A06` -> `E06`). Secondary: **View order** (`S20` in Inspector / `/app/billing/orders/:id`), **Contact support** (`A19`).
- **Context Inspector:** Order timeline, provider environment badge (`Sandbox` if test), historical quote snapshot, zero duplicate Pay CTA.
- **Mobile:** Single-column status card; action buttons stack full-width at `320px`.
- **Loading / Empty / Error:** Inline spinner on `Check payment status`; network/timeout shows `reconciling` notice with request ID (never creates a second order or grants entitlement).
- **Motion IDs:** `M02` (status message enter), `M06` (authoritative transition only when verified grant arrives; zero celebration while pending).

### S03 — Financial Review (Hold / Disputed / Paid Ungranted) *[New G1 Storyboard]*
- **Route / Thread:** `/app` or `/app/billing/orders/:id` -> `account_guide` thread (top bootstrap priority #1).
- **Entry Condition:** Order has `lifecycle_state IN ('review_required','disputed','paid_ungranted')` or `refund_hold_state != 'none'`.
- **Canvas & Message Envelopes:** `M06` (`payment_status` with neutral warning tone, NEVER danger alarm or green celebration) showing exact order ID, amount/currency from immutable snapshot, plain-English reason (e.g., `"Your order is under manual review so we can verify settlement before issuing access."`), and next legitimate steps.
- **CTAs:** Primary: **View order** (`A29` -> opens `S20` Inspector / `/app/billing/orders/:id`). Secondary: **Contact support** (`A19` pre-linked with `order_id`).
- **Context Inspector:** Immutable quote snapshot, payment verification audit state, refund/dispute case reference if present, support shortcut.
- **Mobile:** Compact top review card above composer; inspector opens as bottom sheet with copyable order ID.
- **Loading / Empty / Error:** Skeleton during lookup; error renders `M18` with request ID and direct link to `/app/billing/orders/:id`. Never celebrates payment or exposes Bind CTA while on hold.
- **Motion IDs:** `M02` (calm `200ms` entrance), `M05` (inspector slide). Zero celebration/confetti (`M06` suppressed).

### S04 — Owned Plans (Unbound Paid Entitlements) *[New G1 Storyboard]*
- **Route / Thread:** `/app` or `/app/plans/owned` -> `account_guide` thread (priority #3 after financial review & pending order).
- **Entry Condition:** Account holds 1 or more `service_entitlements` with `state = 'available'` and `hold_state = 'none'`.
- **Canvas & Message Envelopes:** `M07` (`entitlement_ready`: `verified-stamp.svg` + *"Your plan is ready. Connect an Android app now or later."*) displaying each available entitlement as a distinct selectable row/card (plan tier, order date, snapshot `target_testers` + `service_days` + `buffer_days`, `"Service clock not started"`). When `> 1` available entitlement exists, **never auto-select** an ambiguous grant; require explicit selection of the specific entitlement ID.
- **CTAs:** Primary: **Connect app** (`A07` -> opens `S09` for the chosen entitlement). Secondary: **View order** (`S20`), **Connect later** (keeps entitlement available without starting service clock).
- **Context Inspector:** Full owned-plans list with filter (`Available`, `Connected`, `Completed`, `On hold`), immutable order reference, and purchase timestamp.
- **Mobile:** Vertical entitlement cards; each card has dedicated `Connect app` button (`>= 44px` height).
- **Loading / Empty / Error:** If entitlement count is 0 on `/app/plans/owned`, renders `empty-apps.svg` with **Choose a plan** (`A01`). On refresh error, shows `M18` retry without hiding previously confirmed entitlements.
- **Motion IDs:** `M06` (subtle checkmark draw once per newly granted entitlement event), `M02` (card entrance), `M05` (inspector slide).

### S05 — Plan Picker *[New G1 Storyboard]*
- **Route / Thread:** `/app/plans` or `/plan` command in `account_guide` thread.
- **Entry Condition:** User invokes `Buy a plan`, `/plan`, or navigates to `/app/plans`.
- **Canvas & Message Envelopes:** `M04` (`plan_picker`) hydrated live from `GET /api/app/plans` (`E02`). Displays 3 responsive cards (Basic, Standard, Premium) with server-returned minor-unit prices formatted tabularly (`32/38px`), live capacity/availability badge, exact tester/day scope, and terms version. Unavailable/capacity-blocked tiers render explicit server `block_reason` with disabled CTA (never opacity-only; labeled `"Currently unavailable"`). Zero hardcoded fallback prices if API fails.
- **CTAs:** Primary: **Choose selected tier** (`A01` -> `E03` creates durable `purchase_intent`). Secondary: **Compare details** (Inspector), **View terms** (`/legal/terms`).
- **Context Inspector:** Full tier breakdown, one-time payment policy, capacity recruitment disclosure (`strict_pre_enrolled` vs `managed_on_demand`), refund policy summary.
- **Mobile:** Single-column plan stack; price & CTA cleanly aligned; no horizontal scroll at `320px`.
- **Loading / Empty / Error:** 3 skeleton plan cards on load; API failure renders `M18` (`"Live plan pricing couldn't be loaded"`) with **Retry** button and ZERO purchase buttons.
- **Motion IDs:** `M03` (selection border/surface highlight `160ms`, shared layout morph `320–420ms` into `S06` review card upon intent creation).

### S06 — Checkout Review
- **Route / Thread:** `/app/purchases/checkout` or inline review card in `account_guide` thread.
- **Entry Condition:** Valid `open` `purchase_intent` from `E03`/`E04`.
- **Canvas & Message Envelopes:** `M05` (`checkout_review`): authoritative tier, immutable snapshot price (`tabular-nums`), one-time charge disclosure, included scope, capacity/wait disclosure, legal links, explicit terms acceptance checkbox bound to exact `terms_version`, and collapsed `<details>` promo code input. Zero app/package fields (`I05`).
- **CTAs:** Primary: **Pay securely** (`A03` -> `E05` with stable idempotency key per intent, navigates only to allowlisted hosted Dodo checkout URL). Secondary: **Change plan** (`S05`), **Apply promo code** (`A04` -> `S07`).
- **Context Inspector:** Quote expiry countdown (server `expires_at`), terms summary, security note (`"Card details are collected only on Dodo Payments hosted checkout"`).
- **Mobile:** Focused single-column checkout card (`CommerceShell` parity on standalone route or full-width canvas card in chat); sticky pay button remains reachable.
- **Loading / Empty / Error:** Expired quote (`409 QUOTE_EXPIRED`) or terms mismatch (`409 TERMS_VERSION_MISMATCH`) unchecks terms, replaces Pay with **Refresh quote** (`A02`), and preserves zero duplicate charges. Provider timeout transitions to `reconciling` (`A08` receipt check) before any retry.
- **Motion IDs:** `M03` (card morph `360ms`), `M02` (error/refresh banner enter).

### S07 — Promo Result (Preview & Redemption) *[New G1 Storyboard]*
- **Route / Thread:** Inline inside `S06` checkout review card or `account_guide` thread.
- **Entry Condition:** User submits a promo code via `A04` (`E11` `previewUnboundPromo`).
- **Canvas & Message Envelopes:** `M19` (`confirmation` / promo preview card) showing original quote amount, discount percentage/cents, final payable amount (`$0.00 USD` for 100% promo), explicit terms checkbox, and clear disclosure that preview has NOT redeemed the code yet. Invalid/expired/exhausted codes stay in `S06` with inline safe error (zero raw code logged).
- **CTAs:** Primary: **Confirm redemption** (`A05` -> `E12` `redeemUnboundPromo`, stable idempotency key, ZERO Dodo checkout call for `$0` orders). Secondary: **Remove code** (returns cleanly to `S06`).
- **Context Inspector:** Promo redemption terms, note that redeemed grant becomes immediately available in Owned Plans (`S04`) with service clock paused until app connection.
- **Mobile:** Full-width summary rows (Original / Discount / Total due today) + single primary **Confirm redemption** button.
- **Loading / Empty / Error:** Submitting disables double-clicks; `409`/`422` concurrent exhaustion or race vs checkout shows `M18` and refreshes authoritative intent/order state.
- **Motion IDs:** `M02` (`200ms` preview card expand), `M06` (restrained checkmark once verified `$0` grant receipt commits).

### S08 — Payment Return & Verification
- **Route / Thread:** `/app/checkout/return` or `/app?checkout=return&order_id=...` -> `account_guide` thread.
- **Entry Condition:** Browser returns from Dodo hosted checkout or user resumes a pending payment.
- **Canvas & Message Envelopes:** `M06` (`payment_status`) immediately on load showing `"Verifying your payment with server..."` (never trusting redirect query `status=succeeded`, `I03`), then calling `A06` (`E06` `verifyPurchase`) with bounded poll. On authoritative settlement + grant: appends one canonical `M21` (`order_receipt` immutable snapshot) + `M07` (`entitlement_ready`). On `paid_ungranted` / hold: transitions cleanly to `S03`.
- **CTAs:** While verifying/pending: **Check status** (`A06`), **View order** (`S20`). Once granted: Primary: **Connect app** (`A07` -> `S09`). Secondary: **Do this later** (`/app`), **View order** (`S20`).
- **Context Inspector:** Order receipt summary, payment verification timestamp, entitlement ID.
- **Mobile:** Centered verification status card; zero auto-redirect traps; back navigation lands cleanly on `/app`.
- **Loading / Empty / Error:** Bounded poll timeout stops automatic polling, displays *"Still waiting for confirmation. You can safely leave and check back under Billing."* with **Check status** + **View order**. Cross-account return (`403/404`) displays *"Sign in with the account that placed this order"* with zero order leakage (`V13-117`).
- **Motion IDs:** `M06` (checkmark draw `240ms` + restrained lime celebration `<= 500ms` strictly once per granted entitlement event; suppressed on pending/hold/replay/reduced-motion).

### S09 — Connect App (Entitlement Binding)
- **Route / Thread:** `/app/entitlements/:id/connect` or inline in `account_guide` thread.
- **Entry Condition:** User selects an available, non-held entitlement (`A07`).
- **Canvas & Message Envelopes:** `M08` (`connect_form` backed by server safe draft `W10`) with mode selector (`New Android app` / `Existing unpaid draft` / `Existing app`), required **App name** and **Android package ID** (`com.example.app`), collapsed `<details>` for optional version name/code and local metadata parser preview (`M24` — zero upload before bind), and explicit immutability notice (*"Package ID cannot be changed after connecting"*).
- **CTAs:** Primary: **Review connection** -> explicit confirmation step **Connect app** (`A08` -> `E10` `bindEntitlementToApp`, idempotent). Secondary: **Import from config/APK metadata**, **Do this later**.
- **Context Inspector:** Selected entitlement scope (tier, target testers, service days, order reference) and package ID format guide.
- **Mobile:** Single-column form (`>= 44px` inputs); validation focuses first invalid field without shaking.
- **Loading / Empty / Error:** Invalid package ID shows inline field error with zero DB write (`V13-125`). Stale/held/foreign entitlement (`403/404/409`) blocks binding, displays safe message + refreshes authoritative state (`V13-123..124`). Conflict refreshes authoritative bound campaign (`V13-121..122`).
- **Motion IDs:** `M07` (stable form on validation error; morphs into bound summary card and opens/enters `S10` setup card on commit).

### S10 — Manual Play Setup
- **Route / Thread:** `/app/campaigns/:id/setup` or inside newly bound campaign thread `/app/workspace/:threadId`.
- **Entry Condition:** Bound campaign with `setup_state IN ('not_started','draft','needs_fix')`.
- **Canvas & Message Envelopes:** `M09` (`setup_checklist`) displaying step-by-step Play Console instructions, one-click copyable Google Group (`testers@gootester.com`), **Google Play opt-in URL** input + **Check URL reachability** (`A09` -> `E15` `preflight`), explicit note that *"HTTP reachability is an observation only, not Google Play eligibility proof"*, attestation checkboxes, and link to optional `S11` Auto-Sync.
- **CTAs:** Primary: **Submit setup** (`A10` -> `E16` / setup attestation). Secondary: **Run reachability check** (`A09`), **Try authorized Auto-Sync** (`S11`), **Official Play guide**, **Support** (`A19`).
- **Context Inspector:** Detailed Play Console Closed Testing checklist, common `Item not found (404)` troubleshooting steps, last preflight observation timestamp + HTTP status.
- **Mobile:** Single-column checklist; copy block wraps cleanly without horizontal overflow at `320px`.
- **Loading / Empty / Error:** Preflight HTTP 404/timeout displayed honestly as observation; submit errors preserve form values via safe draft `W10`.
- **Motion IDs:** `M02` (checklist entrance), `M07` (submission confirmation transition into `S12`).

### S11 — Play Console Auto-Sync Secure Form *[New G1 Storyboard]*
- **Route / Thread:** Dedicated secure modal / panel triggered from `S10` or campaign settings (strictly **outside** the chat transcript).
- **Entry Condition:** User explicitly opens Auto-Sync tool on an owned bound campaign.
- **Canvas & Message Envelopes:** Dedicated secure credential form (`autocomplete="off"`, in-memory React state ONLY — NEVER persisted to `workspace_messages`, `workspace_drafts`, `localStorage`, telemetry, or AI). Explicitly explains Google Play Developer API v3 `androidpublisher` scope needed, exact change (`merge testers@gootester.com into Closed Testing track while preserving existing groups`), and explicit consent checkbox.
- **CTAs:** Primary: **Confirm authorized sync** (`A11` -> `E17` `POST /api/app/campaigns/:id/play-auto-sync`). Secondary: **Use manual setup instead** (`S10`), **Cancel**.
- **Context Inspector:** Closed while secure modal is active; after completion, appends ONLY a redacted `M22` (`action_result`: track name, version observed, group merged — zero credential bytes) to the campaign thread.
- **Mobile:** Full-screen secure sheet with fixed close button and `>= 44px` controls; clears input buffer on close, blur timeout, or logout.
- **Loading / Empty / Error:** 30s timeout with honest error code mapping; never retries credential submission automatically. Rejects credential paste into main chat composer (`422 SECRET_MATERIAL_REJECTED`).
- **Motion IDs:** `M04` (dialog reveal `200ms`, immediate focus on heading/input, focus restored on close).

### S12 — Review / Recruitment (Waiting to Start) *[New G1 Storyboard]*
- **Route / Thread:** `/app/campaigns/:id` or campaign thread `/app/workspace/:threadId`.
- **Entry Condition:** Setup submitted (`setup_state = 'submitted'` or `'verified'`) while `service_clock.started_at IS NULL` or recruitment / capacity allocation in progress.
- **Canvas & Message Envelopes:** `M12` (`testing_progress` in pre-start state): clearly states `"Setup submitted — waiting for verification and tester assignment"`, displays `"Service clock: Not started"` (never Day 0/14 fake counter, never fabricated start date or ETA), shows bound plan snapshot (`target_testers`, `service_days`, `buffer_days`), and verified setup attestation summary.
- **CTAs:** Primary: **View status** (`A12` -> opens Campaign Inspector). Secondary: **Update setup** (`S10` if editable), **Contact support** (`A19`).
- **Context Inspector:** Setup review history, opt-in URL recorded, plan snapshot dimensions, and truthful supply/recruitment status.
- **Mobile:** Compact status card + expandable setup details; bottom tab bar active on `Chat` or `Apps`.
- **Loading / Empty / Error:** Skeleton status card; partial source error sets degraded banner (`"Some campaign details couldn't refresh"`) without wiping last verified status.
- **Motion IDs:** `M02` (card enter `200ms`), `M05` (inspector slide). Zero fake pulsing progress bars.

### S13 — Active App Thread
- **Route / Thread:** `/app/campaigns/:id` or `/app/workspace/:threadId` (`kind = 'campaign'`).
- **Entry Condition:** Bound campaign in active service (`delivery_state = 'in_service'` / `status = 'active'`).
- **Canvas & Message Envelopes:** Chronological append-only timeline of genuine projected events (`M12` `testing_progress`, `M11` `qa_run`, `M14` `feedback`, `M10` `upload_status`, `M13` `gallery`). Header displays app name, package ID, truthful status pill, and Context Inspector toggle. Explicitly separates **Service delivery clock** (`Day X of {service_days}`), **Observed consented human opt-ins** (`Not measured` when null — NEVER `0`), **Automated physical-device QA runs** (strictly non-human), and **Google Play outcome** (independent).
- **CTAs:** Primary: **View results** (`A12` / opens Results Inspector or `/app/campaigns/:id/results`). Secondary: **App settings** (`/app/campaigns/:id/settings`), **Upload build** (`S18`), **Open report** (`A13`).
- **Context Inspector:** Live summary metrics (human vs QA strictly separated), release lineage, quick links to Gallery (`S15`), Feedback (`S16`), Settings (`S18`), and Developer Tools (`S23`).
- **Mobile:** Full-screen app thread; header back button returns to thread list preserving scroll position; Inspector opens as sheet.
- **Loading / Empty / Error:** Windowed history skeleton; older pages load via cursor prepend preserving scroll anchor (`V13-144`); partial source error displays degraded indicator (`V13-133`).
- **Motion IDs:** `M09` (genuine QA/service event insert `220ms`, progress easing `300ms` strictly on measured changes — never `0 -> unknown`), `M11` (thread switch crossfade `180ms`).

### S14 — QA Run Details *[New G1 Storyboard]*
- **Route / Thread:** Campaign Inspector -> QA Run view, or `/app/campaigns/:id/results` (QA section), triggered from `M11` (`qa_run`) card.
- **Entry Condition:** Completed or running authorized physical-device QA run (`qa_runs` row owned by tenant).
- **Canvas & Message Envelopes:** `M11` (`qa_run` card in thread) + dense detail view in Context Inspector showing: Run ID, Job ID, observed `app_package` & `version_name`/`version_code`, timestamp, safe device class/model, `outcome` (`passed/failed/blocked`) vs `evidence_status` (`verified/partial/missing`), measured RAM PSS / Jank % / Crashes / ANRs (showing `"Not measured"` for `NULL`, never `0`), and explicit badge `"Supplemental hardware QA — separate from human testers"`.
- **CTAs:** Primary: **Open report** (`A13`). Secondary: **View screenshots** (`S15` Gallery), **Refresh run status**.
- **Context Inspector:** Per-case result breakdown, artifact list (present vs missing/redacted status), SHA-256 checksums.
- **Mobile:** Bottom sheet / dedicated results view with stacked 2-column metric tiles (`320px` wraps cleanly).
- **Loading / Empty / Error:** Empty QA state renders `empty-results.svg` (*"No automated device QA runs recorded yet"*). Fetch failure shows `M18` with request ID.
- **Motion IDs:** `M05` (inspector slide `280ms`), `M09` (real metric reveal).

### S15 — Visual Evidence Gallery
- **Route / Thread:** Campaign Inspector -> Gallery tab / Lightbox, triggered from `M13` (`gallery`) card.
- **Entry Condition:** Authorized campaign with `qa_artifacts` (`kind='screenshot'`, `redacted=1`, `artifact_status='present'`).
- **Canvas & Message Envelopes:** `M13` (`gallery` preview strip of <= 3 lazy thumbnails in chat) + full responsive thumbnail grid and accessible Lightbox modal in Inspector. Every image opens via tenant-authorized endpoint (`GET /api/app/artifacts/:id/raw`, `A14`); missing/expired/revoked/foreign artifacts render accessible fallback state (`"Artifact unavailable or access revoked"`) and never leak raw paths or unredacted PII.
- **CTAs:** Primary: **Open image** (`A14` -> lightbox with metadata: case ID, run timestamp, SHA-256). Secondary: **Download** (when authorized), **Close lightbox** (Escape + button, focus restored).
- **Context Inspector:** Filter by run/case, thumbnail grid (`3` columns desktop, `2` mobile), metadata footer.
- **Mobile:** Full-screen lightbox with swipe/button next-prev and `>= 44px` close button; object URLs revoked on close/unmount.
- **Loading / Empty / Error:** Lazy skeleton thumbnails; zero screenshots renders `empty-results.svg`; `403/404` on revoked artifact (`V13-147`, `V13-155`) blocks view cleanly.
- **Motion IDs:** `M04` (lightbox open `200ms`), `M05` (inspector slide).

### S16 — Feedback and Bugs *[New G1 Storyboard]*
- **Route / Thread:** Campaign Inspector -> Feedback tab or `/app/campaigns/:id/feedback`, linked from `M14` (`feedback`) thread messages.
- **Entry Condition:** Real observed tester feedback or QA bug records (`v12b_tester_feedback` / `tester_feedback`).
- **Canvas & Message Envelopes:** `M14` (`feedback` summary card in chat: severity pill, source badge `Human tester` vs `Hardware QA`, observed title/snippet, status) + full filterable Inspector list (severity, status, release version, observed steps, linked redacted artifact if any). Never invents reproduction steps or synthetic tester quotes.
- **CTAs:** Primary: **Review issue** (opens item detail in Inspector). Secondary: **Acknowledge / Resolve** (`A16` -> `updateFeedbackStatus` with explicit confirmation and revision check).
- **Context Inspector:** Filter bar (`All`, `Open`, `Acknowledged`, `Resolved`), chronological list, explicit resolution note form.
- **Mobile:** Single-column filter chips + stacked issue cards; resolve modal slides up cleanly.
- **Loading / Empty / Error:** Empty state uses `empty-results.svg` (*"No feedback reported yet. Verified observations will appear here."*). Conflict (`409`) refreshes latest feedback status.
- **Motion IDs:** `M02` (new feedback message `200ms`), `M05` (inspector slide).

### S17 — Completed Service & Final Report
- **Route / Thread:** `/app/campaigns/:id/report` or campaign thread (`delivery_state = 'completed'`).
- **Entry Condition:** Service window completed or official report snapshot (`report_versions`) published.
- **Canvas & Message Envelopes:** `M15` (`report_ready`: `verified-stamp.svg`, report version number, completion summary separating service days completed, observed human participation, hardware QA summary, and explicit disclaimer *"Google Play makes its own production access decision independently"*). Never defaults to upselling a new plan.
- **CTAs:** Primary: **View final report** (`A13` -> Report Inspector). Secondary: **Download report** (`A31`), **Production guidance** (`A32` -> `S32`).
- **Context Inspector:** Complete versioned report sections, provenance disclosures, download action, and Production Access checklist entry.
- **Mobile:** Stacked report summary card + full-screen Inspector report reader.
- **Loading / Empty / Error:** Missing report version shows honest status (*"Final report is being prepared"*) rather than fabricated numbers.
- **Motion IDs:** `M02` (report card enter), `M05` (inspector open). Zero claims of Play Store approval.

### S18 — Release Upload (Binary APK)
- **Route / Thread:** `/app/campaigns/:id/settings` or composer `+` attachment -> `"Upload Android release (.apk)"` in an authorized bound campaign thread.
- **Entry Condition:** User owns a bound campaign and selects Release Upload.
- **Canvas & Message Envelopes:** Purpose picker dialog (`Upload Android APK release` only — blocks arbitrary files, ZIP executables, or service-account JSON), `apk-upload-visual.svg`, local metadata preview card (`M24` client-only, never persisted raw binary in chat), explicit storage/retention consent, and `M10` (`upload_status`) showing real XHR/fetch upload progress (or honest indeterminate bar if progress unavailable — zero fake percentages) and server completion verification (`A15` -> `E19` `PUT`/`POST /api/app/campaigns/:id/releases/upload-binary`).
- **CTAs:** Primary: **Confirm upload** (`A15`). Secondary: **Cancel / Abort** (aborts in-flight XHR safely), **Check upload status** on timeout.
- **Context Inspector:** Release history table (version code, version name, SHA-256 digest, upload timestamp, verified size limit from server).
- **Mobile:** File picker button (`>= 44px`, keyboard accessible alternative to drag-drop `V13-194`), stacked file metadata summary.
- **Loading / Empty / Error:** Unbound account cannot upload (`"Connect an app first"`). Invalid extension/MIME/package/oversize returns server `422`/`413` with zero orphan R2 object (`V13-173`). Logout aborts active upload immediately (`V13-169`).
- **Motion IDs:** `M08` (real progress transition `<= 180ms`, abort control), `M12` (file drop highlight with explicit confirmation).

### S19 — Billing Overview
- **Route / Thread:** `/app/billing` or Billing Rail tab -> Billing Inspector / view.
- **Entry Condition:** User selects Billing in rail, quick tools, or `/billing` command (`A29`).
- **Canvas & Message Envelopes:** Dual-read list of all `payment_orders` (`purchase_first_v1` + legacy campaign orders via `E07`) and owned `service_entitlements` (`E09`), filterable by status (`All`, `Paid`, `Pending`, `Review`, `Refunded`). Displays immutable historical amounts (`$14/$24/$49` legacy or `$6/$12/$20` V12.2) and real receipt links ONLY when settled (never fabricates invoices).
- **CTAs:** Primary: **View order** (`S20`). Secondary: **Download receipt** (only if settled), **Buy a plan** (`S05`).
- **Context Inspector:** Selected order quick summary when opened alongside chat; full view on `/app/billing`.
- **Mobile:** Card-per-order layout (no cramped wide HTML tables overflowing at `320px`).
- **Loading / Empty / Error:** Empty billing renders clean state with **Choose a plan**; fetch error renders explicit Retry without showing `$0` or empty order history.
- **Motion IDs:** `M05` (panel open `280ms`), `M11` (view crossfade `180ms`).

### S20 — Order Detail & Refund Request *[New G1 Storyboard]*
- **Route / Thread:** `/app/billing/orders/:id` or Billing Inspector detail drawer.
- **Entry Condition:** User opens a specific owned order (`E08`).
- **Canvas & Message Envelopes:** Immutable historical quote snapshot (plan tier, amount/currency, terms version, order flow, settlement receipt ID, linked entitlement/campaign state), explicit refund eligibility indicator based on server policy (unbound order -> `E13` `POST /api/app/purchases/:id/refund-request`; bound order -> `S32` bound retest/refund workflow). Never promises automatic refund approval.
- **CTAs:** Primary (only when eligible): **Request refund review** (`A17` -> explicit policy confirmation modal + reason input + stable idempotency key). Secondary: **Connect app** (if unbound & not on hold), **Contact support** (`A19` linked to `order_id`).
- **Context Inspector:** Full order lifecycle audit timestamps, refund case status if requested (`requested`, `reviewing`, `approved`, `denied`, `refunded`).
- **Mobile:** Stacked key-value summary cards; confirmation modal uses bottom sheet (`>= 44px` buttons).
- **Loading / Empty / Error:** Foreign order ID returns safe `"Order not found"` (`404`, zero PII leak). Concurrent refund vs bind returns `409` and refreshes authoritative order/entitlement state (`V13-118`).
- **Motion IDs:** `M04` (confirmation modal `200ms`), `M02` (refund receipt card appended to `account_guide` thread on commit).

### S21 — Support Inbox *[New G1 Storyboard]*
- **Route / Thread:** `/app/support` or Support Rail tab / sidebar Support section.
- **Entry Condition:** User opens Support (`E20` `GET /api/app/support`).
- **Canvas & Message Envelopes:** Actual list of tenant's support tickets (subject, status pill, linked app or unbound order, last updated timestamp). **Zero** fabricated online staff indicators or fake response-time SLAs. Single **New support request** CTA opens structured ticket creation form (category, optional related app or order, subject, message — secret-scanned before submit).
- **CTAs:** Primary: **New request** (`A19` -> `POST /api/app/support` with `client_message_id`). Secondary: **Open ticket** (`S22`), **Help center** (`/faq`).
- **Context Inspector:** Ticket metadata, linked order/campaign summary, SLA/policy link.
- **Mobile:** Ticket list view; selecting a ticket opens `S22` thread cleanly with back button.
- **Loading / Empty / Error:** Empty inbox renders calm empty card with single **New support request** CTA (no redundant duplicate form). Error shows Retry + `support@gootester.com` fallback.
- **Motion IDs:** `M02` (ticket list reveal), `M11` (inbox <-> thread transition `180ms`).

### S22 — Support Thread
- **Route / Thread:** `/app/support` (selected ticket) or `/app/workspace/:supportThreadId` (`kind = 'support'`).
- **Entry Condition:** User opens an owned support ticket (`E20`).
- **Canvas & Message Envelopes:** Append-only thread projecting customer messages (`M03`), verified support staff replies (`M16`, explicitly badged `"Support team"`), and automated status updates (`M17`, explicitly badged `"System update"`). Strictly excludes all `internal_note = 1` admin records (`V13-176`) and other tenants' tickets (`V13-152`). Composer explicitly labeled `"Replying to Support Ticket #<id>"` (clearly distinct from GOO Assistant).
- **CTAs:** Primary: **Send reply** (`A20` -> `POST /api/app/support`, secret-scanned, `client_message_id` idempotent). Secondary: **Back to inbox**, **View related order/app**.
- **Context Inspector:** Ticket status, category, linked order/campaign card.
- **Mobile:** Full-screen support thread with sticky composer above bottom tabs; virtual keyboard keeps Send visible (`V13-195`).
- **Loading / Empty / Error:** Secret material rejected `422 SECRET_MATERIAL_REJECTED` without persistence or raw logging (`V13-167`). Offline saves safe draft without silently queuing send.
- **Motion IDs:** `M14` (normal `200ms` entrance; zero fake staff typing indicators).

### S23 — Developer Tools & Integrations
- **Route / Thread:** `/app/integrations` or Tools Rail tab / `/app/campaigns/:id/settings` integrations section.
- **Entry Condition:** User opens Tools (`A21`).
- **Canvas & Message Envelopes:** Structured 3×2 tool grid / Inspector linking strictly to customer-authorized interfaces: **Signed Webhooks** (`A25` -> `E21`, SSRF-safe validation, secret shown once & encrypted), **IDE / CI Bundle** (`E23`), **Agent Device Pairing** (`A24` -> `E22`, scoped & expiring, one-time approval), **Release Upload** (`S18`), **Play Auto-Sync** (`S11`), and **Scoped API Keys** (`S24`). Never exposes admin or privileged MCP tools (`V13-067`).
- **CTAs:** Primary: **Open selected tool** (`A21`). Secondary: **View API/CI docs** (`/integrations`).
- **Context Inspector:** Dedicated form for active tool (e.g., Webhook creation with SSRF guard + delivery history; Pairing code approval showing exact app scope & expiry).
- **Mobile:** 2-column tool tiles (`min-height: 70px`); selected tool opens in full-height sheet.
- **Loading / Empty / Error:** Private IP webhook targets rejected by server SSRF guard (`V13-172`); expired pairing codes rejected cleanly (`V13-171`).
- **Motion IDs:** `M04` (tool popover/sheet `200ms`), `M05` (inspector open).

### S24 — Security & Account Settings *[New G1 Storyboard]*
- **Route / Thread:** `/app/settings` or Account Avatar at bottom of Rail.
- **Entry Condition:** User opens Account & Security Settings.
- **Canvas & Message Envelopes:** Dedicated settings view (never embedded inside chat bubbles) containing:
  1. **Workspace Preferences** (`W13` `PATCH /api/app/workspace/preferences` via `A26`): Theme (`Dark`, `Light`, `System`), `Reduce motion` toggle (cancels animations immediately `V13-182`), default Inspector state, optional AI assistant opt-in (default `OFF`, clearly labeled experimental/disabled when server gate off).
  2. **Profile & Connected Sign-In Methods:** Display name update (`/api/app/account`), verified email badge, linked OAuth identities (unlink preserves step-up/session revocation).
  3. **Scoped API Keys (`A22` create / `A23` revoke):** Dedicated secure panel; newly created raw API key is displayed **once** in a protected reveal box with Copy button and **never** written to chat messages, drafts, or browser storage (`V13-170`).
  4. **Session Security:** **Sign out** (`A30` -> `/api/auth/logout`) and **Sign out all devices** (`/api/auth/logout-all`) which immediately abort in-flight requests and purge all workspace/query caches (`V13-168`).
- **CTAs:** Primary: **Save changes** (`A26`). Secondary: **Create API key** (`A22`), **Revoke key** (`A23`), **Sign out** (`A30`).
- **Context Inspector:** Closed on `/app/settings` (full-width calm 2-column layout on desktop, 1-column on mobile).
- **Mobile:** Vertical stacked settings cards; toggles and buttons `>= 44px`.
- **Loading / Empty / Error:** Optimistic revision conflict on preferences refreshes server state; step-up/reauth requirements preserved 100%.
- **Motion IDs:** `M10` (theme color transition `160ms` when motion enabled; instant in reduced-motion mode).

### S25 — Command Palette & Workspace Search *[New G1 Storyboard]*
- **Route / Thread:** Global modal overlay triggered by `Cmd/Ctrl + K`, sidebar Search button, or `/` quick button (`A28`).
- **Entry Condition:** Authenticated workspace session.
- **Canvas & Message Envelopes:** Accessible `<dialog>` with auto-focused search input querying `W14` (`GET /api/app/workspace/search`, debounced `180ms`, tenant-scoped, redacted snippets only) combined with local deterministic command registry (`/plan`, `/connect`, `/status`, `/report`, `/upload`, `/support`, `/billing`, `/help`). Arrow Up/Down moves active highlight (**ZERO mutation on highlight**); Enter executes read/navigation or opens typed **preview** card (`W06`); Escape closes and restores focus to triggering element (`V13-184..185`).
- **CTAs:** Primary: **Run selected command / open result** (`Enter`). Secondary: **Close** (`Escape` / `X`).
- **Context Inspector:** Unchanged behind dialog backdrop.
- **Mobile:** Anchored bottom/top sheet (`100%` width, `max-height: 80dvh`), touch-selectable rows `>= 48px`.
- **Loading / Empty / Error:** Inline search spinner; no matches displays helpful command suggestions (`/plan`, `/status`, `/support`); search API error still keeps deterministic local commands usable.
- **Motion IDs:** `M15` (`180ms` scale `0.98 -> 1` + opacity WAAPI reveal; input focused immediately without waiting for animation).

### S26 — Multi-App Workspace *[New G1 Storyboard]*
- **Route / Thread:** `/app` or `/app/apps` when customer owns `>= 2` campaigns/apps.
- **Entry Condition:** Bootstrap returns multiple campaign threads across mixed lifecycle states (e.g., 1 setup-needed, 1 active, 1 completed).
- **Canvas & Message Envelopes:** Sidebar groups app threads truthfully into **Action needed**, **Active**, and **Completed** with per-thread unread dot (only when `thread.last_seq > read_state.last_read_seq`; clicking thread calls `W09` `mark_read` `A27`). `account_guide` surfaces ONE top priority action and compact secondary links to other apps — **NEVER** computes a fake global maximum progress across unrelated apps (`V13-076`). Switching threads loads that campaign's scoped timeline independently.
- **CTAs:** Primary: **Open app** (selects thread / focuses top-priority app action). Secondary: **Filter / Search** (`S25`), **Connect another app** (`+` button -> `S04`/`S05`).
- **Context Inspector:** Shows the currently selected app's summary only (updates atomically on thread change, clearing stale app details).
- **Mobile:** Dedicated `Apps` bottom tab / drawer listing all app threads with status chips and unread badges; selecting opens thread full-screen.
- **Loading / Empty / Error:** Switching threads shows per-thread message skeleton while preserving sidebar; read-marker failure retries non-destructively without regressing `last_read_seq` (`V13-138`).
- **Motion IDs:** `M11` (thread crossfade `160–220ms`, preserving keyed scroll position per thread), `M12` (optional safe sidebar pin reorder with keyboard alternative — preferences only, zero domain mutation).

### S27 — Offline / Reconnect & Event Gap Recovery
- **Route / Thread:** Global banner + composer status pill on any workspace route.
- **Entry Condition:** `navigator.onLine === false`, network fetch failure, or `W05` returns `CURSOR_RESET_REQUIRED` / `partial: true`.
- **Canvas & Message Envelopes:** Subtle status pill (`"Offline — showing last synced state at HH:MM"`) and non-persisted `M23` (`offline_notice`) if user attempts a network action. Safe draft text remains editable locally in memory (never `localStorage`), and **high-risk mutations** (pay, promo redeem, bind, upload, refund, API key) are explicitly disabled offline — **zero** silent offline mutation queuing (`V13-143`). On reconnect, immediately fetches `W05` from last acknowledged cursor; on `CURSOR_RESET_REQUIRED`, performs clean snapshot + history resync without skipping events (`V13-130`, `V13-134`).
- **CTAs:** Primary: **Reconnect / Sync now**. Secondary: **Read cached permitted thread**.
- **Context Inspector:** Remains readable for already-loaded safe data with explicit `"Stale"` timestamp badge.
- **Mobile:** Compact single-line status strip below header (`<= 36px`); never obscures composer.
- **Loading / Empty / Error:** Respects HTTP `429 Retry-After` with capped exponential backoff (`<= 60s`, `V13-141`); pauses polling when tab hidden (`V13-140`).
- **Motion IDs:** `M13` (status pill fade `180ms`, zero endless blinking/disconnect animations).

### S28 — Session Expired (401 / Absolute Expiry)
- **Route / Thread:** Modal / full-canvas recovery state on any workspace route.
- **Entry Condition:** Any workspace API returns `401` or session absolute/idle expiry triggers.
- **Canvas & Message Envelopes:** Immediately aborts all active fetches, stops polling timers (`V13-142`), purges cached thread messages/artifacts from memory so zero previous-account data can leak (`V13-148`, `V13-168`), and shows calm recovery card preserving ONLY the current safe local route path and opaque server `draft_id` reference (never raw secrets).
- **CTAs:** Primary: **Sign in again** (navigates to `/login?next=<encoded_safe_path>`). Secondary: **Open classic console after sign-in** (`/login?next=%2Fapp%3Fview%3Dclassic`).
- **Context Inspector:** Closed and cleared immediately.
- **Mobile:** Centered full-viewport card with `>= 44px` **Sign in again** CTA.
- **Loading / Empty / Error:** After login, if a **different** user signs in, server rejects foreign `draft_id` (`404`) and frontend starts a clean bootstrap with zero cross-tenant leakage (`V13-168`).
- **Motion IDs:** `M02` (clean card reveal; cancels all running animations immediately).

### S29 — Loading / Error / Unknown Message Schema *[New G1 Storyboard]*
- **Route / Thread:** Any workspace route during initial bootstrap, API failure, React ErrorBoundary catch, or encountering an unrecognized message `kind`/`schema_version`.
- **Entry Condition:** `W01` pending, `W01` 5xx/network error, unexpected render exception, or message with unknown `kind` / `schema_version > supported`.
- **Canvas & Message Envelopes:**
  - **Loading:** Shimmer-free calm static/subtle skeleton matching Studio Chat bubble geometry (prevents CLS `<= 0.1` `V13-197`); NEVER claims empty account.
  - **Bootstrap / API Error:** `M18` (`error_recovery`) with human-readable message, expandable technical `request_id`, **Retry**, and direct link to classic route (`/app?view=classic`).
  - **Unknown Message Envelope (`M20`):** Renders safe summary text (`safe_text` escaped), notice *"This update uses a newer format — refresh or open the full view"*, and a safe link to the existing authorized route; **ZERO** action buttons rendered or executed (`V13-146`).
- **CTAs:** Primary: **Retry**. Secondary: **Open classic dashboard** (`/app?view=classic`), **Contact support**.
- **Context Inspector:** Shows safe error fallback with independent Retry boundary so an inspector error never crashes the chat canvas.
- **Mobile:** Centered recovery card with zero clipped text at `320px`.
- **Motion IDs:** `M02` (recovery card reveal `180ms`); zero animation loops.

### S30 — Mobile Tools & Inspector Sheet *[New G1 Storyboard]*
- **Route / Thread:** Any workspace route at viewport `320px–767px`.
- **Entry Condition:** User taps `Tools` in composer, Inspector icon in header, or mobile bottom tab (`Chat`, `Apps`, `Tools`, `Billing`, `More`).
- **Canvas & Message Envelopes:** Bottom sheet (`border-radius: 18px 18px 0 0`, `max-height: 82dvh`, `padding-bottom: env(safe-area-inset-bottom)`) hosting the Tools grid, Inspector details, or Attachment Purpose Picker. Fixed accessible header with title + `44x44px` Close button; inert background (`aria-modal="true"`) preventing focus from escaping behind the sheet (`V13-186`). Virtual keyboard collapses bottom tab bar if viewport height shrinks so composer + Send button stay visible (`V13-195`).
- **CTAs:** Primary: **Open selected tool** (in sheet). Secondary: **Close** (`X` / Escape / backdrop tap), **Bottom tabs**.
- **Context Inspector:** Rendered inside this mobile bottom sheet with smooth independent inner scroll.
- **Mobile (`320px` & `390px`):** `0px` horizontal overflow; all controls `>= 44px`; focus cleanly returns to the button that opened the sheet upon close (`V13-185`).
- **Loading / Empty / Error:** Sheet content shows local loading skeleton and error recovery without trapping close controls.
- **Motion IDs:** `M05` (`300ms` WAAPI `translateY(100% -> 0)` sheet enter; instant under reduced motion).

### S31 — Legacy Route Fallback & Flag-Off Continuity *[New G1 Storyboard]*
- **Route / Thread:** Any of the 28 existing routes when `v13_workspace_enabled = false`, `?view=classic` is supplied, or workspace config fails closed (`V13-207..209`).
- **Entry Condition:** Feature flag disabled, DB config read error (fail-closed), or user clicks `"Switch to classic view"`.
- **Canvas & Message Envelopes:** Renders existing authorized V12.2 classic pages (`CustomerShell` / `CommerceShell`) backed by the exact same authoritative `payment_orders`, `service_entitlements`, and `campaigns` tables (`I12`). Preserves all query parameters (`?checkout=return&order_id=...`, `?tier=standard`, `?draft=1`, `?tab=...`, `V13-206`). Never bypasses authentication or leaks unauthenticated views on config error (`V13-209`).
- **CTAs:** Primary: **Continue existing flow** (classic page CTA). Secondary (only when flag is enabled): **Return to Workspace chat** (`/app`).
- **Context Inspector:** Not mounted in classic mode (zero nested shells).
- **Mobile:** Existing responsive V12.2 mobile layout (`0px` overflow verified at G0).
- **Loading / Empty / Error:** Classic loading/error components remain 100% intact; in-flight Dodo webhooks still settle and reconcile cleanly across flag switches (`V13-208`).
- **Motion IDs:** None (classic CSS transitions only).

### S32 — Production Guidance & Retest / Bound Refund *[New G1 Storyboard]*
- **Route / Thread:** `/app/campaigns/:id/production` or `/app/campaigns/:id/retest`, or Campaign Inspector -> Production / Retest panel.
- **Entry Condition:** User requests production guidance (`A32` -> `E24` `GET /api/app/campaigns/:id/production-answers`) or opens retest/refund on a bound campaign (`A18` -> `/api/app/campaigns/:id/retest-refund`).
- **Canvas & Message Envelopes:**
  - **Production Guidance:** Displays evidence-backed answers to Google Play Console's 3 Production Access questions drawn ONLY from observed records, highlights missing evidence gaps truthfully, provides one-click copy per answer, and allows customer to record Google's independent outcome (`POST /api/app/campaigns/:id/production-status`). **NEVER** auto-submits any Google form or guarantees approval (`V13-094`).
  - **Retest / Bound Refund:** Displays bound campaign policy, eligibility status, existing request history, and explicit confirmation form (`A18`) with idempotency key. Never claims automatic approval (`V13-120`).
- **CTAs:** Primary: **Copy guidance / Record outcome** (`A32`) or **Submit retest / refund review** (`A18`). Secondary: **Open final report** (`S17`), **Contact support** (`A19`).
- **Context Inspector:** Evidence limitation notes, linked report version, Google outcome history.
- **Mobile:** Stacked collapsible answer cards + copy buttons (`>= 44px`).
- **Loading / Empty / Error:** If insufficient evidence exists, displays transparent limitation notice instead of inventing copy. Duplicate retest request returns idempotent receipt or explicit `409` conflict.
- **Motion IDs:** `M05` (inspector slide `280ms`), `M02` (recorded outcome confirmation card enters campaign thread).
