import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { withTestServer, httpRequest, login } from "./helpers.js";
import {
  listIncomeSources,
  aggregateIncome,
  FAKE_FINANCIAL_DATA_USED,
} from "../lib/income-providers.js";
import {
  GOAL_GRANTS_SPENDING_AUTHORITY,
  buildGoalStrategy,
} from "../lib/money-goals.js";
import {
  SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES,
  EXTERNAL_RECOVERY_BOOTSTRAPPER,
  NAV_GROUPS,
} from "../lib/nav.js";

describe("control-center Stage A modernization", () => {
  it("keeps financial adapters empty and goals non-authorizing", () => {
    assert.equal(FAKE_FINANCIAL_DATA_USED, false);
    assert.equal(GOAL_GRANTS_SPENDING_AUTHORITY, false);
    const agg = aggregateIncome(listIncomeSources());
    assert.equal(agg.anyConnected, false);
    assert.match(agg.label, /NOT CONNECTED/);
    const strat = buildGoalStrategy(null);
    assert.equal(strat.grantsSpendingAuthority, false);
    assert.equal(SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES, "NO");
    assert.match(EXTERNAL_RECOVERY_BOOTSTRAPPER, /rick-canonical-sync\.ps1/);
    assert.ok(
      NAV_GROUPS.some((g) =>
        g.items.some((i) => i.href === "/multi-ai" && i.locked !== true),
      ),
    );
  });

  it("serves modern shell, home dashboard, and Stage A routes", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const headers = { cookie };

      const home = await httpRequest(base, "GET", "/", { headers });
      assert.equal(home.status, 200);
      assert.match(home.body, /class="sidebar"/);
      assert.match(home.body, /Chat with Rick/);
      assert.match(home.body, /Money/);
      assert.match(home.body, /System Sync/);
      assert.match(home.body, /NOT CONNECTED/);
      assert.match(home.body, /PARKED_HUMAN/);
      assert.match(home.body, /ORIGIN_TOKEN_SCOPE/);
      assert.match(home.body, /SYNC_ALONE_CAN_SET_DISCORD_CURRENT_YES/);
      assert.match(home.body, /rick-canonical-sync\.ps1/);
      assert.doesNotMatch(home.body, /sk-[A-Za-z0-9]{10,}/);

      const routes = [
        ["/chat", /Chat with Rick/],
        ["/tasks", /Tasks/],
        ["/activity", /Rick Activity/],
        ["/income", /NOT CONNECTED|Income/],
        ["/money-goals", /GOAL_GRANTS_SPENDING_AUTHORITY/],
        ["/budget", /PLANNED BUDGET/],
        ["/ads", /No real money spend/],
        ["/system", /Technical pages/],
        ["/system/sync", /Sync &amp; Repair|Sync & Repair/],
        ["/multi-ai", /COMPLETE|IN PROGRESS|IN_PROGRESS/],
        ["/night-shift", /PARKED_HUMAN/],
        ["/runtime-sync", /RUNTIME SYNC STATUS/],
        ["/ops", /Live Operations/],
        ["/approvals", /Approvals|approval/i],
        ["/human-gate-policy", /Human-Gate Policy|REQUIRES DISCORD APPROVE/i],
        ["/projects", /Projects|project/i],
        ["/inbox", /Inbox|inbox/i],
        ["/tenant-isolation", /TENANT|Tenant/i],
      ];
      for (const [path, re] of routes) {
        const page = await httpRequest(base, "GET", path, { headers });
        assert.equal(page.status, 200, path);
        assert.match(page.body, re, path);
        assert.doesNotMatch(page.body, /sk-[A-Za-z0-9]{10,}|OPENAI_API_KEY/);
      }

      // Sync & Repair must remain GET-only / no forge spend
      const syncPost = await httpRequest(base, "POST", "/system/sync", {
        headers: { ...headers, "Content-Type": "application/x-www-form-urlencoded" },
        body: "csrf=x",
      });
      assert.ok(
        syncPost.status === 404 || syncPost.status === 405,
        `unexpected sync POST status ${syncPost.status}`,
      );
    });
  });
});
