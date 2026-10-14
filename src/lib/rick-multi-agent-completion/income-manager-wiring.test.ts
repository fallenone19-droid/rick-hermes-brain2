import assert from "node:assert/strict";
import test from "node:test";
import {
  INCOME_MANAGER_AREAS,
  validateIncomeManagerRoster,
} from "./income-manager-wiring";

test("income manager areas match canonical roster", () => {
  validateIncomeManagerRoster();
  assert.equal(INCOME_MANAGER_AREAS.length, 9);
  assert.equal(
    INCOME_MANAGER_AREAS.find((a) => a.specialistId === "scout")?.durableAgentId,
    "agent_scout",
  );
});
