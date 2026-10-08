/**
 * FAC Command Center panes — structural route + snapshot.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { loadFacSnapshot } from "../lib/fac-orchestrator.js";
import { NAV_GROUPS, SYSTEM_ADVANCED_LINKS, allNavHrefs } from "../lib/nav.js";

describe("fac-orchestrator-panes", () => {
  it("snapshot has controller/roadmap/workers/team/approvals/events/health", () => {
    const s = loadFacSnapshot();
    assert.ok(s.controller);
    assert.ok(s.roadmap);
    assert.ok(s.workers);
    assert.ok(s.permanent_ai_team);
    assert.equal(s.permanent_ai_team.count >= 1, true);
    assert.ok(s.approvals);
    assert.ok(Array.isArray(s.event_stream));
    assert.ok(s.health);
    assert.ok(s.authority);
    assert.ok(
      s.authority.source === "HERMES_APP_DATA" ||
        s.authority.source === "REPO_HERMES_FALLBACK",
    );
    if (s.authority.source === "REPO_HERMES_FALLBACK") {
      assert.equal(s.authority.live, false);
      assert.match(String(s.authority.label || ""), /not live/i);
    }
    assert.equal(s.health.walls.BUSINESS_OPERATIONS_GATE, "CLOSED");
    assert.equal(s.health.walls.HOURLY_UNATTENDED_POLLING, "OFF");
    assert.equal(s.health.walls.REMOVING_CURSOR_MUST_NOT_REMOVE_RICK_BRAIN, "YES");
  });

  it("nav exposes FAC panes", () => {
    const hrefs = allNavHrefs();
    for (const h of [
      "/controller",
      "/roadmap",
      "/workers",
      "/permanent-ai-team",
      "/event-stream",
      "/health",
    ]) {
      assert.ok(hrefs.includes(h), `missing ${h}`);
    }
    assert.ok(NAV_GROUPS.some((g) => g.items.some((i) => i.href === "/controller")));
    assert.ok(SYSTEM_ADVANCED_LINKS.some(([h]) => h === "/permanent-ai-team"));
  });
});
