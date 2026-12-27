/**
 * 2026-12-27 (Michael: "add the thinking blocks and markdown first").
 * A reasoning model's thinking folds under one line, live and after; replies render fuller
 * markdown (heading levels, quotes, rules, tables, task items, italics, strikethrough, bare links).
 * Still DOM nodes from textContent only; no HTML text is ever produced.
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { readProviderSse, thinkingTagger, THINK_STREAM_CAP } from "../lib/chat-stream.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = fs.readFileSync(path.join(ROOT, "public/rick-chat-stream.js"), "utf8");
const CSS = fs.readFileSync(path.join(ROOT, "public/inner.css"), "utf8");
const PAGE = fs.readFileSync(path.join(ROOT, "lib/stage-a-pages.js"), "utf8");
const UX = fs.readFileSync(path.join(ROOT, "public/rick-chat-ux.js"), "utf8");

function load() {
  const ctx = { window: {}, document: undefined };
  vm.runInNewContext(SRC, ctx);
  const raw = ctx.window.RickChatFormat;
  const j = (fn) => (...a) => JSON.parse(JSON.stringify(fn(...a)));
  return { parseBlocks: j(raw.parseBlocks), parseInline: j(raw.parseInline), splitThinking: j(raw.splitThinking), thinkSummaryLabel: (a, b) => String(raw.thinkSummaryLabel(a, b)) };
}

function sseBody(chunks) {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(c) {
      for (const ch of chunks) c.enqueue(enc.encode(ch));
      c.close();
    },
  });
}

test("splitThinking: closed tags, several tags, an open tag still streaming, none at all", () => {
  const F = load();
  assert.deepEqual(F.splitThinking("<think>plan it</think>\nAnswer."), { thinking: "plan it", text: "Answer.", open: false });
  assert.deepEqual(F.splitThinking("<think>a</think>x<think>b</think>y"), { thinking: "a\n\nb", text: "xy", open: false });
  assert.deepEqual(F.splitThinking("<think>still going"), { thinking: "still going", text: "", open: true });
  assert.deepEqual(F.splitThinking("plain"), { thinking: "", text: "plain", open: false });
  assert.deepEqual(F.splitThinking("<think>  </think>hi"), { thinking: "", text: "hi", open: false });
});

test("thinking summary: live says Thinking…, finished says how long it thought", () => {
  const F = load();
  assert.equal(F.thinkSummaryLabel("one two three", true), "Thinking… (3 words so far)");
  assert.equal(F.thinkSummaryLabel("", true), "Thinking…");
  assert.equal(F.thinkSummaryLabel("one two", false), "Thought for 2 words — click to read");
  assert.equal(F.thinkSummaryLabel("one", false), "Thought for 1 word — click to read");
});

test("parseBlocks: heading levels, quote, rule, table, task items, numbered start, wrapped item", () => {
  const F = load();
  const b = F.parseBlocks("# One\n## Two\n#### Four\n> quoted\n> more\n\n---\n\n| a | b |\n|---|---|\n| 1 | 2 |\n| 3 |\n\n- [ ] todo\n- [x] done\n\n3. third\n4. fourth\n   wrapped\n\nend");
  assert.deepEqual(b.map((x) => x.type), ["h", "h", "h", "bq", "hr", "table", "ul", "ol", "p"]);
  assert.deepEqual(b.slice(0, 3).map((x) => x.level), [1, 2, 4]);
  assert.equal(b[3].text, "quoted\nmore");
  assert.deepEqual(b[5], { type: "table", head: ["a", "b"], rows: [["1", "2"], ["3"]] });
  assert.deepEqual(b[6].items, ["[ ] todo", "[x] done"]);
  assert.equal(b[7].start, 3);
  assert.deepEqual(b[7].items, ["third", "fourth\nwrapped"]);
  // the old shapes still hold (the earlier tests depend on them)
  const old = F.parseBlocks("Intro\n\n```bash\nls\n```\n- one\n- two\n1. a\n# Title");
  assert.deepEqual(old.map((x) => x.type), ["p", "code", "ul", "ol", "h"]);
  assert.equal(old[3].start, undefined);
  // a lone pipe line without a separator row is a paragraph, not a table; "- - -" is a rule
  assert.equal(F.parseBlocks("| not | table |")[0].type, "p");
  assert.equal(F.parseBlocks("- - -")[0].type, "hr");
});

test("parseInline: italics, strikethrough and bare links; code wins; javascript: stays text; asterisks in math stay text", () => {
  const F = load();
  assert.deepEqual(F.parseInline("a *b* _c_ ~~d~~").map((p) => [p.t, p.text]), [["text", "a "], ["i", "b"], ["text", " "], ["i", "c"], ["text", " "], ["s", "d"]]);
  const bare = F.parseInline("open http://100.107.13.126:33843/ now.");
  assert.deepEqual(bare.map((p) => p.t), ["text", "a", "text"]);
  assert.equal(bare[1].href, "http://100.107.13.126:33843/");
  assert.deepEqual(F.parseInline("`*not italic*`").map((p) => p.t), ["code"]);
  assert.ok(F.parseInline("[x](javascript:alert(1))").every((p) => p.t === "text"));
  assert.ok(F.parseInline("2*3*4 and snake_case_name").every((p) => p.t === "text"));
  assert.deepEqual(F.parseInline("**bold** and *it*").map((p) => p.t), ["b", "text", "i"]);
});

test("provider stream: reasoning deltas go to onReasoning, never into the reply text", async () => {
  const chunks = [
    'data: {"choices":[{"delta":{"role":"assistant","content":"","reasoning":"We "}}]}\n',
    'data: {"choices":[{"delta":{"content":"","reasoning":"think."}}]}\n',
    'data: {"choices":[{"delta":{"content":"391"}}]}\n',
    "data: [DONE]\n",
  ];
  const text = [];
  const thoughts = [];
  const full = await readProviderSse(sseBody(chunks), (d) => text.push(d), null, (r) => thoughts.push(r));
  assert.equal(full, "391");
  assert.deepEqual(text, ["391"]);
  assert.deepEqual(thoughts, ["We ", "think."]);
  // reasoning_content (other servers' name) counts too; no callback given → nothing breaks
  const full2 = await readProviderSse(sseBody(['data: {"choices":[{"delta":{"reasoning_content":"hm","content":"ok"}}]}\n']), () => {});
  assert.equal(full2, "ok");
});

test("thinkingTagger wraps one round's reasoning in <think> tags on the stream, caps it, and logs all of it", () => {
  const out = [];
  const log = [];
  const t = thinkingTagger((p) => out.push(p), log);
  t.reasoning("plan ");
  t.reasoning("it");
  t.content("Answer");
  t.content(" more");
  t.close();
  assert.equal(out.join(""), "<think>plan it</think>\nAnswer more");
  assert.deepEqual(log, ["plan ", "it"]);
  // a round with no reasoning writes no tags
  const out2 = [];
  const t2 = thinkingTagger((p) => out2.push(p), []);
  t2.content("x");
  t2.close();
  assert.equal(out2.join(""), "x");
  // the live stream gets at most THINK_STREAM_CAP characters of thinking (plus …); the log keeps all
  const out3 = [];
  const log3 = [];
  const t3 = thinkingTagger((p) => out3.push(p), log3);
  t3.reasoning("a".repeat(THINK_STREAM_CAP + 500));
  t3.reasoning("b".repeat(10));
  t3.close();
  const streamed = out3.join("");
  assert.equal(streamed.length, "<think>".length + THINK_STREAM_CAP + 1 + "</think>\n".length);
  assert.equal(log3.join("").length, THINK_STREAM_CAP + 510);
});

test("the page and the client carry saved thinking as data-think, escaped, and style the fold", () => {
  assert.match(PAGE, /data-think="\$\{escapeHtml\(think\)\}"/);
  assert.match(PAGE, /function savedThinking\(row\)/);
  assert.match(UX, /setAttribute\("data-think", opts\.thinking\)/);
  assert.match(UX, /reply\.meta\.thinking/);
  for (const sel of [".chat-think", ".chat-think-body", ".chat-table", ".chat-md blockquote", ".chat-task"]) assert.ok(CSS.includes(sel), sel);
  const body = SRC.replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(body, /innerHTML|outerHTML|insertAdjacentHTML/);
});

test("live rendering: the thinking fold sits first, steps after it, prose last; the finished bubble folds data-think above the answer", () => {
  const created = [];
  function el(tag) {
    const node = {
      tag, children: [], attrs: {}, _text: "", className: "", type: "", disabled: false, checked: false,
      get textContent() { return this._text || this.children.map((c) => c.textContent).join(""); },
      set textContent(v) { this._text = String(v); this.children = []; },
      appendChild(c) { this.children.push(c); c.parentNode = this; return c; },
      insertBefore(c, ref) { const i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); c.parentNode = this; return c; },
      removeChild(c) { this.children = this.children.filter((x) => x !== c); },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
      hasAttribute(k) { return k in this.attrs; },
      addEventListener() {},
      get nextSibling() { const p = this.parentNode; if (!p) return null; return p.children[p.children.indexOf(this) + 1] || null; },
      querySelector(sel) {
        const m = /^(\w+)?(?:\.([\w-]+))?$/.exec(sel);
        const want = (n) => (!m[1] || n.tag === m[1]) && (!m[2] || String(n.className).split(" ").includes(m[2]));
        const walk = (n) => { for (const c of n.children) { if (want(c)) return c; const d = walk(c); if (d) return d; } return null; };
        return walk(this);
      },
      querySelectorAll() { return []; },
      get classList() { const self = this; return { add(c) { if (!self.className.split(" ").includes(c)) self.className = (self.className + " " + c).trim(); }, contains(c) { return self.className.split(" ").includes(c); } }; },
      get firstChild() { return this.children[0] || null; },
      get lastChild() { return this.children[this.children.length - 1] || null; },
      get childNodes() { return this.children; },
    };
    created.push(node);
    return node;
  }
  const document = { createElement: el, createTextNode: (t) => ({ tag: "#text", textContent: String(t), children: [] }), getElementById: () => null, readyState: "complete", addEventListener() {} };
  const ctx = { window: {}, document, MutationObserver: function () { return { observe() {} }; }, EventSource: function () {}, setTimeout, clearTimeout, navigator: {} };
  vm.runInNewContext(SRC, ctx);
  // Reach renderLive/formatFinished through the DOM hooks: emulate a thread with one finished assistant bubble.
  const bubble = el("div");
  bubble.className = "chat-bubble rick";
  bubble.setAttribute("data-role", "assistant");
  bubble.setAttribute("data-think", "weigh the options");
  const body = el("div");
  body.className = "chat-bubble-body";
  body.textContent = "## Plan\n\n- [x] done\n\n| a | b |\n|---|---|\n| 1 | 2 |";
  bubble.appendChild(body);
  const thread = el("div");
  thread.appendChild(bubble);
  thread.querySelectorAll = () => [bubble];
  document.getElementById = (id) => (id === "chat-thread" ? thread : null);
  vm.runInNewContext(SRC, ctx); // boot runs now that the thread exists
  assert.equal(bubble.getAttribute("data-md"), "1");
  const fold = body.children[0];
  assert.equal(fold.tag, "details");
  assert.equal(fold.className, "chat-think");
  assert.equal(fold.children[0].textContent, "Thought for 3 words — click to read");
  assert.equal(fold.children[1].textContent, "weigh the options");
  assert.deepEqual(body.children.slice(1).map((c) => c.tag), ["h4", "ul", "div"]);
  assert.equal(body.children[2].children[0].children[0].tag, "input");
  assert.equal(body.children[2].children[0].children[0].checked, true);
  assert.equal(body.children[3].children[0].tag, "table");
});
