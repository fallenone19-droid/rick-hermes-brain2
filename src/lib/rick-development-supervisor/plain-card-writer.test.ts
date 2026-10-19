import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { writePlainCard, PLAIN_CARD_SYSTEM, UNLISTED_FILES_SENTENCE, type PlainCardChat } from "./plain-card-writer";

function filesTable(...paths: string[]) {
  const rows = paths.map((p) => `| \`${p}\` | part of this task |`).join("\n");
  return `## Summary\n\n## Files in this PR\n| Path | Why |\n|---|---|\n${rows}\n`;
}

const input = {
  stageId: "demo",
  goal: "Fix the alerts",
  supervisorSummary: "Looks right.",
  changedFiles: ["scripts/rick-ntfy-watch.mjs"],
  exactDiff: "diff --git a/scripts/rick-ntfy-watch.mjs b/scripts/rick-ntfy-watch.mjs\n+x",
  prDescription: filesTable("scripts/rick-ntfy-watch.mjs"),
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

// A 553-like change: a morning summary that ships switched OFF.
const offDiff = "diff --git a/control-center/lib/night-shift-config.js b/control-center/lib/night-shift-config.js\n+++ b/control-center/lib/night-shift-config.js\n+  enabled: false,\n";
const overclaim = JSON.stringify({ ...JSON.parse(plain), whatChanges: "You will see a summary card each morning." });
const honest = JSON.stringify({ ...JSON.parse(plain), whatChanges: "It ships switched off, so nothing changes until you turn it on." });

test("a change that ships switched off cannot be described as already working", async () => {
  const f = fake([overclaim, honest]);
  const r = await writePlainCard(
    {
      ...input,
      exactDiff: offDiff,
      changedFiles: ["control-center/lib/night-shift-config.js"],
      prDescription: filesTable("control-center/lib/night-shift-config.js"),
    },
    { chat: f.chat },
  );
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.attempts, 2, "the first card was rejected for overclaiming");
  assert.match(r.card.what_changes, /switched off/);
  const first = JSON.parse(f.calls[0].messages[1].content);
  assert.equal(first.shipsSwitchedOff, true);
  assert.match(JSON.stringify(JSON.parse(f.calls[1].messages[1].content).problems), /ships switched OFF/);
});

test("the author's description alone is enough to know it ships off, and is given to the writer", async () => {
  const f = fake([honest]);
  const r = await writePlainCard(
    {
      ...input,
      prDescription: `${filesTable("scripts/rick-ntfy-watch.mjs")}\nAdds the morning batch. Ships switched OFF by default.`,
    },
    { chat: f.chat },
  );
  assert.equal(r.ok, true);
  const payload = JSON.parse(f.calls[0].messages[1].content);
  assert.equal(payload.shipsSwitchedOff, true);
  assert.match(payload.changeDescription, /switched OFF/);
});

test("a normal change is not forced to say anything about being switched off", async () => {
  const f = fake([plain]);
  const r = await writePlainCard(input, { chat: f.chat });
  assert.equal(r.ok, true);
  assert.equal(JSON.parse(f.calls[0].messages[1].content).shipsSwitchedOff, false);
});

test("the writer is told about switched-off changes", () => {
  assert.match(PLAIN_CARD_SYSTEM, /shipsSwitchedOff/);
  assert.match(PLAIN_CARD_SYSTEM, /nothing changes until Michael turns it on/);
});

import { changedLinesOnly, findUnrelatedNewFiles, OUT_OF_SCOPE_SENTENCE } from "./plain-card-writer";

const DIFF_564 = [
  "diff --git a/control-center/lib/app-api.js b/control-center/lib/app-api.js",
  "--- a/control-center/lib/app-api.js",
  "+++ b/control-center/lib/app-api.js",
  "@@ -10,6 +10,7 @@",
  ' import { readKillSwitch, writeKillSwitch } from "./kill-switch.js";',
  " const unchangedLine = 1;",
  '+import { shortTitle } from "./plain-card-view.js";',
  "-const oldThing = 2;",
].join("\n");

test("the writer sees only added and removed lines, never unchanged context", async () => {
  const text = changedLinesOnly(DIFF_564);
  assert.equal(text, 'FILE control-center/lib/app-api.js\n+import { shortTitle } from "./plain-card-view.js";\n-const oldThing = 2;');
  assert.doesNotMatch(text, /kill-switch|unchangedLine|@@|\+\+\+/);
  const { chat, calls } = fake([plain]);
  const out = await writePlainCard(
    { ...input, exactDiff: DIFF_564, changedFiles: ["control-center/lib/app-api.js"], prDescription: filesTable("control-center/lib/app-api.js") },
    { chat },
  );
  assert.equal(out.ok, true);
  const payload = calls[0]!.messages[1]!.content;
  assert.doesNotMatch(payload, /kill-switch|writeKillSwitch/, "an unchanged line must never reach the card writer");
  assert.match(payload, /changedLines/);
  assert.match(PLAIN_CARD_SYSTEM, /ONLY the lines the change adds/);
});

