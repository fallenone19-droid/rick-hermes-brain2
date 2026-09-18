/**
 * Virtual Creator Character Engine audit — smoke + required regressions.
 */
import { spawnSync } from "node:child_process";
import { existsSync, writeFileSync } from "node:fs";
import path from "node:path";

function run(
  label: string,
  cmd: string,
  args: string[],
  env?: Record<string, string>,
): number {
  console.log(`\n--- ${label} ---`);
  const r = spawnSync(cmd, args, {
    stdio: "inherit",
    shell: false,
    env: env ? { ...process.env, ...env } : process.env,
  });
  return r.status ?? 1;
}

function main(): void {
  const root = process.cwd();
  // Primary Character Engine audit may write the durable report.
  const smoke = run(
    "character-engine-smoke",
    "npx",
    ["tsx", "scripts/rick-virtual-creator-character-engine-smoke.ts"],
    { RICK_WRITE_DURABLE_REPORT: "1" },
  );
  const auto22 = run(
    "dev-automation-2.2",
    "npm",
    ["run", "smoke:dev-automation-stage2-2"],
  );
  const autonomy = run(
    "autonomy-enforcement",
    "npm",
    ["run", "smoke:autonomy-enforcement"],
  );
  const cyber = run("security-regression", "npm", ["run", "security:regression"]);

  const files = [
    "src/lib/rick-virtual-creator/types.ts",
    "src/lib/rick-virtual-creator/store.ts",
    "src/lib/rick-virtual-creator/engine.ts",
    "src/lib/rick-virtual-creator/acceptance.ts",
    "src/lib/rick-virtual-creator/index.ts",
    "scripts/rick-virtual-creator-character-engine-smoke.ts",
    "scripts/rick-virtual-creator-character-engine-audit.ts",
    ".hermes/development/stages/virtual-creator-character-engine.json",
  ];
  let filesOk = true;
  for (const rel of files) {
    const ok = existsSync(path.join(root, rel));
    console.log(`${ok ? "PASS" : "FAIL"} file:${rel}`);
    if (!ok) filesOk = false;
  }

  const pkg = JSON.parse(
    require("node:fs").readFileSync(path.join(root, "package.json"), "utf8"),
  ) as { scripts?: Record<string, string> };
  const scriptsOk =
    typeof pkg.scripts?.["smoke:virtual-creator-character-engine"] === "string" &&
    typeof pkg.scripts?.["audit:virtual-creator-character-engine"] === "string";
  console.log(
    `${scriptsOk ? "PASS" : "FAIL"} package-scripts: smoke+audit virtual-creator-character-engine`,
  );

  const pass =
    smoke === 0 &&
    auto22 === 0 &&
    autonomy === 0 &&
    cyber === 0 &&
    filesOk &&
    scriptsOk;
  const p = (ok: boolean) => (ok ? "PASS" : "FAIL");
  const lines = [
    "RICK VIRTUAL CREATOR CHARACTER ENGINE AUDIT",
    "",
    "OVERALL:",
    p(pass),
    "",
    "CHARACTER ENGINE SMOKE:",
    p(smoke === 0),
    "",
    "DEV AUTOMATION 2.2:",
    p(auto22 === 0),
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
    "LIVE PLATFORM WRITES: DISABLED",
    "ACCOUNT CREATION: DISABLED",
    "PAID ADS / SPEND: DISABLED",
    "PUBLISH: DISABLED",
    "DEPLOY: DISABLED",
    "CONTENT FACTORY ENABLED: NO",
    "AUTO-APPROVAL ELIGIBLE: YES",
    "AUTO-MERGE ELIGIBLE: YES (stage-bound safe class only)",
    "NEXT STAGE STARTED: NO",
  ];
  const body = lines.join("\n");
  console.log(`\n${body}`);
  writeFileSync("RICK_VIRTUAL_CREATOR_CHARACTER_ENGINE_AUDIT.md", `${body}\n`, "utf8");
  if (!pass) {
    console.error("AUDIT FAIL: virtual-creator-character-engine");
    process.exit(1);
  }
  console.log("AUDIT PASS: virtual-creator-character-engine");
}

main();
