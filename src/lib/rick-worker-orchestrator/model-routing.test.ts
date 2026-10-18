import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chooseCursorWorkerModel } from "./cursor-model";
import { CODING_SCORES, classifyJobType, LADDERS, MODELS, pickBest, routeJob } from "./model-routing";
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
  it("the ladders: first try per type, one tier up on a 2nd try, claude-only is never a Cursor model", () => {
    const m = (item: string, title: string, redos = 0) => routeJob({ roadmapItem: item, title, qualityRedos: redos }).model?.id;
    assert.equal(m("michael-income-activity-book-pipeline", "pipeline"), "gemini-4-argon");
    assert.equal(m("michael-income-activity-book-pipeline", "pipeline", 1), "claude-opus-5-5");
    assert.equal(m("michael-skills-x-playbook", "Write the playbook"), "grok-4.7");
    assert.equal(m("michael-skills-x-playbook", "Write the playbook", 1), "claude-opus-5-5");
    assert.equal(m("fix-readme-typo", "typo in the readme"), "composer-2.5");
    assert.equal(m("fix-readme-typo", "typo in the readme", 1), "grok-4.7");
    assert.equal(routeJob({ roadmapItem: "loop-x", title: "t", qualityRedos: 0 }).model, null);
  });
  it("a model that is not valid for the account falls to the next in its ladder, and finally to composer", () => {
    const only = new Set(["composer-2.5", "claude-opus-5-5"]);
    assert.equal(routeJob({ roadmapItem: "michael-income-activity-book-pipeline", title: "pipeline", qualityRedos: 0, available: only }).model?.id, "claude-opus-5-5");
    assert.equal(routeJob({ roadmapItem: "michael-skills-x-playbook", title: "Write the playbook", qualityRedos: 0, available: new Set(["composer-2.5"]) }).model?.id, "composer-2.5");
  });
  it("every model in every ladder has an estimated cost, and the ids are in the table", () => {
    for (const l of Object.values(LADDERS)) for (const id of [...l.first, ...l.tierUp]) assert.ok(MODELS[id]?.estCostUsd > 0, id);
  });
  it("OFF (the shipped default): every first try is composer-2.5, whatever the type; ON: routed", () => {
    const base = { roadmapItem: "michael-income-activity-book-pipeline", title: "pipeline", priorFailures: 0 };
    assert.equal(chooseCursorWorkerModel({ ...base }).id, "composer-2.5");
    assert.equal(chooseCursorWorkerModel({ ...base, routing: { enabled: false } }).id, "composer-2.5");
    const on = chooseCursorWorkerModel({ ...base, routing: { enabled: true } });
    assert.equal(on.id, "gemini-4-argon");
    assert.equal(on.jobType, "code_build");
    assert.equal(on.estCostUsd, MODELS["gemini-4-argon"].estCostUsd);
    assert.equal(chooseCursorWorkerModel({ ...base, qualityRedos: 1, routing: { enabled: true } }).reason, "retry");
  });
  it("if Cursor refused the routed model, that launch falls back to composer instead of failing again", () => {
    const base = { roadmapItem: "michael-income-activity-book-pipeline", title: "pipeline", priorFailures: 0 };
    const c = chooseCursorWorkerModel({ ...base, routing: { enabled: true, refused: new Set(["gemini-4-argon"]) } });
    assert.equal(c.id, "claude-opus-5-5", "the next valid rung");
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
  assert.equal(d.model?.id, "grok-4.7");
  // the build itself (not the plan) is still classified by its own words
  assert.equal(classifyJobType("income-coloring-book-pages", "Build the coloring book page generator").type, "code_build");
});
});
