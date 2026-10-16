import assert from "node:assert/strict";
import test from "node:test";
import {
  classifyRiskFloor,
  findJargon,
  fixturePlainCard,
  maxRisk,
  parseChangedFilesFromDiff,
  renderPlainCardLine,
  renderPlainCardText,
  validatePlainCard,
} from "./plain-card";
import { plainCardText } from "../../../control-center/lib/plain-card-view.js";

const good = {
  whatItDoes: "Fixes Rick's phone alerts so you actually get notified when he needs you.",
  whyItMatters: "Right now some alerts never reach you, so Rick can sit waiting without you knowing.",
  risk: "AMBER",
  riskReason: "It changes how Rick checks for problems and tells you about them.",
  whatChanges: "You start receiving the missing alerts in the Rick app.",
  whatCouldGoWrong: "You could get a few extra test messages at first. Nothing else is affected.",
  howToUndo: "Tell Rick to go back to the previous version; it takes about five minutes.",
  businessEffect: null,
};

test("risk floor: the colour comes from what the change touches", () => {
  // the real PRs Michael saw
  assert.equal(classifyRiskFloor(["android/rick/app/src/main/java/com/michaelhall/rick/RickApp.kt", "control-center/test/app-api.test.js"]).risk, "GREEN");
  assert.equal(classifyRiskFloor(["control-center/lib/app-api.js", "android/rick/app/build.gradle.kts"]).risk, "AMBER");
  assert.equal(classifyRiskFloor(["scripts/rick-permanent-watchdog.ps1", "scripts/sync-hermes.ps1", "scripts/ntfy-push.mjs"]).risk, "AMBER");
  assert.equal(classifyRiskFloor(["scripts/set-etsy-key.ps1"]).risk, "RED");
  assert.equal(classifyRiskFloor(["src/lib/rick-books/kdp-upload.ts"]).risk, "RED");
  assert.equal(classifyRiskFloor(["src/lib/rick-money/ledger.ts"]).risk, "RED");
  assert.equal(classifyRiskFloor(["control-center/lib/auth.js"]).risk, "RED");
  // documents alone never raise it
  assert.deepEqual(classifyRiskFloor(["RickVault/07 Knowledge/Skills/real-market-data.md", "notes.txt"]), { risk: "GREEN", reasons: [] });
  assert.equal(classifyRiskFloor([]).risk, "GREEN");
  assert.equal(maxRisk("GREEN", "RED"), "RED");
  assert.equal(maxRisk("AMBER", "GREEN"), "AMBER");
  assert.deepEqual(parseChangedFilesFromDiff("diff --git a/x/a.ts b/x/a.ts\n+1\ndiff --git a/b.md b/b.md\n"), ["b.md", "x/a.ts"]);
});

test("jargon: developer words and code are caught, everyday language passes", () => {
  assert.deepEqual(findJargon(good.whatItDoes), []);
  assert.ok(findJargon("Updates rick-app-alerts.mjs so the watcher runs").length > 0);
  assert.ok(findJargon("Merges the pull request after the unit tests pass").includes("pull request"));
  assert.ok(findJargon("Calls the endpoint with a JSON payload").includes("endpoint"));
  assert.ok(findJargon("Changes src/lib/foo/bar").includes("a file path"));
  assert.ok(findJargon("Renames `parseThing`").length > 0);
  assert.ok(findJargon("Sets retryCount to three").includes("a code name in camelCase"));
  assert.ok(findJargon("Stored under dhg_9a23b7942be61fd3").length > 0);
  assert.deepEqual(findJargon("Works on your iPhone and checks YouTube."), []);
});

