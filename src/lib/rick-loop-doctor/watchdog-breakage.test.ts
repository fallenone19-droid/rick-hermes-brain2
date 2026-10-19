import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

const SCRIPT = fs.readFileSync(path.resolve(__dirname, "../../../scripts/rick-watchdog-pass.sh"), "utf8");
const fn = SCRIPT.slice(SCRIPT.indexOf("note_breakage() {"), SCRIPT.indexOf("\n}\n", SCRIPT.indexOf("note_breakage() {")) + 3);

function run(dir: string, call: string) {
  const r = spawnSync("bash", ["-c", `HERMES_DIR='${dir}'; REPO='${dir}'; ${fn}\n${call}`], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
}
const note = (dir: string) => JSON.parse(fs.readFileSync(path.join(dir, "rick-loop-doctor", "breakage.json"), "utf8"));

test("the watchdog's breakage note: written with the kind, the bad files and the time; the same cause on the same main commit is written once", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "wd-breakage-"));
  try {
    run(dir, 'note_breakage syntax "the newest loop code does not parse" "scripts/rick-loop-doctor.mts src/lib/x.ts"');
    const first = note(dir);
    assert.equal(first.kind, "syntax");
    assert.deepEqual(first.files, ["scripts/rick-loop-doctor.mts", "src/lib/x.ts"]);
    assert.ok(Number.isFinite(Date.parse(first.at)));
    // marked handled by the doctor, then the watchdog sees the same cause again: the note is not rewritten (the revert is not tried again every five minutes)
    fs.writeFileSync(path.join(dir, "rick-loop-doctor", "breakage.json"), JSON.stringify({ ...first, handled_at: "2026-10-19T12:00:00Z" }));
    run(dir, 'note_breakage syntax "the newest loop code does not parse" "scripts/rick-loop-doctor.mts src/lib/x.ts"');
    assert.equal(note(dir).handled_at, "2026-10-19T12:00:00Z");
    // a different cause is a new note
    run(dir, 'note_breakage fail-streak "the doctor failed 3 passes in a row" ""');
    const second = note(dir);
    assert.equal(second.kind, "fail-streak");
    assert.equal(second.handled_at, undefined);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("the watchdog calls note_breakage for a code that does not parse and after three failed passes, and not earlier", () => {
  assert.match(SCRIPT, /echo "DOCTOR_TREE_SYNTAX_ERROR=\$\{BADSYNTAX\} \(last good copy kept\)"\n\s*note_breakage syntax /);
  assert.match(SCRIPT, /if \[ "\$n" -ge 3 \]; then note_breakage fail-streak /);
});