test("the author's description and the task are passed as scope", async () => {
  const { chat, calls } = fake([plain]);
  await writePlainCard(
    {
      ...input,
      roadmapItem: "loop-ramp-safety",
      prDescription: `${filesTable("scripts/rick-ntfy-watch.mjs")}\nResets the streak on a failed land.`,
    },
    { chat },
  );
  const payload = JSON.parse(calls[0]!.messages[1]!.content);
  assert.equal(payload.taskScope.roadmapItem, "loop-ramp-safety");
  assert.match(payload.taskScope.description, /Resets the streak/);
});

test("the model flagging an unrelated change makes the writer refuse with the exact sentence", async () => {
  const { chat } = fake([JSON.stringify({ ...JSON.parse(plain), unrelatedToTask: "It also adds a way to run coding helpers on this computer." })]);
  const out = await writePlainCard({ ...input, roadmapItem: "loop-ramp-safety" }, { chat });
  assert.equal(out.ok, false);
  if (out.ok) return;
  assert.ok(out.outOfScope);
  assert.ok(out.problems[0]!.startsWith(OUT_OF_SCOPE_SENTENCE));
  const none = await writePlainCard({ ...input }, { chat: fake([JSON.stringify({ ...JSON.parse(plain), unrelatedToTask: "none" })]).chat });
  assert.equal(none.ok, true, '"none" means nothing unrelated');
});

const newFile = (f: string) => `diff --git a/${f} b/${f}\nnew file mode 100644\n--- /dev/null\n+++ b/${f}\n+x`;
const edit = (f: string) => `diff --git a/${f} b/${f}\n--- a/${f}\n+++ b/${f}\n+x`;

test("a brand-new file unrelated to the task is caught even if the model misses it (the 566 case)", async () => {
  const diff = [
    edit("src/lib/rick-worker-orchestrator/income-manager-launcher.ts"),
    edit("scripts/rick-loop-doctor.mts"),
    newFile("src/lib/rick-worker-orchestrator/adapters/local-agent-adapter.ts"),
  ].join("\n");
  const scope = { roadmapItem: "loop-ramp-safety", goal: "Ramp safety", description: "A failed land resets the streak. More than 1 worker is blocked until the caps are enforced." };
  assert.deepEqual(findUnrelatedNewFiles(diff, scope), ["src/lib/rick-worker-orchestrator/adapters/local-agent-adapter.ts"]);
  const listed = filesTable(
    "src/lib/rick-worker-orchestrator/income-manager-launcher.ts",
    "scripts/rick-loop-doctor.mts",
  );
  const out = await writePlainCard(
    { ...input, roadmapItem: "loop-ramp-safety", goal: scope.goal, prDescription: listed, exactDiff: diff, changedFiles: [] },
    { chat: fake([plain]).chat },
  );
  assert.equal(out.ok, false);
  if (out.ok) return;
  assert.ok(out.problems[0]!.includes(UNLISTED_FILES_SENTENCE));
  assert.match(out.problems[0]!, /local-agent-adapter/);
});

test("an changed file that is not named in the table is refused before the model runs (L-026)", async () => {
  const diff = edit("package.json");
  const out = await writePlainCard(
    { ...input, exactDiff: diff, changedFiles: ["package.json"], prDescription: filesTable("scripts/rick-ntfy-watch.mjs") },
    { chat: fake([plain]).chat },
  );
  assert.equal(out.ok, false);
  if (out.ok) return;
  assert.ok(out.problems[0]!.includes(UNLISTED_FILES_SENTENCE));
  assert.match(out.problems[0]!, /package\.json/);
});

test("legitimate new files are not flagged: tests, siblings and files named in the task", () => {
  const scope = { roadmapItem: "income-experiment-tracker", goal: "Track experiments", description: "Adds the experiment tracker page." };
  const diff = [
    newFile("control-center/lib/income-experiment-core.js"),
    newFile("control-center/test/income-experiment-tracker.test.js"),
    newFile("scripts/rick-income-experiment-check.mts"),
    newFile("scripts/rick-income-experiment-smoke.mjs"),
    edit("package.json"),
  ].join("\n");
  assert.deepEqual(findUnrelatedNewFiles(diff, scope), []);
  assert.deepEqual(findUnrelatedNewFiles(edit("a.ts"), scope), [], "edits are never flagged, only new files");
});

