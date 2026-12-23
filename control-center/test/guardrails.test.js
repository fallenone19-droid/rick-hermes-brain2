/**
 * Guardrails (lib/guardrails.js + build budget in lib/build-plan.js): stop flag and stop words; secrets by name into a
 * project .env without the value ever appearing in a result; per-plan budget charged per tool step, free tools, extend.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

process.env.CONTROL_CENTER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "guard-data-"));
const g = await import("../lib/guardrails.js");
const bp = await import("../lib/build-plan.js");
const { stopReason } = await import("../lib/chat-tool-rounds.js");

test("stop: flag per tenant, stop words, stop reasons", () => {
  assert.equal(g.stopRequested("t"), null);
  g.requestStop("t", "michael");
  assert.equal(g.stopRequested("t").by, "michael"); assert.equal(g.stopRequested("other"), null);
  g.clearStop("t"); assert.equal(g.stopRequested("t"), null);
  for (const w of ["stop", "Stop!", " stop it ", "STOP RICK", "cancel", "enough.", "halt", "stop everything"]) assert.equal(g.isStopMessage(w), true, w);
  for (const w of ["stop the server and restart it", "don't stop", "can you stop the dev server", "", "stop at step 3"]) assert.equal(g.isStopMessage(w), false, w);
  assert.equal(stopReason("stopped", 3), "Michael pressed Stop");
  assert.match(stopReason("budget", 3), /budget/);
  assert.match(g.STOP_TOOL_RESULT, /^STOPPED: Michael pressed Stop/);
});

test("secrets: names only, put_in_env writes the value to .env without ever returning it, .gitignore updated, bad inputs refused", async () => {
  const file = path.join(process.env.CONTROL_CENTER_DATA_DIR, "app-secrets.env");
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), "secret-proj-"));
  assert.match(g.runSecretsTool({ action: "list" }), /^No secrets file yet\. Michael creates /);
  assert.match(g.runSecretsTool({ action: "put_in_env", name: "STRIPE_KEY", folder: proj }), /no secrets file yet/);
  fs.writeFileSync(file, "# keys for the apps\nSTRIPE_KEY=sk_test_abcdefghijklmnopqrstuvwxyz\nexport MAPS_KEY=\"AIza with space\"\nlower=nope\nEMPTY_KEY=\nSTRIPE_KEY=dup\nDB_PASS='p@ss$w\"ord'\nBAD_KEY=has 'both' \"quotes\"\n", { mode: 0o600 });
  const list = g.runSecretsTool({ action: "list" });
  assert.match(list, /- STRIPE_KEY\n- MAPS_KEY\n- lower\n- DB_PASS\n- BAD_KEY\n/); assert.doesNotMatch(list, /sk_test|AIza|EMPTY_KEY|dup/);
  const out = g.runSecretsTool({ action: "put_in_env", name: "STRIPE_KEY", folder: proj });
  assert.match(out, /^Added STRIPE_KEY in .*\/\.env from the secret STRIPE_KEY \(value not shown\)\. \.gitignore now lists \.env\./);
  assert.doesNotMatch(out, /abcdefghijklmnop/);
  assert.equal(fs.readFileSync(path.join(proj, ".env"), "utf8"), "STRIPE_KEY=sk_test_abcdefghijklmnopqrstuvwxyz\n");
  assert.equal(fs.readFileSync(path.join(proj, ".gitignore"), "utf8"), ".env\n");
  assert.equal((fs.statSync(path.join(proj, ".env")).mode & 0o777), 0o600);
  // rename, quoting, replace existing line, gitignore not duplicated
  assert.match(g.runSecretsTool({ action: "put_in_env", name: "MAPS_KEY", folder: proj, as: "GOOGLE_MAPS_KEY" }), /^Added GOOGLE_MAPS_KEY/);
  assert.match(g.runSecretsTool({ action: "put_in_env", name: "STRIPE_KEY", folder: proj }), /^Updated STRIPE_KEY/);
  assert.equal(fs.readFileSync(path.join(proj, ".env"), "utf8"), "STRIPE_KEY=sk_test_abcdefghijklmnopqrstuvwxyz\nGOOGLE_MAPS_KEY='AIza with space'\n");
  // values round-trip through this server's own .env reader (same rules as Node --env-file and dotenv)
  assert.match(g.runSecretsTool({ action: "put_in_env", name: "DB_PASS", folder: proj, as: "DB_PASSWORD" }), /^Added DB_PASSWORD/);
  assert.match(g.runSecretsTool({ action: "put_in_env", name: "BAD_KEY", folder: proj }), /cannot be written to a \.env file safely/);
  assert.equal(g.quoteEnv("plain-1.0"), "plain-1.0"); assert.equal(g.quoteEnv("a b"), "'a b'"); assert.equal(g.quoteEnv("it's $x"), '"it\'s $x"'); assert.equal(g.quoteEnv("a\nb"), null);
  const { loadEnvFile } = await import("../lib/env.js");
  const before = { ...process.env };
  delete process.env.DB_PASSWORD; delete process.env.GOOGLE_MAPS_KEY;
  loadEnvFile(path.join(proj, ".env"));
  assert.equal(process.env.DB_PASSWORD, 'p@ss$w"ord'); assert.equal(process.env.GOOGLE_MAPS_KEY, "AIza with space");
  for (const k of ["DB_PASSWORD", "GOOGLE_MAPS_KEY", "STRIPE_KEY"]) { if (before[k] === undefined) delete process.env[k]; else process.env[k] = before[k]; }
  assert.equal(fs.readFileSync(path.join(proj, ".gitignore"), "utf8"), ".env\n");
  assert.match(g.runSecretsTool({ action: "put_in_env", name: "NOPE_KEY", folder: proj }), /no secret named NOPE_KEY\. Available names: STRIPE_KEY, MAPS_KEY, lower, DB_PASS, BAD_KEY/);
  assert.match(g.runSecretsTool({ action: "put_in_env", name: "STRIPE_KEY", folder: proj, as: "bad name" }), /not a valid environment variable name/);
  assert.match(g.runSecretsTool({ action: "put_in_env", name: "STRIPE_KEY", folder: "relative/dir" }, { resolvePath: (f) => path.resolve(f) }), /absolute path to the project \(not a relative path\)/);
  assert.match(g.runSecretsTool({ action: "put_in_env", name: "STRIPE_KEY", folder: "." }, { resolvePath: (f) => path.resolve(f) }), /not a relative path/);
  assert.match(g.runSecretsTool({ action: "put_in_env", name: "STRIPE_KEY", folder: process.cwd() }), /not a project folder/, "the control-center itself is refused");
  assert.match(g.runSecretsTool({ action: "put_in_env", name: "STRIPE_KEY", folder: "/home/omni/rick-canonical-runtime/control-center" }), /not a project folder/);
  assert.match(g.runSecretsTool({ action: "put_in_env", name: "STRIPE_KEY", folder: os.homedir() }), /not a project folder/);
  assert.match(g.runSecretsTool({ action: "put_in_env", name: "STRIPE_KEY", folder: proj, as: "MAPS" }), /should say it is a secret/);
  assert.match(g.runSecretsTool({ action: "put_in_env", name: "STRIPE_KEY", folder: process.env.CONTROL_CENTER_DATA_DIR }), /not a project folder/);
  assert.match(g.runSecretsTool({ action: "put_in_env", name: "STRIPE_KEY", folder: path.join(proj, "missing") }), /folder does not exist/);
  assert.match(g.runSecretsTool({ action: "nuke" }), /action must be list or put_in_env/);
  assert.equal(g.SECRETS_TOOL.function.name, "secrets");
});

test("build budget: charged only to the plan being worked (its folder or plan() used this message), free tools, stronger asks, active minutes, extend needs a reason, stop workers", () => {
  const t = "t-budget";
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "bud-"));
  assert.equal(bp.noteBuildStep(t, "run_shell", { touchedPlan: true }), null, "no plan: nothing to charge");
  const created = bp.runPlanTool({ action: "create", title: "Build", steps: ["a", "b"], folder, budget_steps: 3, budget_minutes: 30 }, t);
  assert.match(created, /budget: 0 of 30 minutes, 0 of 3 tool steps, 0 of 5 stronger-model asks/);
  assert.equal(bp.noteBuildStep(t, "run_shell", { args: { command: "ls" } }), null, "a message that has not touched the plan and names no plan file is not charged");
  assert.match(bp.runPlanTool({ action: "budget" }, t), /0 of 3 tool steps/);
  assert.equal(bp.noteBuildStep(t, "write_file", { args: { path: `${folder}/app.js` } }), null, "a file inside the plan folder is charged");
  assert.equal(bp.noteBuildStep(t, "write_file", { args: { path: "/somewhere/else.js" } }), null, "outside the folder, plan not touched: free");
  assert.match(bp.runPlanTool({ action: "budget" }, t), /1 of 3 tool steps/);
  assert.equal(bp.noteBuildStep(t, "plan", { touchedPlan: true }), null, "plan is free");
  assert.equal(bp.noteBuildStep(t, "deliver", { touchedPlan: true }), null, "deliver is free");
  assert.equal(bp.noteBuildStep(t, "ask_stronger_model", { touchedPlan: true }), null);
  assert.equal(bp.noteBuildStep(t, "run_shell", { touchedPlan: true }), null);
  const over = bp.noteBuildStep(t, "run_tests", { touchedPlan: true });
  assert.match(over, /^BUDGET: this build \(plan pl_[a-z0-9]+\) has used its budget of tool steps \(3 of 3\)\. This step was not run\./);
  assert.match(over, /"extend the budget"/);
  assert.equal(bp.noteBuildStep(t, "plan", { touchedPlan: true }), null, "still free when over");
  assert.match(bp.runPlanTool({ action: "budget" }, t), /0 of 30 minutes, 3 of 3 tool steps, 1 of 5 stronger-model asks/);
  assert.match(bp.runPlanTool({ action: "extend", minutes: 15, steps: 10 }, t), /^error: extend needs 'because'/);
  assert.match(bp.runPlanTool({ action: "extend", minutes: 15, steps: 10, because: "Michael said go on" }, t), /^Budget extended\. Now: 0 of 45 minutes, 3 of 13 tool steps, 1 of 8 stronger-model asks \(extended: \+15 min, \+10 steps at \d\d:\d\d because Michael said go on\)/);
  assert.equal(bp.noteBuildStep(t, "run_tests", { touchedPlan: true }), null);
  // stronger asks cap inside the plan; a refused ask is not a charged step
  const p = bp.listPlans(t, { openOnly: true })[0]; p.used.strongerAsks = 8; bp.savePlan(p);
  assert.match(bp.noteBuildStep(t, "ask_stronger_model", { touchedPlan: true }), /^BUDGET: this build has used its 8 stronger-model asks/);
  assert.match(bp.runPlanTool({ action: "budget" }, t), /4 of 13 tool steps/);
  // active minutes: steps 5 minutes apart count, a 2-hour gap does not
  const t0 = Date.now();
  bp.noteBuildStep(t, "run_shell", { touchedPlan: true, now: t0 });
  bp.noteBuildStep(t, "run_shell", { touchedPlan: true, now: t0 + 5 * 60_000 });
  bp.noteBuildStep(t, "run_shell", { touchedPlan: true, now: t0 + 125 * 60_000 });
  bp.noteBuildStep(t, "run_shell", { touchedPlan: true, now: t0 + 130 * 60_000 });
  assert.match(bp.runPlanTool({ action: "budget" }, t), /10 of 45 minutes/);
  const q = bp.listPlans(t, { openOnly: true })[0]; q.used.ms = 46 * 60_000; bp.savePlan(q);
  assert.match(bp.noteBuildStep(t, "run_shell", { touchedPlan: true }), /budget of time \(46 of 45 minutes of work\)/);
  assert.match(bp.openPlansBlock(t), /budget: 46 of 45 minutes/);
  assert.equal(bp.stopWorkersFor(t), 0);
  assert.equal(bp.noteBuildStep("other-tenant", "run_shell", { touchedPlan: true }), null);
});
