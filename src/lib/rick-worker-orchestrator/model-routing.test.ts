import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chooseCursorWorkerModel } from "./cursor-model";
import { bucketOfModel } from "../rick-loop-doctor/spend-buckets";
import { readOtherModelsPct, CODING_SCORES, classifyJobType, grokAllowance, grokLaunchesToday, grokNotice, grokNoticeForLaunch, grokWaitLine, grokWaiting, LADDERS, MAX_GROK_PER_DAY, MODELS, NEVER_ROUTE, pickBest, requiredLadderModelIds, routeJob, SPEND_CALIBRATION, tryIndex } from "./model-routing";
import { inspectorRedoLimit } from "../rick-inspector/gate";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { monthlySpendStatus } from "../rick-loop-doctor/spend-cap";

describe("model routing by job type", () => {
  it("classifies the real task kinds", () => {
    const t = (item: string, title = "") => classifyJobType(item, title).type;
    assert.equal(t("loop-repair-x"), "claude_only");
    assert.equal(t("rick-sec-approvals"), "claude_only");
    assert.equal(t("michael-skills-etsy-digital-playbook-0a4e77", "skills-etsy-digital-playbook. Write the Etsy digital products skill note"), "research_writing");
    assert.equal(t("michael-income-activity-book-pipeline-a98beb", "Activity book pipeline with PDFs"), "code_build");
    assert.equal(t("cc-health-fix-button", "Add a fix button to the Health page in the Command Center"), "code_build");
    assert.equal(t("michael-income-idea-scoring-all-14-be0203", "Score ALL 14 ideas in the Income Idea Bank"), "research_writing");
    assert.equal(t("fix-readme-typo", "Fix a typo in the README"), "small_simple");
    assert.equal(t("zzz", "zzz"), "small_simple", "nothing matched: the cheapest");
    assert.equal(classifyJobType("michael-skills-x", "Write the skill note", { "michael-skills": "code_build" }).type, "code_build", "an override wins");
  });
  it("tie-break: the strongest wins, except a non-Claude model within 5 points beats a Claude one (the Inspector is Claude)", () => {
    assert.equal(pickBest(CODING_SCORES), "gemini-4-argon", "Argon 52.9 is within 5 of Opus 56.0");
    assert.equal(pickBest(CODING_SCORES, undefined, 2), "claude-opus-5-5", "with a tighter 'equal' Opus wins");
    assert.equal(pickBest(CODING_SCORES, new Set(["claude-opus-5-5", "claude-sonnet-5-5"])), "claude-opus-5-5", "only Claude available: the best Claude");
    assert.equal(pickBest(CODING_SCORES, new Set()), null);
  });
  it("the ladder (Michael 2026-10-18 5:35 PM ET, Other Models used up): small jobs Composer 2.5 Fast, Grok 4.6, Grok 4.7; everything else Grok 4.6, Grok 4.7, Composer 2.5 Fast; loop and security never use Cursor", () => {
    const m = (item: string, title: string, redos = 0) => routeJob({ roadmapItem: item, title, qualityRedos: redos, otherModelsPct: 100 }).model?.id;
    for (const [item, title] of [["michael-income-activity-book-pipeline", "pipeline"], ["michael-skills-x-playbook", "Write the playbook"], ["plan-skill-pack-coloring-book", "Level 1 plan for the coloring book pages"]] as const) {
      assert.deepEqual([0, 1, 2, 7].map((r) => m(item, title, r)), ["grok-4.6", "grok-4.7", "composer-2.5", "composer-2.5"], item);
    }
    assert.deepEqual([0, 1, 2, 7].map((r) => m("fix-readme-typo", "typo in the readme", r)), ["composer-2.5", "grok-4.6", "grok-4.7", "grok-4.7"]);
    assert.deepEqual(MODELS["composer-2.5"].params, [{ id: "fast", value: "true" }], "Composer 2.5 Fast");
    assert.equal(routeJob({ roadmapItem: "loop-x", title: "t", qualityRedos: 0 }).model, null);
    assert.equal(tryIndex(0), 0);
    assert.equal(tryIndex(1), 1);
    assert.equal(tryIndex(2), 2);
    const third = routeJob({ roadmapItem: "michael-income-activity-book-pipeline", title: "pipeline", qualityRedos: 2, otherModelsPct: 100 });
    assert.equal(third.try, 3);
    assert.match(third.reason, /tries 1 and 2 both failed/);
  });
  it("NOTHING uses Other Models before the Nov 15 reset, whatever the level says, and never after it while the level is unknown or at 85% or more; Auto is never used", () => {
    const beforeReset = new Date("2026-10-19T00:00:00Z");
    const afterReset = new Date("2026-11-16T00:00:00Z");
    const items = ["michael-income-activity-book-pipeline", "michael-skills-x-playbook", "fix-readme-typo", "plan-x"];
    const ids = (opts: { now: Date; pct: number | null | undefined; available?: Set<string> }) => items.flatMap((item) => [0, 1, 2, 3, 9].map((r) => routeJob({ roadmapItem: item, title: "t", qualityRedos: r, otherModelsPct: opts.pct, now: opts.now, available: opts.available }).model?.id ?? ""));
    for (const pct of [0, 6, 48, 84.9, 100, null, undefined]) for (const id of ids({ now: beforeReset, pct })) assert.ok(["grok-4.6", "grok-4.7", "composer-2.5"].includes(id), `before the reset at ${pct}: ${id}`);
    for (const pct of [85, 100, null, undefined]) for (const id of ids({ now: afterReset, pct })) assert.ok(!["claude-opus-5-5", "gemini-4-argon", "gpt-5.6-sol", "claude-sonnet-5-5", "default"].includes(id), `after the reset at ${pct}: ${id}`);
    // even when the account list offers only Other Models models and Auto, nothing is launched on them
    for (const id of ids({ now: beforeReset, pct: 100, available: new Set(["claude-opus-5-5", "gemini-4-argon", "gpt-5.6-sol", "default", "composer-2.5"]) })) assert.equal(id, "composer-2.5");
    for (const id of ids({ now: beforeReset, pct: 100, available: new Set(["claude-opus-5-5", "gemini-4-argon", "gpt-5.6-sol", "default"]) })) assert.equal(id, "", "nothing safe on the list: no model, never Opus or Auto");
    for (const l of Object.values(LADDERS)) for (const id of l.tries.flat()) assert.notEqual(bucketOfModel(id), "other_models", `ladder id ${id}`);
  });
  it("the guard itself (not the ladders) keeps Other Models out: with an Other Models model put into the ladder, the date and the 85% / unknown clauses each decide the choice", () => {
    const saved = LADDERS.code_build.tries[0];
    const pick = (now: string, pct: number | null | undefined) => routeJob({ roadmapItem: "michael-income-activity-book-pipeline", title: "pipeline", qualityRedos: 0, otherModelsPct: pct, now: new Date(now) }).model?.id;
    try {
      LADDERS.code_build.tries[0] = ["claude-opus-5-5", "composer-2.5"]; // a candidate that draws on Other Models, with Composer as the safe fallback
      // before the reset the DATE embargo decides, whatever the level says
      assert.equal(pick("2026-10-19T00:00:00Z", 0), "composer-2.5");
      assert.equal(pick("2026-10-19T00:00:00Z", 84.9), "composer-2.5");
      // after the reset only the level decides: below 85% it is allowed, at 85% or more and when unknown it is not
      assert.equal(pick("2026-11-16T00:00:00Z", 84.9), "claude-opus-5-5");
      assert.equal(pick("2026-11-16T00:00:00Z", 85), "composer-2.5");
      assert.equal(pick("2026-11-16T00:00:00Z", null), "composer-2.5");
      assert.equal(pick("2026-11-16T00:00:00Z", undefined), "composer-2.5");
      assert.equal(pick("2026-11-14T23:59:59Z", 10), "composer-2.5", "the embargo lasts until the reset itself");
      // Composer NOT available either: the guard-rejected candidate is never handed back (no model at all), before the reset, at 85% and when unknown
      const noComposer = (now: string, pct: number | null | undefined) => routeJob({ roadmapItem: "michael-income-activity-book-pipeline", title: "pipeline", qualityRedos: 0, otherModelsPct: pct, now: new Date(now), available: new Set(["claude-opus-5-5", "default", "gemini-4-argon"]) }).model;
      assert.equal(noComposer("2026-10-19T00:00:00Z", 0), null);
      assert.equal(noComposer("2026-11-16T00:00:00Z", 85), null);
      assert.equal(noComposer("2026-11-16T00:00:00Z", null), null);
      assert.equal(noComposer("2026-11-16T00:00:00Z", 50)?.id, "claude-opus-5-5", "allowed after the reset below 85%: the guard is what decides");
    } finally {
      LADDERS.code_build.tries[0] = saved;
    }
    assert.deepEqual(LADDERS.code_build.tries[0], ["grok-4.6"], "the ladder is restored");
  });
  it("the Other Models level comes from the doctor's BUCKETS.json: fresh and numeric only; missing, old or malformed is unknown", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "buckets-"));
    const now = new Date("2026-10-18T19:00:00Z");
    assert.equal(readOtherModelsPct(home, now), null, "no file");
    fs.mkdirSync(path.join(home, "rick-spend"));
    const write = (o: unknown) => fs.writeFileSync(path.join(home, "rick-spend", "BUCKETS.json"), JSON.stringify(o));
    write({ updated_at: "2026-10-18T18:50:00Z", buckets: [{ id: "cursor_models", pct: 1 }, { id: "other_models", pct: 48 }] });
    assert.equal(readOtherModelsPct(home, now), 48);
    write({ updated_at: "2026-10-18T10:00:00Z", buckets: [{ id: "other_models", pct: 48 }] });
    assert.equal(readOtherModelsPct(home, now), null, "older than 3 hours");
    write({ updated_at: "2026-10-18T18:50:00Z", buckets: [{ id: "other_models", pct: null }] });
    assert.equal(readOtherModelsPct(home, now), null);
    fs.writeFileSync(path.join(home, "rick-spend", "BUCKETS.json"), "not json");
    assert.equal(readOtherModelsPct(home, now), null);
    fs.rmSync(home, { recursive: true, force: true });
  });
  it("Grok 4.6 asks Cursor for exactly the parameters its list offers (Medium effort, not Fast), and the Medium variants of the others are unchanged", () => {
    assert.deepEqual(MODELS["grok-4.6"].params, [{ id: "effort", value: "medium" }, { id: "fast", value: "false" }]);
    assert.deepEqual(MODELS["gemini-4-argon"].params, [{ id: "reasoning_effort", value: "medium" }]);
    assert.deepEqual(MODELS["claude-opus-5-5"].params, [{ id: "context", value: "300k" }, { id: "effort", value: "medium" }, { id: "fast", value: "false" }]);
  });
  it("Muse Wonder and Claude Fable are never routed, even when an override or the account list offers them", () => {
    for (const id of ["muse-wonder-1.0", "claude-fable-5-1", "claude-fable-5"]) assert.ok(NEVER_ROUTE.has(id));
    for (const l of Object.values(LADDERS)) for (const id of l.tries.flat()) assert.ok(!NEVER_ROUTE.has(id), id);
    const everything = new Set(["muse-wonder-1.0", "claude-fable-5-1", "gemini-4-argon", "claude-opus-5-5", "grok-4.7", "grok-4.6", "gpt-5.6-sol", "composer-2.5", "default"]);
    for (let r = 0; r < 4; r++) for (const item of ["michael-income-activity-book-pipeline", "michael-skills-x-playbook", "fix-readme-typo"]) assert.ok(!NEVER_ROUTE.has(routeJob({ roadmapItem: item, title: "t", qualityRedos: r, available: everything }).model?.id ?? ""), item);
  });
  it("a model that is not valid for the account falls to the next rung, and a first try finally to Composer (never Auto)", () => {
    const base = { roadmapItem: "michael-income-activity-book-pipeline", title: "pipeline", qualityRedos: 0 };
    assert.equal(routeJob({ ...base, available: new Set(["composer-2.5", "default"]) }).model?.id, "composer-2.5", "Grok 4.6 missing: Composer, not Auto and not a made-up id");
    assert.equal(routeJob({ roadmapItem: "fix-readme-typo", title: "typo in the readme", qualityRedos: 0, available: new Set(["default"]) }).model, null, "Composer not on the list either: never Auto; no model is returned and the caller's own Composer default runs");
    assert.equal(routeJob({ ...base, qualityRedos: 1, available: new Set(["grok-4.7"]) }).model?.id, "grok-4.7");
    assert.equal(routeJob({ ...base, qualityRedos: 1, available: new Set(["grok-4.7", "grok-4.6"]) }).model?.id, "grok-4.7");
  });
  it("every model in every ladder has an estimate and the startup check (L-045) validates every id the ladders use", () => {
    for (const l of Object.values(LADDERS)) for (const id of l.tries.flat()) assert.ok(MODELS[id]?.estCostUsd > 0, id);
    const req = requiredLadderModelIds();
    for (const id of ["grok-4.6", "grok-4.7", "composer-2.5"]) assert.ok(req.includes(id), id);
    assert.ok(!req.includes("gemini-4-argon") && !req.includes("gpt-5.6-sol") && !req.includes("claude-opus-5-5"), "Other Models models are not routed");
  });
  it("estimates carry the calibration from Michael's dashboard (real $41 against $31.57)", () => {
    assert.equal(SPEND_CALIBRATION, 1.3);
    assert.equal(MODELS["gemini-4-argon"].estCostUsd, Math.round(4.57 * 1.3 * 100) / 100);
  });
  it("OFF (the shipped default): every first try is composer-2.5, whatever the type; ON: routed", () => {
    const base = { roadmapItem: "michael-income-activity-book-pipeline", title: "pipeline", priorFailures: 0 };
    assert.equal(chooseCursorWorkerModel({ ...base }).id, "composer-2.5");
    assert.equal(chooseCursorWorkerModel({ ...base, routing: { enabled: false } }).id, "composer-2.5");
    const on = chooseCursorWorkerModel({ ...base, routing: { enabled: true } });
    assert.equal(on.id, "grok-4.6");
    assert.equal(on.jobType, "code_build");
    assert.equal(on.estCostUsd, MODELS["grok-4.6"].estCostUsd);
    assert.deepEqual(on.params, [{ id: "effort", value: "medium" }, { id: "fast", value: "false" }], "what Cursor is asked for");
    assert.equal(chooseCursorWorkerModel({ ...base, qualityRedos: 1, routing: { enabled: true, otherModelsPct: 48 } }).id, "grok-4.7");
    assert.equal(chooseCursorWorkerModel({ ...base, qualityRedos: 1, routing: { enabled: true, otherModelsPct: 48 } }).reason, "retry");
    assert.equal(chooseCursorWorkerModel({ ...base, qualityRedos: 2, routing: { enabled: true } }).id, "composer-2.5", "third try of a code task: Composer 2.5 Fast");
  });
  it("if Cursor refused the routed model, that launch falls back to composer instead of failing again", () => {
    const base = { roadmapItem: "michael-income-activity-book-pipeline", title: "pipeline", priorFailures: 0 };
    const c = chooseCursorWorkerModel({ ...base, routing: { enabled: true, refused: new Set(["grok-4.6"]) } });
    assert.equal(c.id, "composer-2.5", "no rung left for a first try: Composer (Cursor refused the table model)");
  });
});

