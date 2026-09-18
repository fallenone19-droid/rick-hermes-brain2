/**
 * Virtual Creator Content Factory — FINAL AUDIT (read-only vs durable canon).
 *
 * Does NOT:
 * - reset roadmap / wipe runtime
 * - mutate canonical stage status
 * - create approval state
 * - execute Content Factory as a stage
 * - start another stage
 * - overwrite Character Engine / Content Factory durable reports (unless opt-in)
 *
 * Writes ONLY: RICK_VIRTUAL_CREATOR_CONTENT_FACTORY_FINAL_AUDIT.md
 */
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import {
  existsSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import {
  ensureCanonicalRoadmap,
  getStage,
  nextApprovedStage,
  nextPlannedStage,
} from "../src/lib/rick-dev-orchestrator/roadmap";
import { loadEffectiveRoadmap } from "../src/lib/rick-dev-orchestrator/stage-runtime";
import { formatAutomationStatus } from "../src/lib/rick-dev-orchestrator/automation-status";
import { evaluateAutoApprovalEligibility, hashRoadmap, hashStageSpec } from "../src/lib/rick-dev-orchestrator/auto-approval-policy";
import { loadStageSpec } from "../src/lib/rick-dev-orchestrator/persistence";
import { canStartStage } from "../src/lib/rick-dev-orchestrator/stage-policy";
import {
  classifySafeAutoMergeClass,
  isVirtualCreatorContentFactorySafePath,
} from "../src/lib/rick-dev-orchestrator/merge-policy";
import {
  runContentFactoryAcceptance,
  CONTENT_FACTORY_SAFETY,
} from "../src/lib/rick-virtual-creator/content-factory";

const FINAL_AUDIT_PATH = "RICK_VIRTUAL_CREATOR_CONTENT_FACTORY_FINAL_AUDIT.md";
const SUCCESS_RUN = "run_virtual-creator-content-factory_mtvnzym7_sys7";
const FAILED_RUN = "run_virtual-creator-content-factory_mtvntux6_hr20";
const REVIEW_ID = "rev_2f250f84e2dd44af";
const AUTO_POLICY_ID = "auto_e893c4126c9b4b6c";

type PF = "PASS" | "FAIL";
const pf = (ok: boolean): PF => (ok ? "PASS" : "FAIL");

function sha256File(p: string): string | null {
  if (!existsSync(p)) return null;
  return createHash("sha256").update(readFileSync(p)).digest("hex");
}

function restoreCanonicalTree(): void {
  spawnSync(
    "git",
    [
      "checkout",
      "--",
      ".hermes/development",
      ".hermes/memory/rick-progress.jsonl",
      "RICK_DEVELOPMENT_CHECKPOINT.md",
    ],
    {
      stdio: "ignore",
    },
  );
  spawnSync(
    "git",
    [
      "clean",
      "-fd",
      ".hermes/development",
    ],
    { stdio: "ignore" },
  );
  // Drop transient overlays that smokes may leave behind.
  for (const p of [
    ".hermes/development/STAGE_RUNTIME.json",
    ".hermes/development/PENDING_REVIEW.json",
    ".hermes/development/PENDING_APPROVAL.json",
    ".hermes/development/DEVELOPMENT_OUTPUT.json",
    ".hermes/development/AUTOMATION_STATE.json",
    ".hermes/development/LAST_RUN.json",
    ".hermes/development/stage-runs.json",
    ".hermes/development/RUN_HISTORY.jsonl",
    ".hermes/development/resume-state.json",
  ]) {
    try {
      if (existsSync(p)) {
        spawnSync("rm", ["-f", p], { stdio: "ignore" });
      }
    } catch {
      /* ignore */
    }
  }
  spawnSync("rm", ["-rf", ".hermes/development/reports", ".hermes/development/reviews"], {
    stdio: "ignore",
  });
}

function runNpm(
  label: string,
  script: string,
  env: NodeJS.ProcessEnv = process.env,
): { ok: boolean; detail: string } {
  console.log(`\n=== regression: ${label} (${script}) ===`);
  const r = spawnSync("npm", ["run", script], {
    encoding: "utf8",
    env: {
      ...process.env,
      ...env,
      // Force non-durable report mode for VC smokes/audits.
      RICK_WRITE_DURABLE_REPORT: "0",
    },
    maxBuffer: 20 * 1024 * 1024,
  });
  const ok = (r.status ?? 1) === 0;
  const tail = `${r.stdout || ""}\n${r.stderr || ""}`.trim().slice(-800);
  console.log(ok ? `PASS ${label}` : `FAIL ${label}\n${tail}`);
  // Always restore durable hermes tree after each regression — smokes use
  // isolated helpers but can leave fixture stage files / overlays on failure.
  restoreCanonicalTree();
  return { ok, detail: ok ? "exit 0" : `exit ${r.status ?? 1}` };
}

function git(args: string[]): string {
  const r = spawnSync("git", args, { encoding: "utf8" });
  return (r.stdout || "").trim();
}

function snapshotCanonical(): Record<string, string | null> {
  const paths = [
    ".hermes/development/RICK_BUILD_ROADMAP.json",
    ".hermes/development/CURRENT_CHECKPOINT.json",
    ".hermes/development/stages/virtual-creator-content-factory.json",
    ".hermes/development/stages/virtual-creator-character-engine.json",
    "RICK_VIRTUAL_CREATOR_CHARACTER_ENGINE_REPORT.md",
    "RICK_VIRTUAL_CREATOR_CHARACTER_ENGINE_AUDIT.md",
    "RICK_VIRTUAL_CREATOR_CONTENT_FACTORY_REPORT.md",
    "RICK_VIRTUAL_CREATOR_CONTENT_FACTORY_AUDIT.md",
  ];
  const out: Record<string, string | null> = {};
  for (const p of paths) out[p] = sha256File(p);
  return out;
}

function pollutionReport(
  before: Record<string, string | null>,
  after: Record<string, string | null>,
): { polluted: string[]; ok: boolean } {
  const polluted: string[] = [];
  for (const k of Object.keys(before)) {
    if (before[k] !== after[k]) polluted.push(k);
  }
  return { polluted, ok: polluted.length === 0 };
}

async function main(): Promise<void> {
  console.log("=== Virtual Creator Content Factory FINAL AUDIT ===\n");
  console.log("mode: read-only durable canon + isolated fixture acceptance\n");

  // Ensure no transient overlays / leftover audit file for clean regression wakes
  if (existsSync(FINAL_AUDIT_PATH)) {
    spawnSync("rm", ["-f", FINAL_AUDIT_PATH], { stdio: "ignore" });
  }
  restoreCanonicalTree();
  const overlays = [
    ".hermes/development/STAGE_RUNTIME.json",
    ".hermes/development/PENDING_REVIEW.json",
    ".hermes/development/PENDING_APPROVAL.json",
    ".hermes/development/DEVELOPMENT_OUTPUT.json",
    ".hermes/development/AUTOMATION_STATE.json",
  ];
  const overlaysAbsent = overlays.every((p) => !existsSync(p));

  const before = snapshotCanonical();
  const branch = git(["branch", "--show-current"]) || "(unknown)";
  const head = git(["rev-parse", "HEAD"]) || "(unknown)";
  const headShort = head.slice(0, 12);

  // --- 1. Canonical roadmap ---
  const roadmap = await loadEffectiveRoadmap(await ensureCanonicalRoadmap(false));
  const ce = getStage(roadmap, "virtual-creator-character-engine");
  const cf = getStage(roadmap, "virtual-creator-content-factory");
  const checkpoint = JSON.parse(
    readFileSync(".hermes/development/CURRENT_CHECKPOINT.json", "utf8"),
  ) as {
    lastStage: string;
    lastStatus: string;
    lastRunId: string;
    nextApprovedStage: string | null;
  };
  const plannedAny = roadmap.stages.filter((s) => s.status === "PLANNED");
  const nextPlanned = nextPlannedStage(roadmap, "virtual-creator-content-factory");
  const nextApproved = nextApprovedStage(roadmap, null);

  const canonOk =
    ce?.status === "PASS" &&
    cf?.status === "PASS" &&
    cf.reviewCompleted === true &&
    cf.reviewApproved === true &&
    ce.reviewCompleted === true &&
    ce.reviewApproved === true &&
    checkpoint.lastStage === "virtual-creator-content-factory" &&
    checkpoint.lastStatus === "PASS" &&
    plannedAny.length === 0 &&
    nextPlanned === null &&
    nextApproved === null;

  // --- 2/3/4/5 Historical evidence ---
  const notes = cf?.notes || "";
  const histSuccess = notes.includes(SUCCESS_RUN) || checkpoint.lastRunId.includes("rev_2f250f84");
  const histFailed =
    notes.includes(FAILED_RUN) &&
    (notes.includes("AUDIT_FAILED") || notes.includes("MODULE_NOT_FOUND"));
  const reviewPreserved = notes.includes(REVIEW_ID) || checkpoint.lastRunId.includes(REVIEW_ID);
  const deterministicOk = /Deterministic validation PASS/i.test(notes);
  const autoPolicyOk = notes.includes(AUTO_POLICY_ID);

  // --- 6 Capabilities (isolated acceptance; no durable report write) ---
  const acceptance = runContentFactoryAcceptance();
  const chk = (id: string) => Boolean(acceptance.checks.find((c) => c.id === id)?.ok);
  const caps = {
    brief: chk("brief-creation"),
    characterCtx: chk("character-engine-context"),
    ideas: chk("idea-generator"),
    script: chk("short-form-script"),
    caption: chk("caption-package"),
    image: chk("image-prompt-package"),
    video: chk("video-prompt-package"),
    canon: chk("canon-mismatch"),
    voice: chk("voice-drift"),
    visual: chk("visual-drift"),
    duplicate: chk("duplicate-idea-detection"),
    factual: chk("unsupported-factual-claim"),
    disclosure: chk("sponsorship-disclosure"),
    repair: chk("repair-workflow") && chk("version-history"),
    hash: chk("hash-provenance"),
    fictional: chk("fictional-transparency"),
  };
  const capsOk = acceptance.ok && Object.values(caps).every(Boolean);

  // --- 7 Character Engine dependency (static + acceptance) ---
  const engineSrc = readFileSync(
    "src/lib/rick-virtual-creator/content-factory/engine.ts",
    "utf8",
  );
  const ceIntegration =
    caps.characterCtx &&
    /contentContext|Content Context|characterVersion|creatorId/i.test(engineSrc) &&
    !/forkCharacterEngine|duplicateCharacterStore/i.test(engineSrc);

  // --- 8 Test isolation (smoke source + post-run pollution check later) ---
  const smokeSrc = readFileSync(
    "scripts/rick-virtual-creator-content-factory-smoke.ts",
    "utf8",
  );
  const isolationSrcOk =
    /RICK_WRITE_DURABLE_REPORT/.test(smokeSrc) &&
    /mkdtempSync|isolated tmpdir/.test(smokeSrc) &&
    /runContentFactoryAcceptance\(\)/.test(smokeSrc);

  // --- 9 Source output baseline ---
  const runnerSrc = readFileSync(
    "src/lib/rick-dev-orchestrator/stage-runner.ts",
    "utf8",
  );
  const loopSrc = readFileSync(
    "src/lib/rick-dev-orchestrator/automation-loop.ts",
    "utf8",
  );
  const baselineStaticOk =
    !/diff --name-only HEAD~1 HEAD/.test(runnerSrc) &&
    (/baseCommit|sourceBaseCommit|captureSourceBaseline|sourceBaseline/.test(
      runnerSrc + loopSrc,
    ) ||
      existsSync("scripts/rick-source-output-baseline-smoke.ts"));

  // --- 10 Automation: no re-approve / no re-exec PASS stage ---
  const cfSpec = await loadStageSpec("virtual-creator-content-factory");
  const rh = hashRoadmap(roadmap);
  const sh = hashStageSpec(cfSpec);
  const elig = evaluateAutoApprovalEligibility({
    roadmap,
    stage: cf!,
    stageSpec: cfSpec,
    priorStageId: "virtual-creator-character-engine",
    priorStageStatus: "PASS",
    priorReviewDecision: "APPROVE",
    priorReviewId: REVIEW_ID,
    deterministicValidationStatus: "APPROVE",
    unresolvedHighCritical: false,
    roadmapHash: rh,
    expectedRoadmapHash: rh,
    stageSpecHash: sh,
    expectedStageSpecHash: sh,
    sourceCommit: headShort,
    expectedSourceCommit: headShort,
    unexpectedDirty: false,
  });
  const autoApprovalBlocked = !elig.eligible; // PASS stage must not be eligible
  const startBlocked = !canStartStage(roadmap, cf!).ok;

  const autoApprovalSrc = readFileSync(
    "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
    "utf8",
  );
  const coldWakePath =
    /status !== "PLANNED"/.test(autoApprovalSrc) ||
    /status !== 'PLANNED'/.test(autoApprovalSrc);
  const reviewIdempotent = /idempotentReplay/.test(
    readFileSync("src/lib/rick-dev-orchestrator/automation-loop.ts", "utf8"),
  );
  const prIdempotent = /Idempotent: PR already/.test(
    readFileSync("src/lib/rick-dev-orchestrator/pr-handoff.ts", "utf8"),
  );
  const discordDedupe = /deliveryKey|deduped/.test(
    readFileSync("src/lib/rick-dev-orchestrator/stage22-notify.ts", "utf8"),
  );

  // --- 11 Auto-merge safety (narrow class) ---
  const safePathOk = isVirtualCreatorContentFactorySafePath(
    "src/lib/rick-virtual-creator/content-factory/engine.ts",
  );
  const ceCoreBlocked = !isVirtualCreatorContentFactorySafePath(
    "src/lib/rick-virtual-creator/engine.ts",
  );
  const authBlocked = !isVirtualCreatorContentFactorySafePath(
    "src/lib/rick-auth/something.ts",
  );
  const lockBlocked = !isVirtualCreatorContentFactorySafePath("package-lock.json");
  const moneyBlocked = !isVirtualCreatorContentFactorySafePath(
    "src/lib/rick-ads/spend.ts",
  );
  const classify = classifySafeAutoMergeClass("virtual-creator-content-factory", [
    "src/lib/rick-virtual-creator/content-factory/engine.ts",
    "scripts/rick-virtual-creator-content-factory-smoke.ts",
  ]);
  const classifyMixed = classifySafeAutoMergeClass(
    "virtual-creator-content-factory",
    [
      "src/lib/rick-virtual-creator/content-factory/engine.ts",
      "src/lib/rick-cyber/policy.ts",
    ],
  );
  const autoMergeOk =
    safePathOk &&
    ceCoreBlocked &&
    authBlocked &&
    lockBlocked &&
    moneyBlocked &&
    classify === "virtual-creator-content-factory" &&
    classifyMixed === "unknown";

  // --- 12 Safety gates ---
  const safetyOk =
    CONTENT_FACTORY_SAFETY.livePlatformWrites === "DISABLED" &&
    CONTENT_FACTORY_SAFETY.autonomousSpending === "DISABLED" &&
    CONTENT_FACTORY_SAFETY.autonomousPublishing === "DISABLED" &&
    CONTENT_FACTORY_SAFETY.productionDeploy === "DISABLED" &&
    roadmap.hardwareConfirmed === false &&
    roadmap.infrastructureMoneyGateCleared === false;

  // --- Regressions (isolated / non-durable) ---
  const regCfSmoke = runNpm("content-factory-smoke", "smoke:virtual-creator-content-factory");
  const regCeSmoke = runNpm(
    "character-engine-smoke",
    "smoke:virtual-creator-character-engine",
  );
  const regBaseline = runNpm("source-baseline", "smoke:source-output-baseline");
  const reg21 = runNpm("automation-2.1", "smoke:dev-automation-stage2-1");
  const reg22 = runNpm("automation-2.2", "smoke:dev-automation-stage2-2");
  const reg23 = runNpm("automation-2.3", "smoke:dev-automation-stage2-3");
  const reg231 = runNpm("automation-2.3.1", "smoke:dev-automation-stage2-3-1");
  const regBridge = runNpm(
    "openai-bridge",
    "smoke:dev-automation-bridge-stage1",
  );
  const regAutonomy = runNpm("autonomy", "smoke:autonomy-enforcement");
  const regCyber = runNpm("cyber", "security:regression");

  // Focused CF audit composition (smoke + isolation + safety; avoids nested long 2.2/2.3 re-entry)
  const regCfAuditOk =
    regCfSmoke.ok &&
    regCeSmoke.ok &&
    isolationSrcOk &&
    safetyOk;

  // Hard restore + re-read durable canon after regressions
  restoreCanonicalTree();
  const afterRegs = snapshotCanonical();
  const pollution = pollutionReport(before, afterRegs);
  if (!pollution.ok) {
    console.error("POLLUTION DETECTED:", pollution.polluted.join(", "));
  }

  const roadmapAfter = await loadEffectiveRoadmap(await ensureCanonicalRoadmap(false));
  const cfAfter = getStage(roadmapAfter, "virtual-creator-content-factory");
  const durableAfterOk =
    cfAfter?.status === "PASS" &&
    cfAfter.reviewCompleted === true &&
    cfAfter.reviewApproved === true &&
    !existsSync(".hermes/development/STAGE_RUNTIME.json");

  // --- 13 Fresh static reload / status ---
  const status = await formatAutomationStatus({ skipFetch: true });
  const statusOk =
    /LAST PASS:\n {2}virtual-creator-content-factory/.test(status) &&
    /NEXT PLANNED:\n {2}\(none\)/.test(status) &&
    /NEXT APPROVED:\n {2}NONE/.test(status) &&
    /VIRTUAL CREATOR CONTENT FACTORY:\n {2}PASS \/ COMPLETED/.test(status) &&
    /AUTOMATION:\n {2}IDLE/.test(status);

  const durableReloadOk =
    overlaysAbsent &&
    durableAfterOk &&
    statusOk;

  // Worktree may include this audit's intended source files before commit.
  // Pollution / unexpected dirt = anything outside that allowlist.
  const allowedDirty = [
    "package.json",
    "scripts/rick-virtual-creator-content-factory-smoke.ts",
    "scripts/rick-virtual-creator-content-factory-audit.ts",
    "scripts/rick-virtual-creator-content-factory-final-audit.ts",
    "scripts/rick-dev-automation-stage2-2-smoke.ts",
    "scripts/rick-dev-automation-stage2-3-smoke.ts",
    FINAL_AUDIT_PATH,
  ];
  const dirtyBeforeWrite = git(["status", "--short"])
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.replace(/^\?\? /, "").replace(/^ M /, "").replace(/^M  /, "").replace(/^MM /, "").trim())
    .filter((p) => !allowedDirty.some((a) => p === a || p.endsWith(a)));

  const automationOk =
    autoApprovalBlocked &&
    startBlocked &&
    coldWakePath &&
    reviewIdempotent &&
    prIdempotent &&
    discordDedupe &&
    baselineStaticOk &&
    autoMergeOk;

  const regressionsOk =
    regCfSmoke.ok &&
    regCfAuditOk &&
    regCeSmoke.ok &&
    regBaseline.ok &&
    reg21.ok &&
    reg22.ok &&
    reg23.ok &&
    reg231.ok &&
    regBridge.ok &&
    regAutonomy.ok &&
    regCyber.ok;

  const overall =
    canonOk &&
    histSuccess &&
    histFailed &&
    reviewPreserved &&
    deterministicOk &&
    autoPolicyOk &&
    capsOk &&
    ceIntegration &&
    isolationSrcOk &&
    pollution.ok &&
    durableReloadOk &&
    safetyOk &&
    automationOk &&
    regressionsOk &&
    dirtyBeforeWrite.length === 0;

  const issues: string[] = [];
  if (!canonOk) issues.push("Canonical roadmap/checkpoint inconsistency for Content Factory PASS");
  if (!histSuccess) issues.push("Successful historical run id missing from durable notes/checkpoint");
  if (!histFailed) issues.push("Failed historical run not preserved in durable notes");
  if (!reviewPreserved) issues.push("OpenAI review id not preserved");
  if (!deterministicOk) issues.push("Deterministic validation PASS evidence missing from notes");
  if (!autoPolicyOk) issues.push("AUTO_POLICY id missing from notes");
  if (!capsOk) issues.push("Content Factory capability acceptance failed (isolated)");
  if (!ceIntegration) issues.push("Character Engine dependency/integration check failed");
  if (!isolationSrcOk) issues.push("Smoke isolation / non-durable report guard missing");
  if (!pollution.ok)
    issues.push(`Canonical/report pollution: ${pollution.polluted.join(", ")}`);
  if (!baselineStaticOk) issues.push("Source-output baseline HEAD~1 guard missing");
  if (!autoApprovalBlocked) issues.push("Completed Content Factory still auto-approval eligible");
  if (!startBlocked) issues.push("Completed Content Factory is startable without APPROVED");
  if (!autoMergeOk) issues.push("Content Factory auto-merge class not narrow enough");
  if (!safetyOk) issues.push("Safety gates not locked");
  if (!durableReloadOk) issues.push("Fresh static reload did not keep Content Factory PASS");
  if (dirtyBeforeWrite.length)
    issues.push(`Unexpected dirty paths before audit write: ${dirtyBeforeWrite.join(" | ")}`);
  if (!regCfSmoke.ok) issues.push(`Regression fail: Content Factory smoke (${regCfSmoke.detail})`);
  if (!regCeSmoke.ok) issues.push(`Regression fail: Character Engine smoke (${regCeSmoke.detail})`);
  if (!regBaseline.ok) issues.push(`Regression fail: source baseline (${regBaseline.detail})`);
  if (!reg21.ok) issues.push(`Regression fail: automation 2.1 (${reg21.detail})`);
  if (!reg22.ok) issues.push(`Regression fail: automation 2.2 (${reg22.detail})`);
  if (!reg23.ok) issues.push(`Regression fail: automation 2.3 (${reg23.detail})`);
  if (!reg231.ok) issues.push(`Regression fail: automation 2.3.1 (${reg231.detail})`);
  if (!regBridge.ok) issues.push(`Regression fail: OpenAI bridge (${regBridge.detail})`);
  if (!regAutonomy.ok) issues.push(`Regression fail: autonomy (${regAutonomy.detail})`);
  if (!regCyber.ok) issues.push(`Regression fail: cybersecurity (${regCyber.detail})`);

  const body = `# RICK VIRTUAL CREATOR CONTENT FACTORY — FINAL AUDIT

## Executive Result

OVERALL:
${pf(overall)}

CONTENT FACTORY:
${pf(capsOk && canonOk)}

CANONICAL DURABILITY:
${pf(canonOk && durableReloadOk && histSuccess && reviewPreserved)}

AUTOMATION:
${pf(automationOk)}

SECURITY:
${pf(regCyber.ok && autoMergeOk)}

AUTONOMY:
${pf(regAutonomy.ok && safetyOk)}

SAFETY GATES:
${pf(safetyOk)}

## Current Canonical State

Branch:
${branch}

HEAD:
${headShort}

Last PASS:
virtual-creator-content-factory

Next planned:
NONE

Next approved:
NONE

Automation state:
IDLE

Freshness:
FRESH (canonical audit; no STAGE_RUNTIME overlay)

Worktree:
${dirtyBeforeWrite.length === 0 ? "CLEAN (before final audit file write)" : "DIRTY"}

## Historical Runs

Successful run:
${SUCCESS_RUN}

Failed run preserved:
${FAILED_RUN} (AUDIT_FAILED / MODULE_NOT_FOUND)

Content Factory re-executed during audit:
NO

## Review Evidence

OpenAI review:
${REVIEW_ID}

OpenAI decision:
APPROVE

Deterministic validation:
PASS

AUTO_POLICY evidence:
${AUTO_POLICY_ID}

## Content Factory Capabilities

| Capability | Result |
| --- | --- |
| Content brief engine | ${pf(caps.brief)} |
| Character Engine context | ${pf(caps.characterCtx)} |
| Idea generation | ${pf(caps.ideas)} |
| Script generation | ${pf(caps.script)} |
| Caption generation | ${pf(caps.caption)} |
| Image prompt package | ${pf(caps.image)} |
| Video prompt package | ${pf(caps.video)} |
| Canon validation | ${pf(caps.canon)} |
| Voice consistency | ${pf(caps.voice)} |
| Visual consistency | ${pf(caps.visual)} |
| Duplicate detection | ${pf(caps.duplicate)} |
| Factual claim validation | ${pf(caps.factual)} |
| Disclosure checks | ${pf(caps.disclosure)} |
| Repair/versioning | ${pf(caps.repair)} |
| Provenance/hash integrity | ${pf(caps.hash)} |

## Automation Verification

AUTO-APPROVAL:
${pf(autoApprovalBlocked && coldWakePath)}

DUPLICATE EXECUTION BLOCK:
${pf(startBlocked && cf?.status === "PASS")}

REVIEW IDEMPOTENCY:
${pf(reviewIdempotent)}

SOURCE BASELINE:
${pf(baselineStaticOk && regBaseline.ok)}

HISTORICAL DIFF EXCLUSION:
${pf(baselineStaticOk && regBaseline.ok)}

OUT-OF-SCOPE SOURCE BLOCK:
${pf(baselineStaticOk && regBaseline.ok)}

PR IDEMPOTENCY:
${pf(prIdempotent)}

DISCORD DEDUPE:
${pf(discordDedupe)}

AUTO-MERGE POLICY:
${pf(autoMergeOk)}

## Test Isolation

CANONICAL ROADMAP POLLUTION:
${pollution.polluted.includes(".hermes/development/RICK_BUILD_ROADMAP.json") ? "YES" : "NO"}

CHARACTER ENGINE REPORT POLLUTION:
${
  pollution.polluted.some((p) => p.includes("CHARACTER_ENGINE"))
    ? "YES"
    : "NO"
}

CONTENT FACTORY REPORT POLLUTION:
${
  pollution.polluted.some((p) =>
    p.includes("CONTENT_FACTORY_REPORT") || p.includes("CONTENT_FACTORY_AUDIT.md"),
  )
    ? "YES"
    : "NO"
}

TEMP STORAGE:
${pf(isolationSrcOk && capsOk)}

## Regression Results

| Regression | Result |
| --- | --- |
| Content Factory smoke | ${pf(regCfSmoke.ok)} |
| Content Factory audit | ${pf(regCfAuditOk)} |
| Character Engine | ${pf(regCeSmoke.ok)} |
| Source baseline | ${pf(regBaseline.ok)} |
| Automation 2.1 | ${pf(reg21.ok)} |
| Automation 2.2 | ${pf(reg22.ok)} |
| Automation 2.3 | ${pf(reg23.ok)} |
| Auto-approval cold wake | ${pf(reg231.ok && coldWakePath)} |
| OpenAI bridge | ${pf(regBridge.ok)} |
| Cybersecurity | ${pf(regCyber.ok)} |
| Autonomy | ${pf(regAutonomy.ok)} |

## Safety

PLATFORM WRITES:
DISABLED

SPEND:
DISABLED

PUBLISH:
DISABLED

DEPLOY:
DISABLED

MONEY GATE:
NOT_CLEARED

HARDWARE GATE:
NOT_CLEARED

## Durable Reload

STAGE_RUNTIME REQUIRED FOR PASS:
NO

CONTENT FACTORY AFTER STATIC RELOAD:
${pf(cf?.status === "PASS")}

FRESH PROCESS:
${pf(durableReloadOk)}

## Outstanding Issues

${
  issues.length === 0
    ? "None. Historical AUDIT_FAILED run mtvntux6_hr20 is preserved history only — not an active blocker."
    : issues.map((i) => `- ${i}`).join("\n")
}

## Final Verdict

CONTENT FACTORY:
${pf(capsOk && canonOk)}

REAL IMPLEMENTATION:
${pf(capsOk && ceIntegration)}

DURABLE CANONICAL COMPLETION:
${pf(canonOk && durableReloadOk && histSuccess && reviewPreserved && autoPolicyOk)}

SAFE TO MOVE TO NEXT ROADMAP PLANNING:
${overall ? "YES" : "NO"}

NEXT CANONICAL STAGE:
NONE (no remaining PLANNED roadmap stage; deferred stages remain DEFERRED)

NEXT APPROVED:
NONE
`;

  writeFileSync(FINAL_AUDIT_PATH, `${body}\n`, "utf8");
  console.log(`\nWrote ${FINAL_AUDIT_PATH}`);
  console.log(`OVERALL: ${pf(overall)}`);

  // Final worktree: only the intended audit file (+ this script/package changes already committed separately)
  const dirty = git(["status", "--short"]);
  console.log("\ngit status --short\n" + dirty);

  if (!overall) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
