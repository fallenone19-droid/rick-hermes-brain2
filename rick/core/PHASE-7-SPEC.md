# Phase 7 — Website Intelligence

**Status:** IMPLEMENTED (fixture-first; typed site workflows; no auto-publish) — re-audit graded in `PHASE-7-AUDIT.md` (29P / 1Part / 0Gap)  
**Canon:** `rick/LOCKED-PLAN.md`  
**Code:** `src/lib/rick-websites/` · tools on Rick core · smoke `npm run smoke:phase7`

## Goal

Rick runs **Website Intelligence** for landing, SaaS, ecommerce, blogs, portfolios,
web apps, and dashboards — including auth/payments/admin when needed — and a
**maintain** loop after launch.

This is **not** a website dump factory. No auto-publish. Michael L3 gates launch.

## Locked workflow

```
1. Brief
2. Type (landing/saas/ecommerce/blog/portfolio/webapp/dashboard)
3. IA
4. UX
5. Design
6. Content
7. Stack
8. API
9. Auth
10. Payments
11. Admin
12. Build plan
13. Test plan
14. Launch checklist (gated)
15. Maintain plan
```

Custom app code still follows Phase 6: write→run→test→inspect→fix→retest.

## Explicit non-goals (still STRAY)

- “Website factory” dump language
- Etsy factory (Phase 8)
- Auto-publish / auto-deploy without Michael L3
- Invented traffic/revenue metrics

## Tools

`site_start`, `site_brief`, `site_type`, `site_ia`, `site_ux`, `site_design`,
`site_content`, `site_stack`, `site_api`, `site_auth`, `site_payments`,
`site_admin`, `site_build`, `site_test`, `site_launch`, `site_maintain`,
`site_status`

## Vault

- `WEBSITES/Projects/`
- `WEBSITES/Content/`
- `WEBSITES/Launches/`
- `WEBSITES/Maintenance/`

Writes: propose → Michael approve → apply.

## Acceptance

1. Brief → maintain path works without LLM
2. Launch not auto-ready without Michael L3
3. “Start website factory” still STRAY; `site_start` is not
4. `npm run smoke:phase7` green
