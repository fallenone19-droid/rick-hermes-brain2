import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { rickRoot } from "./env.js";
import { redactValue, jsonHasRawSecret } from "./gates.js";

function readJson(rel) {
  const p = path.join(rickRoot(), rel);
  if (!existsSync(p)) return { present: false, data: null, path: rel };
  try {
    const data = JSON.parse(readFileSync(p, "utf8"));
    return { present: true, data: redactValue(data), path: rel, leaked: jsonHasRawSecret(data) };
  } catch (e) {
    return {
      present: true,
      data: null,
      path: rel,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

export function loadDevelopmentSnapshot() {
  const checkpoint = readJson(".hermes/development/CURRENT_CHECKPOINT.json");
  const supervisor = readJson(".hermes/development/supervisor/STATE.json");
  const pendingApproval = readJson(".hermes/development/PENDING_APPROVAL.json");
  const pendingReview = readJson(".hermes/development/PENDING_REVIEW.json");
  const developmentOutput = readJson(".hermes/development/DEVELOPMENT_OUTPUT.json");
  const automation = readJson(".hermes/development/AUTOMATION_STATE.json");
  const lastWake = readJson(".hermes/development/LAST_WAKE.json");
  const lastRun = readJson(".hermes/development/LAST_RUN.json");

  const reviewDir = path.join(
    rickRoot(),
    ".hermes/development/supervisor/reviews",
  );
  let reviews = [];
  if (existsSync(reviewDir)) {
    reviews = readdirSync(reviewDir)
      .filter((n) => n.endsWith(".json"))
      .slice(0, 20)
      .map((n) => {
        const j = readJson(`.hermes/development/supervisor/reviews/${n}`);
        const d = j.data || {};
        return {
          file: n,
          reviewId: d.reviewId || d.id || n.replace(/\.json$/, ""),
          decision: d.decision || d.latestDecision || null,
          stageId: d.stageId || null,
        };
      });
  }

  const linearDir = path.join(rickRoot(), ".hermes/development/supervisor/linear");
  let linear = [];
  if (existsSync(linearDir)) {
    linear = readdirSync(linearDir)
      .filter((n) => n.endsWith(".json"))
      .map((n) => {
        const j = readJson(`.hermes/development/supervisor/linear/${n}`);
        const d = j.data || {};
        return {
          stageId: d.stageId || n.replace(/\.json$/, ""),
          identifier: d.identifier || null,
          status: d.status || null,
          url: d.issueUrl || null,
          canonicalStatus: d.canonicalStatus || null,
        };
      });
  }

  const sup = supervisor.data || {};
  const cp = checkpoint.data || {};

  return {
    leaked:
      checkpoint.leaked ||
      supervisor.leaked ||
      pendingApproval.leaked ||
      pendingReview.leaked,
    currentStageId: sup.currentStageId || cp.lastStage || null,
    executionStatus: sup.executionStatus || cp.lastStatus || null,
    supervisorStatus: sup.supervisorStatus || null,
    externalStageStatus: sup.externalStageStatus || null,
    latestDecision: sup.latestDecision || null,
    latestReviewId: sup.latestReviewId || null,
    latestReviewedDiffHash: sup.latestReviewedDiffHash || null,
    nextPlannedStage: cp.nextPlannedStage || null,
    nextApprovedStage: cp.nextApprovedStage || null,
    approvalState: sup.approvalState || pendingApproval.data || null,
    pendingApproval: pendingApproval.data,
    pendingReview: pendingReview.data,
    developmentOutput: developmentOutput.data,
    automation: automation.data
      ? {
          state: automation.data.state,
          currentStageId: automation.data.currentStageId,
          nextRequiredAction: automation.data.nextRequiredAction,
        }
      : null,
    lastWake: lastWake.data,
    lastRun: lastRun.data
      ? {
          runId: lastRun.data.runId || lastRun.data.id || null,
          stageId: lastRun.data.stageId || null,
          status: lastRun.data.status || lastRun.data.stageResult || null,
        }
      : null,
    reviews,
    linear,
    safety: cp.safety || {
      platformWrites: "DISABLED",
      autonomousSpending: "DISABLED",
      autonomousPublishing: "DISABLED",
      productionDeployment: "DISABLED",
    },
    linearFallback:
      "Linear is a fallback/bridge only. Native Control Center approval is the intended path once proven. Do not treat Linear as a second source of truth.",
  };
}
