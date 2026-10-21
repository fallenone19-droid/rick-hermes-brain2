import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { buildBudgetView, nextClaudeReset, nextMonthlyReset, planBudgetAlerts, readBudgetReadings, readingLabel, saveBudgetReading } from "../lib/budget-view.js";
import { homePayload } from "../lib/app-api.js";
import { spendPanel } from "../lib/modern-home.js";
import { withTestServer, httpRequest, login, extractCsrf } from "./helpers.js";

const NOW = new Date("2026-10-20T18:00:00Z");
const home = (files = {}) => {
  const dir = mkdtempSync(path.join(tmpdir(), "budget-"));
  for (const [name, value] of Object.entries(files)) writeFileSync(path.join(dir, name), JSON.stringify(value));
  return dir;
};
// What Michael's approved screens 4 and 6 show.
const APPROVED = () =>
  home({
    "CURSOR_CREDITS.json": { renewsOn: "2026-11-15" },
    "RICK_CURSOR_SPEND.json": { as_of: "2026-10-18T21:35:00Z", pro_plus_pct: { cursor_models: 1, other_models: 100 }, on_demand: { used_usd: 0.07, limit_usd: 20 } },
    "RICK_BUDGET_READINGS.json": {
      claude: { as_of: "2026-10-20T17:10:00Z", week_pct: 53, fable_pct: 18 },
      ollama: { as_of: "2026-10-17T15:00:00Z", credits_used_pct: 34 },
      openai: { as_of: "2026-10-19T15:00:00Z", balance_usd: 20.4, loaded_usd: 40 },
    },
  });
const svc = (view, id) => view.services.find((s) => s.id === id);

test("the view matches the approved screens: plans, pay as you go, bars, last-reading dates, one service out", () => {
  const v = buildBudgetView(APPROVED(), NOW);
  assert.deepEqual(v.services.map((s) => s.id), ["cursor", "claude", "ollama", "openai", "cursor_ondemand", "research"]);
  assert.equal(svc(v, "cursor").title, "Cursor Pro+");
  assert.deepEqual(svc(v, "cursor").rows.map((r) => [r.label, r.text]), [["Cursor Models", "1%"], ["Other Models", "100% used"]]);
  assert.equal(svc(v, "cursor").reading.label, "Oct 18, 5:35 PM");
  assert.match(svc(v, "cursor").note, /Resets Nov 15\. Other Models is used up: upgrade or wait\./);
  assert.deepEqual(svc(v, "claude").rows.map((r) => [r.label, r.text]), [["This week", "53%"], ["Fable", "18%"]]);
  assert.equal(svc(v, "claude").reading.label, "Oct 20, 1:10 PM");
  assert.equal(svc(v, "ollama").rows[0].text, "34%");
  assert.equal(svc(v, "ollama").reading.label, "Oct 17");
  assert.equal(svc(v, "openai").rows[0].text, "$20.40");
  assert.equal(svc(v, "openai").rows[0].pct, 51);
  assert.equal(svc(v, "cursor_ondemand").rows[0].text, "$0.07 of $20");
  assert.equal(svc(v, "research").reading.live, true);
  assert.equal(v.outCount, 1);
  assert.equal(v.pill, "1 service out");
  assert.match(v.footer, /Display only: Rick does not stop or limit anything/);
});

test("it only displays: no cap, no limit, no stop is part of the view", () => {
  const text = JSON.stringify(buildBudgetView(APPROVED(), NOW));
  assert.doesNotMatch(text, /\$200|change cap|"cap"|capUsd|spend_cap/i);
  for (const s of buildBudgetView(APPROVED(), NOW).services) assert.deepEqual(Object.keys(s).filter((k) => /cap|limit|stop|block/i.test(k)), [], s.id);
});

