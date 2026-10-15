import assert from "node:assert/strict";
import test from "node:test";
import { effectiveCaps, nightLaunchFilter, nightModeNow, nightShiftCaps, type NightShiftConfig } from "./night-shift";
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
  // a task whose files are not listed counts as touching everything while anything is open
  assert.equal(filter({ roadmap_item: "michael-income-coloring-book-pipeline-55465c" }), false);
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
