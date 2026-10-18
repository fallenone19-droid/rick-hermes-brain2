import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { gaveUp, inboxView, launchPass, markCleared, markStopped, writeRows } from "./stop-rows";
import { stopNoticeForLogin } from "./rick-stopped";
import { applyAppAlerts, readAppAlertInbox, writeAppAlertInbox } from "../../../scripts/rick-app-alerts.mjs";

// The doctor's own path, against a real inbox file in a temp folder: actions in, inbox rows out.
function fixture() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "rick-stop-rows-"));
  const env = { ...process.env, RICK_APP_ALERTS_FILE: path.join(dir, "inbox.json") } as NodeJS.ProcessEnv;
  const rows = () => (JSON.parse(readFileSync(env.RICK_APP_ALERTS_FILE as string, "utf8")).alerts as Array<{ id: string; kind: string; title: string; body: string }>);
  return { dir, env, rows };
}

test("spend cap: one stopped row; the same cap on the next pass changes nothing; a launch removes it and leaves one working row", () => {
  const { dir, env, rows } = fixture();
  const cap = [{ kind: "no_launch", reason: "the monthly Cursor spend cap is reached" }];
  const first = launchPass(dir, cap, env, new Date("2026-10-18T02:02:00Z"));
  assert.deepEqual(first, ["Rick stopped: The monthly Cursor spend cap is reached, so Rick cannot start new work."]);
  assert.deepEqual(rows().map((r) => [r.id, r.kind, r.title]), [["stopped:launch", "stopped", "Rick has stopped"]]);
  const rowAt = JSON.parse(readFileSync(env.RICK_APP_ALERTS_FILE as string, "utf8")).alerts[0].at;
  assert.deepEqual(launchPass(dir, cap, env, new Date("2026-10-18T02:17:00Z")), [], "nothing to say twice");
  assert.equal(JSON.parse(readFileSync(env.RICK_APP_ALERTS_FILE as string, "utf8")).alerts[0].at, rowAt, "the row was not rewritten, so its time and revision stay put");
  const back = launchPass(dir, [{ kind: "launch_next" }], env, new Date("2026-10-18T14:00:00Z"));
  assert.deepEqual(back, ["Rick is working again."]);
  assert.deepEqual(rows().map((r) => [r.id, r.kind]), [["working:rick", "working"]]);
  rmSync(dir, { recursive: true, force: true });
});

test("the cap clearing while no task is runnable (the plan says plan_tasks) still clears the stop", () => {
  const { dir, env, rows } = fixture();
  launchPass(dir, [{ kind: "no_launch", reason: "the monthly Cursor spend cap is reached" }], env);
  assert.deepEqual(launchPass(dir, [{ kind: "plan_tasks" }], env), ["Rick is working again."]);
  assert.deepEqual(rows().map((r) => r.id), ["working:rick"]);
  rmSync(dir, { recursive: true, force: true });
});

test("lost Inspector login and the launch stop are separate causes: 'working again' only after the last one clears", () => {
  const { dir, env, rows } = fixture();
  markStopped(dir, stopNoticeForLogin(), env);
  launchPass(dir, [{ kind: "no_launch", reason: "today's launch limit (10) is used up" }], env);
  assert.deepEqual(Object.keys(inboxView(dir, env)).sort(), ["stopped:launch", "stopped:login"]);
  assert.deepEqual(launchPass(dir, [{ kind: "launch_next" }], env), [], "the login cause still stands");
  assert.deepEqual(rows().map((r) => r.id), ["stopped:login"]);
  assert.deepEqual(markCleared(dir, "login", env), ["Rick is working again."]);
  assert.deepEqual(rows().map((r) => r.id), ["working:rick"]);
  rmSync(dir, { recursive: true, force: true });
});

test("the outside guard's no-progress row is cleared when Rick can launch again", () => {
  const { dir, env, rows } = fixture();
  writeGuard(dir, env);
  assert.deepEqual(launchPass(dir, [{ kind: "launch_next" }], env), ["Rick is working again."]);
  assert.deepEqual(rows().map((r) => r.id), ["working:rick"]);
  rmSync(dir, { recursive: true, force: true });
});

