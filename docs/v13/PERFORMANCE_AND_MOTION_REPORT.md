# GOOtester V13 — Performance, Motion Choreography & Accessibility Verification Report

- **Branch:** `feat/v13-conversational-workspace`
- **Pinned Code Commit SHA:** `d6f71b65a78f37e439af771a12b52be4541b1f49` (`d6f71b6`)
- **Verification Timestamp (UTC):** `2026-11-26T00:52:30.511Z`
- **Test Environment:** Local-isolated `scripts/v12b_local_server.mjs` (SQLite `0001..0011` migrations, zero client mocks)
- **Hardware & Browser Lab:** `darwin arm64` (Apple M1 Pro, 16 GB RAM), Chromium `158.0.8127.18` (1x unthrottled desktop lab) + WebKit `27.2`
- **Raw Evidence:** `docs/v13/BROWSER_QA_SUMMARY.json`, `docs/v13/handoff/SCREENSHOT_MANIFEST.json`, `docs/v13/handoff/VISUAL_DEVIATIONS.csv`, `docs/v13/videos/*`

---

## 1. Bundle Budget & Strict CSP Verification

| Metric | Measured (`d6f71b6`) | Budget / Gate | Status |
|---|---|---|---|
| `chunk-workspace` JS (raw / gzip) | `210.90 kB` raw / **`56.18 kB` gzip** | `<= 200 KiB` total gzip | **PASS** |
| `chunk-workspace` CSS (raw / gzip) | `23.88 kB` raw / **`5.33 kB` gzip** | `<= 200 KiB` total gzip | **PASS** |
| **Total V13 Workspace Delta (gzip)** | **`61.51 kB` gzip** (`30.8%` of budget) | `<= 200 KiB` gzip | **PASS** |
| `scripts/postbuild_v12b.mjs` CSP Check | `csp_checked: true` (`0` inline scripts/styles) | Strict `script-src 'self'; style-src 'self'` | **PASS** |
| Live DOM Inline `style=` Violations | **`0`** across all 82 screenshots & 10k scroll | `0` inline `style=` | **PASS** |
| Console Errors / Page Errors | **`0`** / **`0`** across entire 32-screen E2E | `0` / `0` | **PASS** |

---

## 2. Frame-Time Trace, Web Vitals & 10,000-Message Virtualization (`V13-196..200`)

All metrics below are **real Chromium `158.0.8127.18` lab measurements** on Apple M1 Pro (`darwin arm64`, 1x desktop lab — clearly labeled as **lab** metrics; production field RUM awaits post-canary rollout under `O05`).

| Acceptance ID | Metric | Measured Value | Target | Status |
|---|---|---|---|---|
| `V13-196` | `requestAnimationFrame` Frame Duration (`129` samples during M01/M03/M04/M05/M15 transitions) | `p50 = 16.7ms`, **`p95 = 16.7ms`**, `max = 16.8ms` | `p95 <= 33ms` | **PASS** |
| `V13-196` | Long Tasks (`> 100ms`) during critical checkout flow | **`0`** (`[]`) | `0` long tasks `> 100ms` | **PASS** |
| `V13-197` | Cumulative Layout Shift (Lab CLS — checkout flow) | **`0.0114`** | `<= 0.1` | **PASS** |
| `V13-198` | Largest Contentful Paint (Lab LCP) | **`656ms`** | `<= 2500ms` | **PASS** |
| `V13-198` | Interaction to Next Paint (Lab Max INP; samples `[102, 59.9, 65.4, 68, 62.8, 27.7]`) | **`102ms`** | `<= 200ms` | **PASS** |
| `V13-199` | Background Hidden Tab Animations & `W05` Polling | `running_animations_hidden = 0`, `w05_polls_while_hidden = 0` | `0` loops / `0` polls while hidden | **PASS** |
| `V13-200` | 10,000-Message Live Thread DOM Bounds & Remount Re-animation | `mountedRows = 60`, **`totalDomNodes = 1,038`** (`1,040` after Load Earlier), `inlineStyles = 0`, `remount_running_animations = 0` | `< 1,500` DOM nodes, `0` re-animation | **PASS** |

---

## 3. Recorded Motion Interaction Videos (`M01–M15`)

Three real headless Chromium Playwright `.webm` videos captured at `d6f71b6` verify all key Studio Chat choreographies against live SQLite-backed endpoints:

| Video File | Demonstrates | Size (bytes) | SHA-256 |
|---|---|---|---|
| `docs/v13/videos/m01_m03_m06_onboarding_promo_connect.webm` | `M01` grapheme welcome stream + `Skip` -> `M03` Plan pick to Checkout review -> `M06` `$0` `FREE100` verified grant checkmark stamp & restrained burst -> `M07` Connect App -> Play Setup | `1,642,867` | `33bf6c5710e7f71304e6f2fe9ea6951b2ffe4c44233837c842ec7afb336e986d` |
| `docs/v13/videos/m04_m05_m10_m15_tools_inspector_theme_palette.webm` | `M04` Tools popover -> `M05` 344px Context Inspector slide -> `M10` Dark/Light theme switch -> `M15` `⌘K` Command Palette highlight & Escape focus restore | `1,739,410` | `8b2d36268457f2e1d3596e662368e7d142ee3f7410b17ffc86408058fc53919e` |
| `docs/v13/videos/reduced_motion_instant.webm` | `prefers-reduced-motion: reduce` + Settings "Reduce movement" toggle immediately cancelling spatial/typing animations (`0` running animations) | `750,301` | `82ca027bea1088bfbbbd84283faf5118591501cdf9d910c656f7d4571c4191e2` |

---

## 4. Accessibility, Contrast, IME, Focus & Zoom Matrix (`V13-179..195`)

