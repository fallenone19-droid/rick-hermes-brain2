import assert from "node:assert/strict";
import fs from "node:fs";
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
