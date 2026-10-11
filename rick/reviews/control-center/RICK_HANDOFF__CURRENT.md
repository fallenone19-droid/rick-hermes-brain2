# RICK HANDOFF — CURRENT (canonical)

```
CANONICAL_HANDOFF_FILE=rick/reviews/control-center/RICK_HANDOFF__CURRENT.md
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

# Current Status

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
