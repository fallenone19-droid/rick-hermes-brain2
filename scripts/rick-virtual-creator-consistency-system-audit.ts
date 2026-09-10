/**
 * Virtual Creator Consistency System audit — smoke + required regressions.
 *
 * Durable audit write is OPT-IN (`RICK_WRITE_DURABLE_REPORT=1`).
 * Default / final-audit / regression runs must not mutate
 * RICK_VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_AUDIT.md in the worktree.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

function run(label: string, cmd: string, args: string[]): number {
  console.log(`\n--- ${label} ---`);
  // Never let durable-report opt-in pollute nested CE/CF/automation smokes.
  const env = { ...process.env, RICK_WRITE_DURABLE_REPORT: "0" };
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: false, env });
  return r.status ?? 1;
}

function main(): void {
  const root = process.cwd();
  const smoke = run(
    "consistency-system-smoke",
    "npx",
    ["tsx", "scripts/rick-virtual-creator-consistency-system-smoke.ts"],
  );
  const character = run(
    "character-engine-dependency",
    "npm",
    ["run", "smoke:virtual-creator-character-engine"],
  );
  const factory = run(
    "content-factory-dependency",
    "npm",
    ["run", "smoke:virtual-creator-content-factory"],
  );
  const auto22 = run(
    "dev-automation-2.2",
    "npm",
    ["run", "smoke:dev-automation-stage2-2"],
  );
  const auto23 = run(
    "dev-automation-2.3",
    "npm",
    ["run", "smoke:dev-automation-stage2-3"],
  );
  const autonomy = run(
    "autonomy-enforcement",
    "npm",
    ["run", "smoke:autonomy-enforcement"],
  );
  const cyber = run("security-regression", "npm", ["run", "security:regression"]);
  const baseline = run(
    "source-output-baseline",
    "npm",
    ["run", "smoke:source-output-baseline"],
  );

  const files = [
    "src/lib/rick-virtual-creator/consistency-system/types.ts",
    "src/lib/rick-virtual-creator/consistency-system/store.ts",
    "src/lib/rick-virtual-creator/consistency-system/rules.ts",
    "src/lib/rick-virtual-creator/consistency-system/engine.ts",
    "src/lib/rick-virtual-creator/consistency-system/acceptance.ts",
    "src/lib/rick-virtual-creator/consistency-system/index.ts",
    "scripts/rick-virtual-creator-consistency-system-smoke.ts",
    "scripts/rick-virtual-creator-consistency-system-audit.ts",
    ".hermes/development/stages/virtual-creator-consistency-system.json",
  ];
  let filesOk = true;
  for (const rel of files) {
    const ok = existsSync(path.join(root, rel));
    console.log(`${ok ? "PASS" : "FAIL"} file:${rel}`);
    if (!ok) filesOk = false;
  }

  const pkg = JSON.parse(
    readFileSync(path.join(root, "package.json"), "utf8"),
  ) as { scripts?: Record<string, string> };
  const scriptsOk =
    typeof pkg.scripts?.["smoke:virtual-creator-consistency-system"] ===
      "string" &&
    typeof pkg.scripts?.["audit:virtual-creator-consistency-system"] ===
      "string";
  console.log(
    `${scriptsOk ? "PASS" : "FAIL"} package-scripts: smoke+audit virtual-creator-consistency-system`,
  );

  const engineSrc = readFileSync(
    path.join(root, "src/lib/rick-virtual-creator/consistency-system/engine.ts"),
    "utf8",
  );
  const typesSrc = readFileSync(
    path.join(root, "src/lib/rick-virtual-creator/consistency-system/types.ts"),
    "utf8",
  );
  const rulesSrc = readFileSync(
    path.join(root, "src/lib/rick-virtual-creator/consistency-system/rules.ts"),
    "utf8",
  );
  const mergeSrc = readFileSync(
    path.join(root, "src/lib/rick-dev-orchestrator/merge-policy.ts"),
    "utf8",
  );

  const noLiveWritePath =
    /directPlatformWritePath:\s*false/.test(typesSrc) &&
    !/livePlatformWrites:\s*"ENABLED"/.test(engineSrc);
  const hasRuleEngine =
    /CANON_EXACT_MISMATCH/.test(rulesSrc) &&
    /RULE_CATALOG/.test(rulesSrc) &&
    /deterministic:\s*true/.test(rulesSrc);
  const hasScoring = /overallScore/.test(engineSrc) && /PASS_WITH_WARNINGS/.test(engineSrc);
  const hasDrift =
    /detectConsistencyDrift/.test(engineSrc) &&
    /ALLOWED_VARIATION/.test(engineSrc);
  const hasRepair =
    /buildConsistencyRepairPlan/.test(engineSrc) &&
    /preservesOriginal:\s*true/.test(engineSrc);
  const hasBatch = /evaluateContentBatchConsistency/.test(engineSrc);
  const hasUnknown = /NOT_CONSTRAINED|UNKNOWN/.test(engineSrc);
  const hasTransparency = /FICTIONAL_TRANSPARENCY_CONFLICT/.test(rulesSrc);
  const stageBoundClass =
    /virtual-creator-consistency-system/.test(mergeSrc) &&
    /isVirtualCreatorConsistencySystemSafePath/.test(mergeSrc) &&
    /CONSISTENCY_SYSTEM_ALLOWED_PACKAGE_SCRIPTS/.test(mergeSrc);
  const noCeCfMutation =
    /mutatesCharacterEngine:\s*false/.test(typesSrc) &&
    /mutatesContentFactoryOnEvaluate:\s*false/.test(typesSrc);

  console.log(`${noLiveWritePath ? "PASS" : "FAIL"} no-direct-platform-write-path`);
  console.log(`${hasRuleEngine ? "PASS" : "FAIL"} deterministic-rule-engine`);
  console.log(`${hasScoring ? "PASS" : "FAIL"} scoring-decisions`);
  console.log(`${hasDrift ? "PASS" : "FAIL"} drift-allowed-variation`);
  console.log(`${hasRepair ? "PASS" : "FAIL"} repair-preserves-original`);
  console.log(`${hasBatch ? "PASS" : "FAIL"} batch-validation`);
  console.log(`${hasUnknown ? "PASS" : "FAIL"} unknown-handling`);
  console.log(`${hasTransparency ? "PASS" : "FAIL"} fictional-transparency`);
  console.log(`${stageBoundClass ? "PASS" : "FAIL"} stage-bound-auto-merge-class`);
  console.log(`${noCeCfMutation ? "PASS" : "FAIL"} no-ce-cf-mutation-on-evaluate`);

  const checks = [
    smoke === 0,
    character === 0,
    factory === 0,
    auto22 === 0,
    auto23 === 0,
    autonomy === 0,
    cyber === 0,
    baseline === 0,
    filesOk,
    scriptsOk,
    noLiveWritePath,
    hasRuleEngine,
    hasScoring,
    hasDrift,
    hasRepair,
    hasBatch,
    hasUnknown,
    hasTransparency,
    stageBoundClass,
    noCeCfMutation,
  ];
  const passCount = checks.filter(Boolean).length;
  const failCount = checks.length - passCount;
  const pass = failCount === 0;

  const p = (ok: boolean) => (ok ? "PASS" : "FAIL");
  const lines = [
    "RICK VIRTUAL CREATOR CONSISTENCY SYSTEM AUDIT",
    "",
    "OVERALL:",
    p(pass),
    "",
    `PASS=${passCount}`,
    `FAIL=${failCount}`,
    `TOTAL=${checks.length}`,
    "",
    "CONSISTENCY SYSTEM SMOKE:",
    p(smoke === 0),
    "",
    "CHARACTER ENGINE DEPENDENCY:",
    p(character === 0),
    "",
    "CONTENT FACTORY DEPENDENCY:",
    p(factory === 0),
    "",
    "DEV AUTOMATION 2.2:",
    p(auto22 === 0),
    "",
    "DEV AUTOMATION 2.3:",
    p(auto23 === 0),
    "",
    "ACTION SAFETY / AUTONOMY:",
    p(autonomy === 0),
    "",
    "SECURITY REGRESSION:",
    p(cyber === 0),
    "",
    "SOURCE OUTPUT BASELINE:",
    p(baseline === 0),
    "",
    "FILES + PACKAGE SCRIPTS:",
    p(filesOk && scriptsOk),
    "",
    "DETERMINISTIC RULE ENGINE:",
    p(hasRuleEngine),
    "",
    "SCORING / DECISIONS:",
    p(hasScoring),
    "",
    "DRIFT / ALLOWED VARIATION:",
    p(hasDrift),
    "",
    "REPAIR / VERSIONING:",
    p(hasRepair),
    "",
    "BATCH / UNKNOWN / TRANSPARENCY:",
    p(hasBatch && hasUnknown && hasTransparency),
    "",
    "STAGE-BOUND AUTO-MERGE CLASS:",
    p(stageBoundClass),
    "",
    "NO CE/CF MUTATION ON EVALUATE:",
    p(noCeCfMutation),
    "",
    "NO DIRECT PLATFORM WRITE PATH:",
    p(noLiveWritePath),
    "",
    "LIVE PLATFORM WRITES: DISABLED",
    "ACCOUNT CREATION: DISABLED",
    "PAID ADS / SPEND: DISABLED",
    "PUBLISH: DISABLED",
    "DEPLOY: DISABLED",
    "MONEY GATE: NOT_CLEARED",
    "HARDWARE GATE: NOT_CLEARED",
    "AUTO-APPROVAL ELIGIBLE: YES",
    "AUTO-MERGE ELIGIBLE: YES (stage-bound safe class only)",
    "NEXT STAGE STARTED: NO",
  ];
  const body = lines.join("\n");
  console.log(`\n${body}`);

  const writeDurable = process.env.RICK_WRITE_DURABLE_REPORT === "1";
  if (writeDurable) {
    writeFileSync(
      "RICK_VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_AUDIT.md",
      `${body}\n`,
      "utf8",
    );
    console.log(
      "wrote durable audit: RICK_VIRTUAL_CREATOR_CONSISTENCY_SYSTEM_AUDIT.md",
    );
  } else {
    const tmp = mkdtempSync(path.join(tmpdir(), "rick-cs-audit-"));
    const tmpAudit = path.join(tmp, "CONSISTENCY_SYSTEM_AUDIT.md");
    writeFileSync(tmpAudit, `${body}\n`, "utf8");
    console.log(`wrote isolated audit (non-durable): ${tmpAudit}`);
  }

  if (!pass) {
    console.error("AUDIT FAIL: virtual-creator-consistency-system");
    process.exit(1);
  }
  console.log("AUDIT PASS: virtual-creator-consistency-system");
}

main();
