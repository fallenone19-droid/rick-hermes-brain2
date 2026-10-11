/**
 * Health shows last reboot recovered YES/NO and the unapplied Update proposal.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { withTestServer, httpRequest, login } from "./helpers.js";

describe("control-center Health last reboot", () => {
  let tmp;
  let prevHermes;

  before(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "cc-reboot-health-"));
    prevHermes = process.env.HERMES_HOME;
    process.env.HERMES_HOME = tmp;
    const dir = path.join(tmp, "rick-survive-reboots");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, "LAST_REBOOT.json"),
      JSON.stringify(
        {
          schemaVersion: 1,
          kind: "rick.survive_reboots.v1",
          recovered: true,
          bootAt: "2026-10-11T01:00:00Z",
          recoveredAt: "2026-10-11T01:03:00Z",
          components: {
            rick: "UP",
            keepalive: "UP",
            gatePoll: "UP",
            discord: "UP",
          },
          discordBotToken: "sk-should-not-render",
          updateActiveHours: {
            proposalId: "pc_windows_update_active_hours_v1",
            applied: false,
            activeHoursStart: 7,
            activeHoursEnd: 22,
            timezone: "America/Indianapolis",
          },
        },
        null,
        2,
      ) + "\n",
    );
  });

  after(() => {
    if (prevHermes === undefined) delete process.env.HERMES_HOME;
    else process.env.HERMES_HOME = prevHermes;
  });

  it("renders last reboot recovered YES and leaves Update hours unapplied", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const health = await httpRequest(base, "GET", "/health", {
        headers: { cookie },
      });
      assert.equal(health.status, 200);
      assert.match(health.body, /Last reboot recovered/);
      assert.match(health.body, /YES/);
      assert.match(health.body, /rick UP/);
      assert.match(health.body, /discord UP/);
      assert.match(health.body, /Update active hours/);
      assert.match(health.body, /PROPOSED/);
      assert.match(health.body, /not applied/);
      assert.match(health.body, /07:00-22:00/);
      assert.doesNotMatch(health.body, /sk-should-not-render/);
    });
  });
});
