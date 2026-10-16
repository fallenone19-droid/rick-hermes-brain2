import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { withTestServer, httpRequest } from "./helpers.js";
import { NIGHT_SHIFT_DEFAULTS } from "../lib/night-shift-config.js";
import { VERIFIED_APPROVALS_CHANNEL_ID } from "../lib/discord-gate-inbox.js";

const MADE_DIRS = [];
function madeDir(prefix) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  MADE_DIRS.push(d);
  return d;
}
after(() => {
  for (const d of MADE_DIRS) fs.rmSync(d, { recursive: true, force: true });
});

const card = (risk) => ({ version: 1, what_it_does: `Does a ${risk} thing.`, why_it_matters: "It helps.", risk, risk_reason: "Because.", what_changes: "Something.", what_could_go_wrong: "Little.", how_to_undo: "Ask Rick.", business_effect: risk === "RED" ? "Lists 3 coloring books on Amazon at $6.99 each." : null });
const gate = (id, risk, h) => ({ gate_id: id, status: "PENDING", scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD", pr_number: 900, roadmap_item: "demo", bound_head: "a".repeat(40), bound_diff_sha256: "b".repeat(64), bound_base_sha: "c".repeat(40), human_gate_channel_id: VERIFIED_APPROVALS_CHANNEL_ID, human_gate_channel_verified: true, created_at: new Date(Date.now() - h * 3_600_000).toISOString(), plain_summary: card(risk) });
const hourOf = (d, tz) => Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "2-digit", hour12: false }).format(d)) % 24;

test("phone app API: the night report is readable and the bulk approve takes only GREEN and AMBER", async () => {
  const dir = madeDir("ns-app-");
  const gates = path.join(dir, "gates");
  fs.mkdirSync(gates, { recursive: true });
  const tz = NIGHT_SHIFT_DEFAULTS.timezone;
  fs.writeFileSync(path.join(dir, "ns.json"), JSON.stringify({ enabled: true, quiet_start_hour: hourOf(new Date(Date.now() - 3 * 3_600_000), tz), report_hour: hourOf(new Date(Date.now() + 6 * 3_600_000), tz), timezone: tz }));
  for (const [id, risk, h] of [["dhg_00000000000000a1", "GREEN", 2], ["dhg_00000000000000b2", "RED", 1.5], ["dhg_00000000000000c3", "AMBER", 1]]) fs.writeFileSync(path.join(gates, `${id}.json`), JSON.stringify(gate(id, risk, h)));
  fs.writeFileSync(path.join(dir, "ROADMAP_TASKS.json"), JSON.stringify({ tasks: [] }));
  fs.mkdirSync(path.join(dir, "jobs"), { recursive: true });
  const serverEnv = { RICK_NIGHT_SHIFT_FILE: path.join(dir, "ns.json"), RICK_DISCORD_GATE_INBOX_DIR: gates, RICK_DISCORD_HUMAN_GATE_DIR: gates, RICK_ROADMAP_TASKS_PATH: path.join(dir, "ROADMAP_TASKS.json"), RICK_WORKER_JOBS_DIR: path.join(dir, "jobs"), RICK_LESSONS_FILE: path.join(dir, "none.json"), HERMES_HOME: dir };
  await withTestServer(
    async ({ base }) => {
      const denied = await httpRequest(base, "GET", "/api/app/v1/night-shift");
      assert.equal(denied.status, 401);
      const login = await httpRequest(base, "POST", "/api/app/v1/login", { headers: { "content-type": "application/json" }, body: { password: "test-password-ok" } });
      const auth = { authorization: `Bearer ${login.json.token}` };
      const report = await httpRequest(base, "GET", "/api/app/v1/night-shift", { headers: auth });
      assert.equal(report.status, 200);
      assert.equal(report.json.enabled, true);
      assert.match(report.json.headline, /3 items built \(1 GREEN, 1 AMBER, 1 RED\)/);
      assert.equal(report.json.bulkCount, 2);
      assert.deepEqual(report.json.items.map((i) => [i.risk, i.inBulk]), [["GREEN", true], ["RED", false], ["AMBER", true]]);
      assert.equal(report.json.launches.cap, NIGHT_SHIFT_DEFAULTS.dailyLaunchCap);
      const bulk = await httpRequest(base, "POST", "/api/app/v1/night-shift/approve-bulk", { headers: auth, body: {} });
      assert.equal(bulk.status, 200);
      assert.deepEqual([bulk.json.approved, bulk.json.refused, bulk.json.redLeft], [2, 0, 1]);
      const read = (id) => JSON.parse(fs.readFileSync(path.join(gates, `${id}.json`), "utf8")).status;
      assert.equal(read("dhg_00000000000000a1"), "APPROVED");
      assert.equal(read("dhg_00000000000000c3"), "APPROVED");
      assert.equal(read("dhg_00000000000000b2"), "PENDING");
    },
    { serverEnv },
  );
});