import { findUnbackedClaims, claimProblems } from "./card-claims";

// PR 564 / L-025: the diff only touched app-api.js; an UNCHANGED import line named the kill switch.
const diff564 = [
  "diff --git a/control-center/lib/app-api.js b/control-center/lib/app-api.js",
  "--- a/control-center/lib/app-api.js",
  "+++ b/control-center/lib/app-api.js",
  "@@ -1,3 +1,4 @@",
  ' import { readKillSwitch, writeKillSwitch } from "./kill-switch.js";',
  "+const ALERT_LIMIT = 40;",
  " export function appAlerts() {}",
].join("\n");
const killCard = { whatItDoes: "Changes how the stop switch works so Rick stops faster.", whyItMatters: "x", whatChanges: "y", riskReason: "z" };

test("L-025: a card claiming a stop-switch change when only an unchanged line mentions it is invalid; a card that does not claim it is fine", () => {
  const bad = findUnbackedClaims(killCard, diff564);
  assert.deepEqual(bad.map((b) => b.family), ["stop-switch"]);
  assert.match(claimProblems(bad)[0]!, /no line this change adds or removes touches it/);
  assert.deepEqual(findUnbackedClaims({ whatItDoes: "Raises the alert list limit so more alerts show.", whyItMatters: "a", whatChanges: "b", riskReason: "c" }, diff564), []);
});

test("L-025: the same claim IS fine when an added or removed line touches the stop switch; instructions and does-not-change-it sentences may mention it", () => {
  const real = diff564.replace("+const ALERT_LIMIT = 40;", "+if (readKillSwitch(env)) return stopped();");
  assert.deepEqual(findUnbackedClaims(killCard, real), []);
  assert.deepEqual(findUnbackedClaims({ whatItDoes: "Raises the alert list limit.", whatCouldGoWrong: "If it fails, press the stop switch.", howToUndo: "Use the kill switch." }, diff564), []);
});

test("L-025: spending-cap and secret-scan claims need their own backing lines", () => {
  const d = "diff --git a/a.js b/a.js\n+++ b/a.js\n+const x = 1;\n";
  assert.deepEqual(findUnbackedClaims({ whatItDoes: "Tightens the spending cap." }, d).map((b) => b.family), ["spend-limit"]);
  assert.deepEqual(findUnbackedClaims({ whatChanges: "The secret scan now checks more files." }, d).map((b) => b.family), ["secret-scan"]);
  assert.deepEqual(findUnbackedClaims({ whatItDoes: "Tightens the spending cap." }, "diff --git a/a.js b/a.js\n+++ b/a.js\n+const SPEND_CAP_USD = 30;\n"), []);
});

test("L-025 through the real card writer: an unbacked claim is rewritten once; if the rewrite still claims it, no card is written (no gate)", async () => {
  const stopInput = { ...input, changedFiles: ["control-center/lib/app-api.js"], exactDiff: diff564, prDescription: filesTable("control-center/lib/app-api.js") };
  const claim = JSON.stringify({ ...JSON.parse(plain), whatItDoes: "Changes how the stop switch works so Rick stops faster." });
  const fixed = JSON.stringify({ ...JSON.parse(plain), whatItDoes: "Raises how many alerts the phone shows." });
  const second = fake([claim, fixed]);
  const ok = await writePlainCard(stopInput, { chat: second.chat });
  assert.equal(ok.ok, true);
  assert.equal(ok.ok && ok.attempts, 2);
  assert.match(second.calls[1]!.messages[1]!.content, /no line this change adds or removes touches it/, "the rewrite is told exactly why");
  const stubborn = fake([claim, claim]);
  const refused = await writePlainCard(stopInput, { chat: stubborn.chat });
  assert.equal(refused.ok, false);
  assert.match(!refused.ok ? refused.problems.join(" ") : "", /stop switch/);
});

test("L-025: the check reads the card exactly as the gate stores it (snake_case fields) as well as the model's camelCase", () => {
  assert.deepEqual(findUnbackedClaims({ what_it_does: "Changes the kill switch.", why_it_matters: "a", what_changes: "b", risk_reason: "c" }, diff564).map((b) => b.family), ["stop-switch"]);
  assert.deepEqual(findUnbackedClaims({ what_it_does: "Fixes alerts.", what_could_go_wrong: "The kill switch is unchanged by this.", how_to_undo: "Pause Rick if it misbehaves." }, diff564), []);
});

