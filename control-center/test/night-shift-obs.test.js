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

      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/night-shift", {
        headers: { cookie },
      });
      assert.equal(page.status, 200);
      assert.match(page.body, /Fingerprints/);
      assert.match(page.body, />19</);
      assert.match(page.body, /TI-D6C/);
      assert.match(page.body, /Active leases/);
      assert.doesNotMatch(
        page.body,
        /sk-[A-Za-z0-9]{10,}|LINEAR_API_KEY|OPENAI_API_KEY/,
      );
    });
  });
});
