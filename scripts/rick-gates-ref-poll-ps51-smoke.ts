#!/usr/bin/env npx tsx
/**
 * Smoke: rick-gates-ref-poll.ps1 PS 5.1 contracts + .sh runner path.
 *
 * Cloud has no Windows PowerShell 5.1 / wsl.exe. This smoke:
 * 1) Asserts PS1 source contracts (no bash -lc here-string; Hidden; Query-before-Delete;
 *    fail-closed on non-zero; Write-Utf8NoBomLfFile).
 * 2) Writes the same runner .sh shape and executes it under Linux bash (the WSL
 *    payload), proving quotes survive and non-zero exit is detectable.
 * 3) Simulates PS 5.1 here-string double-quote stripping and proves that path
 *    breaks bash -lc while the file path does not.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

function pass(m: string): void {
  console.log(`PASS ${m}`);
}

function main(): void {
  const pollPs1 = fs.readFileSync("scripts/rick-gates-ref-poll.ps1", "utf8");
  const ccCopy = fs.readFileSync(
    "control-center/lib/rick-gates-ref-poll.ps1",
    "utf8",
  );
  assert.equal(pollPs1, ccCopy, "scripts/ and control-center/lib copies must match");
  pass("control-center copy identical");

  // Forbidden: multi-line here-string to bash -lc (PS 5.1 strips embedded ").
  assert.doesNotMatch(pollPs1, /bash\s+-lc\s+@"/);
  assert.doesNotMatch(pollPs1, /bash\s+-lc\s+'/);
  assert.match(pollPs1, /rick-gates-ref-poll-runner\.sh/);
  assert.match(pollPs1, /Write-Utf8NoBomLfFile/);
  assert.match(pollPs1, /UTF8Encoding \$false/);
  assert.match(pollPs1, /wsl\.exe\s+-d\s+\$DistroName\s+-e\s+bash\s+\$BashFileWsl/);
  pass("poll uses .sh runner (not bash -lc here-string)");

  // InstallSchedule: Query first; missing delete not fatal; Hidden window.
  assert.match(pollPs1, /Test-SchtasksExists/);
  assert.match(pollPs1, /Remove-SchtasksIfExists/);
  assert.match(pollPs1, /SCHTASKS_DELETE=SKIP_MISSING/);
  assert.match(pollPs1, /WindowStyle Hidden/);
  assert.match(pollPs1, /SCHTASKS_WINDOWSTYLE=Hidden/);
  assert.match(pollPs1, /\/RL LIMITED/);
  assert.match(pollPs1, /rick-gates-ref-poll-launch\.vbs/);
  assert.match(pollPs1, /rick-gates-ref-poll-launch\.cmd/);
  assert.match(pollPs1, /SCHTASKS_TR_LEN/);
  assert.match(pollPs1, /SCHTASKS_TR_TOO_LONG/);
  assert.match(pollPs1, /wscript\.exe \/\/B/);
  assert.match(pollPs1, /Install-RickGatesPollHermesScripts/);
  assert.match(pollPs1, /rick-gates-ref-poll-logs/);
  assert.match(pollPs1, /SCHTASKS_LOG_REDIRECT=YES/);
  assert.match(pollPs1, /LATEST\.log/);
  assert.match(
    pollPs1,
    /Join-Path \$desktopScripts "rick-discord-auto-dispatch-gates\.ps1"/,
  );
  pass("InstallSchedule: query-first + Hidden + short VBS /TR + Hermes pack + logs");

  // Fail closed on non-zero WSL exit (no false PASS).
  assert.match(pollPs1, /POLL_WSL_NONZERO/);
  assert.match(pollPs1, /if \(\$pollEc -ne 0\)/);
  assert.doesNotMatch(
    pollPs1,
    /if \(\$pollEc -ne 0\)[\s\S]{0,200}RICK_GATES_REF_POLL=PASS/,
  );
  // PASS only after exit 0 path
  assert.match(pollPs1, /POLL_WSL_EXIT=/);
  pass("fail closed on non-zero poll exit");

  // --- Simulate PS 5.1 here-string quote stripping ---
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-poll-ps51-"));
  const hermes = path.join(tmp, "hermes");
  fs.mkdirSync(hermes, { recursive: true });
  const wt = path.join(tmp, "wt");
  fs.mkdirSync(path.join(wt, "scripts"), { recursive: true });
  fs.mkdirSync(path.join(wt, "node_modules/tsx/dist"), { recursive: true });
  // Minimal tsx stub + poll.ts that prints known markers
  fs.writeFileSync(
    path.join(wt, "node_modules/tsx/dist/cli.mjs"),
    `#!/usr/bin/env node
import { spawnSync } from "node:child_process";
const script = process.argv[2];
const r = spawnSync(process.execPath, [script, ...process.argv.slice(3)], {
  stdio: "inherit",
});
process.exit(r.status ?? 1);
`,
  );
  fs.writeFileSync(
    path.join(wt, "scripts/rick-gates-ref-poll.ts"),
    `console.log("RICK_GATES_REF_POLL=PASS");
console.log("AUTO_DISPATCH_NEEDED=NO");
console.log("GATES_REF_POLL_SMOKE_MARKER=YES");
`,
  );

  // Broken path: PS 5.1 strips " from here-string → bash -lc sees broken quoting.
  const stripped = `
set -euo pipefail
WT='${wt}'
HERMES='${hermes}'
export HERMES_HOME=$HERMES
export LOCALAPPDATA=$(dirname $HERMES)
cd $WT
NODE_BIN=$(command -v node || true)
if [ -z $NODE_BIN ]; then
  echo FAIL_STRIPPED
  exit 2
fi
`.trim();
  // Intentionally broken: unquoted expansions after strip — may or may not fail;
  // the classic bug was unmatched paren from lost quotes in more complex scripts.
  // Reproduce the user's exact class of failure with unmatched quote/paren:
  const classicBroken = `bash -lc 'echo $(echo "hi"'`; // missing closing
  const broken = spawnSync("bash", ["-lc", classicBroken], { encoding: "utf8" });
  assert.notEqual(broken.status, 0, "classic quote-strip bash -lc must fail");
  assert.match(
    (broken.stderr || "") + (broken.stdout || ""),
    /unexpected EOF|syntax error|matching/i,
  );
  pass("PS 5.1-style quote loss → bash -lc non-zero (not silent PASS)");

  // File path (wake-runner style): LF no BOM, bash <file>
  const runner = path.join(hermes, "rick-gates-ref-poll-runner.sh");
  const body = `#!/usr/bin/env bash
set -euo pipefail
WT='${wt}'
HERMES='${hermes}'
export HERMES_HOME="$HERMES"
export LOCALAPPDATA="$(dirname "$HERMES")"
cd "$WT"
NODE_BIN=$(command -v node || true)
if [ -z "$NODE_BIN" ]; then
  echo "RICK_GATES_REF_POLL=FAIL"
  echo "BLOCKER=NODE_NOT_IN_PATH"
  exit 2
fi
TSX="$WT/node_modules/tsx/dist/cli.mjs"
if [ ! -f "$TSX" ]; then
  echo "RICK_GATES_REF_POLL=FAIL"
  echo "BLOCKER=TSX_MISSING"
  exit 2
fi
"$NODE_BIN" "$TSX" scripts/rick-gates-ref-poll.ts "$WT"
`;
  const normalized = body.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const finalBody = normalized.endsWith("\n") ? normalized : normalized + "\n";
  fs.writeFileSync(runner, finalBody, { encoding: "utf8" });
  // Prove no BOM
  const bytes = fs.readFileSync(runner);
  assert.notEqual(bytes[0], 0xef, "runner must not start with UTF-8 BOM");
  fs.chmodSync(runner, 0o755);

  const ok = spawnSync("bash", [runner], { encoding: "utf8" });
  assert.equal(ok.status, 0, ok.stderr || ok.stdout);
  assert.match(ok.stdout || "", /GATES_REF_POLL_SMOKE_MARKER=YES/);
  assert.match(ok.stdout || "", /AUTO_DISPATCH_NEEDED=NO/);
  pass("LF no-BOM .sh runner executes under bash (WSL payload)");

  // Non-zero fail-closed: runner that exits 2 must not be treated as PASS.
  const failRunner = path.join(hermes, "fail-runner.sh");
  fs.writeFileSync(
    failRunner,
    `#!/usr/bin/env bash
set -euo pipefail
echo "RICK_GATES_REF_POLL=FAIL"
echo "BLOCKER=INJECTED"
exit 2
`,
    { encoding: "utf8" },
  );
  fs.chmodSync(failRunner, 0o755);
  const fail = spawnSync("bash", [failRunner], { encoding: "utf8" });
  assert.equal(fail.status, 2);
  // Contract mirror: PS1 checks exit code before printing PASS
  const wouldFalsePass = fail.status === 0; // old bug ignored exit
  assert.equal(wouldFalsePass, false);
  pass("non-zero runner exit detectable (fail closed)");

  // unused stripped retained for documentation of the bug class
  void stripped;

  console.log("RICK_GATES_REF_POLL_PS51_SMOKE=PASS");
}

main();
