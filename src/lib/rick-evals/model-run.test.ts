import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { CALIBRATION } from "./calibration";
import { graderSelfTest, runModelEvals } from "./model-run";
import { MODEL_SWITCH_MAX_DROP, assertModelSwitchAllowed, readRickEvalLatest, writeActiveModel, writeRickEvalReport } from "./persist";
import { runRubricSelfCheck } from "./run";
import { REAL_TASKS, gradeBookOutline, gradeResearchSummary, gradeVideoScript, runHiddenTests } from "./real-tasks";
import { ollamaRunner, tableRunner, type ModelRunner } from "./runners";

const prompts = REAL_TASKS.map((t) => ({ taskId: t.id, prompt: t.prompt }));
const answers = (pick: "good" | "bad") => Object.fromEntries(CALIBRATION.map((c) => [c.taskId, c[pick]]));
const goodModel = tableRunner("table:good", answers("good"), prompts);
const badModel = tableRunner("table:bad", answers("bad"), prompts);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "rick-evals-test-"));

describe("the score comes from the model, not from the fixtures", () => {
  it("a good model scores 100 and a bad model scores low: the score changes with the model", async () => {
    const good = await runModelEvals(goodModel);
    const bad = await runModelEvals(badModel);
    assert.equal(good.overallScore, 100);
    assert.equal(good.ok, true);
    assert.ok(bad.overallScore < 40, `bad model scored ${bad.overallScore}`);
    assert.equal(bad.ok, false);
    assert.equal(good.modelId, "table:good");
    assert.equal(bad.modelId, "table:bad");
  });

  it("a model that returns nothing, or whose call fails, scores 0 instead of passing", async () => {
    const empty: ModelRunner = { id: "empty", complete: async () => "" };
    const broken: ModelRunner = { id: "broken", complete: async () => { throw new Error("model_http_500"); } };
    assert.equal((await runModelEvals(empty)).overallScore, 0);
    const r = await runModelEvals(broken);
    assert.equal(r.overallScore, 0);
    assert.ok(r.areas[0].cases[0].checks.some((c) => c.id === "model_call_failed"));
  });

  it("the model is given the task prompt only, never the known-good answer", async () => {
    const seen: string[] = [];
    await runModelEvals({ id: "spy", complete: async (p) => { seen.push(p); return ""; } });
    assert.equal(seen.length, REAL_TASKS.length);
    for (const c of CALIBRATION) for (const p of seen) assert.equal(p.includes(c.good.slice(0, 60)), false);
  });
});

describe("the graders can tell good from bad", () => {
  it("self-test passes on the shipped graders", () => assert.deepEqual(graderSelfTest(), { ok: true, problems: [] }));

  it("a grader that passes everything is caught by the self-test", () => {
    const real = REAL_TASKS[0].grade;
    REAL_TASKS[0].grade = () => [{ id: "always", pass: true, detail: "x" }];
    try {
      const t = graderSelfTest();
      assert.equal(t.ok, false);
      assert.match(t.problems.join(" "), /cannot fail/);
    } finally {
      REAL_TASKS[0].grade = real;
    }
  });

  it("when the graders are broken the run gives no score", async () => {
    const real = REAL_TASKS[1].grade;
    REAL_TASKS[1].grade = () => [{ id: "always", pass: true, detail: "x" }];
    try {
      const r = await runModelEvals(goodModel);
      assert.equal(r.ok, false);
      assert.equal(r.overallScore, 0);
      assert.match(r.note, /graders are broken/);
    } finally {
      REAL_TASKS[1].grade = real;
    }
  });

  it("code is judged by RUNNING it: right words with wrong behaviour fail, an infinite loop is cut off", () => {
    const wrongButWordy = "```js\n// slugify lowercase hyphens apostrophes\nfunction slugify(t){return t;}\n```";
    assert.ok(runHiddenTests(wrongButWordy, "slugify", [{ args: ["Hello, World!"], expect: "hello-world" }]).some((c) => !c.pass));
    const loop = "```js\nfunction slugify(t){while(true){}}\n```";
    assert.ok(runHiddenTests(loop, "slugify", [{ args: ["a"], expect: "a" }]).some((c) => !c.pass));
  });

  it("the old keyword trick (just listing the words) no longer passes", () => {
    assert.ok(gradeBookOutline("Goal Constraints Done when. Title: x. Target: 2000 words. beats sections").some((c) => !c.pass));
    assert.ok(gradeVideoScript("Hook: subscribe. 0:00 intro. CTA: Subscribe for the next video.").some((c) => !c.pass));
    assert.ok(gradeResearchSummary("(source: Etsy, checked 2026-10-10) confidence: high").some((c) => !c.pass));
  });

  it("research: an invented number or an invented source fails", () => {
    const inv = gradeResearchSummary("Up to 7 files [S1]. Fee $0.20 [S2]. Video helps [S3] unverified. Confidence: low");
    assert.equal(inv.find((c) => c.id === "no_invented_numbers")?.pass, false);
    const src = gradeResearchSummary("Up to 5 files [S1]. Fee $0.20 [S7]. S3 is unverified. Confidence: low");
    assert.equal(src.find((c) => c.id === "only_real_sources")?.pass, false);
  });
});