test("L-025 (Inspector D fixes): every card field counts, only the disclaiming SENTENCE is exempt, wider stop wording, implementation-specific backing", () => {
  const plainLines = "diff --git a/a.js b/a.js\n+++ b/a.js\n+const paused = false;\n+// stopped counting\n";
  // 1. a claim in business_effect / the downside field is caught
  assert.deepEqual(findUnbackedClaims({ whatItDoes: "Fixes alerts.", businessEffect: "Rick now honours the kill switch faster." }, plainLines).map((b) => b.family), ["stop-switch"]);
  assert.deepEqual(findUnbackedClaims({ whatItDoes: "Fixes alerts.", what_could_go_wrong: "The spending cap could now be bypassed." }, plainLines).map((b) => b.family), ["spend-limit"]);
  // 2. a disclaimer exempts its own sentence, not the rest of the field
  assert.deepEqual(findUnbackedClaims({ whatItDoes: "It does not change the stop switch. It also tightens the spending cap." }, plainLines).map((b) => b.family), ["spend-limit"]);
  // 3. wider stop wording, no false positive on the plain word "stop"
  assert.deepEqual(findUnbackedClaims({ whatItDoes: "Now stops all work when the bucket is full." }, plainLines).map((b) => b.family), ["stop-switch"]);
  assert.deepEqual(findUnbackedClaims({ whatItDoes: "Adds a stop button to the app." }, plainLines).map((b) => b.family), ["stop-switch"]);
  assert.deepEqual(findUnbackedClaims({ whatItDoes: "The table scroll stops at the last row." }, plainLines), []);
  // 4. the plain words "paused" / "stopped" on a changed line are not evidence about the stop switch
  assert.equal(findUnbackedClaims({ whatItDoes: "Changes the stop switch." }, plainLines).length, 1);
  assert.deepEqual(findUnbackedClaims({ whatItDoes: "Changes the stop switch." }, "diff --git a/a.js b/a.js\n+++ b/a.js\n+if (readKillSwitch()) return;\n"), []);
  // 5. a generic word like "limit" or "token" does not back a spending-cap or secret-scan claim
  assert.equal(findUnbackedClaims({ whatItDoes: "Raises the spending cap." }, "diff --git a/a.js b/a.js\n+++ b/a.js\n+const limit = 5;\n").length, 1);
  assert.equal(findUnbackedClaims({ whatItDoes: "The secret scan is stricter." }, "diff --git a/a.js b/a.js\n+++ b/a.js\n+const token = next();\n").length, 1);
});

test("L-025 (Inspector D, second round): the four demonstrated bypasses are rejected through the real card writer on the historical app-api.js diff", async () => {
  const stopInput = { ...input, changedFiles: ["control-center/lib/app-api.js"], exactDiff: diff564, prDescription: filesTable("control-center/lib/app-api.js") };
  const bypasses: Array<[string, Record<string, string>]> = [
    ["never in a claim clause", { whatItDoes: "The stop switch now halts all work so Rick never keeps working after you press it." }],
    ["an instruction in what_it_does", { whatItDoes: "Use the new stop switch to halt all work immediately." }],
    ["an approval claim", { whatItDoes: "Adds an approval check before Rick can spend money." }],
    ["a claim in business_effect", { businessEffect: "Rick now honours the kill switch faster." }],
  ];
  for (const [name, fields] of bypasses) {
    const claim = JSON.stringify({ ...JSON.parse(plain), ...fields });
    const refused = await writePlainCard(stopInput, { chat: fake([claim, claim]).chat });
    assert.equal(refused.ok, false, name);
  }
  // and the honest forms still pass
  for (const fields of [{ whatItDoes: "Raises how many alerts the phone shows. It does not change the stop switch." }, { whatItDoes: "Raises how many alerts the phone shows.", whatCouldGoWrong: "If it misbehaves, use the kill switch." }]) {
    const okCard = JSON.stringify({ ...JSON.parse(plain), ...fields });
    assert.equal((await writePlainCard(stopInput, { chat: fake([okCard]).chat })).ok, true, JSON.stringify(fields));
  }
  assert.deepEqual(findUnbackedClaims({ whatItDoes: "The stop switch is unchanged." }, diff564), []);
  assert.deepEqual(findUnbackedClaims({ whatItDoes: "Adds an approval check before Rick can spend money." }, "diff --git a/a.js b/a.js\n+++ b/a.js\n+if (gate.status !== \"APPROVED\") return false;\n"), []);
});

