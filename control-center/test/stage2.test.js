import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { withTestServer, httpRequest, login, extractCsrf } from "./helpers.js";

describe("control-center stage2 live ops + audits", () => {
  it("serves Live Ops, /api/live, attention banner, and durable ask queue", async () => {
    await withTestServer(async ({ base, rickRoot }) => {
      const hermes = path.join(rickRoot, ".hermes/development");
      mkdirSync(path.join(hermes, "audits/rick-control-center-stage1"), {
        recursive: true,
      });
      writeFileSync(
        path.join(hermes, "AUTONOMOUS_CONTROLLER.json"),
        JSON.stringify({
          phase: "WAITING_HUMAN",
          activeStageId: "rick-control-center-stage2",
          revisionCycle: 1,
          maxRevisionCycles: 3,
          lastDecision: "ESCALATE",
          lastReviewId: "sup_test_stage2",
          interruption: {
            kind: "HUMAN_REQUIRED",
            detail: "Fixture human attention for stage2 test",
            at: new Date().toISOString(),
          },
          knownLimitations: ["test limitation"],
          usage: { cursorRuns: 2, openAIReviews: 1, repairCycles: 1, tests: 3 },
        }),
        "utf8",
      );
      writeFileSync(
        path.join(hermes, "HUMAN_ESCALATION.json"),
        JSON.stringify({
          kind: "OPENAI_ESCALATE",
          stageId: "rick-control-center-stage2",
          whatStopped: "test stop",
          why: "test why",
          decisionNeeded: "Michael action",
        }),
        "utf8",
      );
      writeFileSync(
        path.join(hermes, "audits/rick-control-center-stage1/AUDIT.json"),
        JSON.stringify({
          stageId: "rick-control-center-stage1",
          auditId: "audit_test_stage2",
          title: "Stage 1 audit fixture",
          completedAt: "2026-09-15T00:00:00.000Z",
          openAIReviewIds: ["sup_fixture"],
          knownLimitations: ["fixture limit"],
          revisionCycles: [{ cycle: 1, decision: "REVISE", reviewId: "sup_r1" }],
          testResults: { smoke: "PASS" },
        }),
        "utf8",
      );

      const { cookie } = await login(base);

      const health = await httpRequest(base, "GET", "/api/health");
      assert.equal(health.status, 200);
      assert.equal(health.json.stage, 2);

      const ops = await httpRequest(base, "GET", "/ops", { headers: { cookie } });
      assert.equal(ops.status, 200);
      assert.match(ops.body, /Live Operations/);
      assert.match(ops.body, /HUMAN ATTENTION REQUIRED/);
      assert.match(ops.body, /Fixture human attention/);
      assert.match(ops.body, /WAITING_HUMAN/);
      assert.doesNotMatch(ops.body, /sk-[A-Za-z0-9]{10,}|OPENAI_API_KEY/);

      const live = await httpRequest(base, "GET", "/api/live", {
        headers: { cookie },
      });
      assert.equal(live.status, 200);
      assert.equal(live.json.ok, true);
      assert.equal(live.json.humanAttentionRequired, true);
      assert.equal(live.json.controller.phase, "WAITING_HUMAN");

      const liveAnon = await httpRequest(base, "GET", "/api/live");
      assert.equal(liveAnon.status, 401);

      const audits = await httpRequest(base, "GET", "/audits", {
        headers: { cookie },
      });
      assert.equal(audits.status, 200);
      assert.match(audits.body, /rick-control-center-stage1/);

      const detail = await httpRequest(
        base,
        "GET",
        "/audits/rick-control-center-stage1",
        { headers: { cookie } },
      );
      assert.equal(detail.status, 200);
      assert.match(detail.body, /Ask OpenAI about this audit/);
      assert.match(detail.body, /Revision \/ repair history/);
      const csrf = extractCsrf(detail.body);
      assert.ok(csrf);

      const asked = await httpRequest(
        base,
        "POST",
        "/audits/rick-control-center-stage1/ask",
        {
          headers: {
            cookie,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: `csrf=${encodeURIComponent(csrf)}&question=${encodeURIComponent(
            "What failed in repair cycle 1?",
          )}`,
        },
      );
      assert.equal(asked.status, 200);
      assert.match(asked.body, /Observational ask/);
      assert.match(asked.body, /continuous development not paused/i);
      assert.match(asked.body, /What failed in repair cycle 1/);

      const refresh = await httpRequest(base, "GET", "/live-refresh.js");
      assert.equal(refresh.status, 200);
      assert.match(refresh.body, /\/api\/live/);
    });
  });
});
