import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { withTestServer, httpRequest, login, extractCsrf } from "./helpers.js";
import { runMigrations, closeDb } from "../lib/db.js";
import {
  OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION_AUTHORITY,
  OPPORTUNITY_INTAKE_GRANTS_EXECUTION_AUTHORITY,
  OPPORTUNITY_TOOL_BYPASSES_POLICY,
  FIXTURE_RESEARCH_PRESENTED_AS_LIVE,
  HEURISTIC_RESULT_PRESENTED_AS_LIVE_EVIDENCE,
  EXACT_DUPLICATE_OPPORTUNITY_CREATED,
  OLD_REJECTED_OPPORTUNITY_REPROMOTED_WITHOUT_NEW_EVIDENCE,
  OPPORTUNITY_SCORE_IS_REVENUE_FORECAST,
  OPPORTUNITY_TASK_CREATION_USES_CANONICAL_TASK_STORE,
  OPPORTUNITY_GOAL_FIT_GRANTS_SPENDING_AUTHORITY,
  OPPORTUNITY_GOAL_FIT_GRANTS_PUBLISH_AUTHORITY,
  CHAT_OPPORTUNITY_ACTION_BYPASSES_AUTHORITY,
  HEURISTIC_ONLY_SCAN_LABELED_HEURISTIC,
  LIVE_SPEND_EXECUTION,
  LIVE_PUBLISH_EXECUTION,
  listOpportunities,
  runOpportunityScan,
  setOpportunityDisposition,
  createTaskFromOpportunity,
  tryOpportunityChatAnswer,
  buildHomeOpportunitySummary,
  getOpportunityDetail,
} from "../lib/opportunity-engine.js";
import { CHAT_OPPORTUNITY_ACTION_BYPASSES_AUTHORITY as CHAT_REEXPORT } from "../lib/rick-chat.js";

function withTempRickRoot(fn) {
  const dir = mkdtempSync(path.join(tmpdir(), "cc-p9-"));
  const rickRoot = path.join(dir, "rick");
  mkdirSync(path.join(rickRoot, ".hermes", "memory"), { recursive: true });
  const prevRick = process.env.RICK_ROOT;
  const prevData = process.env.CONTROL_CENTER_DATA_DIR;
  process.env.RICK_ROOT = rickRoot;
  process.env.CONTROL_CENTER_DATA_DIR = dir;
  closeDb();
  runMigrations();
  try {
    return fn({ dir, rickRoot });
  } finally {
    closeDb();
    if (prevRick === undefined) delete process.env.RICK_ROOT;
    else process.env.RICK_ROOT = prevRick;
    if (prevData === undefined) delete process.env.CONTROL_CENTER_DATA_DIR;
    else process.env.CONTROL_CENTER_DATA_DIR = prevData;
  }
}

