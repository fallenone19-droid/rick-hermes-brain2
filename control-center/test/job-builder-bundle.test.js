// The live Control Center only gets control-center/ copied to it, so Job builds run from two bundled files in
// lib/job-builder-bundle/. This keeps them honest: current with the TypeScript they came from, and runnable on
// plain node with nothing else around (no src/, no tsx, no node_modules), which is exactly what live Rick has.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const bundleDir = path.join(repo, "control-center", "lib", "job-builder-bundle");

describe("job builder bundle (what live Rick runs)", () => {
  it("is current with the TypeScript it was built from (rebuild with: node scripts/build-job-builder-bundle.mjs)", async () => {
    const { buildJobBuilderBundles } = await import(pathToFileURL(path.join(repo, "scripts", "build-job-builder-bundle.mjs")).href);
    const fresh = await buildJobBuilderBundles();
    for (const [name, text] of Object.entries(fresh)) {
      assert.equal(fs.readFileSync(path.join(bundleDir, name), "utf8"), text, `${name} is stale: run node scripts/build-job-builder-bundle.mjs and commit it`);
    }
  });

  it("runs on plain node from an empty folder and answers with its one JSON line (no src, no tsx, no node_modules)", () => {
    const lone = fs.mkdtempSync(path.join(os.tmpdir(), "jbb-lone-"));
    try {
      for (const name of ["run.mjs", "preview.mjs"]) fs.copyFileSync(path.join(bundleDir, name), path.join(lone, name));
      for (const [name, args] of [["run.mjs", ["--instruction", "x"]], ["preview.mjs", []]]) {
        const r = spawnSync(process.execPath, [path.join(lone, name), "--repo-path", path.join(lone, "nope"), "--jobs-repo-root", path.join(lone, "roots"), ...args], {
          encoding: "utf8", env: { PATH: process.env.PATH, OLLAMA_API_KEY: "" }, timeout: 30_000,
        });
        const line = r.stdout.trim().split("\n").pop();
        const parsed = JSON.parse(line);
        assert.equal(parsed.ok, false, `${name}: a job path that does not exist must be refused`);
        assert.doesNotMatch(String(parsed.detail ?? ""), /Cannot find module|ERR_MODULE_NOT_FOUND/, `${name} depends on something not shipped`);
        assert.doesNotMatch(r.stderr, /Cannot find module|ERR_MODULE_NOT_FOUND/, `${name} depends on something not shipped`);
      }
    } finally {
      fs.rmSync(lone, { recursive: true, force: true });
    }
  });
});
