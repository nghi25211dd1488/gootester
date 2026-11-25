# ADR-002: CSP-Safe Motion Architecture (`M01–M15`) & 10k-Message Virtualization

- **Status:** Accepted for Gate G1 / Enforced in Stage 2 Frontend (`V13-B`, `V13-F`, `V13-G`)
- **Date:** 2026-11-26
- **Scope:** `frontend/src/workspace/motion/*`, `frontend/src/workspace/canvas/*`, `scripts/postbuild_v12b.mjs`, `src/lib/crypto_utils.js`
- **Invariants Covered:** `I15`, `I16`, `V13-144..145`, `V13-179..200`

---

## 1. Context & Hard Platform Constraints
Auditing `src/lib/crypto_utils.js:18-28`, `scripts/postbuild_v12b.mjs:20-31`, and `scripts/lint_and_scan.mjs:140-164` establishes four non-negotiable platform rules:
1. **Strict Worker CSP:**
   `script-src 'self'; style-src 'self' https://fonts.googleapis.com; object-src 'none'; frame-ancestors 'none'` — **zero `'unsafe-inline'`** in either `script-src` or `style-src`.
2. **Build Gate (`scripts/postbuild_v12b.mjs`):** Fails the build on any inline `<script>`, `<style>`, `on*=`, or `style="..."` attribute in `dist/index.html`.
3. **Zero Browser Storage (`scripts/lint_and_scan.mjs`):** `localStorage` and `sessionStorage` are banned in `frontend/src/`. Motion and theme preferences persist strictly in `workspace_preferences` (`W13`).
4. **Bundle & Frame Budgets (`specs/04_MOTION.md`):** Initial workspace JS gzipped delta `<= 200 KiB`; p95 transition frame duration `<= 33ms` (targeting `60fps`); zero long task `> 100ms` attributable to animation during checkout; `CLS <= 0.1`.

### Why Framer Motion / `motion/react` Inline Interpolation Is Rejected
Evaluating `motion` (Framer Motion for React 19) against GOOtester's strict CSP reveals two critical blockers:
- Framer Motion writes runtime inline `style="transform: translate3d(...); opacity: ..."` attributes onto DOM elements on every tick, and injects runtime `<style>` tags for layout projection — triggering `style-src 'self'` CSP violations in Chromium/Firefox/WebKit unless CSP is weakened with `'unsafe-inline'` (strictly prohibited by `I14` / security invariant `X03`).
- Adding Framer Motion adds `~35–55 KiB` gzipped to the initial workspace chunk unnecessarily when native **Web Animations API (`Element.prototype.animate()`)** is natively supported in 100% of modern Chromium, Firefox, and Safari/WebKit browsers at **0 KiB** external dependency cost (`I15`).

---

## 2. Decisions

### Decision 1: Native WAAPI (`element.animate`) + Compiled Static CSS Classes
All V13 workspace motion (`M01–M15`) uses a centralized, zero-dependency `frontend/src/workspace/motion/` engine built exclusively on:
1. **Web Animations API (`element.animate(keyframes, options)`)**: Animates compositor-only properties (`transform`, `opacity`, SVG `strokeDashoffset` on transform-isolated paths). Because WAAPI operates directly on the browser's CSSOM Animation effect stack without mutating the HTML `style="..."` attribute or inserting `<style>` elements, it passes strict `style-src 'self'` CSP with **zero** violations!
2. **Compiled External CSS Classes (`workspace.css`)**: Static micro-interactions (`120ms` hover states, focus rings `>= 2px`, theme token transitions `160ms`, reduced-motion overrides via `@media (prefers-reduced-motion: reduce)` and `html.ws-reduce-motion`).
3. **FLIP Shared Layout Without Inline `style=` Attributes (`M03`, `M05`)**: Measure `first = el.getBoundingClientRect()` before state commit and `last = el.getBoundingClientRect()` after commit, then run `el.animate([{ transform: \`translate(${dx}px, ${dy}px) scale(${sx}, ${sy})\` }, { transform: "none" }], { duration: 360, easing: SPRING_EASING })` — pure WAAPI, zero `el.style.*` writes!

### Decision 2: Central Motion Token Registry & Immediate Cancellation (`M01–M15`)
All timings derive from `design/tokens.json` (zero scattered magic numbers):

