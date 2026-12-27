/**
 * "What changed" (2026-12-27): lib/text-diff.js (line diffs, caps, the saved meta), the write_file / edit_file hook that
 * reports each change, and the chat page's folded per-file diff view (public/rick-chat-stream.js renderChanges). Text from
 * files goes on the page as text, never as HTML.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { CHANGES_META_MAX, DIFF_MAX_LINES, changeStepLine, changesMeta, fileChangeRecord, unifiedDiff } from "../lib/text-diff.js";
import { executeRickSecurityTool } from "../lib/rick-security-tools.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (p) => fs.readFileSync(path.join(here, "..", p), "utf8");
const SRC = read("public/rick-chat-stream.js");

describe("unifiedDiff", () => {
  it("shows an edit in the middle as one hunk with context, and counts it", () => {
    const before = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"].join("\n");
    const after = ["a", "b", "c", "d", "E", "f", "g", "h", "i", "j", "k"].join("\n");
    const d = unifiedDiff(before, after);
    assert.deepEqual({ added: d.added, removed: d.removed, truncated: d.truncated }, { added: 2, removed: 1, truncated: "" });
    // the two edits are 5 lines apart, inside each other's 3 lines of context, so they share one hunk
    assert.equal(d.text, ["@@ -2,9 +2,10 @@", " b", " c", " d", "-e", "+E", " f", " g", " h", " i", " j", "+k"].join("\n"));
    const far = unifiedDiff("a\nb\nc\nd\ne\nf\ng\nh\ni\nj\nk\nl", "A\nb\nc\nd\ne\nf\ng\nh\ni\nj\nk\nL");
    assert.equal(far.text, ["@@ -1,4 +1,4 @@", "-a", "+A", " b", " c", " d", "@@ -9,4 +9,4 @@", " i", " j", " k", "-l", "+L"].join("\n"));
  });
  it("nothing changed, a new file, Windows line ends, and a file too big to show", () => {
    assert.deepEqual(unifiedDiff("x\ny\n", "x\r\ny\r\n"), { added: 0, removed: 0, text: "", truncated: "" });
    const made = unifiedDiff("", "one\ntwo");
    assert.equal(made.text, "@@ -1,0 +1,2 @@\n+one\n+two"); assert.equal(made.added, 2);
    const big = Array.from({ length: DIFF_MAX_LINES + 5 }, (_, i) => `line ${i}`);
    const d = unifiedDiff(big.join("\n"), big.concat(["tail"]).filter((l) => l !== "line 3").join("\n"));
    assert.deepEqual({ added: d.added, removed: d.removed, text: d.text }, { added: 1, removed: 1, text: "" });
    assert.match(d.truncated, /too large to show/);
  });
  it("records, the saved meta and the live step line", () => {
    const made = fileChangeRecord({ path: "site/index.html", before: null, after: "<h1>Hi</h1>\n" });
    assert.deepEqual({ kind: made.kind, added: made.added, removed: made.removed }, { kind: "created", added: 1, removed: 0 });
    assert.match(made.diff, /^@@ -1,0 \+1,1 @@\n\+<h1>Hi<\/h1>$/);
    const same = fileChangeRecord({ path: "a", before: "x", after: "x" });
    assert.equal(same.kind, "unchanged");
    const edited = fileChangeRecord({ path: "a.js", before: "1\n2\n", after: "1\n3\n" });
    assert.equal(changeStepLine(edited), "[changed a.js: edited, +1 −1]");
    assert.deepEqual(changesMeta([same]), {});
    assert.deepEqual(changesMeta([]), {});
    const m = changesMeta([made, same, edited]);
    assert.deepEqual(m.changes.map((c) => c.path), ["site/index.html", "a.js"]);
    // too much in one message: the biggest diffs are left out, the counts stay
    const huge = fileChangeRecord({ path: "big.css", before: "", after: Array.from({ length: 900 }, (_, i) => `.c${i}{margin:0 0 0 ${i}px;padding:${i}px}`).join("\n") });
    const many = changesMeta(Array.from({ length: 6 }, () => ({ ...huge })).concat([edited]));
    assert.ok(JSON.stringify(many.changes).length <= CHANGES_META_MAX + 2000);
    assert.equal(many.changes.at(-1).diff, edited.diff, "the small diff is kept");
    assert.match(many.changes[0].note, /left out/);
    assert.equal(many.changes[0].added, 900);
  });
});

describe("the tool hook", () => {
  it("write_file and edit_file report before/after to onFileChange; a blocked write reports nothing", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rick-changes-"));
    const seen = [];
    const ctx = { onFileChange: (c) => seen.push(c) };
    const file = path.join(dir, "notes.txt");
    assert.match(await executeRickSecurityTool("write_file", { path: file, content: "one\ntwo\n" }, ctx), /^ok/);
    assert.match(await executeRickSecurityTool("edit_file", { path: file, old_text: "two", new_text: "three" }, ctx), /^ok/);
    assert.match(await executeRickSecurityTool("write_file", { path: path.join(dir, ".env"), content: "X=1" }, ctx), /^BLOCKED/);
    assert.deepEqual(seen.map((c) => [path.basename(c.path), c.before, c.after]), [["notes.txt", null, "one\ntwo\n"], ["notes.txt", "one\ntwo\n", "one\nthree\n"]]);
    const noHook = await executeRickSecurityTool("write_file", { path: file, content: "four\n" }, {});
    assert.match(noHook, /^ok/, "no hook, no problem");
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

/** Enough of a DOM for renderChanges: elements with children, attributes, className, querySelector(tag.class), insertBefore. */
function dom() {
  function el(tag) {
    const node = {
      tag, className: "", children: [], attrs: {}, parentNode: null, _text: "",
      get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); },
      set textContent(v) { this.children = []; this._text = String(v); },
      set innerHTML(_v) { throw new Error("innerHTML used"); },
      setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; },
      appendChild(c) { c.parentNode = this; this.children.push(c); return c; }, addEventListener() {},
      insertBefore(c, ref) { c.parentNode = this; const i = ref ? this.children.indexOf(ref) : -1; if (i < 0) this.children.push(c); else this.children.splice(i, 0, c); return c; },
      removeChild(c) { this.children = this.children.filter((x) => x !== c); return c; },
      querySelector(sel) {
        const m = /^(\w+)?(?:\.([\w-]+))?$/.exec(sel);
        const want = (n) => (!m[1] || n.tag === m[1]) && (!m[2] || String(n.className).split(" ").includes(m[2]));
        const walk = (n) => { for (const c of n.children) { if (want(c)) return c; const d = walk(c); if (d) return d; } return null; };
        return walk(this);
      },
      querySelectorAll() { return []; },
      get classList() { const self = this; return { add(c) { if (!self.className.split(" ").includes(c)) self.className = (self.className + " " + c).trim(); }, contains(c) { return self.className.split(" ").includes(c); }, remove(c) { self.className = self.className.split(" ").filter((x) => x !== c).join(" "); } }; },
      get firstChild() { return this.children[0] || null; }, get lastChild() { return this.children[this.children.length - 1] || null; }, get childNodes() { return this.children; },
      get nextSibling() { const p = this.parentNode; if (!p) return null; const i = p.children.indexOf(this); return p.children[i + 1] || null; },
    };
    return node;
  }
  const document = { createElement: el, createTextNode: (t) => ({ tag: "#text", textContent: String(t), children: [] }), getElementById: () => null, readyState: "complete", addEventListener() {} };
  const ctx = { window: {}, document, MutationObserver: function () { return { observe() {} }; }, EventSource: function () {}, setTimeout, clearTimeout, navigator: {} };
  vm.runInNewContext(SRC, ctx);
  return { el, document, ctx, F: ctx.window.RickChatFormat };
}
const all = (n) => n.children.flatMap((c) => [c, ...all(c)]);

