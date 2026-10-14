/**
 * Coming soon nav — empty / not-connected pages drop into a collapsible section
 * and return to the main nav when real data appears. Pages/routes stay registered.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  NAV_GROUPS,
  navPageReadiness,
  isComingSoonNavHref,
  partitionNavForComingSoon,
  allNavHrefs,
} from "../lib/nav.js";
import { withTestServer, httpRequest, login } from "./helpers.js";

describe("control-center nav Coming soon", () => {
  it("keeps every NAV_GROUPS href registered (nothing deleted)", () => {
    const hrefs = allNavHrefs();
    assert.ok(hrefs.includes("/income"));
    assert.ok(hrefs.includes("/budget"));
    assert.ok(hrefs.includes("/ads"));
    assert.ok(hrefs.includes("/opportunities"));
    assert.ok(hrefs.includes("/money-goals"));
    assert.ok(hrefs.includes("/activity"));
    assert.ok(hrefs.includes("/reports"));
    assert.equal(
      NAV_GROUPS.flatMap((g) => g.items).length,
      NAV_GROUPS.reduce((n, g) => n + g.items.length, 0),
    );
  });

  it("classifies empty business pages as NO_DATA or NOT_CONNECTED", () => {
    assert.ok(["NO_DATA", "NOT_CONNECTED"].includes(navPageReadiness("/budget").kind));
    assert.ok(["NO_DATA", "NOT_CONNECTED"].includes(navPageReadiness("/ads").kind));
    assert.ok(["NO_DATA", "NOT_CONNECTED"].includes(navPageReadiness("/income").kind));
    assert.equal(navPageReadiness("/").kind, "READY");
    assert.equal(navPageReadiness("/chat").kind, "READY");
    assert.equal(navPageReadiness("/tasks").kind, "READY");
    assert.equal(navPageReadiness("/approvals").kind, "READY");
  });

  it("partitions Coming soon without mutating NAV_GROUPS", () => {
    const before = JSON.stringify(NAV_GROUPS);
    const { primaryGroups, comingSoonItems } = partitionNavForComingSoon();
    assert.equal(JSON.stringify(NAV_GROUPS), before);
    assert.ok(comingSoonItems.length >= 1);
    assert.ok(comingSoonItems.every((i) => isComingSoonNavHref(i.href)));
    const primaryHrefs = new Set(
      primaryGroups.flatMap((g) => g.items.map((i) => i.href)),
    );
    for (const item of comingSoonItems) {
      assert.equal(primaryHrefs.has(item.href), false);
    }
    assert.ok(primaryHrefs.has("/"));
    assert.ok(primaryHrefs.has("/chat"));
  });

  it("renders collapsible Coming soon at the bottom of the sidebar", async () => {
    await withTestServer(async ({ base }) => {
      const { cookie } = await login(base);
      const home = await httpRequest(base, "GET", "/", { headers: { cookie } });
      assert.equal(home.status, 200);
      assert.match(home.body, /nav-coming-soon/);
      assert.match(home.body, /Coming soon/);
      const comingIdx = home.body.indexOf("nav-coming-soon");
      const missionIdx = home.body.indexOf('data-id="mission"');
      const signOutIdx = home.body.indexOf("sidebar-signout");
      assert.ok(missionIdx > 0);
      assert.ok(comingIdx > missionIdx);
      assert.ok(signOutIdx > comingIdx);
      // Empty business pages still reachable (not deleted)
      assert.match(home.body, /href="\/budget"/);
      assert.match(home.body, /href="\/ads"/);
      assert.match(home.body, /href="\/income"/);
      const budget = await httpRequest(base, "GET", "/budget", {
        headers: { cookie },
      });
      assert.equal(budget.status, 200);
      assert.match(budget.body, /No data yet/);
    });
  });
});