### 4.1 Live `axe-core` WCAG 2.1 AA Audits (`9 / 9 PASS`, `0` Violations)
- `S01-dark-1440` (`24` passes, `0` violations)
- `S01-light-1440` (`24` passes, `0` violations)
- `S11-autosync-dark` (`23` passes, `0` violations)
- `S14-results-dark` (`23` passes, `0` violations)
- `S19-billing-dark` (`21` passes, `0` violations)
- `S19-billing-light` (`20` passes, `0` violations)
- `S23-tools-dark` (`21` passes, `0` violations)
- `S24-settings-dark` (`23` passes, `0` violations)
- `S24-settings-light` (`22` passes, `0` violations)

### 4.2 Computed Color Contrast Ratios (`V13-193`)
All critical foreground/background pairs exceed WCAG 2.1 AA (`>= 4.5:1` normal text):

| Element | Dark Mode (`fg` / `bg`) | Dark Ratio | Light Mode (`fg` / `bg`) | Light Ratio |
|---|---|---|---|---|
| Header Title (`17px`) | `rgb(240,246,238)` / `rgb(26,37,30)` | **14.41:1** | `rgb(24,35,26)` / `rgb(255,255,255)` | **16.23:1** |
| Header Subtitle (`12px`) | `rgb(154,172,157)` / `rgb(26,37,30)` | **6.60:1** | `rgb(82,102,87)` / `rgb(255,255,255)` | **6.18:1** |
| Assistant Bubble (`15px`) | `rgb(240,246,238)` / `rgb(39,56,44)` | **11.33:1** | `rgb(24,35,26)` / `rgb(232,239,229)` | **13.84:1** |
| Primary Button (`14px`) | `rgb(23,33,20)` / `rgb(193,250,69)` | **13.47:1** | `rgb(23,33,20)` / `rgb(182,242,62)` | **12.47:1** |
| Secondary Button (`14px`) | `rgb(240,246,238)` / `rgb(45,60,48)` | **10.62:1** | `rgb(24,35,26)` / `rgb(234,240,231)` | **14.00:1** |
| Muted Secondary (`13px`) | `rgb(154,172,157)` / `rgb(32,45,37)` | **5.99:1** | `rgb(82,102,87)` / `rgb(255,255,255)` | **6.18:1** |
| Status Badge (`12px`) | `rgb(180,231,141)` / `rgb(45,60,48)` | **8.19:1** | `rgb(53,107,34)` / `rgb(234,240,231)` | **5.53:1** |

Disabled buttons carry an explicit non-opacity structural cue (`border-style: dashed` + `cursor: not-allowed`).

### 4.3 Interaction & Ergonomics Verification (`V13-179..195`)
- **Welcome Streaming & Replay (`V13-179`, `V13-180`):** Full accessible text is present immediately in DOM; `Skip` reveals instantly; reload/history replay renders settled (`skip_button_count_on_replay = 0`).
- **Reduced Motion (`V13-181`, `V13-182`):** Both OS `prefers-reduced-motion: reduce` and mid-session Settings toggle apply `ws-reduce-motion` and leave `0` running WAAPI animations.
- **Keyboard Navigation & Focus Restoration (`V13-183..186`):** `Tab`/`Shift+Tab` traverse logical landmarks (`6` distinct tested targets); `⌘K`/`Ctrl+K` focuses `#ws-palette-input`, `ArrowDown` highlights `"Connect an Android app"` without mutating, `Escape` restores focus to `.ws-search-trigger`; mobile (`390x844`) inspector exposes a visible accessible Close control with zero focus trap.
- **IME Composition (`V13-187`):** Enter with `isComposing = true` (Vietnamese/Japanese IME) triggers `0` sends; post-commit Enter sends cleanly (`1`).
- **Scroll Anchor & Live Region (`V13-188`, `V13-191`):** Reading older history (`scrollTop = 1800 -> 1712`) does not jump to bottom on incoming event and displays the accessible `"New update ↓"` pill; single `aria-live="polite"` atomic region (`count = 1`) announces completed message summaries once.
- **Validation Focus Preservation & Pending Guard (`V13-189`, `V13-190`):** Invalid `S09` package retains card & input focus (`activeTag = INPUT`) with `role="alert"`; pending order `S02` renders `0` celebration stamps.
- **200% Zoom, Drag Alternative & Mobile Virtual Keyboard (`V13-192`, `V13-194`, `V13-195`):** `720x450` and `640x360` (`200%` zoom) produce `0px` horizontal overflow with visible right-aligned composer/Send CTA; keyboard `<input type="file">` accompanies APK drag-drop; mobile `visualViewport` shrink hides `.ws-tabs` (`tabsHiddenWhenKeyboardOpen = true`) while keeping composer and Send CTA accessible.

---

## 5. Multi-Browser Coverage (`V13-217`)

| Engine | Version | Status | Notes |
|---|---|---|---|
| **Chromium** | `158.0.8127.18` (Google Chrome for Testing) | **PASS** | Full 32-screen E2E, 82 screenshots, 3 videos, 9 axe audits, 10k scroll, rAF/Web Vitals, 181s soak |
| **WebKit** | `27.2` | **PASS** | Live workspace verified: `0px` horizontal overflow, `0` inline styles, `0` page errors |
| **Firefox** | Cached `firefox-1543` vs required `firefox-1572` | **UNAVAILABLE_LOCAL_BINARY_MISMATCH** | Local cache contains `firefox-1543`, which fails Playwright `1.65.1` protocol (`Browser.setDownloadOptions`). Offline policy prohibits downloading browser binaries. Honestly documented per `V13-217`; full Firefox run recommended in CI/staging runner with matching Playwright browser bundle. |
