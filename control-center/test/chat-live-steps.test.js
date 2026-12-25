/**
 * 2026-12-25 (Michael): the live "[running run_shell(...)]" lines filled the
 * whole screen. They now fold under one "Task running" line that opens on click.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = fs.readFileSync(path.join(ROOT, "public/rick-chat-stream.js"), "utf8");
const CSS = fs.readFileSync(path.join(ROOT, "public/inner.css"), "utf8");

function load() {
  const ctx = { window: {}, document: undefined };
  vm.runInNewContext(SRC, ctx);
  const raw = ctx.window.RickChatFormat;
  // vm realm: round-trip through JSON so deepEqual compares plain host objects.
  return {
    splitLiveSteps: (x) => JSON.parse(JSON.stringify(raw.splitLiveSteps(x))),
    stepsSummaryLabel: (a, b) => String(raw.stepsSummaryLabel(a, b)),
  };
}

test("step lines split away from the prose; prose keeps its order", () => {
  const F = load();
  const r = F.splitLiveSteps(
    '\n[running run_shell({"command":"mkdir -p /tmp/t"})]\n\n[running write_file({"path":"/tmp/t/a.js"})]\nHere is\n\n[done check: tests missing; the answer above is not final]\n\nthe answer.\n',
  );
  assert.deepEqual(r.steps, [
    'running run_shell({"command":"mkdir -p /tmp/t"})',
    'running write_file({"path":"/tmp/t/a.js"})',
    "done check: tests missing; the answer above is not final",
  ]);
  assert.equal(r.prose, "Here is\n\nthe answer.");
});

test("a bracket inside a sentence is prose, an empty [] is ignored, no steps → empty list", () => {
  const F = load();
  assert.deepEqual(F.splitLiveSteps("see [docs](https://x) now").steps, []);
  assert.equal(F.splitLiveSteps("see [docs](https://x) now").prose, "see [docs](https://x) now");
  assert.deepEqual(F.splitLiveSteps("[]\n[ ]\nhi").steps, []);
  assert.deepEqual(F.splitLiveSteps(""), { steps: [], prose: "" });
});

test("summary says Task running, counts steps, shows the latest one shortened", () => {
  const F = load();
  assert.match(F.stepsSummaryLabel(["running a"], false), /^Task running · 1 step · running a — click/);
  const long = "running run_shell(" + "x".repeat(200) + ")";
  const s = F.stepsSummaryLabel(["one", long], false);
  assert.match(s, /^Task running · 2 steps · running run_shell\(x+…/);
  assert.ok(s.length < 160);
});

test("live bubble renders a folded details block via textContent only, and keeps it across updates", () => {
  // The renderer builds nodes with createElement/textContent; no innerHTML anywhere.
  const body = SRC.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(body, /innerHTML|outerHTML|insertAdjacentHTML/);
  const render = SRC.slice(SRC.indexOf("function renderLive("), SRC.indexOf("function boot("));
  assert.match(render, /createElement\("details"\)/);
  assert.match(render, /details\.className = "chat-steps"/);
  assert.match(render, /body\.querySelector\("details\.chat-steps"\)/, "reuses the existing details so an open panel stays open");
  assert.doesNotMatch(render, /details\.open\s*=/, "never forces the panel open or closed");
  // The live event path and the initial bubble both go through renderLive.
  assert.match(SRC, /renderLive\(body, liveText\)/);
  assert.match(SRC, /renderLive\(body, ""\)/);
  assert.doesNotMatch(SRC, /body\.textContent = liveText/);
  // Folded by default: no `open` attribute in CSS or JS; CSS styles the summary as clickable.
  assert.match(CSS, /\.inner \.chat-steps > summary \{[^}]*cursor: pointer/);
  assert.match(CSS, /\.inner \.chat-steps-list \{[^}]*max-height/);
});