| Motion ID | Scenario | Mechanism | Timing / Easing | Reduced-Motion & Cancellation Policy |
|---|---|---|---|---|
| `M01` | Welcome reveal + grapheme stream | WAAPI avatar (`translateY(6px)->0`, `180ms`) + bubble (`220ms`) + `Intl.Segmenter` (`18ms/grapheme`, cap `900ms`/msg, `1500ms` total) | `180ms / 220ms`, `<= 1.5s` | Full accessible text rendered once (`sr-only` live region); visual reveal `aria-hidden`; immediate **Skip** button; instant on replay or reduced motion. |
| `M02` | New message enter | WAAPI `opacity: 0->1`, `translateY(8px)->0` | `200ms` ease-out | Auto-scroll ONLY if user is within `96px` of bottom; otherwise show `"New updates ↓"` pill (`V13-188`). |
| `M03` | Plan pick & review morph | CSS border/surface (`160ms`) + WAAPI FLIP card morph (`360ms`) | `160ms / 360ms` | Focus moves cleanly to review heading; historical order cards untouched. |
| `M04` | Tool popover / dialog | WAAPI `scale(0.97)->1`, `opacity: 0->1` | `200ms` ease-out | Escape, outside click, focus restore (`V13-185`). |
| `M05` | Context Inspector / mobile sheet | Desktop WAAPI slide `translateX(16px)->0` (`280ms`); Mobile sheet `translateY(100%)->0` (`300ms`) | `280ms / 300ms` | Fixed close button; `aria-modal` on mobile overlay (`V13-186`). |
| `M06` | Authoritative payment grant | WAAPI SVG stroke draw (`240ms`) + restrained lime burst (`<= 500ms`, <= 12 SVG shapes) | `240ms + 500ms` | Fires **strictly once** per verified grant event ID; NEVER on pending/hold/replay; zero sound (`V13-190`). |
| `M07` | Bind form validation & commit | Stable form on invalid field (focus first invalid, zero shake); WAAPI morph to summary on commit | `260ms` | Preserves all valid draft fields (`V13-189`). |
| `M08` | Release APK upload progress | Width scale via WAAPI `scaleX(progress)` on compositor track (`<= 180ms`) or honest indeterminate bar | `<= 180ms` | Real byte ratio only; zero fake percentages; abortable (`V13-052`). |
| `M09` | Genuine QA / service update | WAAPI `translateY(8px)->0` (`220ms`) + progress `scaleX` easing (`300ms`) | `220ms / 300ms` | Only measured values animate; never animates `0 -> unknown`. |
| `M10` | Theme switch (`dark/light`) | CSS class toggle (`160ms` token transition) | `160ms` | Instant in reduced motion; zero white flash on dark default. |
| `M11` | Thread / route switch | WAAPI canvas crossfade `opacity: 0.2->1` (`180ms`) | `180ms` | Preserves per-thread scroll offset map (`Map<threadId, number>`). |
| `M12` | Sidebar pin reorder / file drop | WAAPI spring FLIP (`stiffness 360 / damping 34 / mass 0.8` pre-sampled keyframe curve) + keyboard Up/Down | `260ms` | Preferences only (never mutates domain data); file drop opens purpose picker. |
| `M13` | Offline / reconnect status pill | WAAPI `opacity: 0->1` (`180ms`) | `180ms` | Static pill when settled; zero infinite blink loops. |
| `M14` | Support reply arrival | Standard `M02` entrance (`200ms`) | `200ms` | Explicit `Support team` vs `System update` badges; zero fake typing. |
| `M15` | Command palette (`Cmd/Ctrl+K`) | WAAPI `scale(0.98)->1`, `opacity: 0->1` (`180ms`) | `180ms` | Input focused synchronously on open; zero animation blocking keystrokes (`V13-184`). |

- **Unified `MotionProvider` Registry:** Tracks every live `Animation` instance in a `Set<Animation>`. Navigating away, logging out, unmounting, switching `document.visibilityState === "hidden"`, going offline, or toggling `reduced_motion` immediately invokes `.cancel()` on every active handle (`V13-181..182`, `V13-199`).

### Decision 3: Variable-Height Windowed Message List & 10k-Message Performance (`V13-144..145`, `V13-200`)
- **Windowing:** Render only messages intersecting the scroll viewport plus `overscan = 8` rows above and below, keyed strictly by stable `message.id` (never array index).
- **CSP-Safe Spacer Positioning:** Instead of inline `style={{ transform: "translateY(...)" }}` on every virtual row (which violates `style-src 'self'`), use a **chunked page-window virtualizer** (e.g., 50-message blocks rendered in normal document flow with IntersectionObserver top/bottom sentinels + bounded retained window of `<= 4` active pages = `<= 200` DOM nodes at any time, keeping total DOM nodes strictly bounded even across `10,000` messages while requiring **zero** inline `style=` attributes!).
- **Scroll Anchor Preservation (`V13-144`):** Before prepending an older history cursor page, capture the topmost visible message element's `id` and `getBoundingClientRect().top`, then synchronously restore `scrollContainer.scrollTop += (newRect.top - prevTop)` in `useLayoutEffect`.
- **Zero Re-Animation on Virtual Remount (`V13-200`):** Track animated message IDs in a bounded `LRU Set<string>` (`max 500` entries); any message loaded via history pagination or remounted during scroll skips `M02` entrance and renders immediately settled.
- **Accessible Non-Virtualized Paged Fallback:** Expose explicit `"Load earlier messages"` / `"Next page"` keyboard-navigable controls and `role="log"` with a single polite live region so screen readers navigate cleanly without virtual scroll traps (`V13-145`, `V13-191`).

---

## 3. Consequences
- **Zero new npm runtime dependencies** (`0 KiB` third-party motion library overhead; keeps workspace JS delta well below the `200 KiB` gzip budget).
- **100% strict CSP compliance** (`style-src 'self'`, zero inline styles, zero `postbuild_v12b.mjs` exceptions).
- **100% WCAG reduced-motion & screen-reader parity** across English, Vietnamese, and Japanese (`Intl.Segmenter` with safe surrogate-pair fallback).
