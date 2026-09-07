# Control Deck Security

## Controls (Stage 1)

- scrypt password hashing (no plaintext dashboard password)
- Signed HttpOnly session cookies (SameSite=Lax, Secure under HTTPS, 12h expiry, logout clears)
- CSRF tokens on state-changing forms
- Bearer analytics token with timing-safe compare
- Login failure lockout
- Security headers: CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, HSTS when HTTPS
- Parameterized SQL
- Output escaping in HTML
- Secret redaction helpers for logs/events
- Sanitized `security_events` table (LOGIN_FAILED, LOGIN_LOCKED, TOKEN_AUTH_FAILED, CSRF_REJECTED, …)

## Never expose

Secrets must not appear in:

- HTML (except one-time setup token reveal)
- Frontend JS / PWA cache
- Analytics API responses
- Diagnostics exports
- Rick responses / Obsidian projections

## PWA

Service worker caches **shell assets only**. Authenticated HTML and `/api/*` are network-only.

## First-run

Weak passwords rejected; secrets generated server-side.
