import test from "node:test";
import assert from "node:assert/strict";
import { emptyNtfyState, inPhoneQuietHours, planNtfy } from "../../scripts/ntfy-push.mjs";

const card = (risk, text) => ({ version: 1, what_it_does: text, why_it_matters: "x", risk, risk_reason: "y", what_changes: "z", what_could_go_wrong: "w", how_to_undo: "u", business_effect: risk === "RED" ? "Lists 3 coloring books on Amazon at $6.99 each." : null });
const gate = (id, risk, text) => ({ gate_id: id, status: "PENDING", pr_number: 800 + Number(id.slice(-1)), plain_summary: risk ? card(risk, text) : undefined });
const snapshot = (over = {}) => ({
  gates: [gate("dhg_1", "GREEN", "Tidies Rick's notes."), gate("dhg_2", "RED", "Lists coloring books for sale."), gate("dhg_3", "AMBER", "Changes how Rick checks alerts."), gate("dhg_4", null, "Something without a card.")],
  jobs: [],
  inApp: true,
  timeZone: "America/New_York",
  guildId: "",
  phoneOrigin: "",
  publishToken: "",
  ...over,
});
const NIGHT = new Date("2026-10-14T06:00:00Z"); // 02:00 local
const SEVEN_THIRTY = new Date("2026-10-14T11:30:00Z"); // 07:30 local
const EIGHT_TEN = new Date("2026-10-14T12:10:00Z"); // 08:10 local

test("switched off: quiet hours are 22:00 to 07:00 and the morning push is the old one", () => {
  assert.equal(inPhoneQuietHours(SEVEN_THIRTY, "America/New_York"), false);
  const night = planNtfy(snapshot(), emptyNtfyState(), NIGHT);
  assert.deepEqual(night.sends.filter((s) => s.kind !== "alert"), [], "silent overnight");
  const morning = planNtfy(snapshot(), night.state, SEVEN_THIRTY);
  const push = morning.sends.find((s) => s.kind === "morning");
  assert.match(push.title, /^4 items ready to approve$/);
  assert.doesNotMatch(push.message, /Night shift/);
});

test("night shift ON: silent until 08:00, then ONE report push with the colours, RED first, and how to bulk approve", () => {
  const on = snapshot({ nightShift: true, quietEndHour: 8, quietStartHour: 22 });
  assert.equal(inPhoneQuietHours(SEVEN_THIRTY, "America/New_York", 8, 22), true);
  const night = planNtfy(on, emptyNtfyState(), NIGHT);
  assert.deepEqual(night.sends.filter((s) => s.kind !== "alert"), []);
  const early = planNtfy(on, night.state, SEVEN_THIRTY);
  assert.deepEqual(early.sends.filter((s) => s.kind !== "alert"), [], "still quiet at 07:30");
  const morning = planNtfy(on, early.state, EIGHT_TEN);
  const pushes = morning.sends.filter((s) => s.kind === "morning");
  assert.equal(pushes.length, 1);
  assert.equal(pushes[0].title, "Night shift report: 4 items ready");
  const lines = pushes[0].message.split("\n");
  assert.match(lines[0], /\(1 GREEN, 1 AMBER, 1 RED, 1 without a card\)\.$/);
  assert.match(lines[1], /Approve all GREEN and AMBER at once; RED items need their own tap/);
  assert.match(lines[2], /^- \[RED\] Lists coloring books for sale\. Lists 3 coloring books on Amazon/);
  assert.ok(lines.findIndex((l) => l.includes("[AMBER]")) < lines.findIndex((l) => l.includes("[GREEN]")));
  // and not again the same day
  const again = planNtfy(on, morning.state, new Date(EIGHT_TEN.getTime() + 600_000));
  assert.deepEqual(again.sends.filter((s) => s.kind === "morning"), []);
});

test("real emergencies still go out at night", () => {
  const on = snapshot({ nightShift: true, quietEndHour: 8, quietStartHour: 22, identityState: "", gates: [] });
  const one = planNtfy({ ...on, ccListening: false, ccUpdatedAt: new Date(NIGHT.getTime() - 3_600_000).toISOString() }, emptyNtfyState(), NIGHT);
  const two = planNtfy({ ...on, ccListening: false, ccUpdatedAt: new Date(NIGHT.getTime() - 3_600_000).toISOString() }, one.state, new Date(NIGHT.getTime() + 300_000));
  const alerts = [...one.sends, ...two.sends].filter((s) => s.kind === "alert");
  assert.ok(alerts.length >= 1, "an alert is not held back by quiet hours");
});
