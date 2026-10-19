import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

// 547 added rick-market-report.mts to RICK_INSTRUCTION_SCRIPTS.txt but not to the install lists,
// so every install after it was BLOCKED (INSTRUCTION_SCRIPT_NOT_INSTALLED) and nothing reached the PC.
test("every script Michael is told to run exists, and the canonical sync adds the instruction list itself", () => {
  const names = read("scripts/RICK_INSTRUCTION_SCRIPTS.txt")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
  assert.ok(names.length > 10);
  const sync = read("scripts/sync-hermes.ps1");
  const canonical = read("scripts/rick-canonical-sync.ps1");
  for (const name of names) {
    assert.ok(fs.existsSync(path.join(root, "scripts", name)), `${name} is listed but missing from scripts/`);
  }
  // Workers may not edit rick-canonical-sync.ps1 (loop file). The export step adds every name in the instruction list by itself,
  // so a new entry in RICK_INSTRUCTION_SCRIPTS.txt alone is enough.
  assert.match(canonical, /RICK_INSTRUCTION_SCRIPTS\.txt/);
  assert.match(canonical, /Invoke-RickReconcileStaging/);
});

// 560 added a script to RICK_INSTRUCTION_SCRIPTS.txt only. The installer's own copy list ($hermesPollPack) did not
// have it, so the install was BLOCKED (INSTRUCTION_SCRIPT_NOT_INSTALLED, CANONICAL_SYNC_FAILED exit=1) even after 552
// fixed staging. The installer now adds every name in the instruction list to its copy list, so this can't happen again.
test("sync-hermes.ps1 copies every script in RICK_INSTRUCTION_SCRIPTS.txt, not only its built-in list", () => {
  const sync = read("scripts/sync-hermes.ps1");
  const packAt = sync.indexOf("$hermesPollPack = @(");
  const loopAt = sync.indexOf("foreach ($packName in $hermesPollPack)");
  const extendAt = sync.indexOf("$hermesPollPack += $packExtra");
  assert.ok(packAt > 0 && loopAt > packAt, "could not find the poll pack and its copy loop");
  assert.ok(extendAt > packAt && extendAt < loopAt, "the copy list must be extended from RICK_INSTRUCTION_SCRIPTS.txt before the copy loop");
  const between = sync.slice(packAt, loopAt);
  assert.ok(between.includes("RICK_INSTRUCTION_SCRIPTS.txt"), "the extension must read RICK_INSTRUCTION_SCRIPTS.txt");
});

// L-013 (second half), run for real: the installer's own block that extends its copy list from the target commit's instruction list is taken out of
// scripts/sync-hermes.ps1 (between two stable markers) and RUN in PowerShell against a temporary instruction list.
const hasPowerShell = spawnSync("powershell.exe", ["-NoProfile", "-Command", "1"], { encoding: "utf8" }).status === 0;
const WIN_TMP = process.env.RICK_SMOKE_WIN_TMP || "/mnt/c/Users/falle/AppData/Local/Temp";

function runPackBlock(listLines: string[], builtIn: string[]): string[] {
  const sync = read("scripts/sync-hermes.ps1");
  const start = sync.indexOf('$instructionListForPack = Join-Path $SourceRoot "scripts\\RICK_INSTRUCTION_SCRIPTS.txt"');
  const end = sync.indexOf("# Always refresh from the canonical source.", start);
  assert.ok(start > 0 && end > start, "could not find the installer's instruction-list block");
  const block = sync.slice(start, end);
  const dir = fs.mkdtempSync(path.join(WIN_TMP, "l013-pack-"));
  try {
    fs.mkdirSync(path.join(dir, "scripts"), { recursive: true });
    fs.writeFileSync(path.join(dir, "scripts", "RICK_INSTRUCTION_SCRIPTS.txt"), listLines.join("\r\n") + "\r\n");
    const winDir = spawnSync("wslpath", ["-w", dir], { encoding: "utf8" }).stdout.trim();
    const script = `$SourceRoot = '${winDir}'\n$hermesPollPack = @(${builtIn.map((n) => `'${n}'`).join(",")})\n${block}\n$hermesPollPack -join '|'\n`;
    const file = path.join(dir, "run.ps1");
    fs.writeFileSync(file, script);
    const r = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", spawnSync("wslpath", ["-w", file], { encoding: "utf8" }).stdout.trim()], { encoding: "utf8", timeout: 60_000 });
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
    return r.stdout.trim().split("\n").pop()!.trim().split("|");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("L-013: a script named ONLY in the target's instruction list is added to the installer's copy list (run in PowerShell)", { skip: !hasPowerShell }, () => {
  const pack = runPackBlock(["# a comment", "old-tool.ps1", "dummy-new-tool.ps1", "", "  spaced-tool.mts  "], ["old-tool.ps1"]);
  assert.deepEqual(pack, ["old-tool.ps1", "dummy-new-tool.ps1", "spaced-tool.mts"], "new names added once, in order; the comment and blank lines are ignored; the built-in name is not repeated");
});

test("L-013: names that are not plain file names are never added (absolute, parent, subfolder, backslash)", { skip: !hasPowerShell }, () => {
  const pack = runPackBlock(["/etc/passwd", "../outside.ps1", "sub/tool.ps1", "sub\\tool.ps1", "C:\\x.ps1", "good-tool.ps1"], ["old-tool.ps1"]);
  assert.deepEqual(pack, ["old-tool.ps1", "good-tool.ps1"]);
});

test("L-013: the block is still reached before the copy loop that installs the pack (order, with the extension executed above)", () => {
  const sync = read("scripts/sync-hermes.ps1");
  assert.ok(sync.indexOf('$instructionListForPack = Join-Path') < sync.indexOf("foreach ($packName in $hermesPollPack)"));
});
