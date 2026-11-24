# GOOtester V12-A Revision 2 — Identity Architecture & Legacy Recovery (`docs/v12a/IDENTITY_RECOVERY.md`)

## 1. Identity Separation & Collision Protection (`INV-02`, `A01`–`A06`, `AUTH-01`–`AUTH-17`)
- **Users vs Auth Factors:** `users` holds opaque `id`, canonicalized `email`, `name`, `role`, `email_verified`, and `auth_version`. Authentication providers are persisted separately in `user_identities` with `UNIQUE(provider, provider_subject)`.
- **Immutable Provider Subjects:**
  - Google OIDC: immutable `sub` claim + strict `email_verified === true`.
  - GitHub OAuth: immutable numeric `id` (never mutable `login`) + verified primary email (synthesized `@users.noreply.github.com` rejected).
- **Pre-Hijack & Collision Defense (`P0-01`, `AUTH-04`, `AUTH-05`):**
  - Unverified email/password signup creates `email_verified = 0`, `role = 'customer'`, stores a SHA-256 hashed single-use `verify_email` token, and blocks all `/api/app/*` and checkout routes with `403 EMAIL_VERIFICATION_REQUIRED`.
  - If an OAuth callback matches an existing email address without an existing `(provider, provider_subject)` binding:
    - **Existing unverified account:** Silent merge is blocked; attacker-controlled password/session cannot inherit OAuth privileges.
    - **Existing verified account:** Explicit link confirmation (`POST /api/auth/link/confirm`) is required using the single-use `link_identity` token plus fresh authentication proof (either active verified session or fresh email + password verification). Linking atomically revokes all prior sessions and issues a new hashed session cookie.
- **No Hardcoded Admin Auto-Grants:** Legacy `VERIFIED_ADMIN_EMAILS` and GitHub login auto-elevation lists are completely removed.

---

## 2. Session Storage, Cookies & Step-Up RBAC
- **Hashed Sessions Only (`AUTH-15`):** Raw `gts_<opaque>` cookies are never stored in D1 or logged. Only `SHA-256(token)` is persisted in `sessions.session_hash` with absolute and idle TTLs.
- **Cookie Flags:** Host-only (no `Domain=`), `Path=/`, `HttpOnly`, `Secure` (outside local HTTP), `SameSite=Lax`.
- **Automatic Session Revocation (`AUTH-10`, `AUTH-11`):** Password reset confirmation, identity linking, identity unlinking, and admin role mutations atomically revoke all existing sessions for the affected user.
- **Admin Step-Up (`AUTH-12`, `AUTH-13`):** Sensitive admin operations (role changes, admin waivers, device enrollment/revocation, job retry/watchdog, settings, Dodo sync, refund approval/execution) require fresh single-use `X-Admin-StepUp-Token` (or verified Cloudflare Access JWT assertion when `CF_ACCESS_AUD` is configured). Self-role changes and demoting the last active verified admin are blocked server-side (`409 LAST_ADMIN_PROTECTED`).

---

## 3. Legacy Account & Session Migration Recovery Runbook (`O04`)
1. **Legacy Plaintext Sessions:** Migration `0002` expires/revokes legacy unhashed rows (`revoked_at = datetime('now')`). Users sign in once after cutover to obtain a V12 hashed session.
2. **Legacy Admin Provenance:** Any pre-V12 admin user must be reviewed by the owner against `O04` before enabling live production admin writes. No public bootstrap endpoint exists.
3. **Legacy API Keys:** Unscoped pre-V12 keys lack `ci:release`/`ci:read` scopes and are denied until reissued as scoped, expiring `gt_live_` keys via `POST /api/app/api-keys`.
4. **Outbound Email Provider Gate:** Email signup delivery requires binding an approved transactional email provider (`O04`); local/CI tests capture tokens deterministically via `EMAIL_DELIVERY_HOOK` without echoing tokens in HTTP JSON responses.
