import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { plainCode, plainText } from "../lib/approval-words.js";
import { AGENT_ONE_LINERS, agentWorkNow, agentAvatarHtml, multiAiPageHtml } from "../lib/multi-agent.js";
import { listPermanentAgents } from "../lib/multi-agent.js";
import { INCOME_MANAGER_AREAS } from "../lib/income-manager-launcher.js";

describe("Approvals: raw codes become plain English", () => {
  it("maps the codes Michael complained about, and makes unknown ones readable", () => {
    assert.equal(plainCode("CREDENTIAL_PERMISSION"), "Access to a login or key");
    assert.equal(plainCode("STALE"), "Out of date");
    assert.equal(plainCode("CONSUMED"), "Used (the change landed)");
    assert.equal(plainCode("SOME_NEW_CODE"), "Some new code");
    assert.equal(plainCode(""), "—");
    const t = plainText("GENERIC_APPROVAL_EXECUTES_ARBITRARY_ACTION = NO. Superseded: ORIGIN_TOKEN_SCOPE is not a decision. BOG open, Decision D.");
    assert.doesNotMatch(t, /GENERIC_APPROVAL|ORIGIN_TOKEN_SCOPE|\bBOG\b|Decision D/);
    assert.match(t, /never runs anything else/);
  });
});

describe("Agents page: plain English, managers first", () => {
  const agents = listPermanentAgents();

  it("every specialist has a one-line description", () => {
    for (const a of agents) assert.ok(AGENT_ONE_LINERS[String(a.SPECIALIST_ID).toLowerCase()], `no one-liner for ${a.SPECIALIST_ID}`);
  });

  it("shows the 9 managers first, then the rest, with no jargon", () => {
    const html = multiAiPageHtml({ view: "grid" });
    const managersAt = html.indexOf('data-managers="1"');
    const restAt = html.indexOf("The rest of the team");
    assert.ok(managersAt > 0 && restAt > managersAt, "managers section comes first");
    const managersHtml = html.slice(managersAt, restAt);
    for (const m of INCOME_MANAGER_AREAS) assert.match(managersHtml, new RegExp(`data-agent="${m.specialistId}"`), `${m.specialistId} is a manager`);
    assert.equal((managersHtml.match(/class="agent-card /g) || []).length, 9);
    assert.match(managersHtml, /Manager of Books \/ KDP/);
    assert.doesNotMatch(html, /Readiness|auth NONE|FINALIZATION|POSTMERGE|Role ≠ authority|fabricated|CONTROL_CENTER_ALL_32/i);
    assert.match(html, /<h1>Agents<\/h1>/);
    assert.match(html, /agent-does/);
    assert.match(html, /agent-now/);
  });

  it("what each agent is doing comes from the task ledger (real data, 'Nothing right now' otherwise)", () => {
    const tasks = [
      { task_id: "t1", roadmap_item: "income-opportunity-pool", state: "RUNNING", assigned_permanent_ai_id: "agent_scout" },
      { task_id: "t2", roadmap_item: "kdp-research", state: "READY", assigned_permanent_ai_id: "agent_author" },
      { task_id: "t3", roadmap_item: "second-one", state: "READY", assigned_permanent_ai_id: "agent_author" },
      { task_id: "t4", roadmap_item: "done-thing", state: "DONE", assigned_permanent_ai_id: "agent_forge" },
    ];
    const work = agentWorkNow(agents, { tasks });
    assert.deepEqual(work.scout, { running: "Income opportunity pool", queued: 0, next: null });
    assert.deepEqual(work.author, { running: null, queued: 2, next: "Kdp research" });
    assert.deepEqual(work.forge, { running: null, queued: 0, next: null });
    assert.deepEqual(agentWorkNow(agents, { tasks: [] }).scout, { running: null, queued: 0, next: null });
  });

  it("a picture that is missing never leaves blank space: a placeholder sits behind it", () => {
    const html = agentAvatarHtml({ SPECIALIST_ID: "dispatcher", DISPLAY_NAME: "Dispatcher", ROLE: "Workload" });
    assert.match(html, /class="agent-ph">D</);
    assert.match(html, /<img [^>]*alt=""/);
  });
});