function writeGuard(dir: string, env: NodeJS.ProcessEnv) {
  writeAppAlertInbox(dir, applyAppAlerts(readAppAlertInbox(dir, env), [{ kind: "alert", key: "guard-no-progress", title: "Rick made no progress", message: "Rick made no progress for 3h" }]), env);
}

test("a task that gave up writes one gave-up row, and the same task again updates that row", () => {
  const { dir, env, rows } = fixture();
  assert.deepEqual(gaveUp(dir, "loop-lesson-fix-l-004", 3, env), []);
  gaveUp(dir, "loop-lesson-fix-l-004", 3, env);
  const out = rows();
  assert.equal(out.length, 1);
  assert.equal(out[0].id, "gave-up:loop-lesson-fix-l-004");
  assert.equal(out[0].body, '"loop lesson fix l 004" failed its quality check 3 times.\nOpen Approvals or Home to decide what to do next.');
  rmSync(dir, { recursive: true, force: true });
});

test("an inbox that cannot be written is reported, not thrown", () => {
  const { dir, env } = fixture();
  // The inbox's "folder" is a plain file, so the write cannot work.
  const blocker = path.join(dir, "blocker");
  writeFileSync(blocker, "x");
  const lines = markStopped(dir, stopNoticeForLogin(), { ...env, RICK_APP_ALERTS_FILE: path.join(blocker, "inbox.json") });
  assert.match(lines[0], /^App alert not written/);
  rmSync(dir, { recursive: true, force: true });
});

test("the doctor script really calls this path: the launch pass, the login stop and its recovery, and the gave-up row", () => {
  const src = readFileSync(path.join(__dirname, "../../../scripts/rick-loop-doctor.mts"), "utf8");
  assert.match(src, /stopRows\.launchPass\(hermes, actions\)/, "right after the plan, the launch pass writes 'Rick has stopped' / 'working again'");
  assert.match(src, /stopRows\.markStopped\(hermes, stopNoticeForLogin\(\)\)/);
  assert.match(src, /stopRows\.markCleared\(hermes, "login"\)/);
  assert.match(src, /stopRows\.gaveUp\(hermes, String\(action\.roadmapItem/);
  assert.doesNotMatch(src, /publishNtfy|ntfy-push\.mjs/, "no doctor message can skip the push policy through ntfy");
  const plan = src.indexOf("planDoctorPass({");
  assert.ok(plan > 0 && src.indexOf("stopRows.launchPass(hermes, actions)") > plan, "the launch pass runs after the plan");
});

test("the watchdog's shell path: a failing doctor writes ONE stopped row, a passing one clears it and leaves ONE working row", () => {
  const { dir, env, rows } = fixture();
  const sh = readFileSync(path.join(__dirname, "../../../scripts/rick-watchdog-pass.sh"), "utf8");
  const fns = sh.slice(sh.indexOf("phone_alert() {"), sh.indexOf("# A doctor left running by an earlier pass"));
  const repo = path.resolve(__dirname, "../../..");
  const run = (call: string) => spawnSync("bash", ["-c", `REPO='${repo}'; HERMES_DIR='${dir}'; ${fns}\n${call}`], { env, encoding: "utf8" });
  const failed = run('phone_alert "The loop doctor failed 2 passes in a row, so Rick is not starting or landing work.\nSecond line." doctor stopped');
  assert.match(failed.stdout, /APP_ALERT=WRITTEN key=doctor/);
  assert.deepEqual(rows().map((r) => [r.id, r.kind, r.title]), [["stopped:doctor", "stopped", "Rick has stopped"]]);
  run("phone_clear_doctor_stop");
  assert.deepEqual(rows().map((r) => [r.id, r.kind]), [["working:rick", "working"]]);
  const again = run("phone_clear_doctor_stop");
  assert.doesNotMatch(again.stdout, /CLEARED/, "nothing stopped, so nothing to clear or announce");
  assert.deepEqual(rows().map((r) => r.id), ["working:rick"]);
  // another cause still standing: no "working again"
  run('phone_alert "x\ny" doctor stopped');
  writeRows(dir, [{ kind: "stopped", key: "launch", title: "Rick has stopped", message: "a\nb" }], env);
  run("phone_clear_doctor_stop");
  assert.deepEqual(rows().map((r) => r.id).sort(), ["stopped:launch", "working:rick"], "the other stop stands; the working-again row is the earlier one, not a new announcement");
  rmSync(dir, { recursive: true, force: true });
});
