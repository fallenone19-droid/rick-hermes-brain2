/**
 * L-018: a new control-center folder never reached the PC ("Cannot find module ... control-center"), because the canonical export ships an allowlist only. Locked here: every
 * file the Command Center loads at run time (followed from server.js through relative require/import) is inside that allowlist, so a new folder or script that the
 * server needs cannot be added without the export list knowing about it.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const sync = fs.readFileSync(path.join(root, "scripts", "rick-canonical-sync.ps1"), "utf8");
const block = sync.slice(sync.indexOf("$archivePaths = @("));
const allow = [...block.slice(0, block.indexOf(")\n")).matchAll(/^\s*"([^"]+)",?\s*$/gm)].map((m) => m[1]!);

/**
 * Found while writing this lock: control-center/lib/etsy-shop-sync.js loads control-deck/lib/... which is neither exported nor installed (the installer copies only the
 * control-center folder). It runs only when the "merch_store" source is CONNECTED (Etsy), which it is not. Listed so it is visible; fixing it needs the installer too.
 * When the allowlist and installer learn control-deck, delete this list (the test below fails if an entry is no longer a gap).
 */
const KNOWN_GAPS = ["control-deck/lib/connectors/etsy.js", "control-deck/lib/connectors/http-safe.js", "control-deck/lib/connectors/types.js", "control-deck/lib/security.js"];

const covered = (rel: string) => allow.some((a) => rel === a || rel.startsWith(`${a}/`));

function resolveRel(from: string, spec: string): string | null {
  const base = path.resolve(path.dirname(from), spec);
  for (const c of [base, `${base}.js`, `${base}.mjs`, `${base}.json`, path.join(base, "index.js")]) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  return null;
}

function runtimeFiles(entry: string): Set<string> {
  const seen = new Set<string>();
  const todo = [entry];
  while (todo.length) {
    const file = todo.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    if (!/\.(m?js)$/.test(file)) continue;
    const text = fs.readFileSync(file, "utf8");
    for (const m of text.matchAll(/(?:require\(\s*|from\s+|import\(\s*|import\s+)["'](\.{1,2}\/[^"']+)["']/g)) {
      const next = resolveRel(file, m[1]!);
      if (next) todo.push(next);
    }
  }
  return seen;
}

test("the export allowlist is read from the real bootstrapper (the test cannot pass on an empty list)", () => {
  assert.ok(allow.length > 20, `found ${allow.length} entries`);
  assert.ok(allow.includes("control-center/lib") && allow.includes("control-center/server.js"));
});

test("every file the Command Center server loads at run time is in the export allowlist (L-018)", () => {
  const files = [...runtimeFiles(path.join(root, "control-center", "server.js"))].map((f) => path.relative(root, f).split(path.sep).join("/"));
  assert.ok(files.length > 20, `followed ${files.length} files`);
  const missing = files.filter((f) => !covered(f) && !KNOWN_GAPS.includes(f));
  assert.deepEqual(missing, [], `the PC would not receive: ${missing.join(", ")}. Put new code under control-center/lib, or add the path to $archivePaths in scripts/rick-canonical-sync.ps1`);
});

test("every known gap is still a gap (the list only shrinks)", () => {
  const files = [...runtimeFiles(path.join(root, "control-center", "server.js"))].map((f) => path.relative(root, f).split(path.sep).join("/"));
  for (const gap of KNOWN_GAPS) {
    assert.ok(files.includes(gap), `${gap} is no longer loaded by the server: remove it from KNOWN_GAPS`);
    assert.equal(covered(gap), false, `${gap} is now exported: remove it from KNOWN_GAPS`);
  }
});

test("the check itself sees a file outside the allowlist (a new folder next to lib is not covered)", () => {
  assert.equal(covered("control-center/lib/new.js"), true);
  assert.equal(covered("control-center/extras/new.js"), false);
  assert.equal(covered("control-center/test/other.test.js"), false);
});
