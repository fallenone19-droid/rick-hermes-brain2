#!/usr/bin/env npx tsx
/**
 * Development Supervisor Stage 1 — audit.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { isManagedStatePath } from "../src/lib/rick-dev-orchestrator/managed-state";

function run(cmd: string, args: string[]): number {
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: false });
  return r.status ?? 1;
}

function fileContains(file: string, needle: string): boolean {
  if (!existsSync(file)) return false;
  return readFileSync(file, "utf8").includes(needle);
}

function main() {
  const smoke = run("npx", [
    "tsx",
    "scripts/rick-development-supervisor-smoke.ts",
  ]);

  const required = [
    "src/lib/rick-development-supervisor/types.ts",
    "src/lib/rick-development-supervisor/persistence.ts",
    "src/lib/rick-development-supervisor/review-packet.ts",
    "src/lib/rick-development-supervisor/decision-validator.ts",
    "src/lib/rick-development-supervisor/external-pass.ts",
    "src/lib/rick-development-supervisor/receipts.ts",
    "src/lib/rick-development-supervisor/supervisor.ts",
    "src/lib/rick-development-supervisor/revision-loop.ts",
    "src/lib/rick-development-supervisor/next-stage.ts",
    "src/lib/rick-development-supervisor/linear-handoff.ts",
    "src/lib/rick-development-supervisor/notifications.ts",
    "src/lib/rick-development-supervisor/approval-ingest.ts",
    "src/lib/rick-development-supervisor/engine.ts",
    "src/lib/rick-development-supervisor/index.ts",
    "src/lib/rick-development-supervisor/fixtures.ts",
    "scripts/rick-development-supervisor-cli.ts",
    "scripts/rick-development-supervisor-smoke.ts",
    "scripts/rick-development-supervisor-audit.ts",
  ];

  const missing = required.filter((f) => !existsSync(f));
  const filesOk = missing.length === 0;

  const pkg = JSON.parse(readFileSync("package.json", "utf8")) as {
    scripts?: Record<string, string>;
  };
  const scriptsOk =
    Boolean(pkg.scripts?.["development-supervisor:status"]) &&
    Boolean(pkg.scripts?.["development-supervisor:smoke"]) &&
    Boolean(pkg.scripts?.["development-supervisor:audit"]);

  const managedOk = isManagedStatePath(
    ".hermes/development/supervisor/STATE.json",
  );

  const noStage2Start =
    !fileContains(
      "src/lib/rick-development-supervisor/engine.ts",
      "startSelfCodingStage2",
    ) &&
    fileContains(
      "src/lib/rick-development-supervisor/engine.ts",
      "Stage 2 NOT started",
    );

  const typesContract =
    fileContains(
      "src/lib/rick-development-supervisor/types.ts",
      "externalStageStatus",
    ) &&
    fileContains(
      "src/lib/rick-development-supervisor/types.ts",
      'SupervisorDecision',
    );

  const openaiReuse =
    fileContains(
      "src/lib/rick-development-supervisor/supervisor.ts",
      "openaiChatCompletion",
    ) &&
    fileContains(
      "src/lib/rick-development-supervisor/supervisor.ts",
      "openaiSecretStatus",
    );

  const p = (v: boolean) => (v ? "PASS" : "FAIL");
  const pass =
    smoke === 0 &&
    filesOk &&
    scriptsOk &&
    managedOk &&
    noStage2Start &&
    typesContract &&
    openaiReuse;

  const lines = [
    "RICK DEVELOPMENT SUPERVISOR STAGE 1:",
    p(pass),
    "",
    "Smoke A–N + real handoff:",
    p(smoke === 0),
    "",
    "Required module files:",
    p(filesOk),
    missing.length ? `Missing: ${missing.join(", ")}` : "All present",
    "",
    "npm scripts:",
    p(scriptsOk),
    "",
    "Managed state prefix (.hermes/development/supervisor/):",
    p(managedOk),
    "",
    "types.ts contract:",
    p(typesContract),
    "",
    "OpenAI client reuse:",
    p(openaiReuse),
    "",
    "Stage 2 NOT started by supervisor:",
    p(noStage2Start),
    "",
    "Canonical next stage id: self-coding-stage2",
    "Wake command: npm run dev-orchestrator:wake",
    "",
  ];

  const reportDir = path.join(
    process.cwd(),
    ".hermes",
    "development",
    "supervisor",
  );
  mkdirSync(reportDir, { recursive: true });
  const reportPath = path.join(
    process.cwd(),
    "RICK_DEVELOPMENT_SUPERVISOR_STAGE1_AUDIT.md",
  );
  writeFileSync(reportPath, lines.join("\n") + "\n", "utf8");
  console.log(lines.join("\n"));
  console.log(`Wrote ${reportPath}`);
  process.exit(pass ? 0 : 1);
}

main();
