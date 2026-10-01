# Roadmap #10 Slice-1 Repair-12 — pre-implementation findings (closed)

Source: OpenAI Supervisor REQUEST_CHANGES on Repair-11 COMPLETE SHA
`a70d25225b9c854643c145aef9bc2a9915d81b8bf3783b6893711bdf5eb7e421`
(PR #375 tip `f2a0f75…`). That SHA remains permanently associated with
REQUEST_CHANGES and is not claimed approved.

Prior Repair-10 COMPLETE SHA `358c6659…` also remains REQUEST_CHANGES.

| ID | FAILURE_CLASS | Status |
|----|---------------|--------|
| F12-A | IDENTITY_TYPE_COERCION in `assertChatRequestAuthorizesArchivedAssistantWrite` | CLOSED |
| F12-B | Coercive proof consume in `assertThreadWritable` / forged plain proof | CLOSED |
| F12-C | String() identity helpers in exported lifecycle (`getDetachedObservation`, `statusBelongsToActiveSend`, `decideDetachedObservationUi`, `statusObservationUrl`) | CLOSED |

## Closure notes

### A — Authority mint
- `requirePrimitiveStringIdentity` before lookup for `chatRequestId`, `threadId`, `tenantBindKey`.
- Arrays / objects / boxed String / numbers / booleans → `CHAT_IDENTITY_TYPE_INVALID`.
- Minted proofs registered in a module WeakSet.

### B — Authority consume
- `assertThreadWritable` requires `isMintedItem6ArchivedCompletionProof(proof)`.
- Exact primitive-string field equality (no `String()` coercion).
- Independently revalidates durable RUNNING request via mint function.
- Forged plain `ITEM6_ARCHIVED_COMPLETION` objects → `CHAT_THREAD_ARCHIVED_READONLY`.

### C — Lifecycle helpers
- Primitive-string require/fail-closed; array/object identities never compare equal.

## PR canonization

| PR | Status | Role |
|----|--------|------|
| #374 | CLOSED / PARKED | Superseded (Repair-10 tip) |
| #375 | CLOSED / PARKED | Superseded (Repair-11 tip) |
| #376 | OPEN (draft) | **CANONICAL** Roadmap #10 Slice-1 (Repairs 1–12) |

Branch for future approval: `cursor/roadmap-10-slice1-repair12-authority-identity-627b`

## Post-implementation new findings

None at freeze time.
