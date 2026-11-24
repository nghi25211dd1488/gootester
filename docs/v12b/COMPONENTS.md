# GOOtester V12-B Shared Component Library Catalog (`COMPONENTS.md`)

All shared components live in `frontend/src/components/` (`index.tsx` barrel) and strictly consume canonical design tokens from `frontend/src/design/tokens.css`, `frontend/src/design/base.css`, and `frontend/src/design/tokens.ts`.

## Visual System & Accessibility Contracts
- **Palette**: Warm Cream (`#F7F6EF`), Pure Surface (`#FFFFFF`), Muted Surface (`#F0F1E8`), Deep Charcoal Ink (`#151A16`), Muted Ink (`#525D54`), Electric Lime CTA (`#C1FA45`, hover `#ACE82E`), Dark Admin Sidebar (`#161E19`, ink `#F5F7F1`).
- **WCAG 2.2 AA**: Verified contrast `>= 4.5:1` for body text and `>= 3:1` for UI controls/icons; `44px` minimum default control height; visible `:focus-visible` outlines; `scroll-padding-top: 80px` preventing sticky-header focus obscuration; `prefers-reduced-motion: reduce`; native `<button>`, `<label>`, `<progress>`, `<table>` semantics; zero `dangerouslySetInnerHTML`, zero `innerHTML`, zero inline `style=` HTML attributes, zero web-storage secret persistence.

## Component Catalog
| Component | Source File | Purpose & Truthfulness / A11y Contract |
|---|---|---|
| `BrandMark` / `Wordmark` | `BrandMark.tsx` | Original first-party vector GOOtester mark (`light` / `dark` / `mark-only`); zero Google trade dress. |
| `PublicHeader` / `PublicFooter` / `PublicLayout` | `PublicShell.tsx` | Sticky 64px desktop / 56px mobile header with skip link, keyboard mobile menu, auth-aware CTA, legal footer links. |
| `AuthShell` | `AuthShell.tsx` | Focused centered auth card (`Login`, `Register`, `Verify`, `Recovery`) with heading focus management and minimal distraction. |
| `CustomerShell` | `CustomerShell.tsx` | Light 232px sidebar (`My Apps`, `Add App`, `Billing`, `Support`, secondary `Account & Settings` / `API & CI`), mobile drawer, breadcrumbs, tenant-safe sign-out. |
| `AdminShell` | `AdminShell.tsx` | Dark charcoal (`#161E19`) 248px sidebar with Electric Lime active nav pill, grouped Operations / Finance / System nav, Step-Up status indicator, high-contrast dark mobile drawer (`15.9:1` close icon). |
| `Button` / `IconButton` | `Button.tsx` | Variants: `primary` (lime + charcoal), `secondary`, `destructive` (red, never lime), `ghost`; prevents double submit on `loading`, 44px hit area, inline icon+label alignment. |
| `StatusChip` / `Badge` / `ProvenanceBadge` | `StatusChip.tsx` | Non-color-only icon + text labels; neutral styling for `unknown`, `not_measured`, `legacy_unverified`, `inconclusive`, `blocked_capacity`; never green when unverified. |
| `Card` | `Card.tsx` | Crisp `#FFFFFF` surface with 1px `#D5D9CE` border, 14px radius, optional header/actions slot. |
| `StatCard` / `TruthfulMetric` | `StatCard.tsx` | Strictly renders `— / Not measured` when value is `null`/`undefined` or metric status != `measured`, distinct from observed `0`; displays units, denominator & `as_of` UTC timestamp. |
| `DualCounterCard` | `DualCounterCard.tsx` | Side-by-side separation of independent quantities (Assigned Capacity vs Confirmed Human Opt-In; Local Observed Service Days vs Google Play Consecutive Days). |
| `StepTracker` | `StepTracker.tsx` | Numbered milestone/wizard stepper with non-color complete/current/pending/blocked states; horizontal desktop / vertical mobile; only permitted steps navigable. |
| `PlanCard` | `PlanCard.tsx` | Server-derived USD minor-unit pricing, tester target/days/buffer display, explicit `INV-05` capacity gate disabling purchase when `purchasable === false`. |
| `EvidenceProgress` / `DayCalendar` / `AccessibleBarChart` | `EvidenceProgress.tsx` | Native `<progress>` with `aria-valuetext`, UTC observation day calendar distinguishing `observed`/`partial`/`unknown`/`pending`, and chart with accessible tabular equivalent. |
| `DataTable` | `DataTable.tsx` | Semantic `<caption>`/`<th>`/`scope`, `aria-sort`, `role="region"` horizontal scroll wrapper preventing page overflow, cursor/offset pagination, loading & empty states. |
| `Modal` / `ConfirmActionDialog` | `Modal.tsx` | Focus trap, Escape dismiss, stable focus across parent re-renders (`onCloseRef`), focus restoration on close, mandatory audit reason input for sensitive ops. |
| `Drawer` | `Drawer.tsx` | Light & dark themed responsive side drawer with focus trap, Escape dismiss, and stable input focus. |
| `AlertBanner` | `AlertBanner.tsx` | `role="alert"` / `role="status"` banner displaying safe user-actionable messages and copyable `request_id` correlation code. |
| `FormField` / `PasswordField` / `InlineErrorSummary` | `FormField.tsx` | Explicit `<label htmlFor>`, `aria-describedby`, accessible show/hide password toggle, focusable form error summary preserving draft values. |
| `Tabs` | `Tabs.tsx` | Keyboard arrow navigation (`ArrowLeft`/`ArrowRight`/`Home`/`End`) and route-linked campaign tabs. |
| `CopyBlock` | `CopyBlock.tsx` | Accessible copy confirmation; `oneTimeSecret` mode displays raw API keys once and wipes value from memory & DOM on dismiss or unmount. |
| `Skeleton` / `EmptyState` / `SafeLink` | `Skeleton.tsx`, `EmptyState.tsx`, `utils.tsx` | Honest layout placeholders without fake numbers; illustrated empty states; `SafeLink` rejects `javascript:` / unsafe protocols. |

## Verification
- Unit, accessibility (`axe-core` 0 violations), keyboard/focus-stability, `null` vs `0`, one-time secret wipe, and XSS inertness verified in `frontend/src/tests/components.test.tsx` (`28/28 PASS`).
