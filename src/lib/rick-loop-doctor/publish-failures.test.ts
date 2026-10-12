import assert from "node:assert/strict";
import test from "node:test";
import { publishFailureKind } from "./decide";
import { classifyRebaseFailure } from "./git-identity";

test("infra failures never count toward the 2-try close", () => {
  for (const message of [
    "EACCES: permission denied, mkdir '/mnt/c/Windows/System32/.hermes'",
    "GIT_ERROR fatal: empty ident name (for <omni@michaelpc.localdomain>) not allowed",
    "spawnSync /home/omni/.local/bin/origin ENOENT",
    "fetch failed: getaddrinfo ENOTFOUND origin.cursor.com",
    "NO_GATE:BLOCK_OR_ESCALATE",
    "NO_BRANCH",
  ]) {
    assert.equal(publishFailureKind(message), "INFRA", message);
  }
});

test("content failures count toward the 2-try close", () => {
  for (const message of ["REBASE_CONFLICT", "LOOP_FREEZE", "SUPERVISOR_REJECT", "REFUSE_PUSH_MAIN", "ALREADY_ON_MAIN", "x HANDOFF_DUPLICATE_ACTIVE_KEY y"]) {
    assert.equal(publishFailureKind(message), "CONTENT", message);
  }
});

test("a rebase without unmerged paths is a git error, not a conflict", () => {
  const output = "Committer identity unknown\n\n*** Please tell me who you are.\n\nfatal: empty ident name (for <omni@michaelpc.localdomain>) not allowed";
  assert.equal(
    classifyRebaseFailure({ unmergedPaths: [], output }),
    "GIT_ERROR fatal: empty ident name (for <omni@michaelpc.localdomain>) not allowed",
  );
  assert.equal(classifyRebaseFailure({ unmergedPaths: ["a.txt"], output: "CONFLICT (content): Merge conflict in a.txt" }), "REBASE_CONFLICT");
});
