import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { withTestServer, httpRequest } from "./helpers.js";
import { homePayload, updateOffer } from "../lib/app-api.js";

test("app login returns a bearer token and home refuses a missing token", async () => {
    await withTestServer(async ({ base }) => {
    const denied = await httpRequest(base, "GET", "/api/app/v1/home");
    assert.equal(denied.status, 401);
    const login = await httpRequest(base, "POST", "/api/app/v1/login", {
      headers: { "content-type": "application/json" },
      body: { password: "test-password-ok" },
    });
    assert.equal(login.status, 200);
    assert.equal(typeof login.json.token, "string");
    const home = await httpRequest(base, "GET", "/api/app/v1/home", {
      headers: { authorization: `Bearer ${login.json.token}` },
    });
    assert.equal(home.status, 200);
    assert.equal(typeof home.json.worker, "string");
    assert.equal(typeof home.json.invariant, "string");
  });
});

test("home payload stays in plain sentences", () => {
  const dir = path.join("/tmp", `rick-app-snap-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "SNAPSHOT.json");
  writeFileSync(
    file,
    JSON.stringify({
      jobs: [{ roadmap_item: "page-audit", state: "SUCCEEDED", finished_at: "2026-10-11T00:00:00Z" }],
      handoff: { pr: "506" },
    }),
  );
  const home = homePayload({ RICK_LINUX_MIRROR_SNAPSHOT: file, HERMES_HOME: dir });
  assert.match(home.worker, /Nothing is running/);
  assert.match(home.lastLand, /page audit landed/);
  assert.equal(home.invariantOk, true);
});

test("update offer only names a newer signed apk", () => {
  const dir = path.join("/tmp", `rick-app-apk-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, "Rick-1.apk"), "one");
  writeFileSync(path.join(dir, "Rick-2.apk"), "two");
  const newer = updateOffer(1, { RICK_APP_RELEASE_DIR: dir });
  assert.equal(newer.updateAvailable, true);
  assert.equal(newer.versionCode, 2);
  assert.equal(newer.sha256.length, 64);
  const current = updateOffer(2, { RICK_APP_RELEASE_DIR: dir });
  assert.equal(current.updateAvailable, false);
});
