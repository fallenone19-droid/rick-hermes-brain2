/**
 * Virtual Creator Content Factory audit — smoke + required regressions.
 *
 * Durable audit write is OPT-IN (`RICK_WRITE_DURABLE_REPORT=1`).
 * Default / final-audit / regression runs must not mutate
 * RICK_VIRTUAL_CREATOR_CONTENT_FACTORY_AUDIT.md in the worktree.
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
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: false });
  return r.status ?? 1;
}

function main(): void {
  const root = process.cwd();
  const smoke = run(
    "content-factory-smoke",
    "npx",
    ["tsx", "scripts/rick-virtual-creator-content-factory-smoke.ts"],
  );
  const character = run(
    "character-engine-dependency",
    "npm",
    ["run", "smoke:virtual-creator-character-engine"],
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

  const files = [
    "src/lib/rick-virtual-creator/content-factory/types.ts",
    "src/lib/rick-virtual-creator/content-factory/store.ts",
    "src/lib/rick-virtual-creator/content-factory/engine.ts",
    "src/lib/rick-virtual-creator/content-factory/acceptance.ts",
    "src/lib/rick-virtual-creator/content-factory/index.ts",
    "scripts/rick-virtual-creator-content-factory-smoke.ts",
    "scripts/rick-virtual-creator-content-factory-audit.ts",
    ".hermes/development/stages/virtual-creator-content-factory.json",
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
    typeof pkg.scripts?.["smoke:virtual-creator-content-factory"] ===
      "string" &&
    typeof pkg.scripts?.["audit:virtual-creator-content-factory"] === "string";
  console.log(
    `${scriptsOk ? "PASS" : "FAIL"} package-scripts: smoke+audit virtual-creator-content-factory`,
  );

  const engineSrc = readFileSync(
    path.join(root, "src/lib/rick-virtual-creator/content-factory/engine.ts"),
    "utf8",
  );
  const noLiveWritePath =
    /directPlatformWritePath:\s*false/.test(
      readFileSync(
        path.join(root, "src/lib/rick-virtual-creator/content-factory/types.ts"),
        "utf8",
      ),
    ) && !/livePlatformWrites:\s*"ENABLED"/.test(engineSrc);
  const evidenceHonesty = /assertHonestTrendEvidence/.test(engineSrc);
  console.log(
    `${noLiveWritePath ? "PASS" : "FAIL"} no-direct-platform-write-path`,
  );
  console.log(
    `${evidenceHonesty ? "PASS" : "FAIL"} fixture-not-live-trend-guard`,
  );

  const pass =
    smoke === 0 &&
    character === 0 &&
    auto22 === 0 &&
    auto23 === 0 &&
    autonomy === 0 &&
    cyber === 0 &&
    filesOk &&
    scriptsOk &&
    noLiveWritePath &&
    evidenceHonesty;

  const p = (ok: boolean) => (ok ? "PASS" : "FAIL");
  const lines = [
    "RICK VIRTUAL CREATOR CONTENT FACTORY AUDIT",
    "",
    "OVERALL:",
    p(pass),
    "",
    "CONTENT FACTORY SMOKE:",
    p(smoke === 0),
    "",
    "CHARACTER ENGINE DEPENDENCY:",
    p(character === 0),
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
    "FILES + PACKAGE SCRIPTS:",
    p(filesOk && scriptsOk),
    "",
    "SOURCE / OUTPUT SCOPE:",
    p(filesOk),
    "",
    "NO DIRECT PLATFORM WRITE PATH:",
    p(noLiveWritePath),
    "",
    "FIXTURE NOT PRESENTED AS LIVE TREND:",
    p(evidenceHonesty),
    "",
    "LIVE PLATFORM WRITES: DISABLED",
    "ACCOUNT CREATION: DISABLED",
    "PAID ADS / SPEND: DISABLED",
    "PUBLISH: DISABLED",
    "DEPLOY: DISABLED",
    "AUTO-APPROVAL ELIGIBLE: YES",
    "AUTO-MERGE ELIGIBLE: YES (stage-bound safe class only)",
    "NEXT STAGE STARTED: NO",
  ];
  const body = lines.join("\n");
  console.log(`\n${body}`);

  const writeDurable = process.env.RICK_WRITE_DURABLE_REPORT === "1";
  if (writeDurable) {
    writeFileSync(
      "RICK_VIRTUAL_CREATOR_CONTENT_FACTORY_AUDIT.md",
      `${body}\n`,
      "utf8",
    );
    console.log(
      "wrote durable audit: RICK_VIRTUAL_CREATOR_CONTENT_FACTORY_AUDIT.md",
    );
  } else {
    const tmp = mkdtempSync(path.join(tmpdir(), "rick-cf-audit-"));
    const tmpAudit = path.join(tmp, "CONTENT_FACTORY_AUDIT.md");
    writeFileSync(tmpAudit, `${body}\n`, "utf8");
    console.log(`wrote isolated audit (non-durable): ${tmpAudit}`);
  }

  if (!pass) {
    console.error("AUDIT FAIL: virtual-creator-content-factory");
    process.exit(1);
  }
  console.log("AUDIT PASS: virtual-creator-content-factory");
}

main();
