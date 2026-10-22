import { existsSync, readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { rickRoot } from "./env.js";
import { redactValue, jsonHasRawSecret } from "./gates.js";
import { resolveTenantIsolationCertification } from "./tenant-isolation-cert.js";
import {
  resolveHermesHome,
  preferHermesDurableState,
  resolveControllerJsonPath,
} from "./hermes-durable-state.js";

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

/** Prefer live Hermes AUTONOMOUS_CONTROLLER.json over repo .hermes/development. */
function readAutonomousController() {
  const abs = resolveControllerJsonPath();
  if (abs && existsSync(abs)) {
    try {
      const data = JSON.parse(readFileSync(abs, "utf8"));
      return {
        present: true,
        data: redactValue(data),
        path: abs,
        leaked: jsonHasRawSecret(data),
        authority: preferHermesDurableState(resolveHermesHome())
          ? "HERMES_APP_DATA"
          : "REPO_HERMES_FALLBACK",
      };
    } catch (e) {
      return {
        present: true,
        data: null,
        path: abs,
        error: e instanceof Error ? e.message : String(e),
      };
    }
  }
  return {
    ...readJson(".hermes/development/AUTONOMOUS_CONTROLLER.json"),
    authority: "REPO_HERMES_FALLBACK",
  };
}

function readText(rel) {
  const p = path.join(rickRoot(), rel);
  if (!existsSync(p)) return { present: false, text: null, path: rel };
  try {
    return { present: true, text: readFileSync(p, "utf8"), path: rel };
  } catch (e) {
    return {
      present: false,
      text: null,
      path: rel,
      error: e instanceof Error ? e.message : String(e),
    };
  }
}

/**
 * Read-only Night Shift observability (no authority changes).
 * Parity with src/lib/rick-night-shift/status.ts fields where durable JSON allows.
 */
export function loadNightShiftObservability() {
  const session = readJson(
    "rick/reviews/night-shift/RICK_NIGHT_SHIFT_SESSION.json",
  );
  const backlog = readText(
    "rick/reviews/night-shift/NIGHT_SHIFT_ACTIVE_BACKLOG.md",
  );
  const fingerprints = readJson(
    "rick/reviews/night-shift/NIGHT_SHIFT_COMPLETED_FINGERPRINTS.mirror.json",
  );
  const nsState = readJson("rick/reviews/night-shift/RICK_NIGHT_SHIFT_STATE.json");
  const nsDir = path.join(rickRoot(), "rick/reviews/night-shift");
  let handoffPath = null;
  let handoffPreview = null;
  if (existsSync(nsDir)) {
    const files = readdirSync(nsDir)
      .filter((n) => n.startsWith("RICK_NIGHT_SHIFT_HANDOFF__"))
      .sort();
    const active =
      files.find((f) => f.includes("IN_PROGRESS")) ||
      files[files.length - 1] ||
      null;
    if (active) {
      handoffPath = `rick/reviews/night-shift/${active}`;
      const t = readText(handoffPath);
      handoffPreview = t.text ? String(t.text).slice(0, 1200) : null;
    }
  }
  const s = session.data || {};
  const tasks = Array.isArray(s.tasks) ? s.tasks : [];
  const leases = Array.isArray(s.leases) ? s.leases : [];
  const running = tasks.find(
    (t) => t && (t.state === "RUNNING" || t.state === "REPAIRING"),
  );
  const ready = tasks.filter((t) => t && t.state === "READY");
  const parkedFromTasks = tasks
    .filter((t) => t && t.state === "PARKED_HUMAN")
    .map((t) => t.taskId)
    .filter(Boolean);
  const parkedIds = Array.isArray(s.parkedHumanTaskIds)
    ? s.parkedHumanTaskIds
    : [];
  const parkedUnion = [...new Set([...parkedFromTasks, ...parkedIds])];
  const activeLeases = leases.filter((l) => l && l.leaseState === "ACTIVE");
  const fp = fingerprints.data || {};
  const completedFingerprintCount =
    typeof fp.fingerprintCount === "number"
      ? fp.fingerprintCount
      : Array.isArray(fp.completedPrs)
        ? fp.completedPrs.length
        : null;
  const completedPrRange = Array.isArray(fp.completedPrRange)
    ? fp.completedPrRange
    : Array.isArray(fp.completedPrs) && fp.completedPrs.length
      ? [Math.min(...fp.completedPrs), Math.max(...fp.completedPrs)]
      : null;
  const parkedHumanRefs = Array.isArray(fp.parkedHumanRefs)
    ? fp.parkedHumanRefs
    : [];
  const MINIMUM_ACTIVE_WORK_MS = 10 * 60 * 60 * 1000;
  const activeWorkMs =
    typeof s.activeWorkMs === "number" ? s.activeWorkMs : null;
  const activeWorkProgressPct =
    activeWorkMs == null
      ? null
      : Math.min(
          100,
          Math.round((activeWorkMs / MINIMUM_ACTIVE_WORK_MS) * 1000) / 10,
        );
  const leaseWithoutRunningWarning =
    activeLeases.length > 0 && !running
      ? "ACTIVE_LEASE_WITHOUT_RUNNING_TASK"
      : null;
  const st = nsState.data || {};
  return {
    schema: "rick.night-shift.status.v1",
    hourlyPolling: "OFF",
    sessionId: s.sessionId || null,
    sessionStatus: s.status || null,
    sessionStart: s.sessionStart || null,
    activeWorkMs,
    minimumActiveWorkMs: MINIMUM_ACTIVE_WORK_MS,
    activeWorkProgressPct,
    minimumActiveWorkMet:
      activeWorkMs == null ? null : activeWorkMs >= MINIMUM_ACTIVE_WORK_MS,
    currentTaskId: running?.taskId || null,
    currentPhase: running?.phase || null,
    currentBranch: running?.currentBranch || null,
    currentPr: running?.currentPr || null,
    activeWorkerId: running?.ownerWorkerId || null,
    openaiReviewId: running?.openaiReviewId || null,
    openaiDecision: running?.openaiDecision || null,
    queueDepthReady: ready.length,
    queueDepthParkedHuman: parkedUnion.length,
    queueDepthBlocked: tasks.filter(
      (t) =>
        t &&
        (t.state === "BLOCKED_DEPENDENCY" || t.state === "BLOCKED_EXTERNAL"),
    ).length,
    completedTaskCount: Array.isArray(s.completedTaskIds)
      ? s.completedTaskIds.length
      : 0,
    parkedHumanTaskIds: parkedIds,
    blockReasons: tasks
      .filter(
        (t) =>
          t &&
          (t.state === "BLOCKED_DEPENDENCY" ||
            t.state === "BLOCKED_EXTERNAL" ||
            t.blockReason),
      )
      .map((t) => `${t.taskId}:${t.blockReason || t.state}`)
      .slice(0, 20),
    completedFingerprintCount,
    completedPrRange,
    tipStackPr:
      typeof st.TIP_STACK_PR === "number" ? st.TIP_STACK_PR : null,
    tipStackHead:
      typeof st.TIP_STACK_HEAD === "string" ? st.TIP_STACK_HEAD : null,
    mergeStackParked:
      typeof st.MERGE_STACK_PARKED === "string" ? st.MERGE_STACK_PARKED : null,
    sourcePrCreation:
      typeof st.SOURCE_PR_CREATION === "string" ? st.SOURCE_PR_CREATION : null,
    timerArmed:
      typeof st.NIGHT_SHIFT_TIMER_ARMED === "string"
        ? st.NIGHT_SHIFT_TIMER_ARMED
        : null,
    sessionContinuationTimerAuth:
      typeof st.SESSION_CONTINUATION_TIMER_AUTH === "string"
        ? st.SESSION_CONTINUATION_TIMER_AUTH
        : null,
    processRestartTrigger:
      typeof st.PROCESS_RESTART_TRIGGER === "string"
        ? st.PROCESS_RESTART_TRIGGER
        : null,
    nightShiftReadyForUnattended10h:
      typeof st.NIGHT_SHIFT_READY_FOR_UNATTENDED_10H_RUN === "string"
        ? st.NIGHT_SHIFT_READY_FOR_UNATTENDED_10H_RUN
        : null,
    noIdleDefectStatus:
      typeof st.NO_IDLE_DEFECT_STATUS === "string"
        ? st.NO_IDLE_DEFECT_STATUS
        : null,
    postBlockResumeDefectStatus:
      typeof st.POST_BLOCK_RESUME_DEFECT_STATUS === "string"
        ? st.POST_BLOCK_RESUME_DEFECT_STATUS
        : null,
    leaseWithoutRunningWarning,
    parkedHumanRefs,
    activeLeaseCount: activeLeases.length,
    currentLeaseExpiresAt: activeLeases[0]?.expiresAt || null,
    currentLeasePhase: activeLeases[0]?.currentPhase || null,
    generatedAt: new Date().toISOString(),
    nextSelectedTaskId: ready[0]?.taskId || null,
    walls: (() => {
      const cert = resolveTenantIsolationCertification();
      const defaults = {
        STAGE_605_STATUS: "COMPLETE",
        TI_D6C_STATUS: "NOT_AUTHORIZED",
        TI_D6D_STATUS: "NOT_AUTHORIZED",
        TI_D6E_STATUS: "NOT_AUTHORIZED",
        TI_C2B_STATUS: "DEFERRED_BLOCKED_BY_TI_D",
        BUSINESS_OPERATIONS_GATE: cert.BUSINESS_OPERATIONS_GATE || "CLOSED",
        TENANT_ISOLATION_VERIFIED: cert.TENANT_ISOLATION_VERIFIED,
        AUTHORITY_EXPANSION: "NO",
      };
      if (s.walls && typeof s.walls === "object") {
        return {
          ...defaults,
          ...s.walls,
          // Prefer durable/HRS over stale session wall for TI YES/NO.
          TENANT_ISOLATION_VERIFIED: cert.TENANT_ISOLATION_VERIFIED,
          BUSINESS_OPERATIONS_GATE:
            cert.BUSINESS_OPERATIONS_GATE ||
            s.walls.BUSINESS_OPERATIONS_GATE ||
            "CLOSED",
        };
      }
      return defaults;
    })(),
    handoffPath,
    handoffPreview,
    backlogPresent: backlog.present,
    backlogPath: backlog.path,
    fingerprintsMirrorPresent: fingerprints.present,
    note: "Read-only Night Shift observability. HOURLY_POLLING=OFF. No authority expansion.",
  };
}


function askQueuePath() {
  return path.join(rickRoot(), ".hermes/development/control-center/AUDIT_ASK_QUEUE.json");
}

export function loadAuditAskQueue() {
  const p = askQueuePath();
  if (!existsSync(p)) return { items: [] };
  try {
    const data = JSON.parse(readFileSync(p, "utf8"));
    return { items: Array.isArray(data.items) ? data.items : [] };
  } catch {
    return { items: [] };
  }
}

export function appendAuditAsk({ stageId, question, actor = "michael" }) {
  const dir = path.dirname(askQueuePath());
  mkdirSync(dir, { recursive: true });
  const q = loadAuditAskQueue();
  const item = {
    id: `ask_${Date.now().toString(36)}_${Math.random().toString(16).slice(2, 8)}`,
    stageId,
    question: String(question || "").slice(0, 2000),
    actor,
    status: "QUEUED_OBSERVATIONAL",
    pausesDevelopment: false,
    createdAt: new Date().toISOString(),
  };
  q.items = [item, ...(q.items || [])].slice(0, 100);
  writeFileSync(askQueuePath(), JSON.stringify(q, null, 2));
  return item;
}

// Several panels of one page ask for this snapshot (up to 13 times on Analytics), and each ask read about a dozen files: it is
// kept for two seconds per process. Off in test mode (RICK_CC_TEST_MODE=1): the tests rewrite these files and read at once.
const SNAPSHOT_MEMO_MS = process.env.RICK_CC_TEST_MODE === "1" ? 0 : Math.min(2000, Number(process.env.RICK_CC_FOLDER_CACHE_MS ?? 2000));
let snapshotMemo = null;

/** The folders whose contents the snapshot lists: a file created or removed in one of them changes its modified time. */
function snapshotFolderStamp(root) {
  return ["", "audits", "supervisor/reviews"].map((d) => { try { return String(statSync(path.join(root, ".hermes/development", d)).mtimeMs); } catch { return "-"; } }).join("|");
}

export function loadDevelopmentSnapshot() {
  const root = rickRoot();
  const stamp = SNAPSHOT_MEMO_MS > 0 ? snapshotFolderStamp(root) : "";
  if (snapshotMemo && snapshotMemo.root === root && snapshotMemo.stamp === stamp && Date.now() - snapshotMemo.at < SNAPSHOT_MEMO_MS) return snapshotMemo.value;
  const value = loadDevelopmentSnapshotNow();
  snapshotMemo = { root, stamp, at: Date.now(), value };
  return value;
}

function loadDevelopmentSnapshotNow() {
  const checkpoint = readJson(".hermes/development/CURRENT_CHECKPOINT.json");
  const supervisor = readJson(".hermes/development/supervisor/STATE.json");
  const pendingApproval = readJson(".hermes/development/PENDING_APPROVAL.json");
  const pendingReview = readJson(".hermes/development/PENDING_REVIEW.json");
  const developmentOutput = readJson(".hermes/development/DEVELOPMENT_OUTPUT.json");
  const automation = readJson(".hermes/development/AUTOMATION_STATE.json");
  const lastWake = readJson(".hermes/development/LAST_WAKE.json");
  const lastRun = readJson(".hermes/development/LAST_RUN.json");
  const escalation = readJson(".hermes/development/HUMAN_ESCALATION.json");
  const controllerFull = readAutonomousController();

  const reviewDir = path.join(
    rickRoot(),
    ".hermes/development/supervisor/reviews",
  );
  let reviews = [];
  if (existsSync(reviewDir)) {
    reviews = readdirSync(reviewDir)
      .filter((n) => n.endsWith(".json"))
      .slice(0, 40)
      .map((n) => {
        const j = readJson(`.hermes/development/supervisor/reviews/${n}`);
        const d = j.data || {};
        return {
          file: n,
          reviewId: d.reviewId || d.id || n.replace(/\.json$/, ""),
          decision: d.decision || d.latestDecision || null,
          stageId: d.stageId || null,
          diffHash: d.diffHash || d.reviewedDiffHash || d.stopPacketHash || null,
          createdAt: d.createdAt || d.at || null,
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

  const auditsDir = path.join(rickRoot(), ".hermes/development/audits");
  let audits = [];
  if (existsSync(auditsDir)) {
    audits = readdirSync(auditsDir)
      .filter((n) => existsSync(path.join(auditsDir, n, "AUDIT.json")))
      .map((n) => {
        const j = readJson(`.hermes/development/audits/${n}/AUDIT.json`);
        const d = j.data || {};
        return {
          stageId: d.stageId || n,
          auditId: d.auditId || null,
          title: d.title || n,
          completedAt: d.completedAt || null,
          mergeCommit: d.mergeCommit || null,
          openAIReviewIds: d.openAIReviewIds || [],
          reviewedDiffHash: d.reviewedDiffHash || null,
          finalDiffHash: d.finalDiffHash || null,
          knownLimitations: d.knownLimitations || [],
          revisionCycles: d.revisionCycles || [],
          testResults: d.testResults || {},
          receipts: d.receipts || d.receiptIds || [],
          prNumber: d.prNumber || d.mergedPr || null,
          postMergeVerification: d.postMergeVerification || null,
          evidenceOrigins: d.evidenceOrigins || null,
        };
      });
  }

  const askQueue = loadAuditAskQueue();
  const precedence = readJson(
    ".hermes/development/INSTRUCTION_PRECEDENCE_LAST.json",
  );

  const c = controllerFull.data || {};
  const controller = controllerFull.data
    ? {
        phase: c.phase,
        activeStageId: c.activeStageId,
        activeRunId: c.activeRunId,
        activeBranch: c.activeBranch,
        activePr: c.activePr,
        lastPassStageId: c.lastPassStageId,
        nextStageId: c.nextStageId,
        lastReviewId: c.lastReviewId,
        lastReviewedDiffHash: c.lastReviewedDiffHash,
        lastDecision: c.lastDecision,
        revisionCycle: c.revisionCycle ?? 0,
        maxRevisionCycles: c.maxRevisionCycles ?? 3,
        interruption: c.interruption || null,
        usage: c.usage || null,
        knownLimitations: c.knownLimitations || [],
        lastAuditId: c.lastAuditId || null,
        updatedAt: c.updatedAt || null,
        policyVersion: c.policyVersion || null,
      }
    : null;

  const sup = supervisor.data || {};
  const cp = checkpoint.data || {};
  const out = developmentOutput.data || {};
  const pendingRev = pendingReview.data || null;
  const currentStageId =
    controller?.activeStageId ||
    sup.currentStageId ||
    lastRun.data?.stageId ||
    cp.lastStage ||
    null;
  const pendingMatches =
    Boolean(pendingRev) &&
    (!pendingRev.stageId || !currentStageId || pendingRev.stageId === currentStageId);

  const evidence = cp.lastCompletedEvidence || out.lastCompletedEvidence || null;
  const postMergeVerification =
    evidence?.postMergeVerification ||
    out.postMergeVerification ||
    null;

  const humanAttention =
    Boolean(controller?.interruption) ||
    ["WAITING_HUMAN", "ESCALATE", "BLOCK", "BLOCKED", "HUMAN_REQUIRED"].includes(
      String(controller?.phase || ""),
    ) ||
    (Boolean(escalation.data) &&
      String(escalation.data.stageId || "") !== "fixture-stage");

  return {
    leaked:
      checkpoint.leaked ||
      supervisor.leaked ||
      pendingApproval.leaked ||
      pendingReview.leaked ||
      controllerFull.leaked ||
      escalation.leaked,
    currentStageId,
    lifecycleState: controller?.phase || sup.executionStatus || cp.lastStatus || null,
    executionStatus: sup.executionStatus || cp.lastStatus || lastRun.data?.result || null,
    supervisorStatus: sup.supervisorStatus || null,
    externalStageStatus:
      (pendingMatches && pendingRev.status) ||
      lastRun.data?.state ||
      sup.externalStageStatus ||
      null,
    latestDecision:
      controller?.lastDecision ||
      (pendingMatches && pendingRev.status) ||
      lastRun.data?.state ||
      sup.latestDecision ||
      null,
    latestReviewId:
      controller?.lastReviewId ||
      (pendingMatches && pendingRev.reviewId) ||
      sup.latestReviewId ||
      null,
    latestReviewedDiffHash:
      controller?.lastReviewedDiffHash ||
      (pendingMatches && pendingRev.stopPacketHash) ||
      out.reviewedDiffHash ||
      out.diffHash ||
      sup.latestReviewedDiffHash ||
      null,
    nextPlannedStage: controller?.nextStageId || cp.nextPlannedStage || null,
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
    audits,
    askQueue: askQueue.items || [],
    instructionPrecedence: precedence.data
      ? {
          policyVersion: precedence.data.policyVersion || null,
          outcome: precedence.data.outcome || null,
          reason: precedence.data.reason || null,
          winnerId: precedence.data.winnerId || null,
          loserId: precedence.data.loserId || null,
          usedRecency: Boolean(precedence.data.usedRecency),
          escalated: Boolean(precedence.data.escalated),
          summary: precedence.data.summary || null,
          note:
            precedence.data.note ||
            "Read-only. Precedence resolves conflicts; it does not expand authority.",
        }
      : {
          policyVersion: "instruction-precedence/v1",
          outcome: null,
          reason: null,
          winnerId: null,
          loserId: null,
          usedRecency: false,
          escalated: false,
          summary: null,
          note: "No resolution receipt yet. Module: rick-instruction-precedence (read-only display).",
        },
    controller,
    escalation: escalation.data || null,
    humanAttentionRequired: humanAttention,
    nightShift: loadNightShiftObservability(),
    prMergeStatus: {
      activePr: controller?.activePr || null,
      activeBranch: controller?.activeBranch || null,
      mergedPr: evidence?.mergedPr || null,
      mergeCommit: evidence?.mergeCommit || null,
    },
    postMergeVerification,
    lastCompletedEvidence: evidence,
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

/** Compact live payload for refresh polling — no secrets. */
export function loadLiveOpsPayload() {
  const snap = loadDevelopmentSnapshot();
  return {
    ok: true,
    service: "rick-control-center",
    stage: 2,
    refreshedAt: new Date().toISOString(),
    humanAttentionRequired: snap.humanAttentionRequired,
    controller: snap.controller,
    currentStageId: snap.currentStageId,
    lifecycleState: snap.lifecycleState,
    latestDecision: snap.latestDecision,
    latestReviewId: snap.latestReviewId,
    revisionCycle: snap.controller?.revisionCycle ?? null,
    prMergeStatus: snap.prMergeStatus,
    postMergeVerification: snap.postMergeVerification,
    escalation: snap.escalation
      ? {
          kind: snap.escalation.kind,
          stageId: snap.escalation.stageId,
          whatStopped: snap.escalation.whatStopped,
          why: snap.escalation.why,
          decisionNeeded: snap.escalation.decisionNeeded,
        }
      : null,
    knownLimitations: snap.controller?.knownLimitations || [],
  };
}