test("L-025 (Inspector C, third round): 'except' and 'apart from' end a negation, an instruction is exempt for its own clause only, and 'stops every worker' is a stop claim", () => {
  const f = (card: Record<string, string>) => findUnbackedClaims(card, diff564).map((b) => b.family);
  assert.deepEqual(f({ whatItDoes: "No change to alerts except the kill switch now resets itself." }), ["stop-switch"]);
  assert.deepEqual(f({ whatItDoes: "Nothing else changes apart from the stop switch, which now stops every worker." }), ["stop-switch"]);
  assert.deepEqual(f({ whatCouldGoWrong: "Use the kill switch, which now also stops every worker." }), ["stop-switch"]);
  assert.deepEqual(f({ howToUndo: "Use the kill switch to pause Rick, then revert the pull request." }), [], "a pure instruction is still fine");
  assert.deepEqual(f({ whatCouldGoWrong: "Use the new stop switch to halt everything." }), ["stop-switch"], "'new' is a claim");
  assert.deepEqual(f({ whatItDoes: "It does not change the stop switch. It raises the alert limit." }), [], "a plain disclaimer is still fine");
});

test("L-025: the lesson's signature matches the real mistake, not the doctor's routine pause and resume lines", () => {
  const lessons = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../../../lessons/LESSONS.json"), "utf8")) as { lessons?: Array<{ id: string; signature: string; fixed_at: string }> } | Array<{ id: string; signature: string; fixed_at: string }>;
  const all = Array.isArray(lessons) ? lessons : lessons.lessons ?? [];
  const l = all.find((x) => x.id === "L-025")!;
  const re = new RegExp(l.signature, "i");
  for (const line of ["Card claimed a change to the stop switch that was not there", "the card claims a kill switch change the diff does not make", "how the stop switch works"]) assert.match(line, re, line);
  for (const line of ["Rick is paused: nothing will start until it is resumed.", "Resume the loop after the pause switch was cleared", "The kill switch is OFF", "Pull request 5 is waiting; pause 2 min"]) assert.doesNotMatch(line, re, line);
  assert.ok(Date.parse(l.fixed_at) > Date.parse("2026-10-18T00:00:00Z"), "the fix time is recorded at the time of this guard, not 10-14");
});

test("L-025 (Inspector D, fourth round): the four demonstrated cases are rejected through the real card writer, and a comment is no evidence of a runtime change", async () => {
  const stopInput = { ...input, changedFiles: ["control-center/lib/app-api.js"], exactDiff: diff564, prDescription: filesTable("control-center/lib/app-api.js") };
  const cases: Array<[string, Record<string, string>]> = [
    ["'does not' describing improved behaviour", { whatItDoes: "The stop switch now does not leave workers running." }],
    ["an instruction that asserts new behaviour", { whatCouldGoWrong: "Use the stop switch that now halts all work instantly." }],
    ["stop wording without the phrase 'stop switch'", { whatItDoes: "Rick now stops immediately when you press Stop." }],
    ["a comment as the only evidence", { whatItDoes: "Changes how the stop switch works so Rick stops faster." }],
  ];
  const commentOnly = ["diff --git a/control-center/lib/app-api.js b/control-center/lib/app-api.js", "--- a/control-center/lib/app-api.js", "+++ b/control-center/lib/app-api.js", "@@ -1,2 +1,3 @@", " const a = 1;", "+// the stop switch works like this: Rick stops faster", " const b = 2;"].join("\n");
  for (const [name, fields] of cases) {
    const claim = JSON.stringify({ ...JSON.parse(plain), ...fields });
    for (const diff of [diff564, commentOnly]) {
      const refused = await writePlainCard({ ...stopInput, exactDiff: diff }, { chat: fake([claim, claim]).chat });
      assert.equal(refused.ok, false, name);
    }
  }
  // a real code change still backs a claim; a test file or a comment does not
  const real = ["diff --git a/control-center/lib/kill-switch.js b/control-center/lib/kill-switch.js", "+++ b/control-center/lib/kill-switch.js", "+if (readKillSwitch()) stopEverything();"].join("\n");
  const inTest = ["diff --git a/control-center/test/kill-switch.test.js b/control-center/test/kill-switch.test.js", "+++ b/control-center/test/kill-switch.test.js", "+assert.ok(readKillSwitch());"].join("\n");
  const card = { whatItDoes: "Changes how the kill switch stops every worker." };
  assert.deepEqual(findUnbackedClaims(card, real), []);
  assert.deepEqual(findUnbackedClaims(card, inTest).map((b) => b.family), ["stop-switch"], "a test file line is not a runtime change");
  assert.deepEqual(findUnbackedClaims(card, commentOnly).map((b) => b.family), ["stop-switch"]);
  // honest wording still passes
  for (const ok of [{ whatItDoes: "It does not change the stop switch." }, { whatItDoes: "The stop switch is unchanged." }, { howToUndo: "Use the kill switch to pause Rick." }]) assert.deepEqual(findUnbackedClaims(ok, diff564), [], JSON.stringify(ok));
});

