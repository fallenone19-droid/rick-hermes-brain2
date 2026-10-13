import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

// 547 added rick-market-report.mts to RICK_INSTRUCTION_SCRIPTS.txt but not to the install lists,
// so every install after it was BLOCKED (INSTRUCTION_SCRIPT_NOT_INSTALLED) and nothing reached the PC.
test("every script Michael is told to run is in the install list and in the canonical sync export", () => {
  const names = read("scripts/RICK_INSTRUCTION_SCRIPTS.txt")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
  assert.ok(names.length > 10);
  const sync = read("scripts/sync-hermes.ps1");
  const canonical = read("scripts/rick-canonical-sync.ps1");
  for (const name of names) {
    assert.ok(fs.existsSync(path.join(root, "scripts", name)), `${name} is listed but missing from scripts/`);
    assert.ok(sync.includes(`"${name}"`), `${name} is in RICK_INSTRUCTION_SCRIPTS.txt but not in sync-hermes.ps1's install list`);
    assert.ok(canonical.includes(`"scripts/${name}"`), `${name} is in RICK_INSTRUCTION_SCRIPTS.txt but not in rick-canonical-sync.ps1's export list`);
  }
});
