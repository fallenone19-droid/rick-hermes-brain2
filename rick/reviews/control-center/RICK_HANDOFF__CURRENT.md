# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
UPDATED_AT=2026-10-11T21:56:00Z
CURRENT_STAGE=CC_BAK_CLEANUP_WAITING_HUMAN
ROADMAP_ITEM=cc-bak-cleanup
TASK_ID=rt_5834669e77e9
BRANCH=cursor/rick-cc-bak-cleanup-7879
IMPLEMENTATION_HEAD=0d2eb5d6
BASE=main
PR=508
PR_URL=https://cursor.com/codebase/michael-hall/rick-hermes-brain2/pull/508
GATE_ID=PENDING
GATE_STATUS=WAITING_HUMAN
GATE_TYPE=PR_MERGE
MERGE_AUTHORIZED=NO
BAK_KEEP=2
```

# Current Status

Sync and identity writes were leaving a new `.bak.<stamp>` beside live files and never deleting the old ones. This run stops that pile.

`scripts/rick-bak-cleanup.mjs` keeps the newest 2 stamped backups per live file. It deletes only names that end in `.bak.` plus a timestamp (`yyyyMMddHHmmss`, `2026-10-11T21-43-00-000Z`, or `2026-10-11T214300000Z`). Live files stay. Unstamped `.bak` files stay. `node_modules`, `.git`, `backups`, and `rick-nightly-backup` stay. Output is counts only, so file contents never hit the log.

`scripts/rick-bak-cleanup.ps1` is the Windows entry. It runs that same script with Node. Sync calls it after the Control Center copy, on Hermes home, the Windows runtime, and `%LOCALAPPDATA%\Rick`. A miss does not fail the sync. The canonical archive and the Hermes script pack both include the `.ps1` and the `.mjs`. Identity writes and the live-activation JSON writer trim the file they just backed up and protect that newest backup path.

Proof: `node --test control-center/test/bak-cleanup.test.js` passed 6/6. Five identity writes left exactly 2 backups, and the rollback backup from the identity smoke still restored. The PowerShell 5.1 static check on `scripts/rick-bak-cleanup.ps1` passed. Windows PowerShell itself was not executed here.

# Next Exact Action

Review pull request 508. Merge is not authorized from this run. After it is on origin/main, run canonical sync on Windows so the trimmer is installed and the existing piles are cut down to 2.

# Commands Michael Must Run

After the pull request is on origin/main:

```powershell
powershell -ExecutionPolicy Bypass -File "$env:LOCALAPPDATA\Rick\rick-canonical-sync.ps1"
cd "C:\Users\falle\OneDrive\Desktop\rick-hermes-brain"
powershell -ExecutionPolicy Bypass -File .\scripts\rick-status.ps1
```

The Desktop folder is the destination, not the Git checkout.

```
CANONICAL_HANDOFF_FILE: rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: CC_BAK_CLEANUP_WAITING_HUMAN
NEXT ACTION: Review pull request 508. Do not merge until you approve it.
```

# Previous recorded run (Android app)

SUPERSEDED as the top of this file. The notes below are the Android app run that was current before this bak-cleanup job. They are kept here so the phone install steps are not lost.

```
UPDATED_AT=2026-10-11T15:35:00Z
CURRENT_STAGE=ANDROID_APP_WAITING_GATE
ROADMAP_ITEM=rick-android-app
BRANCH=cursor/rick-android-app
PR=PENDING
GATE_ID=PENDING
GATE_STATUS=SUPERVISOR_FIRST
BASE=main
GATE_TYPE=PR_MERGE
REQUESTED_ACTION=MERGE_APPROVED_PR
SCOPE=ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD
MERGE_AUTHORIZED=NO
SIX_HOUR_ACCEPTANCE=NOT_COMPLETE
```

Michael's phone app is the active run. The Command Center phone layout is not being patched.

The signed release APK is `RickVault/02 Current State/app/Rick-1.apk`. It was built on this PC with the local JDK and Android SDK. The release key is `hermes/rick-android-release/rick-release.jks`. The password file is `store-pass.dpapi` in that same folder. That folder is outside git. Signer SHA-256 `870a3a19ca135d3e4eb06da4df3ab3b70c5ecde59acdb492e502dc0f8b1ab1fa`.

The phone API is live at `http://100.107.13.126:8788/api/app/v1/`. A missing token gets 401. Health is 200. The running server was restarted so the API is loaded. That copy is ahead of origin/main until a gated pull request lands.

