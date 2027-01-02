/**
 * Keep talking in an older chat (Michael, 2027-01-01): continueUserThread and POST /api/chat/threads/:id/continue.
 * One current chat at all times; refused while an answer is on its way, from an out-of-date page, or for a trashed chat.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { extractActiveThreadId, extractCsrf, httpRequest, login, withTestServer } from "./helpers.js";

const close = { Connection: "close" };
async function signedIn(base) {
  const { cookie } = await login(base); const headers = { cookie, ...close };
  const page = async () => { const r = await httpRequest(base, "GET", "/chat", { headers }); return { csrf: extractCsrf(r.body), active: extractActiveThreadId(r.body), body: r.body }; };
  const post = (url, body) => httpRequest(base, "POST", url, { headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const say = async (p, message) => post("/api/chat", { csrf: p.csrf, expectedThreadId: p.active, clientRequestId: `creq_${Math.random().toString(36).slice(2)}${Date.now()}`, message });
  return { page, post, say };
}

test("an older chat becomes the current one, takes messages again, and the other one is kept as older", async () => {
  await withTestServer(async ({ base }) => {
    const c = await signedIn(base);
    let p = await c.page(); const first = p.active;
    assert.equal((await c.say(p, "Hello from the first chat")).status, 200);
    const neu = await c.post("/api/chat/new", { csrf: p.csrf, expectedThreadId: first }); assert.equal(neu.json.ok, true);
    p = await c.page(); const second = p.active; assert.notEqual(second, first);
    assert.equal((await c.say(p, "Hello from the second chat")).status, 200);

    const stale = await c.post(`/api/chat/threads/${first}/continue`, { csrf: p.csrf, expectedThreadId: first });
    assert.equal(stale.status, 409); assert.equal(stale.json.errorCode, "CHAT_STALE_THREAD");
    assert.equal((await c.post(`/api/chat/threads/${first}/continue`, { csrf: "wrong", expectedThreadId: second })).json.ok, false);
    assert.equal((await c.page()).active, second);

    const ok = await c.post(`/api/chat/threads/${first}/continue`, { csrf: p.csrf, expectedThreadId: second });
    assert.equal(ok.status, 200, ok.body); assert.equal(ok.json.threadId, first); assert.equal(ok.json.archivedThreadId, second);
    p = await c.page(); assert.equal(p.active, first); assert.match(p.body, /Hello from the first chat/);
    const sent = await c.say(p, "And we go on"); assert.equal(sent.status, 200, sent.body);
    assert.match((await c.page()).body, /And we go on/);
    const again = await c.post(`/api/chat/threads/${first}/continue`, { csrf: p.csrf, expectedThreadId: first }); assert.equal(again.json.noop, true);

    // and back to the second one
    assert.equal((await c.post(`/api/chat/threads/${second}/continue`, { csrf: p.csrf, expectedThreadId: first })).status, 200);
    p = await c.page(); assert.equal(p.active, second); assert.match(p.body, /Hello from the second chat/);
    assert.equal((p.body.match(/data-writable="1"/g) || []).length, 1, "one current chat in the list");

    // trashed: restore first
    assert.equal((await c.post(`/api/chat/threads/${first}/delete`, { csrf: p.csrf })).json.ok, true);
    assert.equal((await c.post(`/api/chat/threads/${first}/continue`, { csrf: p.csrf, expectedThreadId: second })).json.errorCode, "CHAT_THREAD_IN_TRASH");
    assert.equal((await c.post("/api/chat/threads/cc_thr_nope/continue", { csrf: p.csrf, expectedThreadId: second })).status, 404);
  });
});

test("an unused new chat left behind goes to the trash, and nothing is switched while an answer is on its way", async () => {
  const fs = await import("node:fs"); const os = await import("node:os"); const path = await import("node:path");
  const db = await import("../lib/db.js"); const t = await import("../lib/chat-threads.js");
  process.env.CONTROL_CENTER_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "continue-")); db.closeDb(); db.runMigrations();
  const { insertChatMessage } = await import("../lib/rick-chat.js");
  const bind = t.LEGACY_TENANT_BIND_KEY, a = t.resolveActiveUserThread(bind).thread_id;
  const msg = insertChatMessage(a, "user", "hi");
  const b = t.performNewChat({ tenantBindKey: bind }).threadId;
  const d = db.getDbInternal(); const now = new Date().toISOString();
  const cols = d.prepare("pragma table_info(chat_requests)").all();
  const row = { request_id: "r1", client_request_id: "creq_busy_1", thread_id: a, user_message_id: msg?.messageId || msg?.message_id || "m", route_kind: "llm", state: "RUNNING", attempt_count: 1, created_at: now, updated_at: now, tenant_bind_key: bind };
  for (const c of cols) if (c.notnull && c.dflt_value === null && row[c.name] === undefined) row[c.name] = /INT/i.test(c.type) ? 0 : "x";
  const keys = Object.keys(row).filter((k) => cols.some((c) => c.name === k));
  d.prepare(`INSERT INTO chat_requests (${keys.join(",")}) VALUES (${keys.map(() => "?").join(",")})`).run(...keys.map((k) => row[k]));
  const go = () => t.continueUserThread({ tenantBindKey: bind, threadId: a, expectedThreadId: b });
  assert.throws(go, (e) => e.code === t.CHAT_CONTINUE_BUSY);
  assert.equal(t.resolveActiveUserThread(bind).thread_id, b);
  d.prepare("UPDATE chat_requests SET terminal_at = ?, state = 'COMPLETED' WHERE request_id = 'r1'").run(now);
  assert.equal(go().threadId, a);
  assert.ok(t.getChatThreadById(b).trashed_at); assert.equal(t.getChatThreadById(a).archived_at, null);
  assert.throws(() => t.continueUserThread({ tenantBindKey: bind, threadId: t.opsThreadIdForBind(bind), expectedThreadId: a }), (e) => e.code === t.CHAT_THREAD_NOT_USER);
  db.closeDb();
});
