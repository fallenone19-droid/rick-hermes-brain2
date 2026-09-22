# RICK HANDOFF — Windows Desktop App packaging repair

```
STAGE: rick-windows-desktop-app / packaging-repair
STATUS: READY_FOR_HUMAN_MERGE (exact-tip bind pending in same run)
HUMAN ATTENTION REQUIRED: YES
NEXT ACTION: Human merge packaging-repair PR after OpenAI APPROVE; Michael rebuilds installer on Windows
```

## Authorization

`APPROVE_RICK_WINDOWS_DESKTOP_APP_PACKAGING_REPAIR`

## Defect

Real Windows build of merged PR #329:

- Private Linux Node 22.23.2 fetch + SHA-256 = PASS
- NSIS packaging reached `Rick-Control-Center-Setup-0.1.0.exe`
- Blocked: `icon.png must be at least 256x256` (was 64×64)

## Repair

- Generated `icon.png` 512×512 from canonical Rick SVG geometry
  (`control-center/public/icons/icon.svg`) — no redesign
- Generated multi-res `icon.ico` (16–512)
- `build.win.icon` + NSIS installer/uninstaller icons → `icon.ico`
- Deterministic packaging-icon validation tests
- `OWNER_ICON_REQUIRED = YES` retained

## Tests

```
desktop:test = PASS (20/20)
control-center npm test = PASS (62/62)
security:regression = PASS
```

## Status walls

```
PR_329 = MERGED
PR_329_PRESERVED = YES
RICK_WINDOWS_DESKTOP_APP = IN_PROGRESS
WINDOWS_REAL_MACHINE_ACCEPTANCE_REQUIRED = YES
PERMISSION_BOUNDARY_VERIFICATION_STARTED = NO
AI_FACTORY_STARTED = NO
STAGE_2_ROADMAP_STARTED = NO
BUSINESS_OPERATIONS_GATE = CLOSED
LIVE_AUTHORITY_DECISION_D = NOT_AUTHORIZED
PR #314 = UNTOUCHED
PR #315 = UNTOUCHED
```

## STOP

Do not merge without exact-tip OpenAI APPROVE. Do not start Permission Boundary.