describe("control-center Phase 9 Opportunity Engine", () => {
  it("holds Phase 9 safety constants", () => {
    assert.equal(OPPORTUNITY_DISCOVERY_GRANTS_EXECUTION_AUTHORITY, false);
    assert.equal(OPPORTUNITY_INTAKE_GRANTS_EXECUTION_AUTHORITY, false);
    assert.equal(OPPORTUNITY_TOOL_BYPASSES_POLICY, false);
    assert.equal(FIXTURE_RESEARCH_PRESENTED_AS_LIVE, false);
    assert.equal(HEURISTIC_RESULT_PRESENTED_AS_LIVE_EVIDENCE, false);
    assert.equal(EXACT_DUPLICATE_OPPORTUNITY_CREATED, false);
    assert.equal(OLD_REJECTED_OPPORTUNITY_REPROMOTED_WITHOUT_NEW_EVIDENCE, false);
    assert.equal(OPPORTUNITY_SCORE_IS_REVENUE_FORECAST, false);
    assert.equal(OPPORTUNITY_TASK_CREATION_USES_CANONICAL_TASK_STORE, true);
    assert.equal(OPPORTUNITY_GOAL_FIT_GRANTS_SPENDING_AUTHORITY, false);
    assert.equal(OPPORTUNITY_GOAL_FIT_GRANTS_PUBLISH_AUTHORITY, false);
    assert.equal(CHAT_OPPORTUNITY_ACTION_BYPASSES_AUTHORITY, false);
    assert.equal(CHAT_REEXPORT, false);
    assert.equal(HEURISTIC_ONLY_SCAN_LABELED_HEURISTIC, true);
    assert.equal(LIVE_SPEND_EXECUTION, false);
    assert.equal(LIVE_PUBLISH_EXECUTION, false);
  });

  it("lists empty then scan creates heuristic opportunity", () => {
    withTempRickRoot(() => {
      assert.equal(listOpportunities("ALL").length, 0);
      const receipt = runOpportunityScan({
        seedQuestion: "newsletter niche for builders",
        lane: "content",
      });
      assert.equal(receipt.OPPORTUNITIES_NEW, 1);
      assert.equal(receipt.HEURISTIC_ONLY, true);
      const rows = listOpportunities("ALL");
      assert.equal(rows.length, 1);
      assert.equal(rows[0].scoreBasis, "HEURISTIC");
      assert.ok(rows[0].id.startsWith("op_"));
      const home = buildHomeOpportunitySummary();
      assert.equal(home.total, 1);
      assert.equal(home.heuristicOnly, true);
    });
  });

  it("duplicate scan suppresses exact duplicate create", () => {
    withTempRickRoot(() => {
      const seed = "same seed twice for duplicate check";
      const first = runOpportunityScan({ seedQuestion: seed, lane: "other" });
      assert.equal(first.OPPORTUNITIES_NEW, 1);
      const second = runOpportunityScan({ seedQuestion: seed, lane: "other" });
      assert.equal(second.OPPORTUNITIES_NEW, 0);
      assert.ok(second.DUPLICATES_SUPPRESSED >= 1);
      assert.equal(listOpportunities("ALL").length, 1);
    });
  });

  it("rejected opportunity is not re-promoted without new evidence", () => {
    withTempRickRoot(() => {
      const seed = "reject then rescan same seed";
      runOpportunityScan({ seedQuestion: seed });
      const id = listOpportunities("ALL")[0].id;
      setOpportunityDisposition(id, "REJECTED");
      assert.equal(getOpportunityDetail(id).disposition, "REJECTED");
      const again = runOpportunityScan({ seedQuestion: seed });
      assert.equal(again.OPPORTUNITIES_NEW, 0);
      assert.ok(again.DUPLICATES_SUPPRESSED >= 1);
      assert.equal(getOpportunityDetail(id).disposition, "REJECTED");
      assert.equal(listOpportunities("ALL").length, 1);
    });
  });

  it("task creation uses canonical task store", () => {
    withTempRickRoot(() => {
      runOpportunityScan({ seedQuestion: "convert me to a research task" });
      const id = listOpportunities("ALL")[0].id;
      const { task, authorityBypass } = createTaskFromOpportunity(id);
      assert.ok(task.id);
      assert.match(task.title, /Opp research:/);
      assert.equal(authorityBypass, false);
      assert.equal(OPPORTUNITY_TASK_CREATION_USES_CANONICAL_TASK_STORE, true);
    });
  });

  it("answers opportunity chat questions", () => {
    withTempRickRoot(() => {
      const empty = tryOpportunityChatAnswer("what opportunities have you found");
      assert.ok(empty && /No opportunities/i.test(empty));
      runOpportunityScan({ seedQuestion: "chat-visible opportunity seed" });
      const listed = tryOpportunityChatAnswer("show me opportunities");
      assert.ok(listed && /Opportunities \(canonical store/i.test(listed));
      assert.match(listed, /CHAT_OPPORTUNITY_ACTION_BYPASSES_AUTHORITY = NO/);
      assert.equal(tryOpportunityChatAnswer("hello weather"), null);
    });
  });

  it("serves /opportunities with auth, scan csrf, and home card", async () => {
    await withTestServer(async ({ base }) => {
      const bare = await httpRequest(base, "GET", "/opportunities");
      assert.equal(bare.status, 302);
      assert.match(String(bare.headers.location || ""), /login/i);

      const { cookie } = await login(base);
      const headers = { cookie };

      const page = await httpRequest(base, "GET", "/opportunities", { headers });
      assert.equal(page.status, 200);
      assert.match(page.body, /Opportunities/);
      assert.match(page.body, /Research sources|HEURISTIC|Run opportunity scan/i);
      assert.match(page.body, /name="csrf"/);

      const csrf = extractCsrf(page.body);
      assert.ok(csrf);
      const scan = await httpRequest(base, "POST", "/opportunities/scan", {
        headers: {
          cookie,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: `csrf=${encodeURIComponent(csrf)}&seed_question=${encodeURIComponent("phase9 http scan seed")}&lane=test`,
      });
      assert.equal(scan.status, 200);
      assert.match(scan.body, /Scan oscan_|HEURISTIC_ONLY|new 1/i);
      assert.match(scan.body, /phase9 http scan seed/i);

      const detailMatch = scan.body.match(/href="(\/opportunities\/op_[^"]+)"/);
      assert.ok(detailMatch, "expected detail link after scan");
      const detail = await httpRequest(base, "GET", detailMatch[1], { headers });
      assert.equal(detail.status, 200);
      assert.match(detail.body, /Convert to task|Disposition|Park|Reject/);

      const home = await httpRequest(base, "GET", "/", { headers });
      assert.equal(home.status, 200);
      assert.match(home.body, /Opportunities/);
      assert.match(home.body, /Open Opportunities|heuristic-only|Live research/i);
    });
  });
});
