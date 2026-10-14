/**
 * Command Center nav audit: empty Permanent AI Team roster, unstyled tables,
 * Market missing from the business subnav, and an empty task project select.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadFacSnapshot } from "../lib/fac-orchestrator.js";
import { taskProjectChoices } from "../lib/projects-view.js";
import { BUSINESS_SUBNAV } from "../lib/nav.js";
import { withTestServer, httpRequest, login } from "./helpers.js";

const css = fs.readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), "../public/inner.css"),
  "utf8",
);

describe("command center page audit polish", () => {
  it("fills the permanent team from the locked roster when no registry file exists", () => {
    const prev = process.env.RICK_ROOT;
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cc-roster-"));
    process.env.RICK_ROOT = root;
    try {
      const snap = loadFacSnapshot();
      const team = snap.permanent_ai_team;
      assert.equal(team.source, "LOCKED_ROSTER");
      assert.equal(team.count, team.agents.length);
      assert.ok(team.count >= 32);
      assert.equal(team.orchestrator?.DURABLE_AGENT_ID, "agent_navigator");
      assert.ok(team.agents.some((a) => a.DISPLAY_NAME === "Navigator"));
      assert.equal(
        fs.existsSync(path.join(root, ".hermes", "memory", "rick-multi-agent-registry.json")),
        false,
      );
    } finally {
      if (prev === undefined) delete process.env.RICK_ROOT;
      else process.env.RICK_ROOT = prev;
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it("offers canonical projects when the database project list is empty", () => {
    const choices = taskProjectChoices([]);
    assert.deepEqual(
      choices.map((p) => p.name),
      ["Books", "YouTube", "Creator Brand"],
    );
  });

  it("includes Market in the business subnav", () => {
    assert.ok(BUSINESS_SUBNAV.some(([href]) => href === "/market"));
  });

  it("styles data tables and definition lists used by nav pages", () => {
    assert.match(css, /\.inner table\.data,\s*\.inner table\.table/);
    assert.match(css, /\.inner dl\s*\{/);
  });

  it("serves filled nav pages instead of an empty team or bare market", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const headers = { cookie };
      const team = await httpRequest(base, "GET", "/permanent-ai-team", { headers });
      assert.equal(team.status, 200);
      assert.match(team.body, /agent_navigator/);
      assert.match(team.body, /Navigator/);
      assert.doesNotMatch(team.body, /Registry unavailable/);
      assert.match(team.body, /class="data"/);

      const market = await httpRequest(base, "GET", "/market", { headers });
      assert.equal(market.status, 200);
      assert.match(market.body, /page-shell/);
      assert.match(market.body, /biz-subnav/);
      assert.match(market.body, /href="\/market"/);
      assert.match(market.body, /class="data"/);
      assert.match(market.body, /No data yet/);

      const income = await httpRequest(base, "GET", "/income", { headers });
      assert.match(income.body, /href="\/market"/);

      const tasks = await httpRequest(base, "GET", "/tasks", { headers });
      assert.match(tasks.body, /Books/);
      assert.match(tasks.body, /value="books"/);

      const workers = await httpRequest(base, "GET", "/workers", { headers });
      assert.match(workers.body, /class="data"/);

      const runtime = await httpRequest(base, "GET", "/runtime-sync", { headers });
      assert.match(runtime.body, /class="data"/);

      const tenant = await httpRequest(base, "GET", "/tenant-isolation", { headers });
      assert.match(tenant.body, /class="data"/);
      assert.match(tenant.body, /Known gaps/);
      assert.match(tenant.body, /live composite is not computed/);
    });
  });
});