test("resets: Cursor on the monthly renewal date, Claude Max on Friday 8 PM New York time", () => {
  assert.equal(nextMonthlyReset("2026-11-15", NOW), "2026-11-15");
  assert.equal(nextMonthlyReset("2026-10-15", NOW), "2026-11-15");
  assert.equal(nextMonthlyReset("junk", NOW), null);
  assert.equal(nextClaudeReset(NOW), "2026-10-24T00:00:00.000Z"); // Fri Oct 23 8 PM EDT
  assert.equal(nextClaudeReset(new Date("2026-10-23T23:59:00Z")), "2026-10-24T00:00:00.000Z");
  assert.equal(nextClaudeReset(new Date("2026-10-24T00:00:00Z")), "2026-10-31T00:00:00.000Z");
  assert.equal(nextClaudeReset(new Date("2026-11-06T12:00:00Z")), "2026-11-07T01:00:00.000Z"); // after the clocks change: 8 PM EST
  assert.equal(readingLabel("2026-10-18T21:35:00Z", true), "Oct 18, 5:35 PM");
});

test("a newer older-format reading file beats an older entry in the new file; the older one does not", () => {
  const h = home({
    "RICK_BUDGET_READINGS.json": { cursor: { as_of: "2026-10-19T00:00:00Z", cursor_models_pct: 10, other_models_pct: 20 }, claude: { as_of: "2026-10-20T10:00:00Z", week_pct: 50, fable_pct: 9 } },
    "RICK_CURSOR_SPEND.json": { as_of: "2026-10-20T00:00:00Z", pro_plus_pct: { cursor_models: 5, other_models: 60 } },
    "RICK_CLAUDE_MAX.json": { as_of: "2026-10-19T00:00:00Z", percent_used: 30, resets_at: "2026-10-24T00:00:00Z" },
  });
  const r = readBudgetReadings(h);
  assert.equal(r.cursor.other_models_pct, 60);
  assert.equal(r.claude.week_pct, 50);
  assert.equal(r.claude.fable_pct, 9);
});

test("no readings at all: every card says no reading yet and nothing is out", () => {
  const v = buildBudgetView(home(), NOW);
  assert.equal(v.outCount, 0);
  assert.equal(v.pill, "");
  for (const s of v.services.filter((x) => x.canUpdate)) assert.equal(s.reading, null, s.id);
  assert.equal(planBudgetAlerts(v, {}).sends.length, 0);
});

test("one alert per service: nearly out once, out once, never repeated, and news again only after it was fine in between", () => {
  const h = home({ "RICK_BUDGET_READINGS.json": { ollama: { as_of: "2026-10-17T15:00:00Z", credits_used_pct: 92 } } });
  let infra = {};
  let plan = planBudgetAlerts(buildBudgetView(h, NOW), infra);
  assert.equal(plan.sends.length, 1);
  assert.match(plan.sends[0].message, /^Ollama credits are nearly used \(92%\); upgrade or wait\.$/);
  assert.equal(plan.sends[0].kind, "budget");
  infra = plan.infra;
  assert.equal(planBudgetAlerts(buildBudgetView(h, NOW), infra).sends.length, 0, "same state: nothing");
  saveBudgetReading(h, "ollama", { credits_used_pct: 100 }, NOW);
  plan = planBudgetAlerts(buildBudgetView(h, NOW), infra);
  assert.deepEqual(plan.sends.map((s) => s.message), ["Ollama is out of credits; upgrade or wait."]);
  infra = plan.infra;
  assert.equal(planBudgetAlerts(buildBudgetView(h, NOW), infra).sends.length, 0, "out again: nothing");
  saveBudgetReading(h, "ollama", { credits_used_pct: 20 }, NOW);
  plan = planBudgetAlerts(buildBudgetView(h, NOW), infra);
  assert.deepEqual(plan.sends, [{ kind: "resolve", id: "budget:ollama" }], "fine again: the row goes");
  infra = plan.infra;
  saveBudgetReading(h, "ollama", { credits_used_pct: 100 }, NOW);
  assert.equal(planBudgetAlerts(buildBudgetView(h, NOW), infra).sends.length, 1, "out a second time is news again");
});

