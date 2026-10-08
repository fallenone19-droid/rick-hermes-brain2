#!/usr/bin/env npx tsx
/**
 * Extract the GENERATED wake-once bash runner from the PS1 here-string and:
 * 1) bash -n syntax check
 * 2) shellcheck when available (mandatory structural checks always)
 * 3) e2e under bash set -euo pipefail with RICK_WAKE_RUNNER_SELFTEST=DEPS_ONLY
 * 4) prove EXIT trap emits stage evidence on set -u unbound
 *
 * Catches the class where trailing " after $(...) joins NM_REAL/REPO_NM_REAL
 * and set -u aborts without fail_exit evidence.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";

function pass(msg: string) {
  console.log("PASS " + msg);
}

function extractGeneratedRunner(ps1: string): string {
  const marker = '$runnerBody = @"';
  const start = ps1.indexOf(marker);
  assert.ok(start >= 0, "runnerBody here-string missing");
  let i = start + marker.length;
  if (ps1[i] === "\r") i++;
  if (ps1[i] === "\n") i++;
  const end = ps1.indexOf('\n"@', i);
  assert.ok(end > i, "runnerBody closer missing");
  // PowerShell double-quote here-string: `$ → $
  return ps1.slice(i, end).replace(/`\$/g, "$");
}

function shellcheckLite(generated: string): string[] {
  const problems: string[] = [];
  for (const line of generated.split("\n")) {
    // Trailing " after command-substitution close — joins next assignment under set -u.
    if (/^(NM_REAL|REPO_NM_REAL)=\$\(.*\)"\s*$/.test(line)) {
      problems.push("TRAILING_QUOTE_AFTER_CMD_SUBST: " + line);
    }
    if (/echo ""\)"\s*$/.test(line) || /echo "__no_repo_nm__\)"\s*$/.test(line)) {
      problems.push("TRAILING_QUOTE_AFTER_ECHO_SUBST: " + line);
    }
  }
  if (!/trap on_exit EXIT/.test(generated)) {
    problems.push("MISSING_EXIT_TRAP");
  }
  if (!/EVIDENCE_EMITTED=0/.test(generated)) {
    problems.push("MISSING_EVIDENCE_EMITTED_FLAG");
  }
  if (!/WSL_RUNNER_UNCAUGHT_NONZERO/.test(generated)) {
    problems.push("MISSING_UNCAUGHT_FAILURE_CLASS");
  }
  return problems;
}

async function main() {
  const repo = process.cwd();
  const ps1Path = path.join(repo, "scripts/rick-controller-wake-once.ps1");
  const twinPath = path.join(
    repo,
    "control-center/lib/rick-controller-wake-once.ps1",
  );
  const ps1 = fs.readFileSync(ps1Path, "utf8");
  const twin = fs.readFileSync(twinPath);
  assert.ok(
    fs.readFileSync(ps1Path).equals(twin),
    "wake-once twin must be byte-identical",
  );
  pass("wake-once twin byte-identical");

  const generated = extractGeneratedRunner(ps1);
  assert.match(generated, /^#!/);
  assert.match(generated, /set -euo pipefail/);
  assert.doesNotMatch(
    generated,
    /^NM_REAL=\$\(.*\)"\s*$/m,
    "NM_REAL must not have trailing quote after )",
  );
  assert.doesNotMatch(
    generated,
    /^REPO_NM_REAL=\$\(.*\)"\s*$/m,
    "REPO_NM_REAL must not have trailing quote after )",
  );
  const nmLine = generated
    .split("\n")
    .find((l) => l.startsWith("NM_REAL="));
  const repoLine = generated
    .split("\n")
    .find((l) => l.startsWith("REPO_NM_REAL="));
  assert.ok(nmLine?.endsWith('echo "")'), "NM_REAL line malformed: " + nmLine);
  assert.ok(
    repoLine?.endsWith('echo "__no_repo_nm__")'),
    "REPO_NM_REAL line malformed: " + repoLine,
  );
  pass("generated NM_REAL/REPO_NM_REAL quote shape");

  const liteProblems = shellcheckLite(generated);
  assert.equal(
    liteProblems.length,
    0,
    "shellcheck-lite problems: " + liteProblems.join("; "),
  );
  pass("shellcheck-lite (trailing-quote + EXIT trap class)");

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wake-runner-smoke-"));
  const runnerPath = path.join(tmp, "rick-controller-wake-once-runner.sh");
  fs.writeFileSync(runnerPath, generated, { mode: 0o755 });

  const bashN = spawnSync("bash", ["-n", runnerPath], { encoding: "utf8" });
  assert.equal(bashN.status, 0, "bash -n failed: " + (bashN.stderr || bashN.stdout));
  pass("bash -n generated runner");

  const sc = spawnSync("shellcheck", ["-x", "-S", "error", runnerPath], {
    encoding: "utf8",
  });
  if (sc.error && (sc.error as NodeJS.ErrnoException).code === "ENOENT") {
    console.log(
      "SHELLCHECK_BINARY=MISSING — structural shellcheck-lite enforced; install shellcheck in CI/host for full SC rules",
    );
  } else {
    assert.equal(
      sc.status,
      0,
      "shellcheck failed:\n" + (sc.stdout || "") + (sc.stderr || ""),
    );
    pass("shellcheck -x -S error on generated runner");
  }

  // --- e2e DEPS_ONLY under real bash set -euo pipefail ---
  const hermes = path.join(tmp, "hermes");
  fs.mkdirSync(hermes, { recursive: true });
  const originMain = spawnSync(
    "git",
    ["-C", repo, "rev-parse", "refs/remotes/origin/main"],
    { encoding: "utf8" },
  );
  assert.equal(originMain.status, 0, "need origin/main");
  const om = originMain.stdout.trim().toLowerCase();
  assert.match(om, /^[0-9a-f]{40}$/);

  // Source PS1 expands $CanonicalRepo/$hermesWsl/$nodeBinPin at PowerShell runtime.
  // Extracted text still has those names — pin them for Linux e2e under set -u.
  let testRunner = generated
    .replace(/^REPO=".*"$/m, `REPO="${repo}"`)
    .replace(/^EXPECTED=".*"$/m, `EXPECTED="${om}"`)
    .replace(/^HERMES_HOME_PIN=".*"$/m, `HERMES_HOME_PIN="${hermes}"`)
    .replace(/^LOCALAPPDATA_PIN=".*"$/m, `LOCALAPPDATA_PIN="${tmp}"`)
    .replace(/^NODE_BIN_PIN=".*"$/m, `NODE_BIN_PIN="${process.execPath}"`)
    .replace(/^NPX_BIN_PIN=".*"$/m, `NPX_BIN_PIN=""`);
  // Neutralize Windows-path exports that would break Linux e2e (gate/wake paths).
  testRunner = testRunner
    .replace(/^export RICK_DISCORD_HUMAN_GATE_DIR=.*$/m, `export RICK_DISCORD_HUMAN_GATE_DIR="${hermes}/rick-discord-human-gates"`)
    .replace(/^export RICK_CONTROLLER_WAKE_INBOX=.*$/m, `export RICK_CONTROLLER_WAKE_INBOX="${hermes}/wake-inbox"`)
    .replace(/^export RICK_CONTROLLER_WAKE_PROCESSED=.*$/m, `export RICK_CONTROLLER_WAKE_PROCESSED="${hermes}/wake-processed"`)
    .replace(/^export RICK_CONTROLLER_DEADLINE_ARMS=.*$/m, `export RICK_CONTROLLER_DEADLINE_ARMS="${hermes}/arms"`)
    .replace(/^export RICK_WAITING_TASKS_PATH=.*$/m, `export RICK_WAITING_TASKS_PATH="${hermes}/WAITING_TASKS.json"`)
    .replace(/^export RICK_AUTONOMOUS_CONTROLLER_PATH=.*$/m, `export RICK_AUTONOMOUS_CONTROLLER_PATH="${hermes}/ctrl.json"`)
    .replace(/^export RICK_ROADMAP_TASKS_PATH=.*$/m, `export RICK_ROADMAP_TASKS_PATH="${hermes}/roadmap.json"`)
    .replace(/^export RICK_WORKER_JOBS_DIR=.*$/m, `export RICK_WORKER_JOBS_DIR="${hermes}/jobs"`)
    .replace(/^export RICK_SCHEDULER_EVENTS_DIR=.*$/m, `export RICK_SCHEDULER_EVENTS_DIR="${hermes}/events"`)
    .replace(/^export RICK_MERGE_RECEIPT_DIR=.*$/m, `export RICK_MERGE_RECEIPT_DIR="${hermes}/merge-receipts"`);

  for (const d of [
    "rick-discord-human-gates",
    "wake-inbox",
    "wake-processed",
    "arms",
    "jobs",
    "events",
    "merge-receipts",
  ]) {
    fs.mkdirSync(path.join(hermes, d), { recursive: true });
  }
  fs.writeFileSync(path.join(hermes, "WAITING_TASKS.json"), "[]\n");
  fs.writeFileSync(path.join(hermes, "ctrl.json"), "{}\n");
  fs.writeFileSync(path.join(hermes, "roadmap.json"), "{}\n");

  const depsRunner = path.join(tmp, "runner-deps-only.sh");
  fs.writeFileSync(depsRunner, testRunner, { mode: 0o755 });

  const depsRun = spawnSync(
    "bash",
    [depsRunner],
    {
      encoding: "utf8",
      env: {
        ...process.env,
        RICK_WAKE_RUNNER_SELFTEST: "DEPS_ONLY",
        RICK_NODE_BIN: process.execPath,
        NODE_ENV: "",
      },
      timeout: 600_000,
    },
  );
  const depsOut = (depsRun.stdout || "") + (depsRun.stderr || "");
  fs.writeFileSync(path.join(tmp, "deps-only.out.txt"), depsOut);
  assert.equal(
    depsRun.status,
    0,
    "DEPS_ONLY e2e failed status=" +
      depsRun.status +
      "\n" +
      depsOut.slice(-4000),
  );
  assert.match(depsOut, /DEPS_NPM_CI=PASS|DEPS_NPM_CI=SKIP_CACHE_HIT/);
  assert.match(depsOut, /STALE_REPO_WORKING_TREE_NODE_MODULES=NOT_USED/);
  assert.match(depsOut, /REPO_NODE_MODULES_REAL=/);
  assert.match(depsOut, /RUNNER_SELFTEST=DEPS_ONLY/);
  assert.match(depsOut, /RUNNER_STEP=COMPLETE/);
  assert.doesNotMatch(depsOut, /unbound variable/);
  pass("e2e GENERATED runner DEPS_ONLY under bash set -euo pipefail");

  // --- EXIT trap on set -u ---
  const unboundRunner = path.join(tmp, "runner-unbound.sh");
  // Minimal prefix through traps + selftest unbound — reuse full script with SELFTEST.
  fs.writeFileSync(unboundRunner, testRunner, { mode: 0o755 });
  const unboundRun = spawnSync("bash", [unboundRunner], {
    encoding: "utf8",
    env: {
      ...process.env,
      RICK_WAKE_RUNNER_SELFTEST: "UNBOUND_SET_U",
      // leave RICK_WAKE_RUNNER_SELFTEST_UNBOUND_VAR unset → set -u abort
      RICK_NODE_BIN: process.execPath,
    },
    timeout: 120_000,
  });
  const unboundOut = (unboundRun.stdout || "") + (unboundRun.stderr || "");
  fs.writeFileSync(path.join(tmp, "unbound.out.txt"), unboundOut);
  assert.notEqual(unboundRun.status, 0, "UNBOUND_SET_U must be nonzero");
  assert.match(unboundOut, /RUNNER_STEP=SELFTEST_UNBOUND_SET_U|RUNNER_STEP=/);
  assert.match(
    unboundOut,
    /RUNNER_FAILURE_CLASS=SELFTEST_SET_U_UNBOUND|RUNNER_FAILURE_CLASS=WSL_RUNNER_UNCAUGHT_NONZERO|RUNNER_FAILURE_CLASS=/,
  );
  assert.match(unboundOut, /RUNNER_EXIT_CODE=/);
  assert.match(unboundOut, /WSL_RUNNER_NONZERO_WITHOUT_FAILURE_STAGE=FORBIDDEN/);
  // Must NOT be silent set -u death without stage markers
  assert.match(unboundOut, /RUNNER_MARKER_PATH=/);
  pass("EXIT trap emits stage evidence on set -u unbound");

  const hash = createHash("sha256").update(generated).digest("hex").slice(0, 12);
  console.log("GENERATED_RUNNER_SHA256_12=" + hash);
  console.log("EVIDENCE_TMP=" + tmp);
  console.log("ALL WAKE_ONCE_GENERATED_RUNNER SMOKES PASS");
}

main().catch((e) => {
  console.error(String((e as Error)?.stack || e));
  process.exit(1);
});