Pull request 505 was approved from the app by michael at 2026-10-11T15:29:00.894Z. Gate `dhg_42cb0fd717cc3b0a` is CONSUMED. Merge commit `7a2b8876`. That approval landed.

Command Center runtime sync is held. The hold file is `/home/omni/rick-canonical-runtime/HOLD_CC_RUNTIME_SYNC`. The desktop post-approve script skips canonical sync while that file exists and `control-center/lib/app-api.js` is not on origin/main. The live server still has the phone API. Health was 200 after the land.

The release password is no longer a plaintext file. It is `hermes/rick-android-release/store-pass.dpapi`, protected with Windows DPAPI for the current user, and the folder ACL is limited to that user. The nightly backup wraps the keystore and that password as DPAPI blobs and does not copy them in the clear. That backup change is in this pull request.

# Next Exact Action

Approve the Android app pull request from the app. Do not let another land sync the Command Center until that API is on origin/main. The hold lifts by itself once `app-api.js` is on origin/main. Screenshot proof is still open. The six-hour run is not done. The relay is not started. Discord tokens stay commented until 2026-10-25.

# Commands Michael Must Run

On the S22: open OneDrive, go to RickVault, `02 Current State`, `app`, tap `Rick-1.apk`. If Android asks, allow OneDrive or Files to install unknown apps. Tap Install. Open Rick. Sign in with the Command Center password. The phone must be on Tailscale.

```
CANONICAL_HANDOFF_FILE: rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
HUMAN ATTENTION REQUIRED: YES
CURRENT STAGE: ANDROID_APP_BUILT
NEXT ACTION: Install Rick-1.apk from OneDrive and approve one real gate in the app after the screenshots land.
```


# Superseded Status

SUPERSEDED. The Android app is the active run. The notes below are the previous phone-proof closeout. It force-pushed eight already-merged branches, and those tips were put back. Every first-parent commit on origin/main in the last 24 hours is a gated land, including pull request 500.

The money-ledger job had been closed against pull request 498. That was wrong. Its own pull request is 500. The OpenAI supervisor approved it, the gate was posted, and it landed. Health Fix landed as pull request 502. The roadmap view worker is running. Bak cleanup and poll status are ready and do not wait on the roadmap view. Page audit waits until those three page edits are done. Income stays behind the phone work.

The doctor now matches a job only to the pull request recorded from the Cursor API, refreshes a stale gate only when that pull request is open and the gate is the newest one from the last day, and refuses to push main or to force-push a merged or closed branch.

Discord is no longer required for the poll, the land sync, or posting the next gate. The gate file and Command Center Approvals are the authority. The design is in RickVault `05 Decisions/Rick Loop v2.md`, including the Tailscale steps.

Michael decided a later item: a Rick Android app and his own relay server (option 2). It stays queued behind phone approvals and income. The design and the spending gate are not written yet. Nothing is being built.

Phone approval of pull request 506 landed. Gate `dhg_acadf8a5f3f65ac5` is CONSUMED. Approved by michael at 2026-10-11T14:08:42Z. Merge commit `dceeed9e`. Receipt `exr_6eac2847a4c1f88f0298716d`. That is the phone proof. The six-hour unattended run is still not done.

Command Center Approve now writes the same wake Discord writes, and the reconciler lands any APPROVED gate on its next pass. The live server is on `dceeed9e` plus that wake file.

Pull request 505 was rebased onto main (`58fd596e` on `cursor/rick-cc-page-audit-polish-cb9e`). The old conflict is not retried. A future rebase conflict alerts once and stops.

The Discord bot is off. Tokens stay in the Hermes env file, commented, until 2026-10-25. ntfy Open goes to http://100.107.13.126:8788/approvals.

# Superseded Next Action

SUPERSEDED. Discord tokens still stay until 2026-10-25. The next action is the Android install above.
