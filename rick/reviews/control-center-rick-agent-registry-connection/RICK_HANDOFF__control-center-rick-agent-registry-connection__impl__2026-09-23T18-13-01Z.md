# RICK HANDOFF — Chat ↔ canonical agent registry (IMPLEMENTATION)

**Stage:** `control-center-rick-agent-registry-connection`  
**Run:** `impl`  
**Timestamp:** `2026-09-23T18-13-01Z`  
**Status:** IMPLEMENTATION COMPLETE · TESTS PASS · DO NOT MERGE  
**DO NOT BUILD INSTALLER · DO NOT RUN OPENAI FINAL REVIEW YET**

## Goal

Connect Chat with Rick to the same canonical permanent-agent registry used by Home / Agents.

## Report

```
PR_NUMBER = 343
BRANCH = cursor/cc-rick-agent-registry-connection-6d68
BASE_MAIN = 3e8394c4879ab794c911d6d74393aa68dacd6f1d
CURRENT_HEAD = 8102485311ffe8a7f51cfaff13e9ec0cbb33fb82

CANONICAL_REGISTRY_USED = YES
HARDCODED_AGENT_COUNT = NO

CHAT_CONTEXT_REGISTRY_CONNECTED = YES
NATURAL_COUNT_QUESTION_SUPPORTED = YES
ACTIVE_COUNT_SUPPORTED = YES
IDLE_COUNT_SUPPORTED = YES
ROSTER_QUESTION_SUPPORTED = YES
DISPOSABLE_WORKERS_KEPT_SEPARATE = YES
REGISTRY_FAILURE_FAILS_TRUTHFULLY = YES

CURRENT_TEST_REGISTRY_PERMANENT = 32
CURRENT_TEST_REGISTRY_ACTIVE = 0
CURRENT_TEST_REGISTRY_IDLE = 32

FILES_CHANGED =
  control-center/lib/multi-agent.js
  control-center/lib/rick-chat.js
  control-center/test/chat-agent-registry.test.js

FOCUSED_TESTS = control-center/test/chat-agent-registry.test.js — 10/10 PASS
FULL_CONTROL_CENTER_TESTS = npm test (control-center) — 74/74 PASS
TOTAL_TESTS = 74
PASSED = 74
FAILED = 0

COMMIT_CREATED = YES
COMMIT_SHA = 8102485311ffe8a7f51cfaff13e9ec0cbb33fb82
```

## What changed

1. `readCanonicalAgentSnapshot()` + `isHomeActivePermanentAgent()` in `multi-agent.js` (Home active predicate).
2. `tryMultiAgentChatAnswer()` handles natural count/roster/disposable questions; registry failure → truthful unavailable.
3. `buildContextSystem()` exports and injects compact registry facts (or UNAVAILABLE).

## Out of scope (unchanged)

Discord · UI/art · System page hard-coded 32 note · Agents page queue active definition · Electron · credentials · authority/safety.

## Next

Human review / Windows verify Chat: “how many ai agents do u have” returns live registry counts. Then OpenAI final review if authorized.

HANDOFF FILE: rick/reviews/control-center-rick-agent-registry-connection/RICK_HANDOFF__control-center-rick-agent-registry-connection__impl__2026-09-23T18-13-01Z.md  
HUMAN ATTENTION REQUIRED: YES  
CURRENT STAGE: control-center-rick-agent-registry-connection / IMPLEMENTATION_COMPLETE  
NEXT ACTION: Human review PR #343; Windows verify Chat answers from live registry; do not merge yet.