describe("each launch counts at its own estimated cost against the cap", () => {
  const now = new Date("2026-10-17T12:00:00Z");
  const job = (est: number | null) => ({ worker_adapter: "cursor-cloud", created_at: "2026-10-17T10:00:00Z", started_at: "2026-10-17T10:00:05Z", result_metadata: est == null ? null : { cursor_est_cost_usd: est } });
  it("sums per-launch estimates; older launches without one count at the flat estimate", () => {
    const s = monthlySpendStatus({ jobs: [job(4.57), job(0.68), job(null)], now, renewsOn: "2026-10-15", capUsd: 45, costPerLaunchUsd: 0.5 });
    assert.equal(s.estimatedUsd, 5.75);
    assert.equal(s.launches, 3);
  });
  it("the cap stops launches when the real estimates reach it (ten Argon tasks are about the whole $45)", () => {
    const s = monthlySpendStatus({ jobs: Array.from({ length: 10 }, () => job(4.57)), now, renewsOn: "2026-10-15", capUsd: 45 });
    assert.equal(s.reached, true);
  });
});

describe("trust-ladder plan tasks", () => {
  it("are documents even when the title is full of building words", () => {
  const r = classifyJobType("plan-skill-pack-coloring-book", "Level 1 plan for skill-pack-coloring-book: Skill pack: coloring book (every page matches the book's theme; kids age range on the cover)");
  assert.equal(r.type, "research_writing");
  assert.match(r.basis, /trust-ladder plan/);
  // the real routing: a plan gets the research model, not the code model
  const d = routeJob({ roadmapItem: "plan-ui-page-builder", title: "Level 1 plan for the page builder UI", qualityRedos: 0 });
  assert.equal(d.type, "research_writing");
  assert.equal(d.model?.id, "grok-4.6", "plans use Grok 4.6 too");
  // the build itself (not the plan) is still classified by its own words
  assert.equal(classifyJobType("income-coloring-book-pages", "Build the coloring book page generator").type, "code_build");
  });
});

