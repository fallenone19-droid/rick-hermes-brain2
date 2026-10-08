/**
 * FAC snapshot binds to Hermes AppData when present; never presents repo as live.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const FAC_ORCH = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../lib/fac-orchestrator.js",
);

describe("fac-hermes-live-bind", () => {
  let tmp;
  let prev = {};

  before(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-fac-hermes-"));
    prev = {
      HERMES_HOME: process.env.HERMES_HOME,
      LOCALAPPDATA: process.env.LOCALAPPDATA,
      RICK_CONTROLLER_USE_HERMES_STATE: process.env.RICK_CONTROLLER_USE_HERMES_STATE,
      RICK_REPO_ROOT: process.env.RICK_REPO_ROOT,
    };
  });

  after(() => {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("loadFacSnapshot reads Hermes roadmap + SELECT_NEXT phase", () => {
    const hh = path.join(tmp, "hermes");
    const repo = path.join(tmp, "repo");
    fs.mkdirSync(path.join(hh, "rick-roadmap-tasks"), { recursive: true });
    fs.mkdirSync(path.join(hh, "rick-autonomous-controller"), {
      recursive: true,
    });
    fs.mkdirSync(path.join(hh, "rick-waiting-tasks"), { recursive: true });
    fs.mkdirSync(path.join(hh, "rick-worker-jobs"), { recursive: true });
    fs.mkdirSync(path.join(hh, "rick-scheduler-events"), { recursive: true });
    fs.mkdirSync(path.join(repo, ".hermes", "development"), { recursive: true });
    // Stale/empty repo must not win
    fs.writeFileSync(
      path.join(repo, ".hermes", "development", "ROADMAP_TASKS.json"),
      JSON.stringify({ tasks: [] }),
    );
    fs.writeFileSync(
      path.join(repo, ".hermes", "development", "AUTONOMOUS_CONTROLLER.json"),
      JSON.stringify({ phase: "WAITING_HUMAN", updatedAt: "stale" }),
    );
    fs.writeFileSync(
      path.join(hh, "rick-roadmap-tasks", "ROADMAP_TASKS.json"),
      JSON.stringify({
        tasks: [
          { task_id: "rt_d1aeccb56049", state: "READY", title: "ready" },
          { task_id: "rt_blocked_1", state: "BLOCKED", title: "b1" },
          { task_id: "rt_blocked_2", state: "BLOCKED", title: "b2" },
        ],
        updated_at: "2026-10-08T21:00:00.000Z",
      }),
    );
    fs.writeFileSync(
      path.join(hh, "rick-autonomous-controller", "AUTONOMOUS_CONTROLLER.json"),
      JSON.stringify({ phase: "SELECT_NEXT", updatedAt: "2026-10-08T21:00:00.000Z" }),
    );
    fs.writeFileSync(
      path.join(hh, "rick-waiting-tasks", "WAITING_TASKS.json"),
      JSON.stringify({ tasks: [] }),
    );

    const script = `
      process.env.HERMES_HOME = ${JSON.stringify(hh)};
      process.env.RICK_REPO_ROOT = ${JSON.stringify(repo)};
      delete process.env.RICK_CONTROLLER_USE_HERMES_STATE;
      const { loadFacSnapshot } = await import(${JSON.stringify(FAC_ORCH)});
      const s = loadFacSnapshot();
      if (s.authority.source !== "HERMES_APP_DATA") throw new Error("source="+s.authority.source);
      if (s.authority.live !== true) throw new Error("not live");
      if (s.roadmap.tasks.length !== 3) throw new Error("tasks="+s.roadmap.tasks.length);
      if (s.controller.phase !== "SELECT_NEXT") throw new Error("phase="+s.controller.phase);
      console.log("FAC_HERMES_LIVE_BIND=PASS");
    `;
    const r = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", script],
      { encoding: "utf8", cwd: path.resolve(".") },
    );
    assert.equal(r.status, 0, r.stderr || r.stdout);
    assert.match(r.stdout, /FAC_HERMES_LIVE_BIND=PASS/);
  });

  it("repo fallback is labeled not live when Hermes disabled", () => {
    const repo = path.join(tmp, "repo2");
    fs.mkdirSync(path.join(repo, ".hermes", "development"), { recursive: true });
    fs.writeFileSync(
      path.join(repo, ".hermes", "development", "ROADMAP_TASKS.json"),
      JSON.stringify({ tasks: [{ task_id: "rt_repo", state: "READY" }] }),
    );
    fs.writeFileSync(
      path.join(repo, ".hermes", "development", "AUTONOMOUS_CONTROLLER.json"),
      JSON.stringify({ phase: "WAITING_HUMAN" }),
    );
    const script = `
      process.env.RICK_REPO_ROOT = ${JSON.stringify(repo)};
      process.env.HERMES_HOME = ${JSON.stringify(path.join(tmp, "nope"))};
      process.env.RICK_CONTROLLER_USE_HERMES_STATE = "0";
      const { loadFacSnapshot } = await import(${JSON.stringify(FAC_ORCH)});
      const s = loadFacSnapshot();
      if (s.authority.source !== "REPO_HERMES_FALLBACK") throw new Error("source="+s.authority.source);
      if (s.authority.live !== false) throw new Error("should not be live");
      if (!/not live/i.test(s.authority.label || "")) throw new Error("label="+s.authority.label);
      console.log("FAC_REPO_FALLBACK_LABELED=PASS");
    `;
    const r = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", script],
      { encoding: "utf8", cwd: path.resolve(".") },
    );
    assert.equal(r.status, 0, r.stderr || r.stdout);
    assert.match(r.stdout, /FAC_REPO_FALLBACK_LABELED=PASS/);
  });
});
