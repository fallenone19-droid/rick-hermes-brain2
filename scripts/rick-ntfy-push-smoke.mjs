import assert from "node:assert/strict";
import {
  approvalText,
  assertOpenActionOnly,
  buildTestPush,
  detectProblems,
  discordMessageUrl,
  emptyNtfyState,
  openUrlForGate,
  phoneApprovalsUrl,
  planNtfy,
  publishNtfy,
} from "./ntfy-push.mjs";

const now = new Date("2026-10-10T20:00:00.000Z");
const gate = {
  gate_id: "dhg_b5abe5cf2a5e7735",
  status: "PENDING",
  pr_number: 484,
  roadmap_item: "income-audit-market-analysis",
  human_gate_channel_id: "1555002829209600060",
  discord_message_id: "1558619000000000000",
  created_at: "2026-10-10T19:00:00.000Z",
};
const snapshot = {
  identityState: "ACTIVE_VERIFIED_CURRENT",
  identityUpdatedAt: "2026-10-10T19:50:00.000Z",
  gates: [gate],
  jobs: [],
  lastActivityAt: "2026-10-10T19:50:00.000Z",
  ccListening: true,
  ccUpdatedAt: "2026-10-10T19:59:00.000Z",
  guildId: "1000000000000000001",
  publishToken: "ntfy-test-token-not-real",
  timeZone: "America/New_York",
};

assert.equal(
  approvalText(gate),
  "Rick needs you to approve: pull request 484, income-audit-market-analysis",
);
const url = discordMessageUrl(snapshot.guildId, gate.human_gate_channel_id, gate.discord_message_id);
assert.equal(openUrlForGate(gate, snapshot), url);
assert.equal(phoneApprovalsUrl("http://127.0.0.1:8788"), "");
assert.equal(phoneApprovalsUrl("http://100.107.13.126:8788"), "http://100.107.13.126:8788/approvals");
assert.equal(phoneApprovalsUrl("http://8.8.8.8:8788"), "");
assert.equal(
  openUrlForGate(gate, { ...snapshot, phoneOrigin: "https://rick-pc.tailnet.ts.net" }),
  "https://rick-pc.tailnet.ts.net/approvals",
);

const first = planNtfy(snapshot, emptyNtfyState(), now);
assert.equal(first.sends.length, 1);
assert.equal(first.sends[0].kind, "approval");
assert.equal(first.sends[0].actions[0].action, "view");
assert.equal(first.sends[0].actions[0].label, "Open");
assert.equal(first.sends[0].actions[0].url, url);
assertOpenActionOnly(first.sends[0].actions[0], snapshot.publishToken);
assert.doesNotMatch(first.sends[0].actionsHeader, /approve|deny|token/i);

const ten = new Date(now.getTime() + 10 * 60 * 1000);
const again = planNtfy(
  { ...snapshot, ccUpdatedAt: ten.toISOString(), lastActivityAt: ten.toISOString() },
  first.state,
  ten,
);
assert.equal(again.sends.length, 0);
const thirty = new Date(now.getTime() + 30 * 60 * 1000);
// One push per item, never repeated: no reminder after 30 minutes, nor ever.
let state = first.state;
for (let i = 0; i < 6; i += 1) {
  const nextAt = new Date(thirty.getTime() + i * 30 * 60 * 1000);
  const step = planNtfy(
    { ...snapshot, ccUpdatedAt: nextAt.toISOString(), lastActivityAt: nextAt.toISOString() },
    state,
    nextAt,
  );
  assert.equal(step.sends.filter((s) => s.kind === "reminder" || s.kind === "approval").length, 0);
  state = step.state;
}
assert.equal(state.approvals[gate.gate_id].reminders, 0);
assert.equal(approvalText(gate, true).startsWith("Still waiting."), true, "the old wording helper is unchanged; nothing calls it for a push");

const stuck = detectProblems(
  {
    ...snapshot,
    identityState: "INSTALLED_PENDING_VERIFICATION",
    identityUpdatedAt: "2026-10-10T19:00:00.000Z",
    gates: [{ ...gate, discord_message_id: null, created_at: "2026-10-10T19:40:00.000Z" }],
    jobs: [{ worker_job_id: "wj_1", roadmap_item: "income-audit", state: "RUNNING", started_at: "2026-10-10T17:00:00.000Z" }],
    lastActivityAt: "2026-10-10T16:00:00.000Z",
    ccListening: false,
    ccUpdatedAt: "2026-10-10T19:00:00.000Z",
  },
  now,
);
const keys = stuck.map((p) => p.key);
assert.ok(!keys.includes("identity-stuck"), "Discord is retired: no Discord alerts");
assert.ok(!keys.some((k) => k.startsWith("gate-not-posted")), "Discord is retired: no 'not posted to Discord' alert");
assert.ok(keys.includes("worker-stuck:wj_1"));
assert.ok(keys.includes("no-activity"));
assert.ok(keys.includes("cc-down"));

