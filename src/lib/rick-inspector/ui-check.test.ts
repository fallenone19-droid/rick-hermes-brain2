/**
 * UI pull requests need screenshots of the live page next to the approved mockup, from THIS patch; the Inspector opens them.
 * The real gate (inspectBeforeGate) on a real temp git repo with a scripted runner.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { inspectBeforeGate } from "./gate";
import { patchIdOf } from "./pass-cache";
import { UI_CHECK_FILES, isUiPr, readCheckPatchId, uiCheckPromptSection, validateUiCheck } from "./ui-check";
import { spawnSync } from "node:child_process";
import { buildInspectorPrompt } from "./prompt";
import type { InspectorRunner, RunnerResult } from "./types";

const made: string[] = [];
after(() => made.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));
const tmp = (p: string) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), p));
  made.push(d);
  return d;
};
const sh = (cwd: string, ...a: string[]) => execFileSync("git", a, { cwd, encoding: "utf8" }).trim();

function repoWith(files: Record<string, string>): { dir: string; head: string } {
  const dir = tmp("ui-repo-");
  sh(dir, "init", "-q", "-b", "main");
  sh(dir, "config", "user.email", "t@t.t");
  sh(dir, "config", "user.name", "t");
  fs.writeFileSync(path.join(dir, "README.md"), "base\n");
  fs.mkdirSync(path.join(dir, "RickVault/07 Knowledge/Skills"), { recursive: true });
  fs.writeFileSync(path.join(dir, "RickVault/07 Knowledge/Skills/inspection-rubric.md"), "# rubric\n");
  sh(dir, "add", "-A");
  sh(dir, "commit", "-qm", "base");
  for (const [rel, data] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.writeFileSync(path.join(dir, rel), data);
  }
  sh(dir, "add", "-A");
  sh(dir, "commit", "-qm", "pr");
  return { dir, head: sh(dir, "rev-parse", "HEAD") };
}

const goodJson = JSON.stringify({ grade: "B", ran: ["opened compare.png: matches"], wrong: [], fix: [], check: [], lesson: "new", pattern: "clean" });
let seenPrompt = "";
const scripted: InspectorRunner = { id: "scripted", run: async ({ prompt }) => ((seenPrompt = prompt), { kind: "ok", text: goodJson, model: "m", tokensIn: 1, tokensOut: 1, costUsd: 0 } as RunnerResult) };

function checkFolder(root: string, pr: number, patchId: string | null, skip: string[] = []) {
  const dir = path.join(root, String(pr));
  fs.mkdirSync(dir, { recursive: true });
  for (const f of UI_CHECK_FILES) {
    if (skip.includes(f)) continue;
    fs.writeFileSync(path.join(dir, f), f === "CHECK.md" ? `# UI check\n\nPATCH_ID: ${patchId ?? ""}\n` : "png");
  }
  return dir;
}

describe("which pull requests are UI pull requests", () => {
  it("anything the person sees: page scripts, styles, page builders, the phone app; not tests, loop code or docs", () => {
    for (const f of ["control-center/public/inner.css", "control-center/public/rick-chat-ux.js", "control-center/lib/stage-a-pages.js", "control-center/lib/modern-home.js", "control-center/lib/layout.js", "android/rick/app/src/main/java/com/michaelhall/rick/RickApp.kt"]) assert.equal(isUiPr([f]), true, f);
    for (const f of ["control-center/test/chat-layout.test.js", "src/lib/rick-loop-doctor/decide.ts", "scripts/rick-loop-doctor.mts", "lessons/LESSONS.md", "control-center/lib/chat-clock.js"]) assert.equal(isUiPr([f]), false, f);
  });
});

describe("validateUiCheck", () => {
  it("not a UI pull request: nothing required", () => {
    assert.deepEqual(validateUiCheck({ pr: 1, changedFiles: ["src/x.ts"], patchId: "p", root: tmp("uic-") }), { required: false });
  });
  it("a missing folder, a missing file, no PATCH_ID and a stale patch are each refused with the exact reason and fix", () => {
    const root = tmp("uic-");
    const files = ["control-center/public/inner.css"];
    const none = validateUiCheck({ pr: 7, changedFiles: files, patchId: "abc", root });
    assert.ok(none.required && !none.ok && /Missing in .*: shot-1920x1080\.png/.test(none.reason) && /rick-ui-check\.mjs --pr 7/.test(none.fix));
    checkFolder(root, 7, "abc", ["mockup.png"]);
    const noMock = validateUiCheck({ pr: 7, changedFiles: files, patchId: "abc", root });
    assert.ok(noMock.required && !noMock.ok && /Missing .*: mockup\.png/.test(noMock.reason));
    checkFolder(root, 7, null);
    const noPatch = validateUiCheck({ pr: 7, changedFiles: files, patchId: "abc", root });
    assert.ok(noPatch.required && !noPatch.ok && /do not say which patch/.test(noPatch.reason));
    checkFolder(root, 7, "oldpatch000000");
    const stale = validateUiCheck({ pr: 7, changedFiles: files, patchId: "newpatch111111", root });
    assert.ok(stale.required && !stale.ok && /older version/.test(stale.reason));
    checkFolder(root, 7, "samepatch");
    const ok = validateUiCheck({ pr: 7, changedFiles: files, patchId: "samepatch", root });
    assert.ok(ok.required && ok.ok);
  });
});

describe("hard edges (Inspector findings on PR 778)", () => {
  it("when the gate cannot work out the patch, old screenshots are refused, not accepted", () => {
    const root = tmp("uic-");
    checkFolder(root, 5, "anything");
    const r = validateUiCheck({ pr: 5, changedFiles: ["control-center/public/inner.css"], patchId: null, root });
    assert.ok(r.required && !r.ok && /could not be worked out/.test(r.reason));
  });
  it("an empty PATCH_ID line is 'no patch id', never the next word of the file", () => {
    const dir = tmp("uic-");
    fs.writeFileSync(path.join(dir, "CHECK.md"), "# UI check\n\nPATCH_ID: \n\nTaken now\n");
    assert.equal(readCheckPatchId(dir), null);
    fs.writeFileSync(path.join(dir, "CHECK.md"), "PATCH_ID: abc123\n");
    assert.equal(readCheckPatchId(dir), "abc123");
  });
  it("the check script refuses to run without a mockup (it used to report success)", () => {
    const r = spawnSync(process.execPath, [path.resolve(__dirname, "..", "..", "..", "scripts", "rick-ui-check.mjs"), "--pr", "1"], { encoding: "utf8", timeout: 20_000 });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /UI_CHECK_FAILED: the approved mockup was not found/);
    assert.doesNotMatch(r.stdout, /UI_CHECK_OK/);
    const missing = spawnSync(process.execPath, [path.resolve(__dirname, "..", "..", "..", "scripts", "rick-ui-check.mjs"), "--pr", "1", "--mockup", "/nonexistent/mock.png"], { encoding: "utf8", timeout: 20_000 });
    assert.equal(missing.status, 2);
  });
});

describe("the real gate", () => {
  const enable = (hermes: string) => fs.writeFileSync(path.join(hermes, "RICK_INSPECTOR.json"), JSON.stringify({ enabled: true }));
  const args = (dir: string, head: string, hermes: string, files: string[]) => ({ hermesHome: hermes, repoDir: dir, headSha: head, pr: 901, branch: "claude/ui", roadmapItem: "rick-chat-upgrade", taskText: "Chat layout", prDescription: "d", changedFiles: files, redosSoFar: 0, runner: scripted });

  it("a UI pull request without screenshots is sent back before the Inspector runs; the runner is never called", async () => {
    const { dir, head } = repoWith({ "control-center/public/inner.css": ".a{}\n" });
    const hermes = tmp("ui-hermes-");
    enable(hermes);
    const root = tmp("uic-");
    process.env.RICK_UI_CHECKS_DIR = root;
    try {
      seenPrompt = "";
      const r = await inspectBeforeGate(args(dir, head, hermes, ["control-center/public/inner.css"]));
      assert.equal(r.kind, "send_back");
      assert.match((r as { notes: string }).notes, /needs real screenshots next to the approved mockup/);
      assert.match((r as { notes: string }).notes, /rick-ui-check\.mjs --pr 901/);
      assert.equal(seenPrompt, "", "the Inspector was not run");
    } finally {
      delete process.env.RICK_UI_CHECKS_DIR;
    }
  });

  it("with screenshots from this patch the Inspector runs and its prompt names the images and the automatic-fail rules; stale screenshots are refused", async () => {
    const { dir, head } = repoWith({ "control-center/public/inner.css": ".a{}\n" });
    const hermes = tmp("ui-hermes-");
    enable(hermes);
    const root = tmp("uic-");
    process.env.RICK_UI_CHECKS_DIR = root;
    try {
      const patch = patchIdOf(dir, head)!;
      checkFolder(root, 901, "stale00000");
      assert.equal((await inspectBeforeGate(args(dir, head, hermes, ["control-center/public/inner.css"]))).kind, "send_back", "screenshots from another patch");
      checkFolder(root, 901, patch);
      seenPrompt = "";
      const r = await inspectBeforeGate(args(dir, head, hermes, ["control-center/public/inner.css"]));
      assert.equal(r.kind, "pass");
      assert.match(seenPrompt, /UI CHECK \(this pull request changes what Michael sees\)/);
      for (const f of ["shot-1920x1080.png", "shot-1366x768.png", "shot-390x844.png", "mockup.png", "compare.png"]) assert.match(seenPrompt, new RegExp(`- ${f.replace(".", "\\.")}: /`), f);
      assert.match(seenPrompt, /Automatic FAIL \(cap the grade at D\)/);
      assert.match(seenPrompt, /developer wording, internal codes or raw timestamps/);
    } finally {
      delete process.env.RICK_UI_CHECKS_DIR;
    }
  });

  it("the staged copy of the screenshots is deleted after the inspection", async () => {
    const { dir, head } = repoWith({ "control-center/public/inner.css": ".a{}\n" });
    const hermes = tmp("ui-hermes-");
    enable(hermes);
    const root = tmp("uic-");
    process.env.RICK_UI_CHECKS_DIR = root;
    try {
      checkFolder(root, 901, patchIdOf(dir, head)!);
      let stagedDir = "";
      const spy: InspectorRunner = { id: "spy", run: async ({ prompt }) => ((stagedDir = path.dirname(/- compare\.png: (\S+)/.exec(prompt)![1])), { kind: "ok", text: goodJson, model: "m", tokensIn: 1, tokensOut: 1, costUsd: 0 } as RunnerResult) };
      assert.equal((await inspectBeforeGate({ ...args(dir, head, hermes, ["control-center/public/inner.css"]), runner: spy })).kind, "pass");
      assert.ok(stagedDir.includes("rick-ui-check-901-"));
      assert.equal(fs.existsSync(stagedDir), false, "no screenshot copies are left in the temp folder");
    } finally {
      delete process.env.RICK_UI_CHECKS_DIR;
    }
  });

  it("a pull request that is not a UI pull request is inspected as before, with no UI section", async () => {
    const { dir, head } = repoWith({ "src/x.ts": "x\n" });
    const hermes = tmp("ui-hermes-");
    enable(hermes);
    seenPrompt = "";
    const r = await inspectBeforeGate(args(dir, head, hermes, ["src/x.ts"]));
    assert.equal(r.kind, "pass");
    assert.doesNotMatch(seenPrompt, /UI CHECK/);
  });

  it("the prompt builder only adds the section when images are given", () => {
    const base = { prNumber: 1, branch: "b", roadmapItem: "i", taskText: "t", prDescription: "d", changedFiles: ["a"], rubric: "r", lessons: [] };
    assert.doesNotMatch(buildInspectorPrompt(base), /UI CHECK/);
    assert.match(buildInspectorPrompt({ ...base, uiCheckFiles: { "compare.png": "/tmp/x/compare.png" } }), /- compare\.png: \/tmp\/x\/compare\.png/);
    assert.match(uiCheckPromptSection({}), /If you cannot open the images, say so and fail/);
  });

  it("the screenshot tool waits for pages that fill themselves from a fetch, for every size it takes", () => {
    const src = fs.readFileSync(path.join(__dirname, "../../../scripts/rick-ui-check.mjs"), "utf8");
    const shots = src.split("\n").filter((l) => l.includes("--screenshot=${wsl(file)}"));
    assert.equal(shots.length, 1, "one place takes the three page shots");
    assert.match(shots[0]!, /--virtual-time-budget=6000/);
  });
});
