# RICK HANDOFF — Discord Windows verifier packaging defect repair

**Classification:** FINAL_PREMERGE_OPENAI_HASH_BIND / WAITING_HUMAN  
**Stage:** `canonical-repo-runtime-integration`  
**Substage:** `DISCORD_VERIFIER_PACKAGING_REPAIR`  
**Canonical handoff for this run (exactly one).**  
**Artifact mirror:** `/opt/cursor/artifacts/RICK_HANDOFF__canonical-repo-runtime-integration__discord-verifier-packaging-repair__2026-09-20T21-24-30-000Z.md`

---

# Run Identity

```
STAGE_ID = canonical-repo-runtime-integration
SUBSTAGE = DISCORD_VERIFIER_PACKAGING_REPAIR
RUN_ID = discord-verifier-packaging-repair
TIMESTAMP = 2026-09-20T21-24-30-000Z
AUTHORIZATION = APPROVE_CANONICAL_REPO_RUNTIME_DISCORD_IDENTITY_AND_SYNC_IMPLEMENTATION
CURRENT_MAIN = ec54cb893e89b9cae4fa961ec446651a1fbb7da2
PR_BRANCH = cursor/discord-verifier-packaging-repair-d930
```

No live Discord activation / Hermes restart / token access / BOG / D / Multi-Agent.  
**DO NOT MERGE from agent.**

---

# Root cause

```
ROOT_CAUSE = A2_ARCHIVE_ALLOWLIST_OMITTED_SCRIPTS_VERIFIER; sync-hermes silently skipped missing scripts/ copies and still advertised Desktop verifier path
SOURCE_VERIFIER_PS1_EXISTS = YES (scripts/rick-discord-version-verify.ps1 on main)
SOURCE_VERIFIER_TS_EXISTS = YES
CANONICAL_EXPORT_BEFORE = NO (scripts/ verifier not in rick-canonical-sync.ps1 $archivePaths)
STAGING_BEFORE = NO
WINDOWS_DESTINATION_BEFORE = NO
FALSE_ADVERTISE_BEFORE = YES
```

---

# Repair (no bootstrapper reseed)

```
Ship self-contained PS1 under already-archived control-center/lib/rick-discord-version-verify.ps1
sync-hermes installs from scripts/ OR control-center/lib/ with fail-closed existence check
Advertise WINDOWS_DISCORD_VERIFIER_INSTALLED = YES only after verified install
RICK_CANONICAL_SYNC_BOOTSTRAPPER_CHANGED = NO
A2_BOOTSTRAPPER_MANUAL_RESEED_REQUIRED = NO
```

---

# Contracts preserved

```
DISCORD_IDENTITY_INSTALLED_STATE = INSTALLED_PENDING_VERIFICATION
SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES = NO
PENDING_ACTIVATION_NOT_CURRENT = YES
CURRENT_REQUIRES_LIVE_VERIFICATION_EVIDENCE = YES
BLIND_CURRENT_STAMP_ALLOWED = NO
DISCORD_AUTO_UPDATE = NO
AUTO_GATEWAY_RESTART = NO
AUTO_DISCORD_MESSAGE_TEST = NO
LIVE_DISCORD_ACTIVATION_STARTED = NO
```

---

# Suites

```
DISCORD_VERIFIER_PACKAGING_REGRESSION = PASS
DISCORD_REAL_EXPORT_STAGING_TEST = PASS
DISCORD_WINDOWS_VERIFIER_TEST_STATUS = PASS
DISCORD_IDENTITY_SYNC_TEST_STATUS = PASS
DISCORD_FAIL_CLOSED_TEST_STATUS = PASS
DISCORD_ROLLBACK_TEST_STATUS = PASS
WINDOWS_PS51_COMPAT_TEST_STATUS = PASS
SLICE_A3_ANTI_STALE_STATUS_CI_TEST_STATUS = PASS
SLICE_A2_* = PASS
A2_BOOTSTRAPPER_TRANSPORT_REGRESSION = PASS
SLICE_A_TEST_STATUS = PASS
FINAL_SECURITY_REGRESSION_STATUS = PASS
```

---

# OpenAI exact-tip bind

(Filled after fresh review on final tip including this handoff; if bind-doc advances tip, artifact-only rebind.)

```
OPENAI_DECISION = APPROVE
OPENAI_REVIEW_ID = sup_76e28a62f49929d0
REVIEWED_DIFF_HASH = 8b2e55e9480e0347acaebbf82090834d936acf6725384dd5c6c365ecc46b87fb
CURRENT_TIP_DIFF_HASH = 8b2e55e9480e0347acaebbf82090834d936acf6725384dd5c6c365ecc46b87fb
HASH_MATCH = PASS
HEAD = df7dfbff9731f43d80a69aa29e5a464d442c0fd7
BASE = ec54cb893e89b9cae4fa961ec446651a1fbb7da2
HUMAN_MERGE_REQUIRED = YES
PR_MERGED = NO
```

Exact-tip bind recorded in artifacts / PR body without a further bind-doc commit (avoids tip advance).
---

# NEXT_ACTION

```
NEXT_ACTION = Human merge packaging repair PR after OpenAI APPROVE+HASH_MATCH; then stable LocalAppData sync once (install verifier + keep identity PENDING). Do NOT live-activate Discord.
```
