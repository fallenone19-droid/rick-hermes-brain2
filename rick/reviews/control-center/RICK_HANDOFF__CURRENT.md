# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-09T21:25:00Z
CURRENT_STAGE=WAITING_HUMAN
BRANCH=cursor/approvals-one-store-693d
PR=460 waiting, approvals stacked and ungated
HEAD_460=492a6a99c6bb7bb427a9b746e788fb3f5510aac4
BASE=main
BASE_SHA=ff233d60b4cf71ed622f4b9ac59a0ce513bb5b42
GATE=dhg_53feedca5d4881ea
SUPERSEDED_GATE=dhg_fc72f4ddb3f75374 REUSE_FORBIDDEN CHANNEL_MISMATCH
SUPERVISOR=sup_be896722d5edccc6 APPROVE
COMPLETE=d3d89f8594ca13cb450652de06199b5f2dc4ac1cbc99dded861a5b0b6f58cdd7
CHANNEL=1555002829209600060 verified
PRIOR_LAND=PR 458 ff233d60
WALLS=BOG_CLOSED Decision_D=NOT_AUTHORIZED HOURLY_UNATTENDED_POLLING=OFF
MERGE_AUTHORIZED=NO
```

# Current Status

STEP 0A chat Send. The Command Center Michael uses is the Electron app `Rick Control Center`. It starts WSL node in `/home/omni/rick-canonical-runtime/control-center` bound to `127.0.0.1:8788`. Windows reaches that through wslrelay. It is not the Desktop `control-center\server.js` and not a scheduled task. Closing the app stops the backend it launched.

Root cause: Send was not failing in the server. A live `hey rick` on the active thread `cc_thr_mv1f2nu2_735192394994` completed as `creq_repro_mv1g55lg` (`route_kind=llm`, `state=COMPLETED`, glm-5.3, credential PRESENT). The open Electron window still showed the unsent draft because that click never posted `/api/chat` (no UI request on 2026-10-09 before the in-process send). The window had been minimized, so the reply is in the database and shows on refresh.

There was no autostart. This branch adds `scripts/rick-control-center-keepalive.ps1`: hidden `wscript` launcher, task `RickControlCenterKeepalive`, every 1 minute, starts the same WSL node only when `127.0.0.1:8788` is down, passes `OLLAMA_API_KEY` through the process environment (never the command line or the log). Health page reads `hermes\control-center-keepalive\STATUS.json` (listening, task, credential PRESENT/MISSING only).

# PC proof

- `Invoke-WebRequest` / keepalive `-Once`: `CC_KEEPALIVE_LISTENING=True`, `CC_KEEPALIVE_CREDENTIAL=PRESENT`, note `LISTENER_UP`.
- `schtasks /Create` exit 0. Query: Status Ready, Task To Run `wscript.exe //B ...\rick-control-center-keepalive-launch.vbs`, Repeat every 1 minute.
- `schtasks /Run` log: same LISTENER_UP lines. No credential value in the log.
- Unit test `control-center/test/control-center-keepalive-status.test.js` PASS.

# Superseded

PR 458 handoff on this file before this branch is SUPERSEDED. Gate `dhg_fc72f4ddb3f75374` is SUPERSEDED and REUSE_FORBIDDEN: it was minted with `human_gate_channel_id=null`, and the poll skipped it as `CHANNEL_MISMATCH`. The replacement gate is minted from this HEAD with channel `1555002829209600060` verified.

# Next Exact Action

Approve Discord gate `dhg_53feedca5d4881ea` when Rick posts it. That is PR 460 at `492a6a99`, channel `1555002829209600060`, verified. The old gate `dhg_fc72f4ddb3f75374` is STALE and its ref is deleted. Do not approve that one.

The approvals inbox branch reads the same Discord gate files, marks the Night Shift origin-token card stale, and records Approve/Deny on the gate file. It has no Discord gate yet. PR 459 stays ungated.
