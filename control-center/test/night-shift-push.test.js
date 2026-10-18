import test from "node:test";
import assert from "node:assert/strict";
import { emptyNtfyState, inPhoneQuietHours, planNtfy } from "../../scripts/ntfy-push.mjs";

const card = (risk, text) => ({ version: 1, what_it_does: text, why_it_matters: "x", risk, risk_reason: "y", what_changes: "z", what_could_go_wrong: "w", how_to_undo: "u", business_effect: risk === "RED" ? "Lists 3 coloring books on Amazon at $6.99 each." : null });
const gate = (id, risk, text) => ({ gate_id: id, status: "PENDING", pr_number: 800 + Number(id.slice(-1)), plain_summary: risk ? card(risk, text) : undefined });
const snapshot = (over = {}) => ({
  gates: [gate("dhg_1", "GREEN", "Tidies Rick's notes."), gate("dhg_2", "RED", "Lists coloring books for sale.")],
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

test("quiet hours are 22:00 to 07:00", () => {
  assert.equal(inPhoneQuietHours(SEVEN_THIRTY, "America/New_York"), false);
  assert.equal(inPhoneQuietHours(NIGHT, "America/New_York"), true);
});

test("each waiting approval is written once, at night too, and there is no 'ready to approve' morning push or reminder", () => {
  const night = planNtfy(snapshot(), emptyNtfyState(), NIGHT);
  assert.equal(night.sends.filter((s) => s.kind === "approval").length, 2);
  assert.equal(night.sends.filter((s) => s.kind === "morning" || s.kind === "reminder").length, 0);
  const morning = planNtfy(snapshot(), night.state, SEVEN_THIRTY);
  assert.deepEqual(morning.sends.filter((s) => s.kind !== "alert"), [], "nothing is sent again when the quiet hours end");
  const later = planNtfy(snapshot(), morning.state, new Date(SEVEN_THIRTY.getTime() + 6 * 3_600_000));
  assert.deepEqual(later.sends.filter((s) => s.kind !== "alert"), [], "and never repeated");
});

test("real problems are still recorded at night (silent rows; the phone decides what buzzes)", () => {
  const on = snapshot({ gates: [] });
  const down = { ...on, ccListening: false, ccUpdatedAt: new Date(NIGHT.getTime() - 3_600_000).toISOString() };
  const one = planNtfy(down, emptyNtfyState(), NIGHT);
  const two = planNtfy(down, one.state, new Date(NIGHT.getTime() + 300_000));
  const alerts = [...one.sends, ...two.sends].filter((s) => s.kind === "alert");
  assert.ok(alerts.length >= 1);
  assert.doesNotMatch(alerts[0].message, /dhg_|^Rick alert/);
});
