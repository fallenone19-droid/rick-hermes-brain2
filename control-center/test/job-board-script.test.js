/**
 * public/job-board.js itself (the real file, a small stand-in page): what the Jobs panel shows, and the click on "Send to Inspector".
 * Nothing may be sent to the Inspector without that click, and text from the server must go on the page as text.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "job-board.js"), "utf8");

class El {
  constructor(tag) { this.tagName = tag; this.children = []; this.parentNode = null; this.attrs = {}; this.listeners = {}; this.className = ""; this._text = ""; this.disabled = false; this.value = ""; }
  set innerHTML(_v) { throw new Error("the script set innerHTML"); }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set textContent(v) { this.children = []; this._text = String(v); }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  insertBefore(c, ref) { c.parentNode = this; this.children.splice(this.children.indexOf(ref), 0, c); return c; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  addEventListener(t, f) { this.listeners[t] = f; }
  all() { return this.children.flatMap((c) => [c, ...c.all()]); }
  querySelector(sel) { const m = /^\[([\w-]+)="(.*)"\]$/.exec(sel); return this.all().find((e) => e.attrs[m[1]] === m[2]) || null; }
  byClass(cls) { return this.all().filter((e) => e.className.split(" ").includes(cls)); }
}

/** A chat page with #chat-thread and the CSRF field; `boards` are the answers /api/jobs/board gives, in order (the last repeats). */
function pageWith(boards, inspectAnswer = { ok: true }) {
  const root = new El("main");
  const thread = root.appendChild(new El("div"));
  const csrf = Object.assign(new El("input"), { value: "csrf_tok" });
  const calls = [];
  let n = 0;
  let tick = null;
  const context = {
    document: { getElementById: (id) => ({ "chat-thread": thread, "rick-chat-csrf": csrf })[id] || null, createElement: (t) => new El(t) },
    setInterval: (f) => { tick = f; return 1; },
    encodeURIComponent,
    fetch: (url, opts = {}) => {
      calls.push({ url, method: opts.method || "GET", body: opts.body });
      if (url === "/api/jobs/board") return Promise.resolve({ ok: true, json: () => Promise.resolve(boards[Math.min(n++, boards.length - 1)]) });
      return typeof inspectAnswer === "function" ? inspectAnswer() : Promise.resolve({ json: () => Promise.resolve(inspectAnswer) });
    },
  };
  vm.runInNewContext(SCRIPT, context);
  return { root, thread, calls, poll: () => tick(), posts: () => calls.filter((c) => c.method === "POST") };
}
const settle = () => new Promise((r) => setTimeout(r, 10));
const row = (o) => ({ owner: "rick", ownerName: "Rick", mine: true, jobId: "job_1", name: "Tip calculator", status: "completed", statusLabel: "Completed (not inspected)", round: 0, grade: null, line: "", message: "", canInspect: true, ...o });
const board = (...receipts) => ({ ok: true, me: "rick", receipts });

describe("the Jobs panel (public/job-board.js)", () => {
  it("lists both assistants' jobs as text, with the button only on this assistant's finished job", async () => {
    const page = pageWith([board(row({ line: "<img src=x onerror=alert(1)> 4 files" }), row({ owner: "morty", ownerName: "Morty", mine: false, jobId: "job_2", name: "Recipe box", status: "in_progress", statusLabel: "In progress", canInspect: false }), row({ jobId: "job_3", name: "Old job", status: "passed", statusLabel: "Passed inspection", grade: "A", canInspect: false }))]);
    await settle();
    const box = page.root.children[0];
    assert.equal(box.id, "job-board"); // above the chat thread
    assert.equal(page.root.children[1], page.thread);
    assert.equal(box.children[0].textContent, "Jobs (3, 1 active)");
    const rows = box.byClass("jb-row");
    assert.deepEqual(rows.map((r) => r.byClass("jb-name")[0].textContent), ["Tip calculator", "Morty: Recipe box", "Old job"]);
    assert.equal(rows[0].byClass("jb-line")[0].textContent, "<img src=x onerror=alert(1)> 4 files"); // shown, not run
    assert.equal(rows[2].byClass("jb-status")[0].textContent, "Passed inspection · A");
    assert.deepEqual(rows.map((r) => r.byClass("jb-inspect").length), [1, 0, 0]);
    assert.ok(rows[1].className.includes("jb-other"));
    assert.equal(page.posts().length, 0); // looking at the panel sends nothing
    page.poll();
    await settle();
    assert.equal(page.posts().length, 0); // neither does the 5-second refresh
  });

  it("the click sends that one job with the CSRF token, once, and says so", async () => {
    const page = pageWith([board(row())]);
    await settle();
    const button = page.root.children[0].byClass("jb-inspect")[0];
    const msg = page.root.children[0].byClass("jb-msg")[0];
    button.listeners.click();
    assert.equal(button.disabled, true);
    assert.equal(button.textContent, "Sending…");
    assert.deepEqual(page.posts().map((c) => [c.url, JSON.parse(c.body)]), [["/api/chat/jobs/job_1/inspect", { csrf: "csrf_tok" }]]);
    await settle();
    assert.match(msg.textContent, /Sent to the Inspector/);
  });

  it("a refusal shows the server's sentence; no connection turns the button back on", async () => {
    const refused = pageWith([board(row())], { ok: false, message: "This job is still being built. Wait for it to finish." });
    await settle();
    refused.root.children[0].byClass("jb-inspect")[0].listeners.click();
    const msg = refused.root.children[0].byClass("jb-msg")[0];
    await settle();
    assert.equal(msg.textContent, "This job is still being built. Wait for it to finish.");

    const offline = pageWith([board(row())], () => Promise.reject(new Error("network")));
    await settle();
    const button = offline.root.children[0].byClass("jb-inspect")[0];
    button.listeners.click();
    await settle();
    assert.equal(button.disabled, false);
    assert.equal(button.textContent, "Send to Inspector");
    assert.match(offline.root.children[0].byClass("jb-msg")[0].textContent, /Could not reach the server/);
  });

  it("puts a new verdict in the chat once, as text, and not the one that was already there when the page opened", async () => {
    const page = pageWith([board(row({ message: "old verdict", status: "sent_back", statusLabel: "Sent back", canInspect: false })), board(row({ message: "Grade C <b>fix</b>:\n1. the test checks nothing", round: 2, status: "sent_back", statusLabel: "Sent back", canInspect: false }))]);
    await settle();
    assert.equal(page.thread.children.length, 0);
    page.poll();
    await settle();
    page.poll();
    await settle();
    assert.equal(page.thread.children.length, 1);
    assert.equal(page.thread.byClass("chat-bubble-body")[0].textContent, "Grade C <b>fix</b>:\n1. the test checks nothing");
    assert.equal(page.thread.byClass("who")[0].textContent, "Inspector");
  });

  it("says so when there are no jobs", async () => {
    const page = pageWith([board()]);
    await settle();
    assert.equal(page.root.children[0].children[0].textContent, "Jobs (0)");
    assert.match(page.root.children[0].byClass("jb-row")[0].textContent, /No jobs yet/);
  });
});