describe("the What changed fold on the page", () => {
  it("a finished reply with saved changes gets the fold after the thinking fold, files folded, diff lines coloured, as text", () => {
    const d = dom();
    const changes = [
      { path: "site/index.html", kind: "edited", added: 2, removed: 1, diff: "@@ -1,2 +1,3 @@\n-<h1>Old</h1>\n+<h1>New</h1>\n+<img src=x onerror=alert(1)>\n <p>", note: "" },
      { path: "site/app.js", kind: "created", added: 40, removed: 0, diff: "", note: "new file, 40 lines" },
    ];
    const bubble = d.el("div"); bubble.className = "chat-bubble rick"; bubble.setAttribute("data-role", "assistant");
    bubble.setAttribute("data-think", "plan it"); bubble.setAttribute("data-changes", JSON.stringify(changes));
    const body = d.el("div"); body.className = "chat-bubble-body"; body.textContent = "Done: the heading is new.";
    bubble.appendChild(body);
    const thread = d.el("div"); thread.appendChild(bubble); thread.querySelectorAll = () => [bubble];
    d.document.getElementById = (id) => (id === "chat-thread" ? thread : null);
    vm.runInNewContext(SRC, d.ctx);
    assert.deepEqual(body.children.map((c) => c.tag + "." + c.className.split(" ")[0]), ["details.chat-think", "details.chat-changes", "p."]);
    const fold = body.children[1];
    assert.equal(fold.children[0].textContent, "What changed · 2 files · +42 −1 — click to see the diff");
    const files = fold.children[1].children;
    assert.equal(files.length, 2);
    assert.equal(files[0].children[0].textContent, "site/index.html · edited · +2 −1");
    const pre = files[0].querySelector("pre.chat-diff");
    const spans = pre.children.filter((c) => c.tag === "span");
    assert.deepEqual(spans.map((s) => s.className), ["diff-hunk", "diff-del", "diff-add", "diff-add", "diff-ctx"]);
    assert.equal(spans[3].textContent, "+<img src=x onerror=alert(1)>"); // shown, not run
    assert.equal(files[1].querySelector("pre.chat-diff"), null);
    assert.equal(files[1].querySelector("p.chat-change-note").textContent, "new file, 40 lines");
    assert.equal(d.F.parseChanges("not json").length, 0); assert.equal(d.F.parseChanges("").length, 0);
    assert.deepEqual(JSON.parse(JSON.stringify(d.F.parseChanges('[{"path":"a"},{"nope":1}]'))), [{ path: "a" }]);
  });
  it("the live step line folds as a step; the page, client and server are wired; CSS present", () => {
    const d = dom();
    assert.deepEqual(JSON.parse(JSON.stringify(d.F.splitLiveSteps("x\n[changed a.js: edited, +1 −1]\ny"))), { steps: ["changed a.js: edited, +1 −1"], prose: "x\ny" });
    const pages = read("lib/stage-a-pages.js");
    assert.match(pages, /function savedChanges\(row\)/); assert.match(pages, /data-changes="\$\{escapeHtml\(changes\)\}"/);
    const ux = read("public/rick-chat-ux.js");
    assert.match(ux, /setAttribute\("data-changes", opts\.changes\)/); assert.match(ux, /Array\.isArray\(reply\.meta\.changes\)/);
    const chat = read("lib/rick-chat.js");
    assert.match(chat, /onFileChange, deliveryCheck: \(folder\) => doneGate\.deliveryCheck\(folder, ctx\.text\), post:/); assert.match(chat, /\.\.\.changesMeta\(fileChanges\)/); assert.match(chat, /changeStepLine\(rec\)/);
    const tools = read("lib/rick-security-tools.js");
    assert.equal((tools.match(/ctx\.onFileChange\(\{ path: a\.path, file: target, before, after/g) || []).length, 2);
    const css = read("public/inner.css");
    for (const sel of [".chat-changes", ".chat-change > summary", ".chat-diff .diff-add", ".chat-diff .diff-del", ".diff-hunk"]) assert.ok(css.includes(sel), sel);
    assert.doesNotMatch(SRC, /\.innerHTML\s*=/);
  });
});
