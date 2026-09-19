import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { withTestServer, httpRequest, login } from "./helpers.js";
import { loadNightShiftObservability } from "../lib/dev-state.js";

describe("night-shift observability parity", () => {
  it("reads fingerprint mirror + parked union + lease fields", async () => {
    await withTestServer(async ({ base, rickRoot }) => {
      const nsDir = path.join(rickRoot, "rick/reviews/night-shift");
      mkdirSync(nsDir, { recursive: true });
      writeFileSync(
        path.join(nsDir, "RICK_NIGHT_SHIFT_SESSION.json"),
        JSON.stringify({
          schema: "rick.night-shift.session.v1",
          sessionId: "night-shift__test",
          status: "PARKED_HUMAN_CONTINUE",
          sessionStart: "2026-09-18T22:00:00.000Z",
          activeWorkMs: 42,
          tasks: [
            {
              taskId: "NS-P-TIP",
              state: "RUNNING",
              phase: "IMPLEMENT",
              ownerWorkerId: "nsw_1",
              currentBranch: "cursor/test-8b32",
              currentPr: 999,
              openaiReviewId: "sup_test",
              openaiDecision: null,
            },
            {
              taskId: "NS-P-PARKED",
              state: "PARKED_HUMAN",
              phase: "PARKED",
            },
          ],
          leases: [
            {
              taskId: "NS-P-TIP",
              ownerWorkerId: "nsw_1",
              leaseState: "ACTIVE",
              expiresAt: "2026-09-19T04:00:00.000Z",
              currentPhase: "IMPLEMENT",
            },
          ],
          parkedHumanTaskIds: ["NS-P-PARKED", "TI-D6C", "TI-C2B"],
          completedTaskIds: [],
          walls: {
            STAGE_605_STATUS: "PARKED_HUMAN",
            TI_D6C_STATUS: "NOT_AUTHORIZED",
            BUSINESS_OPERATIONS_GATE: "CLOSED",
          },
        }),
        "utf8",
      );
      writeFileSync(
        path.join(nsDir, "NIGHT_SHIFT_COMPLETED_FINGERPRINTS.mirror.json"),
        JSON.stringify({
          schema: "rick.night-shift.completed-fingerprints.v1",
          fingerprintCount: 19,
          completedPrRange: [129, 158],
          completedPrs: [129, 158],
          parkedHumanRefs: ["TI-D6C", "TI-C2B", "PR-65"],
        }),
        "utf8",
      );
      writeFileSync(
        path.join(nsDir, "NIGHT_SHIFT_ACTIVE_BACKLOG.md"),
        "# backlog\n",
        "utf8",
      );
      writeFileSync(
        path.join(nsDir, "RICK_NIGHT_SHIFT_HANDOFF__TEST__IN_PROGRESS.md"),
        "# handoff\n",
        "utf8",
      );

      writeFileSync(
        path.join(nsDir, "RICK_NIGHT_SHIFT_STATE.json"),
        JSON.stringify({
          schema: "rick.night-shift.state.v1",
          TIP_STACK_PR: 200,
          TIP_STACK_HEAD: "abc",
          MERGE_STACK_PARKED: null,
          SOURCE_PR_CREATION: "ENABLED",
          NIGHT_SHIFT_TIMER_ARMED: "NO",
          SESSION_CONTINUATION_TIMER_AUTH: "APPROVED_THIS_SESSION_ONE_SHOT_ONLY",
          PROCESS_RESTART_TRIGGER: "PASS",
          NIGHT_SHIFT_READY_FOR_UNATTENDED_10H_RUN: "YES",
          NO_IDLE_DEFECT_STATUS: "FIXED",
          POST_BLOCK_RESUME_DEFECT_STATUS: "FIXED",
        }),
        "utf8",
      );

      const prev = process.env.RICK_ROOT;
      process.env.RICK_ROOT = rickRoot;
      let ns;
      try {
        ns = loadNightShiftObservability();
      } finally {
        if (prev === undefined) delete process.env.RICK_ROOT;
        else process.env.RICK_ROOT = prev;
      }

      assert.equal(ns.completedFingerprintCount, 19);
      assert.deepEqual(ns.completedPrRange, [129, 158]);
      assert.deepEqual(ns.parkedHumanRefs, ["TI-D6C", "TI-C2B", "PR-65"]);
      assert.equal(ns.queueDepthParkedHuman, 3);
      assert.equal(ns.activeLeaseCount, 1);
      assert.equal(ns.currentLeaseExpiresAt, "2026-09-19T04:00:00.000Z");
      assert.equal(ns.currentTaskId, "NS-P-TIP");
      assert.equal(ns.fingerprintsMirrorPresent, true);
      assert.equal(ns.sourcePrCreation, "ENABLED");
      assert.equal(ns.timerArmed, "NO");
      assert.equal(ns.noIdleDefectStatus, "FIXED");
      assert.equal(ns.postBlockResumeDefectStatus, "FIXED");
      assert.equal(ns.processRestartTrigger, "PASS");
      assert.equal(ns.minimumActiveWorkMs, 10 * 60 * 60 * 1000);
      assert.equal(ns.activeWorkMs, 42);
      assert.equal(ns.minimumActiveWorkMet, false);
      assert.ok(ns.activeWorkProgressPct != null && ns.activeWorkProgressPct < 1);
      assert.equal(ns.leaseWithoutRunningWarning, null);

      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/night-shift", {
        headers: { cookie },
      });
      assert.equal(page.status, 200);
      assert.match(page.body, /Fingerprints/);
      assert.match(page.body, />19</);
      assert.match(page.body, /TI-D6C/);
      assert.match(page.body, /Active leases/);
      assert.match(page.body, /SOURCE_PR_CREATION/);
      assert.match(page.body, /TIMER_ARMED/);
      assert.match(page.body, /Active work \/ 10h/);
      assert.match(page.body, /NO_IDLE defect/);
      assert.match(page.body, /Lease-without-RUNNING/);
      assert.doesNotMatch(
        page.body,
        /sk-[A-Za-z0-9]{10,}|LINEAR_API_KEY|OPENAI_API_KEY/,
      );
    });
  });

  it("flags ACTIVE lease without RUNNING task", async () => {
    await withTestServer(async ({ rickRoot }) => {
      const nsDir = path.join(rickRoot, "rick/reviews/night-shift");
      mkdirSync(nsDir, { recursive: true });
      writeFileSync(
        path.join(nsDir, "RICK_NIGHT_SHIFT_SESSION.json"),
        JSON.stringify({
          schema: "rick.night-shift.session.v1",
          sessionId: "night-shift__lease-warn",
          status: "ACTIVE",
          activeWorkMs: 0,
          tasks: [{ taskId: "NS-READY", state: "READY", phase: "SELECT" }],
          leases: [
            {
              taskId: "NS-STALE",
              ownerWorkerId: "nsw_x",
              leaseState: "ACTIVE",
              expiresAt: "2099-01-01T00:00:00.000Z",
              currentPhase: "IMPLEMENT",
            },
          ],
          parkedHumanTaskIds: [],
          completedTaskIds: [],
          walls: { STAGE_605_STATUS: "PARKED_HUMAN" },
        }),
        "utf8",
      );
      writeFileSync(
        path.join(nsDir, "NIGHT_SHIFT_COMPLETED_FINGERPRINTS.mirror.json"),
        JSON.stringify({ fingerprintCount: 0, completedPrRange: [129, 208] }),
        "utf8",
      );
      writeFileSync(
        path.join(nsDir, "RICK_NIGHT_SHIFT_STATE.json"),
        JSON.stringify({ NIGHT_SHIFT_TIMER_ARMED: "YES" }),
        "utf8",
      );
      const prev = process.env.RICK_ROOT;
      process.env.RICK_ROOT = rickRoot;
      let ns;
      try {
        ns = loadNightShiftObservability();
      } finally {
        if (prev === undefined) delete process.env.RICK_ROOT;
        else process.env.RICK_ROOT = prev;
      }
      assert.equal(ns.leaseWithoutRunningWarning, "ACTIVE_LEASE_WITHOUT_RUNNING_TASK");
      assert.equal(ns.timerArmed, "YES");
      assert.equal(ns.currentTaskId, null);
    });
  });
});
