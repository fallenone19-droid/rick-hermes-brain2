# Roadmap #10 Slice-1 Repair-13 — pre-implementation findings (closed)

Source: OpenAI Supervisor REQUEST_CHANGES on Repair-12 COMPLETE SHA
`efe50d0379ca43a847cffcbf5a86dbd94400a9465122e77830389e15368ac68f`
(PR #376 tip `4bd53990…`). That SHA remains permanently associated with
REQUEST_CHANGES and is not claimed approved.

Prior rejected COMPLETE SHAs also remain REQUEST_CHANGES:
- Repair-10: `358c6659…`
- Repair-11: `a70d2522…`

| ID | FAILURE_CLASS | Status |
|----|---------------|--------|
| F13-A | TENANT_BIND_IDENTITY_COERCION in `assertThreadTenantMatch` / ACTIVE USER write | CLOSED |
| F13-B | TENANT_BIND_IDENTITY_COERCION in OPS write (`allowOps`) | CLOSED |
| F13-C | `normalizeTenantBindKey` / exported helpers `String()` coercion | CLOSED |
| F13-D | LEGACY domain prefix collapse (`LEGACY_UNBOUND:<suffix>`) | CLOSED |
| F13-E | Observation authorize sibling `String()` coercion | CLOSED |

## Closure notes

### A/B — Write authority
- `assertThreadTenantMatch` requires `requirePrimitiveStringIdentity(callerBindKey)` before compare.
- ACTIVE USER and OPS paths both reach that typed check (ARCHIVED already typed in Repair-12).
- Arrays / boxed Strings / custom `toString` objects → `CHAT_IDENTITY_TYPE_INVALID`; no message insert.

### C — Helper contract (A)
- Authority-sensitive tenant helpers accept primitive strings only and fail closed.
- Trusted construction remains `tenantBindKeyFromOpts` / `resolveCallerTenantBindKey` (server session).
- Covered: `normalizeTenantBindKey`, `isLegacyTenantBindKey`, `opsThreadIdForBind`,
  `observationStorageScopeForBind`, `assertThreadTenantMatch`, `resolveCallerTenantBindKey`,
  active-pointer / USER create-archive-resolve-list helpers (via `normalizeTenantBindKey`).

### D — LEGACY domain
- Only exact sentinel `LEGACY_UNBOUND:` is legacy shared OPS/storage scope.
- `LEGACY_UNBOUND:<suffix>` is a distinct non-legacy bind (isolated OPS id + obs scope).

### E — Observation sibling
- `authorizeChatRequestObservation` rejects non-string caller binds with
  `CHAT_IDENTITY_TYPE_INVALID` (HTTP layer still maps denial → not-found body).

## PR canonization (unchanged)

| PR | Status | Role |
|----|--------|------|
| #374 | CLOSED / SUPERSEDED | Repair-10 tip |
| #375 | CLOSED / SUPERSEDED | Repair-11 tip |
| #376 | OPEN (draft) | **CANONICAL** Roadmap #10 Slice-1 (Repairs 1–13) |

Branch: `cursor/roadmap-10-slice1-repair12-authority-identity-627b`

## Post-implementation new findings

None at freeze time.
