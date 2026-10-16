import assert from "node:assert/strict";
import test from "node:test";
import { describeClash, effectiveCaps, nightLaunchFilter, withoutSharedFiles, type NightClash, nightModeNow, nightShiftCaps, type NightShiftConfig } from "./night-shift";
import { DOCTOR_DAILY_LAUNCH_CAP, DOCTOR_WAITING_GATE_CAP, approvedGatesAwaitingLand, planDoctorPass } from "./decide";

const on: NightShiftConfig = { enabled: true, quietStartHour: 22, reportHour: 8, timezone: "America/New_York", waitingGateCap: 12, dailyLaunchCap: 20 };
const off: NightShiftConfig = { ...on, enabled: false };
const NIGHT = new Date("2026-10-14T06:00:00Z"); // 02:00 local
const DAY = new Date("2026-10-14T18:00:00Z"); // 14:00 local

test("switched off: nothing changes, day or night", () => {
  assert.equal(nightModeNow(off, NIGHT), false);
  assert.equal(nightShiftCaps(off, NIGHT), undefined);
  assert.equal(nightShiftCaps(off, DAY), undefined);
});

test("switched on: more gates may wait only during the quiet hours; the launch limit follows the settings", () => {
  assert.equal(nightModeNow(on, NIGHT), true);
  assert.equal(nightModeNow(on, DAY), false);
  assert.deepEqual(nightShiftCaps(on, NIGHT), { dailyLaunch: 20, waitingGate: 12 });
  assert.deepEqual(nightShiftCaps(on, DAY), { dailyLaunch: 20, waitingGate: DOCTOR_WAITING_GATE_CAP });
});

function plan(waiting: number, launches: number, caps?: { dailyLaunch: number; waitingGate: number }) {
  return planDoctorPass({
    now: NIGHT,
    jobs: [],
    runnableTaskCount: 3,
    waitingGateCount: waiting,
    launchesToday: launches,
    lastProgressAt: NIGHT.toISOString(),
    idleAlertOpen: false,
    heals: [],
    caps,
  }).map((a) => a.kind);
}

test("the doctor keeps launching overnight past 3 waiting gates, but only while night shift is on", () => {
  assert.ok(!plan(DOCTOR_WAITING_GATE_CAP, 0).includes("launch_next"), "built-in cap of 3 waiting gates");
  assert.ok(plan(DOCTOR_WAITING_GATE_CAP, 0, nightShiftCaps(on, NIGHT)).includes("launch_next"));
  assert.ok(!plan(12, 0, nightShiftCaps(on, NIGHT)).includes("launch_next"), "stops at the night cap");
  assert.ok(!plan(0, DOCTOR_DAILY_LAUNCH_CAP).includes("launch_next"), "10 launches a day by default");
  assert.ok(plan(0, DOCTOR_DAILY_LAUNCH_CAP, nightShiftCaps(on, NIGHT)).includes("launch_next"), "raised by the settings");
  assert.ok(!plan(0, on.dailyLaunchCap, nightShiftCaps(on, NIGHT)).includes("launch_next"), "stops at the configured daily cap");
});

test("overnight a task starts only if its files cannot clash with work that is running or waiting", () => {
  const filter = nightLaunchFilter(["app-in-app-alerts"]);
  // app-update-check-proof touches app-api.js and the Android folder, like app-in-app-alerts: clash
  assert.equal(filter({ roadmap_item: "app-update-check-proof" }), false);
  // ntfy-phone shares scripts with app-in-app-alerts: clash
  assert.equal(filter({ roadmap_item: "ntfy-phone" }), false);
  // cc-bak-cleanup touches only its own scripts: fine
  assert.equal(filter({ roadmap_item: "cc-bak-cleanup" }), true);
  // the same item is never started twice
  assert.equal(filter({ roadmap_item: "app-in-app-alerts" }), false);
  // a task whose files are not listed cannot be shown to clash, so it starts (it used to block everything)
  assert.equal(filter({ roadmap_item: "michael-income-coloring-book-pipeline-55465c" }), true);
  // nothing open: everything is allowed
  assert.equal(nightLaunchFilter([])({ roadmap_item: "michael-income-coloring-book-pipeline-55465c" }), true);
  assert.equal(nightLaunchFilter(["", ""])({ roadmap_item: "anything" }), true);
});

test("approved gates land oldest first, so a morning bulk approval lands in the order the work was built", () => {
  const rows = [
    { gate_id: "dhg_00000000000000c3", status: "APPROVED", created_at: "2026-10-14T05:00:00Z" },
    { gate_id: "dhg_00000000000000a1", status: "APPROVED", created_at: "2026-10-14T03:00:00Z" },
    { gate_id: "dhg_00000000000000b2", status: "APPROVED", created_at: "2026-10-14T04:00:00Z" },
    { gate_id: "dhg_00000000000000d4", status: "PENDING", created_at: "2026-10-14T01:00:00Z" },
  ] as never[];
  assert.deepEqual(approvedGatesAwaitingLand(rows).map((g) => g.gate_id), ["dhg_00000000000000a1", "dhg_00000000000000b2", "dhg_00000000000000c3"]);
});

test("reports name the caps in force: the settings when on (20, not the built-in 10), the constants when off", () => {
  assert.deepEqual(effectiveCaps(on, DAY), { dailyLaunch: 20, waitingGate: DOCTOR_WAITING_GATE_CAP });
  assert.deepEqual(effectiveCaps(on, NIGHT), { dailyLaunch: 20, waitingGate: 12 });
  assert.deepEqual(effectiveCaps(off, DAY), { dailyLaunch: DOCTOR_DAILY_LAUNCH_CAP, waitingGate: DOCTOR_WAITING_GATE_CAP });
});

test("shared files never clash, and each refusal says which open work and which files caused it", () => {
  const clashes: NightClash[] = [];
  // an open gate whose real changes are package.json, the handoff and one Android file
  const filter = nightLaunchFilter(
    [{ roadmapItem: "some-income-item", pr: 631, files: ["package.json", "rick/reviews/control-center/RICK_HANDOFF__CURRENT.md", "AGENTS.md", "scripts/ntfy-push.mjs"] }],
    (c) => clashes.push(c),
  );
  // ntfy-phone touches scripts/ntfy-push.mjs: a real clash, named
  assert.equal(filter({ roadmap_item: "ntfy-phone" }), false);
  assert.equal(clashes.length, 1);
  assert.equal(clashes[0].byPr, 631);
  assert.deepEqual(clashes[0].files, ["scripts/ntfy-push.mjs"]);
  assert.match(describeClash(clashes[0]), /ntfy-phone waits for PR 631 some-income-item: both touch scripts\/ntfy-push\.mjs/);
  // cc-bak-cleanup shares nothing: starts
  assert.equal(filter({ roadmap_item: "cc-bak-cleanup" }), true);
  // an open gate that only changed shared files blocks nothing
  const onlyShared = nightLaunchFilter([{ roadmapItem: "x", pr: 1, files: ["package.json", "lessons/LESSONS.md"] }]);
  assert.equal(onlyShared({ roadmap_item: "ntfy-phone" }), true);
  assert.deepEqual(withoutSharedFiles(["./package.json", "src/a.ts", "AGENTS.md"]), ["src/a.ts"]);
  // the same item is named in the log
  const same: NightClash[] = [];
  assert.equal(nightLaunchFilter([{ roadmapItem: "y", pr: 9 }], (c) => same.push(c))({ roadmap_item: "y" }), false);
  assert.match(describeClash(same[0]), /y is already open \(PR 9 y\)/);
});