test("out is said straight away without a nearly-out first; a drop from out to nearly says nothing", () => {
  const h = home({ "RICK_CURSOR_SPEND.json": { as_of: "2026-10-18T21:35:00Z", pro_plus_pct: { cursor_models: 1, other_models: 100 } }, "CURSOR_CREDITS.json": { renewsOn: "2026-11-15" } });
  let plan = planBudgetAlerts(buildBudgetView(h, NOW), {});
  assert.deepEqual(plan.sends.map((s) => s.message), ["Cursor: Other Models is used up. Upgrade or wait until Nov 15."]);
  saveBudgetReading(h, "cursor", { other_models_pct: 91 }, NOW);
  plan = planBudgetAlerts(buildBudgetView(h, NOW), plan.infra);
  assert.equal(plan.sends.length, 0);
});

test("OpenAI and the Cursor on-demand limit say when they are nearly out or out", () => {
  const h = home({ "RICK_BUDGET_READINGS.json": { openai: { as_of: "2026-10-19T15:00:00Z", balance_usd: 0 }, cursor_ondemand: { as_of: "2026-10-19T15:00:00Z", used_usd: 19, limit_usd: 20 } } });
  const messages = planBudgetAlerts(buildBudgetView(h, NOW), {}).sends.map((s) => s.message);
  assert.deepEqual(messages, ["OpenAI prepaid balance is empty; add credit or wait.", "Cursor on-demand is nearly at its $20 limit ($19 used)."]);
});

test("saving a reading keeps the other fields, stamps the time, rejects bad numbers and keeps the older files in step", () => {
  const h = home({ "RICK_BUDGET_READINGS.json": { claude: { as_of: "2026-10-18T00:00:00Z", week_pct: 40, fable_pct: 10 } }, "RICK_CURSOR_SPEND.json": { as_of: "2026-10-18T21:35:00Z", pro_plus_pct: { cursor_models: 1, other_models: 100, grok_bot: 0 }, on_demand: { used_usd: 0.07, limit_usd: 20, accepted_usd: 0.07 }, free_credit: { left_usd: 0 } } });
  assert.deepEqual(saveBudgetReading(h, "claude", { week_pct: "58 %" }, NOW), { ok: true });
  let saved = JSON.parse(readFileSync(path.join(h, "RICK_BUDGET_READINGS.json"), "utf8"));
  assert.deepEqual(saved.claude, { as_of: NOW.toISOString(), week_pct: 58, fable_pct: 10 });
  assert.deepEqual(JSON.parse(readFileSync(path.join(h, "RICK_CLAUDE_MAX.json"), "utf8")), { as_of: NOW.toISOString(), percent_used: 58, resets_at: "2026-10-24T00:00:00.000Z" });
  assert.equal(saveBudgetReading(h, "claude", { week_pct: 101 }, NOW).ok, false);
  assert.equal(saveBudgetReading(h, "claude", { week_pct: "abc" }, NOW).ok, false);
  assert.equal(saveBudgetReading(h, "claude", {}, NOW).ok, false);
  assert.equal(saveBudgetReading(h, "nothing", { x: 1 }, NOW).ok, false);
  assert.equal(JSON.parse(readFileSync(path.join(h, "RICK_BUDGET_READINGS.json"), "utf8")).claude.week_pct, 58, "a refused save changes nothing");
  assert.equal(saveBudgetReading(h, "cursor", { other_models_pct: 5 }, NOW).ok, true);
  const legacy = JSON.parse(readFileSync(path.join(h, "RICK_CURSOR_SPEND.json"), "utf8"));
  assert.deepEqual(legacy.pro_plus_pct, { cursor_models: 1, other_models: 5, grok_bot: 0 });
  assert.equal(legacy.on_demand.accepted_usd, 0.07, "everything else in the older file is kept");
  saveBudgetReading(h, "openai", { balance_usd: 50 }, NOW);
  saved = JSON.parse(readFileSync(path.join(h, "RICK_BUDGET_READINGS.json"), "utf8"));
  assert.equal(saved.openai.loaded_usd, 50, "a top-up raises what was loaded");
});