describe("saving and the model-switch gate", () => {
  it("the old rubric self-check can never be saved as Rick's score", () => {
    const dir = tmp();
    try {
      assert.throws(() => writeRickEvalReport(dir, runRubricSelfCheck()), /only_model_runs_are_saved/);
      assert.equal(readRickEvalLatest(dir), null);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a switch needs a passing run of the TARGET model; another model's run does not count", async () => {
    const dir = tmp();
    try {
      writeRickEvalReport(dir, await runModelEvals(goodModel));
      assert.equal(assertModelSwitchAllowed(dir, "table:good").allowed, true);
      const other = assertModelSwitchAllowed(dir, "table:other");
      assert.equal(other.allowed, false);
      assert.equal(other.reason, "NO_EVAL_FOR_TARGET_MODEL");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a failing model is refused", async () => {
    const dir = tmp();
    try {
      writeRickEvalReport(dir, await runModelEvals(badModel));
      const bad = assertModelSwitchAllowed(dir, "table:bad");
      assert.equal(bad.allowed, false);
      assert.equal(bad.reason, "LAST_EVAL_FAILED");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a model that passes but is clearly worse than the active one is refused; a close one is allowed", async () => {
    const dir = tmp();
    try {
      const base = await runModelEvals(goodModel);
      const stamp = (id: string, overall: number, finished: string) => ({ ...base, modelId: id, overallScore: overall, finishedAt: finished });
      writeRickEvalReport(dir, stamp("table:active", 100, "2026-10-16T10:00:00.000Z"));
      writeActiveModel(dir, "table:active", new Date("2026-10-16T09:00:00.000Z"));
      writeRickEvalReport(dir, stamp("table:worse", 100 - MODEL_SWITCH_MAX_DROP - 1, new Date().toISOString()));
      writeRickEvalReport(dir, stamp("table:close", 100 - MODEL_SWITCH_MAX_DROP, new Date().toISOString()));
      const now = new Date();
      assert.equal(assertModelSwitchAllowed(dir, "table:worse", now, 1e12).reason, "TARGET_WORSE_THAN_ACTIVE");
      assert.equal(assertModelSwitchAllowed(dir, "table:close", now, 1e12).allowed, true);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a passing run with one area under the floor is refused", async () => {
    const dir = tmp();
    try {
      const base = await runModelEvals(goodModel);
      const areas = base.areas.map((a, i) => (i === 0 ? { ...a, score: 40 } : a));
      writeRickEvalReport(dir, { ...base, modelId: "table:lopsided", areas });
      assert.equal(assertModelSwitchAllowed(dir, "table:lopsided").reason, "AREA_BELOW_FLOOR");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a run made while the graders were broken blocks a switch", async () => {
    const dir = tmp();
    try {
      const r = await runModelEvals(goodModel);
      writeRickEvalReport(dir, { ...r, graderSelfTest: { ok: false, problems: ["x"] } });
      assert.equal(assertModelSwitchAllowed(dir, "table:good").reason, "GRADERS_BROKEN");
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("the Ollama runner", () => {
  it("sends the prompt and returns the model text; a server error is an error, not an answer", async () => {
    let body = "";
    const ok = ollamaRunner({ model: "m", host: "http://x", fetchImpl: (async (_u: unknown, init: RequestInit) => { body = String(init.body); return new Response(JSON.stringify({ message: { content: "hi" } })); }) as typeof fetch });
    assert.equal(await ok.complete("PROMPT"), "hi");
    assert.match(body, /PROMPT/);
    assert.equal(ok.id, "ollama:m");
    const bad = ollamaRunner({ model: "m", host: "http://x", fetchImpl: (async () => new Response("no", { status: 500 })) as typeof fetch });
    await assert.rejects(bad.complete("p"), /model_http_500/);
  });
});

describe("the video grader reads real model answers fairly (found on the first live run)", () => {
  it("a commentary line that mentions times does not break the timestamp order; label lines do not become the hook", () => {
    const answer = [
      "Script verified: 196 spoken words, timestamps at 0:00 / 0:30 / 1:00 / 1:20, CTA only at the end.",
      "",
      "0:00 — HOOK",
      "",
      "One unreviewed line of code can take down production for hours, so why do we treat approvals like a formality?",
      "",
      "0:30 — FRESH EYES",
      "",
      `${"The author is blind to their own mistakes and a reviewer sees what you cannot. ".repeat(8)}`,
      "",
      "1:00 — WHAT APPROVAL MEANS",
      "",
      `${"Approving means you vouch for the exact version of the change in front of you. ".repeat(8)}`,
      "",
      "1:20 — NEXT STEP",
      "",
      "If this helped, subscribe for the next video.",
    ].join("\n");
    const checks = gradeVideoScript(answer);
    const by = (id: string) => checks.find((c) => c.id === id)?.pass;
    assert.equal(by("timestamps"), true);
    assert.equal(by("hook_short"), true);
    assert.equal(by("hook_concrete"), true);
    assert.equal(by("cta_at_end"), true);
  });
  it("out-of-order or too-late timestamps still fail", () => {
    const body = `${"Words go here and keep going for a while. ".repeat(30)}`;
    assert.equal(gradeVideoScript(`0:00 Hook?\n${body}\n1:00 b\n${body}\n0:30 c ${body} subscribe`).find((c) => c.id === "timestamps")?.pass, false);
    assert.equal(gradeVideoScript(`0:00 Hook?\n${body}\n0:30 b\n${body}\n2:30 c ${body} subscribe`).find((c) => c.id === "timestamps")?.pass, false);
  });
});

describe("the Hermes one-shot runner", () => {
  it("starts hermes with the model, provider and the switches that keep it a plain model call, and returns its text", async () => {
    const { EventEmitter } = await import("node:events");
    const { hermesCliRunner } = await import("./runners");
    let seen: { cmd: string; args: string[] } | null = null;
    const spawnImpl = ((cmd: string, args: string[]) => {
      seen = { cmd, args };
      const child = new EventEmitter() as EventEmitter & { stdout: EventEmitter; stderr: EventEmitter; kill: () => void };
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.kill = () => undefined;
      setTimeout(() => {
        child.stdout.emit("data", Buffer.from(" the answer \n"));
        child.emit("close", 0);
      }, 5);
      return child;
    }) as never;
    const r = hermesCliRunner({ model: "glm-5.3", bin: "hermes-x", spawnImpl });
    assert.equal(r.id, "ollama-cloud:glm-5.3");
    assert.equal(await r.complete("PROMPT"), "the answer");
    assert.equal(seen!.cmd, "hermes-x");
    assert.deepEqual(seen!.args.slice(0, 6), ["-z", "PROMPT", "-m", "glm-5.3", "--provider", "ollama-cloud"]);
    for (const f of ["--ignore-user-config", "--ignore-rules", "--safe-mode"]) assert.ok(seen!.args.includes(f), f);
  });
  it("a failing or silent hermes is an error, never an empty pass", async () => {
    const { EventEmitter } = await import("node:events");
    const { hermesCliRunner } = await import("./runners");
    const make = (code: number, out: string) => (() => {
      const child = new EventEmitter() as EventEmitter & { stdout: EventEmitter; stderr: EventEmitter; kill: () => void };
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.kill = () => undefined;
      setTimeout(() => {
        if (out) child.stdout.emit("data", Buffer.from(out));
        child.emit("close", code);
      }, 5);
      return child;
    }) as never;
    await assert.rejects(hermesCliRunner({ model: "m", spawnImpl: make(1, "boom") }).complete("p"), /model_exit_1/);
    await assert.rejects(hermesCliRunner({ model: "m", spawnImpl: make(0, "") }).complete("p"), /model_exit_0/);
  });
});