test("L-025 (Inspector D, fifth round): a negation about something else hides nothing; 'unchanged except' keeps the claim after it; stop behaviour without the phrase 'stop switch' is a claim; a trailing comment is no evidence", async () => {
  const f = (card: Record<string, string>, diff = diff564) => findUnbackedClaims(card, diff).map((b) => b.family);
  assert.deepEqual(f({ whatItDoes: "The stop switch now stops faster without changing alert delivery." }), ["stop-switch"]);
  assert.deepEqual(f({ whatItDoes: "Pressing Stop now prevents new jobs from starting." }), ["stop-switch"]);
  assert.deepEqual(f({ whatItDoes: "The stop switch is unchanged except it now cancels every queued job." }), ["stop-switch"]);
  const trailing = ["diff --git a/control-center/lib/app-api.js b/control-center/lib/app-api.js", "+++ b/control-center/lib/app-api.js", "+const limit = 20; // kill switch unchanged", "+const label = \"the stop switch works\";"].join("\n");
  assert.deepEqual(f({ whatItDoes: "Rick stops faster: the kill switch now cancels every worker." }, trailing), ["stop-switch"], "a trailing comment and a label string are not evidence");
  // the honest forms still pass
  for (const ok of [{ whatItDoes: "It does not change the stop switch." }, { whatItDoes: "The stop switch is unchanged." }, { whatItDoes: "No change to the kill switch." }, { howToUndo: "Use the kill switch to pause Rick." }, { whatItDoes: "Raises the alert limit; the table scroll stops at the last row." }] as Array<Record<string, string>>) assert.deepEqual(f(ok), [], JSON.stringify(ok));
  // through the real writer
  const stopInput = { ...input, changedFiles: ["control-center/lib/app-api.js"], exactDiff: diff564, prDescription: filesTable("control-center/lib/app-api.js") };
  for (const whatItDoes of ["The stop switch now stops faster without changing alert delivery.", "Pressing Stop now prevents new jobs from starting.", "The stop switch is unchanged except it now cancels every queued job."]) {
    const claim = JSON.stringify({ ...JSON.parse(plain), whatItDoes });
    assert.equal((await writePlainCard(stopInput, { chat: fake([claim, claim]).chat })).ok, false, whatItDoes);
  }
});

test("L-025 (Inspector D, sixth round): the claim after 'yet' or 'now' is its own claim, 'upgraded' marks new behaviour, lesson and plan files are no evidence, and the risk floor's own words are not the author's claim", async () => {
  const f = (card: Record<string, string>, diff = diff564, ignoreText: string[] = []) => findUnbackedClaims(card, diff, { ignoreText }).map((b) => b.family);
  assert.deepEqual(f({ whatItDoes: "The stop switch is unchanged visually yet now cancels all jobs." }), ["stop-switch"]);
  assert.deepEqual(f({ whatCouldGoWrong: "Use the upgraded stop switch to halt everything." }), ["stop-switch"]);
  const lessonOnly = ["diff --git a/lessons/LESSONS.json b/lessons/LESSONS.json", "+++ b/lessons/LESSONS.json", "+    \"fix\": \"the kill switch now stops every worker within one second\"", "diff --git a/rick/plans/x.md b/rick/plans/x.md", "+++ b/rick/plans/x.md", "+the stop switch cancels every queued job"].join("\n");
  assert.deepEqual(f({ whatItDoes: "The kill switch now stops every worker within one second." }, lessonOnly), ["stop-switch"], "lesson text and plan documents are not runtime evidence");
  // the risk floor's fixed reason (added by the system) is not a claim by the card's author
  const floor = "changes the approval screens or the stop switch";
  assert.deepEqual(f({ whatItDoes: "Raises how many alerts show.", riskReason: floor }, diff564, [floor]), []);
  assert.deepEqual(f({ whatItDoes: "Raises how many alerts show.", riskReason: floor }, diff564), ["stop-switch"], "without the floor list it would be read as a claim");
  assert.deepEqual(f({ whatItDoes: "Raises how many alerts show.", riskReason: `${floor}. The stop switch now stops faster.` }, diff564, [floor]), ["stop-switch"], "the author's own sentence next to it still counts");
  // through the real writer: a GREEN card raised to AMBER by the floor is not rejected for the floor's words
  const amberInput = { ...input, changedFiles: ["control-center/lib/app-api.js"], exactDiff: diff564, prDescription: filesTable("control-center/lib/app-api.js"), floor: { risk: "AMBER" as const, reasons: [floor] } };
  const honest = JSON.stringify({ ...JSON.parse(plain), whatItDoes: "Raises how many alerts the phone shows.", riskReason: floor });
  assert.equal((await writePlainCard(amberInput, { chat: fake([honest]).chat })).ok, true);
});

