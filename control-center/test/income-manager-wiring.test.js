/**
 * Income-manager wiring — canonical roster + team page.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import lockedSnapshot from "../lib/locked-permanent-roster.snapshot.json" with { type: "json" };
import { INCOME_MANAGER_AREAS } from "../lib/income-manager-launcher.js";
import { renderPermanentAiTeamPageHtml } from "../lib/permanent-ai-team-page.js";
import { loadFacSnapshot } from "../lib/fac-orchestrator.js";
import { withTestServer, httpRequest, login } from "./helpers.js";

describe("income-manager-wiring", () => {
  it("snapshot lists nine income managers on canonical ids", () => {
    assert.equal(lockedSnapshot.PERMANENT_AGENT_COUNT, 32);
    for (const area of INCOME_MANAGER_AREAS) {
      const row = lockedSnapshot.agents.find((a) => a.SPECIALIST_ID === area.specialistId);
      assert.ok(row, area.specialistId);
      assert.equal(row.DURABLE_AGENT_ID, area.durableAgentId);
      assert.equal(row.INCOME_AREA_MANAGER_FOR, area.label);
    }
    const nav = lockedSnapshot.agents.find((a) => a.SPECIALIST_ID === "navigator");
    assert.equal(nav.ROLE, "ORCHESTRATOR_AI");
  });

  it("renders manager table with agent_scout", () => {
    const html = renderPermanentAiTeamPageHtml(loadFacSnapshot());
    assert.match(html, /agent_scout/);
    assert.match(html, /Market Research/);
    assert.match(html, /Income-area managers/);
  });

  it("health shows launcher limits", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const health = await httpRequest(base, "GET", "/health", {
        headers: { cookie },
      });
      assert.equal(health.status, 200);
      assert.match(health.body, /Rick worker concurrency/);
      assert.match(health.body, /Clean-land streak/);
    });
  });
});
