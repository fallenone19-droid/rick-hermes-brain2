/** The recorded dependency scan of mini-swe-agent (rick/toolkit/code-mini/dependency-licenses.json) agrees with the pin, the license rule and the asset record. */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import os from "node:os";
import { classifyLicense } from "../rick-asset-library/license-policy";
import { buildScan, classifyPackage, readVenvPackages, type VenvPackage } from "./code-mini-licenses";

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

test("the stored verdict of every package is what the license rule itself says about its declared license", () => {
  for (const p of scan.packages) {
    const verdict = classifyLicense(p.declared);
    assert.notEqual(verdict, "disallowed", `${p.name} ${p.version} declares ${p.declared}, which the license rule refuses`);
    assert.equal(verdict, p.policy, `${p.name} ${p.version}: declared "${p.declared}" is ${verdict} under the license rule but the file says ${p.policy}`);
  }
  const worked: Record<string, number> = {};
  for (const p of scan.packages) worked[classifyLicense(p.declared)] = (worked[classifyLicense(p.declared)] ?? 0) + 1;
  assert.deepEqual(scan.counts, worked, "the counts in the file match the counts the license rule gives");
});

test("every package the policy does not list by name, and every MPL-2.0 one, is named in the asset record", () => {
  assert.equal(record.licenseName, "MIT");
  const named = scan.packages.filter((p) => p.policy === "unknown" || p.policy === "allowed_unmodified");
  assert.ok(named.length > 0);
  for (const p of named) assert.ok(record.notes.includes(p.name), `${p.name} (${p.declared}) is not named in the ast_tk_mini_swe_agent notes`);
});

const pkg = (name: string, o: Partial<VenvPackage> = {}): VenvPackage => ({ name, version: "1.0", licenseExpression: "", classifiers: [], license: "", ...o });

test("a package is classified by the best wording it declares, and one with no license is unknown, never allowed", () => {
  assert.equal(classifyPackage(pkg("a", { licenseExpression: "MIT" })).policy, "allowed");
  assert.equal(classifyPackage(pkg("b", { classifiers: ["MIT License"] })).policy, "allowed");
  assert.equal(classifyPackage(pkg("c", { licenseExpression: "GPL-3.0-only" })).policy, "disallowed");
  assert.equal(classifyPackage(pkg("d", { license: "GNU Lesser General Public License v3" })).policy, "disallowed");
  assert.equal(classifyPackage(pkg("e", { licenseExpression: "MPL-2.0" })).policy, "allowed_unmodified");
  assert.deepEqual(classifyPackage(pkg("f")), { name: "f", version: "1.0", declared: "(none declared)", policy: "unknown" });
  const scan = buildScan([pkg("a", { licenseExpression: "MIT" }), pkg("c", { licenseExpression: "GPL-3.0-only" })], { engine: "x==1", venv: "v", generated: "2026-10-26" });
  assert.deepEqual(scan.counts, { allowed: 1, disallowed: 1 });
});

const venv = path.join(os.homedir(), ".rick-toolkit", "venvs", "code-mini");
test("the committed scan matches the packages installed in the code-mini venv right now (skipped where the venv is not installed)", { skip: !fs.existsSync(path.join(venv, "bin", "python")) }, () => {
  const live = readVenvPackages(venv).map(classifyPackage);
  assert.deepEqual(live, scan.packages, "the venv changed: run `npx tsx scripts/rick-toolkit-export-licenses.mts`, read the unknown rows, and update the asset record");
});
