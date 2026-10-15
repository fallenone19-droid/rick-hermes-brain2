/**
 * App writes APPROVED in the Hermes gate directory. The next merger read must
 * see that file, not a PENDING copy left in the repo.
 */
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

delete process.env.HERMES_HOME;
delete process.env.LOCALAPPDATA;
delete process.env.RICK_DISCORD_HUMAN_GATE_DIR;
delete process.env.RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE;

const hermes = await fs.mkdtemp(path.join(os.tmpdir(), "rick-hermes-gates-"));
process.env.RICK_HERMES_GATES_FALLBACK = hermes;
const repo = path.join(process.cwd(), ".hermes", "development", "discord-human-gates");
const id = "dhg_contract_app_approve";
const repoFile = path.join(repo, `${id}.json`);
const hermesFile = path.join(hermes, `${id}.json`);
const pending = {
  kind: "discord_human_gate_v1",
  gate_id: id,
  status: "PENDING",
  approved_by: null,
  pr_number: 1,
};

await fs.mkdir(repo, { recursive: true });
await fs.writeFile(repoFile, JSON.stringify(pending));

const { loadHumanGate } = await import(
  "../src/lib/rick-discord-human-gate/gate-store.ts"
);
const before = await loadHumanGate(id);
assert.equal(before?.status, "PENDING");

await fs.writeFile(
  hermesFile,
  JSON.stringify({ ...pending, status: "APPROVED", approved_by: "michael" }),
);
const after = await loadHumanGate(id);
assert.equal(after?.status, "APPROVED");
assert.equal(after?.approved_by, "michael");

const { DOCTOR_DAILY_LAUNCH_CAP } = await import(
  "../src/lib/rick-loop-doctor/decide.ts"
);
const { LAND_LOOP_DAILY_LAUNCH_CAP } = await import(
  "../src/lib/rick-worker-orchestrator/land-cursor-loop.ts"
);
const status = await import("../control-center/lib/cursor-loop-status.js");
assert.equal(DOCTOR_DAILY_LAUNCH_CAP, 10);
assert.equal(LAND_LOOP_DAILY_LAUNCH_CAP, 10);
assert.equal(status.LAND_LOOP_DAILY_LAUNCH_CAP, 10);

await fs.unlink(repoFile);
await fs.rm(hermes, { recursive: true, force: true });
console.log("HERMES_GATE_CAP_SMOKE=PASS");
