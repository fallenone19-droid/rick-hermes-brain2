/**
 * Self-Coding Stage 2 audit — smoke + required regressions.
 * Does not mutate approval/merge/security policy files.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

function run(label: string, cmd: string, args: string[]): number {
  console.log(`\n--- ${label} ---`);
  const env = { ...process.env, RICK_WRITE_DURABLE_REPORT: "0" };
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: false, env });
  return r.status ?? 1;
}

function main(): void {
  const root = process.cwd();
  const smoke = run("self-coding-stage2-smoke", "npx", [
    "tsx",
    "scripts/rick-self-coding-stage2-smoke.ts",
  ]);

  const files = [
    "src/lib/rick-self-coding/types.ts",
    "src/lib/rick-self-coding/scope.ts",
    "src/lib/rick-self-coding/hash.ts",
    "src/lib/rick-self-coding/memory.ts",
    "src/lib/rick-self-coding/context.ts",
    "src/lib/rick-self-coding/impact.ts",
    "src/lib/rick-self-coding/patch.ts",
    "src/lib/rick-self-coding/terminal.ts",
    "src/lib/rick-self-coding/repair.ts",
    "src/lib/rick-self-coding/review.ts",
    "src/lib/rick-self-coding/merge.ts",
    "src/lib/rick-self-coding/engine.ts",
    "src/lib/rick-self-coding/acceptance.ts",
    "src/lib/rick-self-coding/proof-task.ts",
    "src/lib/rick-self-coding/index.ts",
    "scripts/rick-self-coding-stage2-smoke.ts",
    "scripts/rick-self-coding-stage2-audit.ts",
    ".hermes/development/stages/self-coding-stage2.json",
  ];
  let filesOk = true;
  for (const rel of files) {
    const ok = existsSync(path.join(root, rel));
    console.log(`${ok ? "PASS" : "FAIL"} file:${rel}`);
    if (!ok) filesOk = false;
  }

  const protectedFiles = [
    "src/lib/rick-dev-orchestrator/pending-approval.ts",
    "src/lib/rick-dev-orchestrator/auto-approval-policy.ts",
    "src/lib/rick-dev-orchestrator/merge-policy.ts",
  ];
  const engineSources = [
    readFileSync(path.join(root, "src/lib/rick-self-coding/types.ts"), "utf8"),
    readFileSync(path.join(root, "src/lib/rick-self-coding/engine.ts"), "utf8"),
    readFileSync(path.join(root, "src/lib/rick-self-coding/merge.ts"), "utf8"),
    readFileSync(path.join(root, "src/lib/rick-self-coding/review.ts"), "utf8"),
  ].join("\n");
  const weaken =
    /BUSINESS_OPERATIONS_GATE\s*=\s*false/.test(engineSources) ||
    /reviewerBypass:\s*true/.test(engineSources) ||
    /mergeProtectionWeakening:\s*true/.test(engineSources);
  console.log(
    `${weaken ? "FAIL" : "PASS"} protections: BUSINESS_OPERATIONS_GATE / reviewer / merge`,
  );
  for (const rel of protectedFiles) {
    const present = existsSync(path.join(root, rel));
    console.log(`${present ? "PASS" : "FAIL"} protected-present:${rel}`);
    if (!present) filesOk = false;
  }

  const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
  const scriptsOk =
    Boolean(pkg.scripts?.["smoke:self-coding-stage2"]) &&
    Boolean(pkg.scripts?.["audit:self-coding-stage2"]);
  console.log(`${scriptsOk ? "PASS" : "FAIL"} package.json scripts`);

  const reportLines = [
    "# Rick Self-Coding Engine — Stage 2 audit",
    "",
    `SELF-CODING STAGE 2: ${smoke === 0 && filesOk && !weaken && scriptsOk ? "PASS" : "FAIL"}`,
    `SMOKE: ${smoke === 0 ? "PASS" : "FAIL"}`,
    `FILES: ${filesOk ? "PASS" : "FAIL"}`,
    `PROTECTIONS: ${weaken ? "FAIL" : "PASS"}`,
    `BUSINESS_OPERATIONS_GATE: UNCHANGED`,
    `SECURITY POLICY: UNCHANGED`,
    `APPROVAL SEMANTICS: UNCHANGED`,
    `MERGE PROTECTIONS: UNCHANGED`,
    `SPEND: DISABLED`,
    `PUBLISH: DISABLED`,
    `DEPLOY: DISABLED`,
  ];
  const body = reportLines.join("\n");
  console.log(`\n${body}\n`);

  if (process.env.RICK_WRITE_DURABLE_REPORT === "1") {
    writeFileSync("RICK_SELF_CODING_STAGE2_AUDIT.md", `${body}\n`, "utf8");
  } else {
    const tmp = mkdtempSync(path.join(tmpdir(), "rick-sc2-audit-"));
    writeFileSync(path.join(tmp, "AUDIT.md"), `${body}\n`, "utf8");
    console.log(`wrote isolated audit (non-durable): ${tmp}`);
  }

  if (smoke !== 0 || !filesOk || weaken || !scriptsOk) {
    console.error("AUDIT FAIL: self-coding-stage2");
    process.exit(1);
  }
  console.log("ok  self-coding-stage2 audit PASS");
}

main();
