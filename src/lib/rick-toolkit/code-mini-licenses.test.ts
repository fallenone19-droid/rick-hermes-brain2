/** The recorded dependency scan of mini-swe-agent (rick/toolkit/code-mini/dependency-licenses.json) agrees with the pin, the license rule and the asset record. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const read = (rel: string) => fs.readFileSync(path.join(repoRoot, rel), "utf8");
const scan = JSON.parse(read("rick/toolkit/code-mini/dependency-licenses.json")) as { packages: Array<{ name: string; version: string; declared: string; policy: string }>; counts: Record<string, number> };
const assets = JSON.parse(read("rick/toolkit/ASSETS.json")) as { assets: Array<{ assetId: string; licenseName: string; notes: string }> };
const record = assets.assets.find((a) => a.assetId === "ast_tk_mini_swe_agent")!;

test("the recorded scan lists the pinned engine and no package the license rule refuses", () => {
  const pin = /^mini-swe-agent==(\S+)/m.exec(read("rick/toolkit/code-mini/requirements.txt"))?.[1];
  assert.ok(pin, "requirements.txt pins mini-swe-agent");
  const engine = scan.packages.find((p) => p.name.toLowerCase().replace(/_/g, "-") === "mini-swe-agent");
  assert.equal(engine?.version, pin);
  assert.deepEqual(scan.packages.filter((p) => p.policy === "disallowed"), []);
  assert.equal(Object.values(scan.counts).reduce((a, b) => a + b, 0), scan.packages.length);
});

test("every package the policy does not list by name, and every MPL-2.0 one, is named in the asset record", () => {
  assert.equal(record.licenseName, "MIT");
  const named = scan.packages.filter((p) => p.policy === "unknown" || p.policy === "allowed_unmodified");
  assert.ok(named.length > 0);
  for (const p of named) assert.ok(record.notes.includes(p.name), `${p.name} (${p.declared}) is not named in the ast_tk_mini_swe_agent notes`);
});