test("the phone API: budget view, saving a reading, a bad number, and the Home text", async () => {
  const h = APPROVED();
  await withTestServer(
    async ({ base }) => {
      const asked = await httpRequest(base, "POST", "/api/app/v1/login", { headers: { "content-type": "application/json" }, body: { password: "test-password-ok" } });
      const auth = { authorization: `Bearer ${asked.json.token}`, "content-type": "application/json" };
      const view = await httpRequest(base, "GET", "/api/app/v1/budget", { headers: auth });
      assert.equal(view.status, 200);
      assert.equal(view.json.pill, "1 service out");
      assert.equal(view.json.services.length, 6);
      const bad = await httpRequest(base, "POST", "/api/app/v1/budget/reading", { headers: auth, body: { service: "claude", values: { week_pct: 500 } } });
      assert.equal(bad.status, 400);
      assert.match(bad.json.error, /This week needs a number from 0 to 100/);
      assert.equal(bad.json.reason, bad.json.error, "the phone app shows the reason field");
      const ok = await httpRequest(base, "POST", "/api/app/v1/budget/reading", { headers: auth, body: { service: "claude", values: { week_pct: 58, fable_pct: 21 } } });
      assert.equal(ok.status, 200);
      assert.deepEqual(ok.json.services.find((s) => s.id === "claude").rows.map((r) => r.text), ["58%", "21%"]);
      const homeText = await httpRequest(base, "GET", "/api/app/v1/home", { headers: auth });
      assert.match(homeText.json.spend, /Claude Max 5x: This week 58%, Fable 21%/);
      assert.equal(homeText.json.budgetPill, "1 service out");
      const noToken = await httpRequest(base, "GET", "/api/app/v1/budget");
      assert.equal(noToken.status, 401);
    },
    { serverEnv: { HERMES_HOME: h } },
  );
});

test("the Budget tile on the PC Home page and its Update reading form", async () => {
  const h = APPROVED();
  const tile = spendPanel({ HERMES_HOME: h }, "tok");
  assert.match(tile, /Budget <small>display only &middot; 1 service out<\/small>/);
  assert.equal((tile.match(/<article class="budget-card/g) || []).length, 6);
  assert.match(tile, /last reading &middot; Oct 18, 5:35 PM/);
  assert.match(tile, /Rick does not stop or limit anything because of these numbers/);
  // the approved PC mockup's own labels and the Counted by Rick tag
  for (const label of ["Left of what you loaded", "Cursor limit", "This week"]) assert.ok(tile.includes(`<span>${label}</span>`), label);
  assert.match(tile, /<span class="budget-tag">Counted by Rick<\/span>/);
  assert.match(tile, /class="budget-ok budget-main"/, "the main usage bars are cyan");
  assert.match(tile, /class="budget-out"/, "an out bar is red");
  assert.doesNotMatch(tile, /Change cap|\$200|stops launching/);
  await withTestServer(
    async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/", { headers: { cookie } });
      assert.match(page.body, /<section class="panel spend"/);
      assert.match(page.body, /Update reading/);
      const healthPage = await httpRequest(base, "GET", "/health", { headers: { cookie } });
      assert.equal(healthPage.status, 200);
      assert.match(healthPage.body, /<section class="panel spend"/, "Health shows the Budget panel (the approved mockup is Health > Budget)");
      const csrf = extractCsrf(page.body);
      const post = await httpRequest(base, "POST", "/budget/reading", { headers: { cookie, "content-type": "application/x-www-form-urlencoded" }, body: `csrf=${encodeURIComponent(csrf)}&service=ollama&credits_used_pct=40` });
      assert.equal(post.status, 302);
      assert.equal(JSON.parse(readFileSync(path.join(h, "RICK_BUDGET_READINGS.json"), "utf8")).ollama.credits_used_pct, 40);
      const refused = await httpRequest(base, "POST", "/budget/reading", { headers: { cookie, "content-type": "application/x-www-form-urlencoded" }, body: "service=ollama&credits_used_pct=1" });
      assert.equal(refused.status, 403);
    },
    { serverEnv: { HERMES_HOME: h } },
  );
});

test("the phone Home payload with no files still answers", () => {
  const home0 = homePayload({ HERMES_HOME: mkdtempSync(path.join(tmpdir(), "budget-none-")) });
  assert.equal(typeof home0.spend, "string");
  assert.equal(home0.budgetPill, "");
  assert.equal(existsSync("/nonexistent"), false);
  mkdirSync(path.join(tmpdir(), "budget-noop"), { recursive: true });
});
