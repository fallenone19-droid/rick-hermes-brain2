# Control Center security (Stage 1)

- Auth required for all HTML views and mutating APIs
- Session cookies: HttpOnly, SameSite=Lax, Secure when HTTPS / `FORCE_HTTPS=1`
- CSRF on POST
- Password hashed with scrypt; secrets generated server-side — never rendered
- Redact env-like keys from any development-state JSON shown in UI
- No unrestricted shell, no secret dump, no spending/publishing endpoints
- Remote sign-out + per-session revoke
- Audit trail for login, logout, approvals, privileged actions