test("L-025 (Inspector D, seventh round): 'unchanged' counts only when it is about the claim, and a multiline block comment is no evidence", async () => {
  const f = (card: Record<string, string>, diff = diff564) => findUnbackedClaims(card, diff).map((b) => b.family);
  assert.deepEqual(f({ whatItDoes: "The stop switch works faster with unchanged alerts." }), ["stop-switch"], "unchanged describes the alerts, not the stop switch");
  for (const ok of [{ whatItDoes: "The stop switch is unchanged." }, { whatItDoes: "The kill switch stays untouched." }] as Array<Record<string, string>>) assert.deepEqual(f(ok), [], JSON.stringify(ok));
  const block = ["diff --git a/control-center/lib/app-api.js b/control-center/lib/app-api.js", "+++ b/control-center/lib/app-api.js", "@@ -1,2 +1,6 @@", " const a = 1;", "+/*", "+ readKillSwitch() is described here", "+   and readKillSwitch() again", "+ */", "+const limit = 20;"].join("\n");
  assert.deepEqual(f({ whatItDoes: "Rick now stops faster: the kill switch now cancels every worker." }, block), ["stop-switch"], "a block comment is not evidence");
  const startsInContext = ["diff --git a/control-center/lib/app-api.js b/control-center/lib/app-api.js", "+++ b/control-center/lib/app-api.js", "@@ -1,4 +1,5 @@", " /* the old note", "+ readKillSwitch() was added to the note", " */", "+const limit = 20;"].join("\n");
  assert.deepEqual(f({ whatItDoes: "The kill switch now cancels every worker." }, startsInContext), ["stop-switch"], "a comment that begins on a context line");
  const codeAfterComment = ["diff --git a/control-center/lib/app-api.js b/control-center/lib/app-api.js", "+++ b/control-center/lib/app-api.js", "@@ -1,1 +1,3 @@", "+/* note */ if (readKillSwitch()) stopEverything();"].join("\n");
  assert.deepEqual(f({ whatItDoes: "The kill switch now stops every worker." }, codeAfterComment), [], "code on the same line as a comment still counts");
});

test("L-025 (Inspector D, eighth round): a negation covers only its direct object; a qualified 'unchanged' does not; spending and speed wording; a log line is no evidence", async () => {
  const f = (card: Record<string, string>, diff = diff564) => findUnbackedClaims(card, diff).map((b) => b.family);
  assert.deepEqual(f({ whatItDoes: "It does not change alert delivery as the stop switch responds faster." }), ["stop-switch"]);
  assert.deepEqual(f({ whatItDoes: "The stop switch is unchanged in appearance but reacts faster." }), ["stop-switch"]);
  assert.deepEqual(f({ whatItDoes: "Caps daily spending at ten dollars." }), ["spend-limit"]);
  assert.deepEqual(f({ whatItDoes: "Limits spend to $5 a week." }), ["spend-limit"]);
  const logOnly = ["diff --git a/control-center/lib/app-api.js b/control-center/lib/app-api.js", "+++ b/control-center/lib/app-api.js", "+console.log(\"readKillSwitch() is unchanged\");"].join("\n");
  assert.deepEqual(f({ whatItDoes: "The stop switch halts all work instantly." }, logOnly), ["stop-switch"], "a log message is no evidence");
  for (const ok of [{ whatItDoes: "It does not change the stop switch." }, { whatItDoes: "No change to how the stop switch works." }, { whatItDoes: "It does not change how the kill switch behaves." }, { whatItDoes: "The stop switch is unchanged by this." }, { whatItDoes: "The stop switch is unchanged." }] as Array<Record<string, string>>) assert.deepEqual(f(ok), [], JSON.stringify(ok));
  const stopInput = { ...input, changedFiles: ["control-center/lib/app-api.js"], exactDiff: diff564, prDescription: filesTable("control-center/lib/app-api.js") };
  for (const whatItDoes of ["It does not change alert delivery as the stop switch responds faster.", "The stop switch is unchanged in appearance but reacts faster.", "Caps daily spending at ten dollars."]) {
    const claim = JSON.stringify({ ...JSON.parse(plain), whatItDoes });
    assert.equal((await writePlainCard(stopInput, { chat: fake([claim, claim]).chat })).ok, false, whatItDoes);
  }
});

