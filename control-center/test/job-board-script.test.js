/**
 * public/job-board.js itself (the real file, on a small stand-in of the Jobs page): what the page shows, and the clicks on
 * Send to Inspector, Put in the example folder and Delete. Nothing is sent without a click (Delete asks first), and text from
 * the server goes on the page as text.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const SCRIPT = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "job-board.js"), "utf8");

class El {
  constructor(tag) { this.tagName = tag; this.children = []; this.parentNode = null; this.attrs = {}; this.listeners = {}; this.className = ""; this._text = ""; this.disabled = false; this.value = ""; this.title = ""; }
  set innerHTML(_v) { throw new Error("the script set innerHTML"); }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(""); }
  set textContent(v) { this.children = []; this._text = String(v); }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  setAttribute(k, v) { this.attrs[k] = String(v); } getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  addEventListener(t, f) { this.listeners[t] = f; }
  all() { return this.children.flatMap((c) => [c, ...c.all()]); }
  querySelectorAll(sel) { assert.equal(sel, "li.jb-row"); return this.all().filter((e) => e.tagName === "li" && e.className.split(" ").includes("jb-row")); }
  byClass(cls) { return this.all().filter((e) => e.className.split(" ").includes(cls)); }
}

/** The Jobs page: #jobs-page and the CSRF field; `boards` are the answers /api/jobs/board gives, in order (the last repeats). */
function pageWith(boards, answer = { ok: true }, { confirm = true, prompt = "fast, real photos" } = {}) {
  const root = new El("div");
  const csrf = Object.assign(new El("input"), { value: "csrf_tok" });
  const calls = []; const asked = [];
  let n = 0; let tick = null;
  const context = {
    document: { getElementById: (id) => ({ "jobs-page": root, "jobs-page-csrf": csrf })[id] || null, createElement: (t) => new El(t) },
    window: { confirm: (q) => { asked.push(["confirm", q]); return confirm; }, prompt: (q) => { asked.push(["prompt", q]); return prompt; } },
    setInterval: (f) => { tick = f; return 1; },
    encodeURIComponent, JSON,
    fetch: (url, opts = {}) => {
      calls.push({ url, method: opts.method || "GET", body: opts.body });
      if (url === "/api/jobs/board") return Promise.resolve({ ok: true, json: () => Promise.resolve(boards[Math.min(n++, boards.length - 1)]) });
      return typeof answer === "function" ? answer(url) : Promise.resolve({ json: () => Promise.resolve(answer) });
    },
  };
  vm.runInNewContext(SCRIPT, context);
  return { root, calls, asked, poll: () => tick(), posts: () => calls.filter((c) => c.method === "POST"), rows: () => root.byClass("jb-row") };
}
const settle = () => new Promise((r) => setTimeout(r, 10));
const row = (o) => ({ owner: "rick", ownerName: "Rick", mine: true, jobId: "job_1", name: "Tip calculator", status: "completed", statusLabel: "Completed (not inspected)", round: 0, grade: null, line: "4 files", message: "", canInspect: true, canExample: true, canDelete: true, ...o });
const board = (...receipts) => ({ ok: true, me: "rick", meName: "Rick", receipts });

