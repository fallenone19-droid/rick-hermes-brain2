import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  loadHumanGatePolicyView,
  renderHumanGatePolicyPageBody,
  POLICY_REQUIRES_GATE,
  POLICY_ALONE,
} from "../lib/human-gate-policy.js";
import { withTestServer, httpRequest, login } from "./helpers.js";
import { allNavHrefs } from "../lib/nav.js";

describe("human-gate-policy CC page", () => {
  it("exports eight gated + five alone lines and renders", () => {
    assert.equal(POLICY_REQUIRES_GATE.length, 8);
    assert.equal(POLICY_ALONE.length, 5);
    const view = loadHumanGatePolicyView();
    assert.equal(view.unknownDefault, "REQUIRES_GATE");
    const html = renderHumanGatePolicyPageBody(view);
    assert.match(html, /REQUIRES DISCORD APPROVE/);
    assert.match(html, /RICK DOES ALONE/);
    assert.match(html, /Quiet-hours queue/);
    assert.match(html, /America\/Indianapolis/);
  });

  it("nav includes /human-gate-policy and page serves authenticated", async () => {
    assert.ok(allNavHrefs().includes("/human-gate-policy"));
    await withTestServer(async ({ base }) => {
      const gated = await httpRequest(base, "GET", "/human-gate-policy");
      assert.equal(gated.status, 302);
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/human-gate-policy", {
        headers: { cookie },
      });
      assert.equal(page.status, 200);
      assert.match(page.body, /Human-Gate Policy/);
      assert.match(page.body, /Landing code on main/);
      assert.match(page.body, /fail-closed|REQUIRES_GATE/i);
      const post = await httpRequest(base, "POST", "/human-gate-policy", {
        headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
        body: "x=1",
      });
      assert.equal(post.status, 405);
    });
  });
});
