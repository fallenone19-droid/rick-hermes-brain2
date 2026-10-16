import assert from "node:assert/strict";
import { test } from "node:test";
import lockedSnapshot from "../../../control-center/lib/locked-permanent-roster.snapshot.json";
import { MANAGER_FALLBACK_MODEL_ID, MANAGER_MODEL_ID, managerPolicyForSpecialist } from "./income-manager-wiring";

test("every income-area manager prefers deepseek-v4-pro:0813 and falls back to gpt-oss:120b, in the roster, the wiring and the saved snapshot", () => {
  assert.equal(MANAGER_MODEL_ID, "deepseek-v4-pro:0813");
  assert.equal(MANAGER_FALLBACK_MODEL_ID, "gpt-oss:120b");
  const managers = (lockedSnapshot.agents as Array<Record<string, any>>).filter((a) => a.MANAGER_POLICY);
  assert.ok(managers.length >= 8, `found ${managers.length} managers`);
  for (const a of managers) {
    assert.equal(a.MANAGER_POLICY.PREFERRED_MODEL_ID, "deepseek-v4-pro:0813", a.DURABLE_AGENT_ID);
    assert.equal(a.MANAGER_POLICY.FALLBACK_MODEL_ID, "gpt-oss:120b", a.DURABLE_AGENT_ID);
    assert.equal(a.PREFERRED_MODELS[0], "deepseek-v4-pro:0813", a.DURABLE_AGENT_ID);
    assert.equal(a.MANAGER_POLICY.LAUNCHES_WORKERS_DIRECTLY, false);
    assert.equal(a.MANAGER_POLICY.PREFERRED_MODEL_PROVIDER, "ollama-cloud");
    const p = managerPolicyForSpecialist(a.SPECIALIST_ID as never);
    assert.equal(p?.PREFERRED_MODEL_ID, "deepseek-v4-pro:0813");
    assert.equal(p?.FALLBACK_MODEL_ID, "gpt-oss:120b");
  }
  assert.equal(JSON.stringify(lockedSnapshot).includes("glm-5.3"), false, "no manager still points at glm-5.3");
});