describe("the Jobs page (public/job-board.js)", () => {
  it("lists both assistants' jobs as text; buttons only on this assistant's jobs, as the server allows", async () => {
    const page = pageWith([board(
      row({ line: "<img src=x onerror=alert(1)> 4 files" }),
      row({ owner: "morty", ownerName: "Morty", mine: false, jobId: "job_2", name: "Recipe box", status: "in_progress", statusLabel: "In progress", canInspect: false, canExample: false, canDelete: false }),
      row({ jobId: "job_3", name: "Old job", status: "passed", statusLabel: "Passed inspection", grade: "A", canInspect: false, message: "Grade A. <b>fine</b>", round: 2 }),
      row({ jobId: "job_4", name: "Building now", status: "in_progress", statusLabel: "In progress", canInspect: false, canExample: false, canDelete: false }),
    )]);
    await settle();
    assert.equal(page.root.byClass("jb-count")[0].textContent, "4 jobs, 2 active");
    const rows = page.rows();
    assert.deepEqual(rows.map((r) => r.byClass("jb-name")[0].textContent), ["Tip calculator", "Morty: Recipe box", "Old job", "Building now"]);
    assert.equal(rows[0].byClass("jb-line")[0].textContent, "<img src=x onerror=alert(1)> 4 files"); // shown, not run
    assert.equal(rows[2].byClass("jb-status")[0].textContent, "Passed inspection · A");
    assert.deepEqual(rows.map((r) => [r.byClass("jb-inspect").length, r.byClass("jb-example").length, r.byClass("jb-delete").length]), [[1, 1, 1], [0, 0, 0], [0, 1, 1], [0, 0, 0]]);
    assert.ok(rows[1].className.includes("jb-other"));
    assert.match(rows[1].byClass("note")[0].textContent, /Morty holds this job/);
    assert.equal(rows[2].byClass("jb-verdict-text")[0].textContent, "Grade A. <b>fine</b>"); // the Inspector's note sits under its row, as text
    assert.match(rows[2].all().find((e) => e.tagName === "summary").textContent, /round 2/);
    assert.equal(rows[3].byClass("note")[0].textContent, "Working on it…");
    assert.equal(page.posts().length, 0); // looking at the page sends nothing
    page.poll(); await settle();
    assert.equal(page.posts().length, 0); // neither does the 5-second refresh
  });

  it("Send to Inspector posts that one job with the CSRF token, once, and says so", async () => {
    const page = pageWith([board(row())]);
    await settle();
    const button = page.rows()[0].byClass("jb-inspect")[0];
    const msg = page.rows()[0].byClass("jb-msg")[0];
    button.listeners.click();
    assert.equal(button.disabled, true); assert.equal(button.textContent, "Sending…");
    assert.deepEqual(page.posts().map((c) => [c.url, JSON.parse(c.body)]), [["/api/chat/jobs/job_1/inspect", { csrf: "csrf_tok" }]]);
    await settle();
    assert.match(page.root.textContent, /Sent to the Inspector/);
    assert.equal(page.asked.length, 0);
  });

  it("Delete asks first; No sends nothing; Yes posts the delete and shows the server's sentence", async () => {
    const no = pageWith([board(row())], { ok: true }, { confirm: false });
    await settle();
    no.rows()[0].byClass("jb-delete")[0].listeners.click();
    assert.equal(no.posts().length, 0);
    assert.match(no.asked[0][1], /Take “Tip calculator” off the Jobs list\? Its folder and its chat stay/);

    const yes = pageWith([board(row()), board()], { ok: true, message: "Taken off the Jobs list. Its folder and its chat were not touched." });
    await settle();
    yes.rows()[0].byClass("jb-delete")[0].listeners.click();
    assert.deepEqual(yes.posts().map((c) => [c.url, JSON.parse(c.body)]), [["/api/jobs/job_1/delete", { csrf: "csrf_tok" }]]);
    await settle(); await settle();
    assert.match(yes.root.textContent, /No jobs yet/); // the refresh after the click drew the empty board
  });

  it("Put in the example folder asks for a note, sends it, and shows where it went; Cancel sends nothing", async () => {
    const page = pageWith([board(row())], { ok: true, message: "Saved in the library as examples/tip-calculator (3 files). The note beside it can be edited." });
    await settle();
    page.rows()[0].byClass("jb-example")[0].listeners.click();
    assert.deepEqual(page.posts().map((c) => [c.url, JSON.parse(c.body)]), [["/api/jobs/job_1/example", { csrf: "csrf_tok", note: "fast, real photos" }]]);
    await settle();
    assert.match(page.root.textContent, /examples\/tip-calculator/);

    const cancel = pageWith([board(row())], { ok: true }, { prompt: null });
    await settle();
    cancel.rows()[0].byClass("jb-example")[0].listeners.click();
    assert.equal(cancel.posts().length, 0);
  });

  it("a refusal shows the server's sentence and turns the button back on; no connection too", async () => {
    const refused = pageWith([board(row())], { ok: false, message: "This job is being built or inspected right now. Wait for that to finish (or press Stop) first." });
    await settle();
    const b = refused.rows()[0].byClass("jb-delete")[0];
    b.listeners.click(); await settle();
    assert.equal(refused.rows()[0].byClass("jb-msg")[0].textContent, "This job is being built or inspected right now. Wait for that to finish (or press Stop) first.");
    assert.equal(b.disabled, false); assert.equal(b.textContent, "Delete");

    const offline = pageWith([board(row())], () => Promise.reject(new Error("network")));
    await settle();
    const button = offline.rows()[0].byClass("jb-inspect")[0];
    button.listeners.click(); await settle();
    assert.equal(button.disabled, false); assert.equal(button.textContent, "Send to Inspector");
    assert.match(offline.rows()[0].byClass("jb-msg")[0].textContent, /Could not reach the server/);
  });

  it("an unchanged board is not redrawn; says so when there are no jobs; never on the chat page", async () => {
    const page = pageWith([board(row())]);
    await settle();
    const first = page.rows()[0];
    page.poll(); await settle();
    assert.equal(page.rows()[0], first, "same answer, same row element");
    const empty = pageWith([board()]);
    await settle();
    assert.match(empty.root.textContent, /No jobs yet/);
    assert.doesNotMatch(SCRIPT, /chat-thread|innerHTML/);
  });
});
