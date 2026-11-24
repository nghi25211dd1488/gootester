# GOOtester V12-B Route Matrix (46 Registry Views + Legacy Aliases)

| Screen ID | Area | Canonical Route | Legacy / Alias Routes | Server Guard (`src/worker.js`) | Scope | Cache Policy |
|---|---|---|---|---|---|---|
| P01 | public | `/` | `/index.html` | Public | core | default / revalidated |
| P02 | public | `/pricing` | — | Public | core | default |
| P03 | public | `/how-it-works` | — | Public | core | default |
| P04 | public | `/faq` | — | Public | core | default |
| P05 | public | `/support` | — | Public (no guest ticket leak) | gated | no-store |
| P06 | public | `/legal/:document` | `/legal/terms`, `/legal/privacy`, `/legal/refund` | Public (owner-approval notice) | approval | default |
| U01 | auth | `/login` | `/login.html` | Public (redirects verified session unless `stepup=1` or `link_token`) | core | no-store |
| U02 | auth | `/register` | `/register.html` | Public | core | no-store |
| U03 | auth | `/verify-email` | — | Public | core | no-store |
| U04 | auth | `/forgot-password`, `/reset-password` | — | Public | core | no-store |
| C01 | customer | `/app` | `/app.html`, `/dashboard`, `/console` | Verified session required (302 -> `/login`) | core | no-store |
| C02 | customer | `/app/new` | — | Verified session required | core | no-store |
| C03 | customer | `/app/campaigns/:id/plan` | — | Verified session + tenant ownership API | core | no-store |
| C04 | customer | `/app/campaigns/:id/checkout` | — | Verified session + tenant ownership API | core | no-store |
| C05 | customer | `/app/checkout/return` | `/app?checkout=return` | Verified session required | core | no-store |
| C06 | customer | `/app/campaigns/:id/setup` | — | Verified session + tenant ownership API | core | no-store |
| C07 | customer | `/app/campaigns/:id` | — | Verified session + tenant ownership API | core | no-store |
| C08 | customer | `/app/campaigns/:id/testers` | — | Verified session + tenant ownership API | core | no-store |
| C09 | customer | `/app/campaigns/:id/activity` | — | Verified session + tenant ownership API | core | no-store |
| C10 | customer | `/app/campaigns/:id/feedback` | — | Verified session + tenant ownership API | gated | no-store |
| C11 | customer | `/app/campaigns/:id/report` | — | Verified session + tenant ownership API | core | no-store |
| C12 | customer | `/app/campaigns/:id/production` | — | Verified session + tenant ownership API | core | no-store |
| C13 | customer | `/app/billing` | — | Verified session required | core | no-store |
| C14 | customer | `/app/support` | — | Verified session required | gated | no-store |
| C15 | customer | `/app/campaigns/:id/retest` | — | Verified session + owner policy gate | approval | no-store |
| C16 | customer | `/app/settings` | — | Verified session required | core | no-store |
| C17 | customer | `/app/integrations` | — | Verified session required | core | no-store |
| A01 | admin | `/admin` | `/admin.html`, `/ADMIN`, `/admin/` | Verified Admin (302 unauth / 403 non-admin) | core | no-store |
| A02 | admin | `/admin/orders` | — | Verified Admin | core | no-store |
| A03 | admin | `/admin/campaigns` | — | Verified Admin | core | no-store |
| A04 | admin | `/admin/campaigns/:id` | — | Verified Admin | core | no-store |
| A05 | admin | `/admin/campaigns/:id/setup` | — | Verified Admin | core | no-store |
| A06 | admin | `/admin/testers` | — | Verified Admin | gated | no-store |
| A07 | admin | `/admin/campaigns/:id/activity` | — | Verified Admin | core | no-store |
| A08 | admin | `/admin/devices` | — | Verified Admin | core | no-store |
| A09 | admin | `/admin/jobs` | — | Verified Admin | core | no-store |
| A10 | admin | `/admin/alerts` | — | Verified Admin | gated | no-store |
| A11 | admin | `/admin/retests-refunds` | — | Verified Admin + step-up | approval | no-store |
| A12 | admin | `/admin/support` | — | Verified Admin | gated | no-store |
| A13 | admin | `/admin/payments` | — | Verified Admin | core | no-store |
| A14 | admin | `/admin/costs` | — | Verified Admin | gated | no-store |
| A15 | admin | `/admin/analytics` | — | Verified Admin | gated | no-store |
| A16 | admin | `/admin/users` | — | Verified Admin + step-up | core | no-store |
| A17 | admin | `/admin/audit` | — | Verified Admin | core | no-store |
| A18 | admin | `/admin/settings` | — | Verified Admin + step-up | core | no-store |
| X01 | system | `/403`, `/404`, `/error` | Any unknown non-API path (`404`) | Public/Error status preserved | core | no-store |