const alertSnap = {
  ...snapshot,
  ccListening: false,
  ccUpdatedAt: "2026-10-10T19:00:00.000Z",
  gates: [],
};
const alertOnce = planNtfy(alertSnap, emptyNtfyState(), now);
assert.equal(alertOnce.sends.filter((s) => s.kind === "alert").length, 0);
const alerted = planNtfy(alertSnap, alertOnce.state, now);
assert.equal(alerted.sends.filter((s) => s.kind === "alert").length, 1);
const flicker = planNtfy({ ...snapshot, gates: [] }, alerted.state, now);
assert.equal(flicker.sends.filter((s) => s.kind === "resolve").length, 0);
const recovered = planNtfy({ ...snapshot, gates: [] }, flicker.state, now);
assert.equal(recovered.sends.filter((s) => s.kind === "recovered").length, 0, "no 'recovered' row any more");
assert.deepEqual(recovered.sends.find((s) => s.kind === "resolve"), { kind: "resolve", id: "alert:cc-down" });
const quietNight = new Date("2026-10-11T03:30:00.000Z");
const nightJob = {
  worker_job_id: "wj_night",
  roadmap_item: "rick-survive-reboots",
  state: "RUNNING",
  started_at: "2026-10-11T00:00:00.000Z",
};
const nightSnap = {
  ...snapshot,
  gates: [],
  jobs: [nightJob],
  lastActivityAt: quietNight.toISOString(),
  ccListening: true,
  ccUpdatedAt: quietNight.toISOString(),
};
const nightOnce = planNtfy(nightSnap, emptyNtfyState(), quietNight);
assert.equal(nightOnce.sends.filter((s) => s.kind === "alert").length, 0);
const nightTwice = planNtfy(nightSnap, nightOnce.state, quietNight);
const nightAlert = nightTwice.sends.find((s) => s.kind === "alert");
assert.ok(nightAlert);
assert.match(nightAlert.message, /rick-survive-reboots/);
assert.doesNotMatch(nightAlert.message, /^Rick alert:/);

const consumedSibling = {
  ...gate,
  gate_id: "dhg_8b1486113d286887",
  status: "CONSUMED",
};
const staleSibling = {
  ...gate,
  status: "STALE",
  stale_reason: "GATE_SUPERSEDED_REBASED_REPUBLISHED",
  stale_at: now.toISOString(),
};
const regateOnce = planNtfy(
  { ...snapshot, gates: [staleSibling, consumedSibling] },
  emptyNtfyState(),
  now,
);
const regateTwice = planNtfy(
  { ...snapshot, gates: [staleSibling, consumedSibling] },
  regateOnce.state,
  now,
);
assert.equal(regateTwice.sends.filter((s) => s.kind === "alert").length, 0);

// At night the row is still written at once; the phone side holds the buzz for the morning summary. No morning queue push here.
const night = new Date("2026-10-11T03:00:00.000Z");
const atNight = planNtfy(snapshot, emptyNtfyState(), night);
assert.equal(atNight.sends.filter((s) => s.kind === "approval").length, 1);
assert.equal(atNight.sends.filter((s) => s.kind === "morning").length, 0);
const morningAt = new Date("2026-10-11T11:00:00.000Z");
const morning = planNtfy(
  { ...snapshot, ccUpdatedAt: morningAt.toISOString(), lastActivityAt: morningAt.toISOString() },
  atNight.state,
  morningAt,
);
assert.equal(morning.sends.length, 0, "nothing is sent twice");

const oldStale = planNtfy(
  {
    ...snapshot,
    gates: [{
      ...gate,
      status: "STALE",
      stale_reason: "GATE_SUPERSEDED_BASE_NOT_ORIGIN_MAIN",
      stale_at: "2026-10-01T00:00:00.000Z",
    }],
  },
  emptyNtfyState(),
  now,
);
assert.equal(oldStale.sends.filter((s) => s.kind === "alert").length, 0);

const testPush = buildTestPush(snapshot.publishToken);
assert.match(testPush.message, /phone alerts are working/);
assert.equal(testPush.actions.length, 0);

let posted = null;
const sent = await publishNtfy(first.sends[0], {
  RICK_NTFY_TOPIC: "rick-test-topic",
  RICK_NTFY_SERVER: "https://ntfy.example",
  RICK_NTFY_TOKEN: snapshot.publishToken,
}, async (url, init) => {
  posted = { url, headers: init.headers, body: init.body };
  assert.equal(init.headers.Authorization, `Bearer ${snapshot.publishToken}`);
  assert.doesNotMatch(init.headers.Actions, /ntfy-test-token/);
  assert.doesNotMatch(init.body, /ntfy-test-token/);
  return { ok: true, status: 200 };
});
assert.equal(sent.ok, true);
assert.equal(posted.url, "https://ntfy.example/rick-test-topic");

console.log("RICK_NTFY_PUSH_SMOKE=PASS");
