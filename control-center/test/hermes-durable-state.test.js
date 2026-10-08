/**
 * Hermes durable state resolution — live AppData vs labeled repo fallback.
 */
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  resolveHermesHome,
  preferHermesDurableState,
  durableRoots,
  DEFAULT_WINDOWS_HERMES_WSL_MOUNT,
} from "../lib/hermes-durable-state.js";

describe("hermes-durable-state", () => {
  let tmp;
  let prev = {};

  before(() => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rick-hermes-durable-"));
    prev = {
      HERMES_HOME: process.env.HERMES_HOME,
      LOCALAPPDATA: process.env.LOCALAPPDATA,
      RICK_CONTROLLER_USE_HERMES_STATE: process.env.RICK_CONTROLLER_USE_HERMES_STATE,
      RICK_WINDOWS_HERMES_WSL_MOUNT: process.env.RICK_WINDOWS_HERMES_WSL_MOUNT,
    };
  });

  after(() => {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  it("prefers HERMES_HOME when set", () => {
    const hh = path.join(tmp, "hermes-a");
    fs.mkdirSync(hh);
    const got = resolveHermesHome({
      env: { HERMES_HOME: hh, LOCALAPPDATA: path.join(tmp, "Local") },
    });
    assert.equal(got, path.resolve(hh));
  });

  it("uses LOCALAPPDATA/hermes when HERMES_HOME unset", () => {
    const local = path.join(tmp, "LocalB");
    const got = resolveHermesHome({
      env: { LOCALAPPDATA: local },
    });
    assert.equal(got, path.resolve(path.join(local, "hermes")));
  });

  it("defaults to WSL AppData mount on non-win32 when env unset", () => {
    const got = resolveHermesHome({
      env: {},
      platform: "linux",
    });
    assert.equal(got, path.resolve(DEFAULT_WINDOWS_HERMES_WSL_MOUNT));
  });

  it("preferHermesDurableState true when directory exists (no flag required)", () => {
    const hh = path.join(tmp, "hermes-live");
    fs.mkdirSync(hh);
    assert.equal(
      preferHermesDurableState(hh, { env: {} }),
      true,
    );
  });

  it("preferHermesDurableState false when RICK_CONTROLLER_USE_HERMES_STATE=0", () => {
    const hh = path.join(tmp, "hermes-off");
    fs.mkdirSync(hh);
    assert.equal(
      preferHermesDurableState(hh, {
        env: { RICK_CONTROLLER_USE_HERMES_STATE: "0" },
      }),
      false,
    );
  });

  it("durableRoots returns HERMES_APP_DATA only when Hermes exists", () => {
    const hh = path.join(tmp, "hermes-roots");
    fs.mkdirSync(hh);
    const roots = durableRoots({
      env: { HERMES_HOME: hh },
      existsSync: (p) => p === hh || fs.existsSync(p),
      statSync: (p) => fs.statSync(p),
    });
    assert.equal(roots.length, 1);
    assert.equal(roots[0].kind, "HERMES_APP_DATA");
    assert.equal(roots[0].live, true);
    assert.match(roots[0].roadmap, /rick-roadmap-tasks/);
  });

  it("durableRoots returns labeled REPO fallback when Hermes missing", () => {
    const roots = durableRoots({
      env: {
        HERMES_HOME: path.join(tmp, "missing-hermes"),
        RICK_CONTROLLER_USE_HERMES_STATE: "0",
      },
      repoRoot: path.join(tmp, "repo"),
    });
    assert.equal(roots.length, 1);
    assert.equal(roots[0].kind, "REPO_HERMES_FALLBACK");
    assert.equal(roots[0].live, false);
    assert.match(roots[0].label, /not live/i);
  });
});
