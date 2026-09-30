# Roadmap #10 Slice-1 Repair-11 — pre-implementation findings (closed)

Source: OpenAI Supervisor REQUEST_CHANGES on Repair-10 COMPLETE SHA
`358c66596c156fcd77f2741fa58d70750213633c65d58e3d71e850577844e3fb`
(PR #374 tip `26001724…`). That SHA remains permanently associated with
REQUEST_CHANGES and is not claimed approved.

| ID | FAILURE_CLASS | Status |
|----|---------------|--------|
| F1 | IDENTITY_TYPE_COERCION_BEFORE_VALIDATION | CLOSED |
| F2 | DURABLE_CLEAR_RESULT_IGNORED | CLOSED |
| F3 | INCOMPLETE_STATUS_THREAD_BINDING | CLOSED |
| SIB-OPS | opsThreadIdForBind non-injective replace/truncate | CLOSED (SHA-256) |
| SIB-OBS | sessionStorage keys globally named (tenant contamination) | CLOSED (scoped keys) |

## Closure notes

### F1
- Removed `String(body/opts.expectedThreadId)` coercion on `/api/chat/new`,
  `/api/chat`, `/chat`, and `sendRickChat()`.
- `validateClientRequestId` rejects non-strings with `CHAT_IDENTITY_TYPE_INVALID`.
- New Chat / send return HTTP 400 with `retriable:false` / `executed:false`.
- `CHAT_IDENTITY_TYPE_INVALID` added to `NEW_CHAT_DEFINITE_REJECTION_CODES`.

### F2
- `reconcileStagedTransitionsOnPageLoad` CASE2 consumes ACTIVE clear result;
  returns `ok:false` / `partial:true` / `retainActive:true` /
  `suppressActiveResume:true` when clear fails after detached promote.
- UX `clearActiveIdentity` clears durable storage first; only then clears
  in-memory identity; fail-closed suppresses new work on clear failure.

### F3
- When `expected.threadId` is known, status `threadId` must be present, a
  valid string shape, and exactly equal; missing → `missing_thread_id`.

### Siblings
- `opsThreadIdForBind(BOUND:*)` → `cc_ops_<sha256[:32]>` (collision-resistant).
- Browser observation keys scoped via `setObservationStorageScope` +
  `data-rick-chat-obs-scope` from server `observationStorageScopeForBind`.

## Post-implementation new findings

None at freeze time.