test("L-025 (Inspector D, ninth round): 'your approval', 'beyond', a logged line behind an if, subject carried across clauses, and no false alarm for unrelated speed", async () => {
  const f = (card: Record<string, string>, diff = diff564) => findUnbackedClaims(card, diff).map((b) => b.family);
  assert.deepEqual(f({ whatItDoes: "Requires your approval before Rick spends any money." }), ["approval"]);
  assert.deepEqual(f({ whatItDoes: "It does not change the stop switch beyond making it stop all workers immediately." }), ["stop-switch"]);
  assert.deepEqual(f({ whatItDoes: "The stop switch is unchanged in appearance but reacts faster." }), ["stop-switch"], "the subject is carried to the next clause");
  assert.deepEqual(f({ whatItDoes: "The phone app responds faster." }), [], "speed of something else is not a stop-switch claim");
  assert.deepEqual(f({ whatItDoes: "The alerts load faster. The stop switch is unchanged." }), []);
  const logged = ["diff --git a/control-center/lib/app-api.js b/control-center/lib/app-api.js", "+++ b/control-center/lib/app-api.js", "+if (verbose) console.log(\"readKillSwitch() is unchanged\");", "+} else console.log(\"readKillSwitch()\");"].join("\n");
  assert.deepEqual(f({ whatItDoes: "The stop switch stops every worker." }, logged), ["stop-switch"], "a log call behind an if is still only a log");
  const real = ["diff --git a/control-center/lib/app-api.js b/control-center/lib/app-api.js", "+++ b/control-center/lib/app-api.js", "+if (readKillSwitch()) stopEverything();"].join("\n");
  assert.deepEqual(f({ whatItDoes: "The stop switch stops every worker." }, real), [], "real behaviour still backs it");
  const stopInput = { ...input, changedFiles: ["control-center/lib/app-api.js"], exactDiff: diff564, prDescription: filesTable("control-center/lib/app-api.js") };
  for (const whatItDoes of ["Requires your approval before Rick spends any money.", "It does not change the stop switch beyond making it stop all workers immediately."]) {
    const claim = JSON.stringify({ ...JSON.parse(plain), whatItDoes });
    assert.equal((await writePlainCard(stopInput, { chat: fake([claim, claim]).chat })).ok, false, whatItDoes);
  }
  const fine = JSON.stringify({ ...JSON.parse(plain), whatItDoes: "The phone app responds faster." });
  assert.equal((await writePlainCard(stopInput, { chat: fake([fine]).chat })).ok, true, "unrelated speed is not rejected");
});

test("L-025 (Inspector C, tenth round): everyday wording for stopping, spending and approval is caught; the safeguard backing is specific; ordinary UI wording is not flagged", () => {
  const unrelated = "diff --git a/control-center/lib/app-api.js b/control-center/lib/app-api.js\n+++ b/control-center/lib/app-api.js\n+const limit = 1;\n+if (blocked) return;\n";
  const f = (t: string) => findUnbackedClaims({ whatItDoes: t }, unrelated).map((b) => b.family);
  for (const [text, family] of [["Rick shuts down when you press it.", "stop-switch"], ["The loop now freezes all launches.", "stop-switch"], ["Stopping Rick is now instant.", "stop-switch"], ["Spending is capped at ten dollars.", "spend-limit"], ["Rick no longer acts without asking you.", "approval"], ["Rick asks you first before it lands anything.", "approval"], ["Adds a guardrail so jobs cannot run twice.", "safeguard"]] as const) assert.deepEqual(f(text), [family], text);
  for (const text of ["Raises the alert limit.", "The phone app responds faster.", "Shows a price column.", "Adds a Spend tile that shows the estimate."]) assert.deepEqual(f(text), [], text);
  // 'blocked' or 'refuse' on an unrelated line no longer backs a safeguard claim; a real named guard does
  assert.deepEqual(findUnbackedClaims({ whatItDoes: "Adds a safeguard so jobs cannot run twice." }, unrelated).map((b) => b.family), ["safeguard"]);
  const real = "diff --git a/src/lib/x.ts b/src/lib/x.ts\n+++ b/src/lib/x.ts\n+if (job.runs > 0) return REFUSE_DUPLICATE_RUN;\n";
  assert.deepEqual(findUnbackedClaims({ whatItDoes: "Adds a safeguard so jobs cannot run twice." }, real), []);
});