test("a good card passes; the writer cannot lower the colour below the floor", () => {
  const ok = validatePlainCard(good, { floor: "GREEN" });
  assert.equal(ok.ok, true);
  const raised = validatePlainCard({ ...good, risk: "GREEN" }, { floor: "AMBER", floorReasons: ["changes how Rick's loop runs"] });
  assert.equal(raised.ok, true);
  if (!raised.ok) return;
  assert.equal(raised.card.risk, "AMBER");
  assert.match(raised.card.risk_reason, /changes how Rick's loop runs/);
  const higher = validatePlainCard({ ...good, risk: "RED", businessEffect: "Lists 3 coloring books on Amazon under your account at $6.99 each." }, { floor: "GREEN" });
  assert.equal(higher.ok && higher.card.risk, "RED");
});

test("bad cards are rejected with plain reasons", () => {
  const missing = validatePlainCard({ ...good, whatChanges: "" }, { floor: "GREEN" });
  assert.equal(missing.ok, false);
  const jargon = validatePlainCard({ ...good, whatItDoes: "Fixes the watcher in rick-ntfy-watch.mjs so the API call works." }, { floor: "GREEN" });
  assert.equal(jargon.ok, false);
  if (!jargon.ok) assert.ok(jargon.problems.some((p) => /developer words or code/.test(p)));
  const red = validatePlainCard({ ...good, risk: "RED" }, { floor: "GREEN" });
  assert.equal(red.ok, false);
  if (!red.ok) assert.ok(red.problems.some((p) => /business effect/.test(p)));
  const colour = validatePlainCard({ ...good, risk: "PURPLE" }, { floor: "GREEN" });
  assert.equal(colour.ok, false);
  const long = validatePlainCard({ ...good, whatItDoes: "It does one thing now. It does another. And a third thing too." }, { floor: "GREEN" });
  assert.equal(long.ok, false);
  assert.equal(validatePlainCard(null, { floor: "GREEN" }).ok, false);
});

test("snake_case keys work too, and the text renders for the phone and for the Command Center identically", () => {
  const snake = validatePlainCard(
    { what_it_does: good.whatItDoes, why_it_matters: good.whyItMatters, risk: "GREEN", risk_reason: good.riskReason, what_changes: good.whatChanges, what_could_go_wrong: good.whatCouldGoWrong, how_to_undo: good.howToUndo },
    { floor: "GREEN" },
  );
  assert.equal(snake.ok, true);
  if (!snake.ok) return;
  const text = renderPlainCardText(snake.card);
  assert.match(text, /^What it does: Fixes Rick's phone alerts/);
  assert.match(text, /How to undo it:/);
  assert.equal(plainCardText(snake.card), text, "the JS and TS renderers must not drift");
  assert.equal(renderPlainCardLine(snake.card), `[GREEN] ${good.whatItDoes}`);
  const red = fixturePlainCard({ risk: "RED", reasons: ["touches money"] });
  assert.match(renderPlainCardLine(red), /^\[RED\] .+ A test card that never touches/);
});

test("risk floor: added code that handles keys or logins is RED; notes and tests that only mention them are not", () => {
  const diff = (file: string, line: string) => `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@\n+${line}\n`;
  const keyRead = diff("scripts/rick-market-report.mts", 'const file = path.join(hermesRoot, ".env");');
  const found = classifyRiskFloor(["scripts/rick-market-report.mts"], keyRead);
  assert.equal(found.risk, "RED");
  assert.deepEqual(found.reasons, ["handles keys or logins"]);
  assert.equal(classifyRiskFloor(["a.ts"], diff("a.ts", "const k = process.env.OPENAI_API_KEY;")).risk, "RED");
  assert.equal(classifyRiskFloor(["notes.md"], diff("notes.md", "Set RICK_YOUTUBE_API_KEY in the env file.")).risk, "GREEN");
  assert.equal(classifyRiskFloor(["a.test.ts"], diff("a.test.ts", 'const key = "OPENAI_API_KEY";')).risk, "GREEN");
  assert.equal(classifyRiskFloor(["a.ts"], diff("a.ts", "const total = 1;")).risk, "GREEN");
  // the context lines (no plus sign) do not count
  assert.equal(classifyRiskFloor(["a.ts"], "diff --git a/a.ts b/a.ts\n-const k = process.env.OPENAI_API_KEY;\n context API_KEY\n").risk, "GREEN");
});

test("risk floor: process.env and opts.env are not the env FILE", () => {
  const diff = (line: string) => `diff --git a/a.ts b/a.ts\n+++ b/a.ts\n@@\n+${line}\n`;
  for (const line of ["const n = Number(process.env.RICK_DOCTOR_PASS_BUDGET_MS) || 1;", "env: withLimits(cmd, opts.env),", "return { ...(env || process.env) };"]) {
    assert.equal(classifyRiskFloor(["a.ts"], diff(line)).risk, "GREEN", line);
  }
  for (const line of ['const file = path.join(home, ".env");', "source ~/.hermes/.env", "load(`${dir}/.env`)"]) {
    assert.equal(classifyRiskFloor(["a.ts"], diff(line)).risk, "RED", line);
  }
});

test("words about 'switched off' in notes or data do not make a live change look switched off", async () => {
  const { detectShipsSwitchedOff, classifyRiskFloor } = await import("./plain-card");
  const dataDiff = 'diff --git a/lessons/LESSONS.json b/lessons/LESSONS.json\n--- a/lessons/LESSONS.json\n+++ b/lessons/LESSONS.json\n+  "rule": "Say it ships switched off. Never print OPENAI_API_KEY.",\n';
  assert.equal(detectShipsSwitchedOff(dataDiff), false);
  assert.equal(classifyRiskFloor(["lessons/LESSONS.json"], dataDiff).risk, "GREEN");
  const codeDiff = "diff --git a/control-center/lib/night-shift-config.js b/control-center/lib/night-shift-config.js\n--- a/control-center/lib/night-shift-config.js\n+++ b/control-center/lib/night-shift-config.js\n+  enabled: false,\n";
  assert.equal(detectShipsSwitchedOff(codeDiff), true);
  assert.equal(detectShipsSwitchedOff("", "Ships switched OFF by default."), true);
});

test("a starting value like `let enabled = false` is not an off switch (PR 573 was switched ON)", async () => {
  const { detectShipsSwitchedOff } = await import("./plain-card");
  const diff = (line: string) => `diff --git a/control-center/lib/home-snapshot.js b/control-center/lib/home-snapshot.js\n--- a/x\n+++ b/x\n+${line}\n`;
  for (const line of ["let enabled = false;", "var enabled = 0;", "  if (process.env.RICK_CC_HOME_SNAPSHOT !== \"0\") enableHeavySnapshot();", "enabled = true;"]) {
    assert.equal(detectShipsSwitchedOff(diff(line)), false, line);
  }
  for (const line of ["  enabled: false,", "const NIGHT_SHIFT_ENABLED = false;", "RICK_X_ENABLED=0"]) {
    assert.equal(detectShipsSwitchedOff(diff(line)), true, line);
  }
});

test("RED has to be earned: a wording-only change cannot be RED unless the card names a real effect", () => {
  const wording = {
    ...good,
    risk: "RED",
    businessEffect: "Updates all Command Center pages to show plain English messages instead of machine codes, improving clarity for managing your business.",
  };
  const refused = validatePlainCard(wording, { floor: "GREEN" });
  assert.equal(refused.ok, false);
  if (!refused.ok) assert.match(refused.problems.join(" "), /says RED, but its business effect names no money/);

  const real = { ...good, risk: "RED", businessEffect: "Lists 3 coloring books on Amazon under your account at $6.99 each." };
  assert.equal(validatePlainCard(real, { floor: "GREEN" }).ok, true);

  // The files already put it at RED: the writer is not asked to justify it again.
  const floored = { ...good, risk: "RED", businessEffect: "Changes how the login key is stored on this PC for every service." };
  assert.equal(validatePlainCard(floored, { floor: "RED" }).ok, true);

  // AMBER and GREEN are never questioned.
  assert.equal(validatePlainCard({ ...good, risk: "AMBER" }, { floor: "GREEN" }).ok, true);
});

test("RED has to be earned by an ACTION, not by a noun: the exact 575 sentence is refused (audit 577)", () => {
  const refuse = (effect: string) => {
    const r = validatePlainCard({ ...good, risk: "RED", businessEffect: effect }, { floor: "GREEN" });
    assert.equal(r.ok, false, effect);
    if (!r.ok) assert.match(r.problems.join(" "), /says RED, but its business effect names no money/, effect);
  };
  const accept = (effect: string) => assert.equal(validatePlainCard({ ...good, risk: "RED", businessEffect: effect }, { floor: "GREEN" }).ok, true, effect);

  // the words that used to be enough on their own
  refuse("the pages show information about business accounts");
  refuse("Shows your customers and their emails on a new page.");
  refuse("Displays the price of each product in the list.");
  refuse("The page lists your keys and passwords for you to read.");
  // real effects
  accept("Lists 3 coloring books on Amazon under your account at $6.99 each.");
  accept("Sends an email to every subscriber on your list each Monday.");
  accept("Publishes the new listing to your Etsy shop.");
  accept("Charges the customer's card when the order is placed.");
  accept("Uploads the files to your store.");
  accept("Changes how the login key is stored on this PC for every service.");
});

test("a RED card with a missing or very short business effect is refused", () => {
  for (const effect of [null, "", "Money.", "Sells things."]) {
    const r = validatePlainCard({ ...good, risk: "RED", businessEffect: effect }, { floor: "GREEN" });
    assert.equal(r.ok, false, String(effect));
    assert.ok(!r.ok && r.problems.some((p) => /exact business effect/.test(p)), String(effect));
  }
});