describe("the daily Grok allowance and the redo limit", () => {
  const now = new Date("2026-10-18T15:00:00Z");
  const grokJob = (at: string) => ({ created_at: at, result_metadata: { cursor_model: "grok-4.7" } });
  const otherJob = (at: string) => ({ created_at: at, result_metadata: { cursor_model: "gemini-4-argon" } });
  it("counts only Grok launches on today's UTC day", () => {
    assert.equal(grokLaunchesToday([grokJob("2026-10-18T01:00:00Z"), grokJob("2026-10-17T23:59:00Z"), otherJob("2026-10-18T02:00:00Z"), grokJob("2026-10-18T14:00:00Z")], now), 2);
  });
  it("there is no daily Grok limit any more: Grok is the first-line model, so no try is ever held for it", () => {
    const many = Array.from({ length: 30 }, (_, i) => grokJob(`2026-10-18T0${i % 10}:00:00Z`));
    assert.ok(MAX_GROK_PER_DAY >= 1_000_000);
    for (const redos of [0, 1, 2, 5]) assert.equal(grokAllowance({ enabled: true, qualityRedos: redos, jobs: many, now }).allowed, true);
    assert.deepEqual(grokWaiting([{ roadmap_item: "a", quality_redos: 2 }, { roadmap_item: "b", quality_redos: 1 }], many, now), []);
  });
  it("the notice names the task and says tries 1-2 failed; only a Grok launch gets one", () => {
    assert.equal(grokNotice("income-x"), "Used Grok on income-x: tries 1-2 failed the Inspector.");
    assert.equal(grokNoticeForLaunch("grok-4.7", "income-x"), "Used Grok on income-x: tries 1-2 failed the Inspector.");
    assert.equal(grokNoticeForLaunch("claude-opus-5-5", "income-x"), null);
    assert.equal(grokNoticeForLaunch(undefined, "income-x"), null);
    assert.equal(grokWaitLine([], 2), null);
    assert.match(grokWaitLine(["a", "b"], 2) ?? "", /^2 task\(s\) wait for tomorrow's Grok allowance/);
  });
  it("with routing ON a failed task is sent back twice (three tries) before it escalates; OFF it keeps the old limits", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "route-limit-"));
    try {
      assert.equal(inspectorRedoLimit(dir), 2, "nothing configured: the old limit");
      fs.writeFileSync(path.join(dir, "RICK_SKILL_PACKS.json"), '{"enabled": true}');
      assert.equal(inspectorRedoLimit(dir), 1, "packs on, routing off: requeue once");
      fs.writeFileSync(path.join(dir, "RICK_MODEL_ROUTING.json"), '{"enabled": true}');
      assert.equal(inspectorRedoLimit(dir), 2, "routing on: three tries, then Michael");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
