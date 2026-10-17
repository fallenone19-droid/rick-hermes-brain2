import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createDurableHumanGate } from "./gate-store";
import { fixturePlainCard } from "./plain-card";
import { freezeAndSubmitComplete } from "./complete-auto-submit";

function gateInput(extra: Record<string, unknown> = {}) {
  return {
    run_id: "run_test",
    scope: "ONLY_MERGE_APPROVED_PR_AT_BOUND_HEAD",
    roadmap_item: "demo",
    pr_number: 900,
    branch: "claude/demo",
    bound_head: "a".repeat(40),
    bound_diff_sha256: "b".repeat(64),
    bound_base_sha: "c".repeat(40),
    bound_patch_id: "d".repeat(40),
    supervisor_review_id: "sup_test",
    supervisor_verdict: "APPROVE" as const,
    ...extra,
  };
}

test("the plain card and its colour are stored on the gate record", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plain-gate-"));
  process.env.RICK_DISCORD_HUMAN_GATE_DIR = dir;
  process.env.RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE = "1";
  const card = fixturePlainCard({ risk: "AMBER", reasons: ["changes how Rick's loop runs"] });
  const gate = await createDurableHumanGate(gateInput({ plain_summary: card, changed_files: ["scripts/a.mjs"] }) as never);
  assert.equal(gate.risk_color, "AMBER");
  assert.equal(gate.plain_summary?.what_it_does, card.what_it_does);
  assert.deepEqual(gate.changed_files, ["scripts/a.mjs"]);
  const onDisk = JSON.parse(fs.readFileSync(path.join(dir, `${gate.gate_id}.json`), "utf8"));
  assert.equal(onDisk.plain_summary.risk, "AMBER");
  assert.equal(onDisk.risk_color, "AMBER");
  // the old fields are untouched
  assert.equal(onDisk.status, "PENDING");
  assert.equal(onDisk.pr_number, 900);
});

test("a gate made without a card (older callers) still works and has no card", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "plain-gate-"));
  process.env.RICK_DISCORD_HUMAN_GATE_DIR = dir;
  process.env.RICK_DISCORD_HUMAN_GATE_DIR_EXCLUSIVE = "1";
  const gate = await createDurableHumanGate(gateInput({ pr_number: 901 }) as never);
  assert.equal(gate.plain_summary, null);
  assert.equal(gate.risk_color, null);
});

test("freezeAndSubmitComplete is wired to the card writer (source check)", () => {
  const src = fs.readFileSync(path.join(process.cwd(), "src/lib/rick-discord-human-gate/complete-auto-submit.ts"), "utf8");
  assert.match(src, /writePlainCard\(/);
  const writer = fs.readFileSync(path.join(process.cwd(), "src/lib/rick-development-supervisor/plain-card-writer.ts"), "utf8");
  assert.match(writer, /findChangedFilesNotNamedInDescription/);
  assert.match(src, /kind: "PLAIN_CARD_FAILED"/);
  assert.match(src, /plain_card: written\.card/);
  assert.equal(typeof freezeAndSubmitComplete, "function");
  const flow = fs.readFileSync(path.join(process.cwd(), "src/lib/rick-discord-human-gate/workflow.ts"), "utf8");
  assert.match(flow, /plain_summary: submit\.plain_card/);
});
