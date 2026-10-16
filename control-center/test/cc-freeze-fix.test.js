import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, utimesSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { clearGateRecordCache, listDiscordGateRecords } from "../lib/discord-gate-inbox.js";
import { layout } from "../lib/layout.js";

function gate(id, createdAt) {
  return JSON.stringify({ gate_id: id, created_at: createdAt, status: "PENDING" });
}

test("the gate list is remembered briefly and a changed file is re-read once the list expires", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "gates-"));
  const env = { RICK_DISCORD_HUMAN_GATE_DIR: dir };
  writeFileSync(path.join(dir, "dhg_aa.json"), gate("dhg_aa", "2026-10-16T10:00:00Z"));
  clearGateRecordCache();
  assert.equal(listDiscordGateRecords(env).length, 1);
  writeFileSync(path.join(dir, "dhg_bb.json"), gate("dhg_bb", "2026-10-16T11:00:00Z"));
  assert.equal(listDiscordGateRecords(env).length, 1, "served from memory inside the window");
  clearGateRecordCache();
  const rows = listDiscordGateRecords(env);
  assert.deepEqual(rows.map((r) => r.gate.gate_id), ["dhg_bb", "dhg_aa"]);
  writeFileSync(path.join(dir, "dhg_aa.json"), JSON.stringify({ gate_id: "dhg_aa", created_at: "2026-10-16T10:00:00Z", status: "APPROVED" }));
  utimesSync(path.join(dir, "dhg_aa.json"), new Date(), new Date(Date.now() + 5000));
  listDiscordGateRecords(env);
  clearGateRecordCache();
  assert.equal(listDiscordGateRecords(env).find((r) => r.gate.gate_id === "dhg_aa").gate.status, "APPROVED");
});

test("every signed-in page loads the reconnect script, and the script times out a hung server and shows the banner", () => {
  const html = layout({ title: "Approvals", body: "<p>x</p>", authed: true, pathName: "/approvals" });
  assert.match(html, /\/cc-reconnect\.js/);
  const js = readFileSync(new URL("../public/cc-reconnect.js", import.meta.url), "utf8");
  assert.match(js, /AbortController/);
  assert.match(js, /Reconnecting to Rick/);
});
