import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  managerMay,
  principalMayPerformAction,
  providerCredentialEnvVarsAreDistinct,
  toolDeniedByLeastPrivilege,
  workerMay,
} from "./least-privilege";
import { WORKER_LEAST_PRIVILEGE_POLICY } from "./worker-least-privilege-policy";

describe("least-privilege", () => {
  it("policy cites Goals.md and gate-only actions", () => {
    assert.match(WORKER_LEAST_PRIVILEGE_POLICY, /Read-only by default/);
    assert.match(WORKER_LEAST_PRIVILEGE_POLICY, /01 Human\/Goals\.md/);
  });

  it("blocks gate-only actions for workers and managers", () => {
    for (const action of ["merge", "publish", "spend", "send", "contact"]) {
      assert.equal(workerMay(action), false);
      assert.equal(managerMay(action), false);
      assert.equal(principalMayPerformAction("cursor_worker", action), false);
    }
    assert.equal(workerMay("read"), true);
    assert.equal(managerMay("assign_task"), true);
  });

  it("denies consequential publish tools for workers", () => {
    const denied = toolDeniedByLeastPrivilege("worker", "etsy_publish");
    assert.equal(denied.denied, true);
    assert.match(denied.reason, /LEAST_PRIVILEGE/);
  });

  it("allows read-only tools for workers", () => {
    const ok = toolDeniedByLeastPrivilege("worker", "scout_status");
    assert.equal(ok.denied, false);
  });

  it("allows manager gate/meta tools", () => {
    const ok = toolDeniedByLeastPrivilege("manager", "request_approval");
    assert.equal(ok.denied, false);
  });

  it("provider credentials use distinct env vars", () => {
    assert.equal(providerCredentialEnvVarsAreDistinct(), true);
  });
});
