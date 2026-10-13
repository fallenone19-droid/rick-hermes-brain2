import assert from "node:assert/strict";
import test from "node:test";
import { writePlainCard, PLAIN_CARD_SYSTEM, type PlainCardChat } from "./plain-card-writer";

const input = {
  stageId: "demo",
  goal: "Fix the alerts",
  supervisorSummary: "Looks right.",
  changedFiles: ["scripts/rick-ntfy-watch.mjs"],
  exactDiff: "diff --git a/scripts/rick-ntfy-watch.mjs b/scripts/rick-ntfy-watch.mjs\n+x",
  floor: { risk: "AMBER" as const, reasons: ["changes how Rick's loop runs"] },
};

const plain = JSON.stringify({
  whatItDoes: "Fixes Rick's phone alerts so you actually get notified.",
  whyItMatters: "Right now some alerts never reach you.",
  risk: "GREEN",
  riskReason: "It only changes how alerts are delivered.",
  whatChanges: "You start receiving the missing alerts.",
  whatCouldGoWrong: "You might get a few extra test messages at first.",
  howToUndo: "Ask Rick to go back to the previous version.",
  businessEffect: null,
});
const jargon = JSON.stringify({ ...JSON.parse(plain), whatItDoes: "Fixes the API call in rick-ntfy-watch.mjs." });

function fake(contents: string[]) {
  const calls: Array<{ messages: Array<{ role: string; content: string }>; temperature: number }> = [];
  const chat: PlainCardChat = async (args) => {
    calls.push({ messages: args.messages, temperature: args.temperature });
    const content = contents[calls.length - 1];
    return content === undefined ? { ok: false, status: "NETWORK" } : { ok: true, status: "OK", content, model: "test-model" };
  };
  return { chat, calls };
}

test("the writer is told to write for a non-technical owner", () => {
  assert.match(PLAIN_CARD_SYSTEM, /NO programming background/);
  assert.match(PLAIN_CARD_SYSTEM, /NEVER use: file names/);
  assert.match(PLAIN_CARD_SYSTEM, /GREEN = internal or cosmetic/);
  assert.match(PLAIN_CARD_SYSTEM, /RED = money, publishing or listing/);
});

test("a plain card on the first try; the colour is raised to the floor", async () => {
  const f = fake([plain]);
  const r = await writePlainCard(input, { chat: f.chat });
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.attempts, 1);
  assert.equal(r.card.risk, "AMBER");
  assert.equal(r.card.written_by, "supervisor");
  assert.equal(f.calls.length, 1);
});

test("a card with jargon is sent back once with the problems, then accepted", async () => {
  const f = fake([jargon, plain]);
  const r = await writePlainCard(input, { chat: f.chat });
  assert.equal(r.ok, true);
  assert.equal(r.attempts, 2);
  const second = JSON.parse(f.calls[1]!.messages[1]!.content);
  assert.match(second.task, /rejected/);
  assert.ok(second.problems.some((p: string) => /developer words or code/.test(p)));
});

test("jargon twice: no card, so no gate", async () => {
  const f = fake([jargon, jargon, plain]);
  const r = await writePlainCard(input, { chat: f.chat });
  assert.equal(r.ok, false);
  assert.equal(r.attempts, 2);
  assert.equal(f.calls.length, 2, "never a third try");
  if (!r.ok) assert.ok(r.problems.length > 0);
});

test("a model that cannot answer fails the card with the reason; fixtures never call a model", async () => {
  const dead = fake([]);
  const r = await writePlainCard(input, { chat: dead.chat });
  assert.equal(r.ok, false);
  if (!r.ok) assert.match(r.problems[0]!, /could not write the card/);
  const fx = await writePlainCard(input, { fixture: true, chat: dead.chat });
  assert.equal(fx.ok, true);
  assert.equal(dead.calls.length, 1);
});
