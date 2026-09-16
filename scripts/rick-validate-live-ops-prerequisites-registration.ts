#!/usr/bin/env npx tsx
/**
 * Deterministic validation for live-ops prerequisites REGISTRATION ONLY.
 */
import fs from "node:fs";
import path from "node:path";
import { ensureCanonicalRoadmap, getStage } from "../src/lib/rick-dev-orchestrator/roadmap";
import { loadControllerState } from "../src/lib/rick-development-supervisor/continuous-controller";
import { classifyStandingAuthority } from "../src/lib/rick-development-supervisor/standing-authority";
import { loadStageSpec } from "../src/lib/rick-dev-orchestrator/persistence";
import {
  BUSINESS_OPERATIONS_GATE,
  BUSINESS_OPERATIONS_GATE_STATE,
} from "../src/lib/rick-business-operations-gate";

const ORDER = [
  "rick-host-perimeter-attestation-stage1",
  "rick-worker-sandbox-isolation-stage1",
  "rick-cloud-local-secure-transport-stage1",
  "rick-monitoring-alerting-foundation-stage1",
  "rick-recovery-validation-stage1",
  "rick-tenant-isolation-verification-stage1",
] as const;

const EXPECTED: Record<string, "SENSITIVE_HUMAN_REQUIRED" | "ORDINARY_DEVELOPMENT"> = {
  "rick-host-perimeter-attestation-stage1": "SENSITIVE_HUMAN_REQUIRED",
  "rick-worker-sandbox-isolation-stage1": "SENSITIVE_HUMAN_REQUIRED",
  "rick-cloud-local-secure-transport-stage1": "SENSITIVE_HUMAN_REQUIRED",
  "rick-monitoring-alerting-foundation-stage1": "ORDINARY_DEVELOPMENT",
  "rick-recovery-validation-stage1": "ORDINARY_DEVELOPMENT",
  "rick-tenant-isolation-verification-stage1": "SENSITIVE_HUMAN_REQUIRED",
};

async function main() {
  const fails: string[] = [];
  const ok = (name: string, pass: boolean, detail = "") => {
    console.log(`${pass ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
    if (!pass) fails.push(name);
  };

  ok(
    "gate-closed",
    BUSINESS_OPERATIONS_GATE_STATE === "CLOSED" && BUSINESS_OPERATIONS_GATE === true,
  );

  const roadmap = await ensureCanonicalRoadmap();
  const bog = getStage(roadmap, "rick-business-operations-gate-stage1");
  ok("bog-pass", String(bog?.status) === "PASS", String(bog?.status));

  let prev = "rick-business-operations-gate-stage1";
  for (let i = 0; i < ORDER.length; i++) {
    const id = ORDER[i];
    const s = getStage(roadmap, id);
    ok(`${id}:exists`, !!s);
    if (!s) continue;
    ok(`${id}:planned`, s.status === "PLANNED");
    ok(`${id}:sequence`, s.sequence === 580 + i * 5, String(s.sequence));
    ok(`${id}:dependsOn`, JSON.stringify(s.dependsOn) === JSON.stringify([prev]));
    const spec = await loadStageSpec(id);
    ok(`${id}:spec`, !!spec && spec.id === id);
    const cls = classifyStandingAuthority({ stage: s, stageSpec: spec });
    ok(`${id}:class`, cls.class === EXPECTED[id], cls.class);
    if (EXPECTED[id] === "SENSITIVE_HUMAN_REQUIRED") {
      ok(
        `${id}:sensitive-flags`,
        s.humanGate === true &&
          s.autoApprovalEligible === false &&
          s.autoMergeEligible === false &&
          s.allowedAutoContinue === false,
      );
    } else {
      ok(
        `${id}:ordinary-flags`,
        s.autoApprovalEligible === true &&
          s.autoMergeEligible === true &&
          s.allowedAutoContinue === true,
      );
    }
    ok(
      `${id}:no-impl-module`,
      !fs.existsSync(
        path.join(
          "src/lib",
          id
            .replace(/-stage1$/, "")
            .replace(/^rick-/, "rick-"),
        ),
      ) ||
        !fs.existsSync(
          `src/lib/${id.replace(/-stage1$/, "")}`,
        ),
    );
    prev = id;
  }

  // Explicit: no implementation dirs for the six stages
  for (const dir of [
    "src/lib/rick-host-perimeter-attestation",
    "src/lib/rick-worker-sandbox-isolation",
    "src/lib/rick-cloud-local-secure-transport",
    "src/lib/rick-monitoring-alerting-foundation",
    "src/lib/rick-recovery-validation",
    "src/lib/rick-tenant-isolation-verification",
  ]) {
    ok(`no-impl:${dir}`, !fs.existsSync(dir));
  }

  const ctrl = await loadControllerState();
  ok("controller-waiting", ctrl.phase === "WAITING_HUMAN", ctrl.phase);
  ok(
    "controller-next",
    ctrl.nextStageId === ORDER[0],
    String(ctrl.nextStageId),
  );
  ok("controller-no-active", ctrl.activeStageId == null, String(ctrl.activeStageId));

  const summary = {
    VALIDATION: fails.length ? "FAIL" : "PASS",
    FAIL_COUNT: fails.length,
    FAILS: fails,
    REGISTERED_STAGE_IDS: [...ORDER],
    BUSINESS_OPERATIONS_GATE: "CLOSED",
    NEXT_STAGE: ORDER[0],
  };
  fs.writeFileSync(
    "/opt/cursor/artifacts/live-ops-registration-validation.json",
    JSON.stringify(summary, null, 2),
  );
  console.log(JSON.stringify(summary, null, 2));
  if (fails.length) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
