import assert from "node:assert/strict";
import test from "node:test";
import { backfillPlainCards, BACKFILL_MAX_PER_PASS, gatesNeedingCards } from "./plain-card-backfill";
import { fixturePlainCard } from "../rick-discord-human-gate/plain-card";

const now = new Date("2026-10-14T00:00:00Z");
const g = (id: string, pr: number, extra: Record<string, unknown> = {}) => ({ gate_id: id, status: "PENDING", pr_number: pr, roadmap_item: "demo", created_at: "2026-10-13T20:00:00Z", ...extra });

test("only pending gates without a card, for open pull requests, newest first, a few per pass", () => {
  const gates = [
    g("a", 1),
    g("b", 2, { plain_summary: { ok: 1 } }),
    g("c", 3, { status: "APPROVED" }),
    g("d", 4),
    g("e", 5, { created_at: "2026-10-01T00:00:00Z" }),
    g("f", 6, { created_at: "2026-10-13T22:00:00Z" }),
    g("h", 7),
  ];
  const picked = gatesNeedingCards(gates, now, new Set([1, 2, 3, 4, 5, 6]));
  assert.deepEqual(picked.map((x) => x.gate_id), ["f", "a"].slice(0, BACKFILL_MAX_PER_PASS));
});

test("the card, colour and file list are written; nothing else", async () => {
  const written: Array<{ id: string; fields: Record<string, unknown> }> = [];
  const diff = "diff --git a/scripts/rick-permanent-watchdog.ps1 b/scripts/rick-permanent-watchdog.ps1\n+x\n";
  const results = await backfillPlainCards({
    gates: [g("a", 1)],
    now,
    openPrs: new Set([1]),
    readDiff: () => diff,
    write: (id, fields) => written.push({ id, fields }),
    writer: async (input) => {
      assert.equal(input.floor.risk, "AMBER");
      return { ok: true, card: fixturePlainCard(input.floor) };
    },
  });
  assert.deepEqual(results, [{ gateId: "a", ok: true, detail: "AMBER" }]);
  assert.deepEqual(Object.keys(written[0]!.fields).sort(), ["changed_files", "plain_summary", "risk_color"]);
  assert.deepEqual(written[0]!.fields.changed_files, ["scripts/rick-permanent-watchdog.ps1"]);
});

test("a writer failure or a diff failure writes nothing and does not stop the others", async () => {
  const written: string[] = [];
  const results = await backfillPlainCards({
    gates: [g("a", 1, { created_at: "2026-10-13T23:00:00Z" }), g("b", 2)],
    now,
    openPrs: new Set([1, 2]),
    readDiff: (pr) => {
      if (pr === 1) throw new Error("origin timed out");
      return "diff --git a/x.ts b/x.ts\n+1\n";
    },
    write: (id) => written.push(id),
    writer: async () => ({ ok: false, problems: ["it uses developer words or code (api)"] }),
  });
  assert.deepEqual(results.map((r) => r.ok), [false, false]);
  assert.match(results[0]!.detail, /timed out/);
  assert.match(results[1]!.detail, /developer words/);
  assert.deepEqual(written, []);
});
