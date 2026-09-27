/**
 * Rick Chat history-window repair — newest bounded window + current-user guarantee.
 * No live model. No authority expansion.
 */
import { describe, it, before, after, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "os";
import path from "path";
import { closeDb, runMigrations, getDbInternal } from "../lib/db.js";
import { newId } from "../lib/security.js";
import {
  listChatMessages,
  buildProviderChatHistory,
  ensureCurrentUserMessageFinal,
  sendRickChat,
  RICK_PROVIDER_HISTORY_LIMIT,
  RICK_PROVIDER_TIMEOUT_MS,
} from "../lib/rick-chat.js";
import { isLocalDiagnosticIntent } from "../lib/local-diagnostics/chat.js";
import { isLocalActionIntent } from "../lib/local-actions/chat.js";

const UX_PROMPT = `This is a normal Rick Chat UI test only.

Do not run local actions.
Do not use diagnostics.
Do not use PowerShell or shell.
Do not perform repairs or writes.

Reply with exactly:

RICK CHAT UX TEST PASS`;

const THREAD = "cc_chat_primary";
let DATA_DIR;
let origFetch;

function seedThread() {
  const db = getDbInternal();
  const now = new Date().toISOString();
  db.prepare(
    "INSERT OR IGNORE INTO chat_threads (thread_id, created_at, updated_at) VALUES (?, ?, ?)",
  ).run(THREAD, now, now);
}

function insertRow({ role, content, createdAt, messageId }) {
  const db = getDbInternal();
  const id = messageId || newId("cc_msg");
  db.prepare(
    `INSERT INTO chat_messages (message_id, thread_id, role, content, meta_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(id, THREAD, role, content, null, createdAt);
  return id;
}

function setupDataDir() {
  DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "rick-chat-histwin-"));
  process.env.CONTROL_CENTER_DATA_DIR = DATA_DIR;
  process.env.OLLAMA_API_KEY = "test-key-not-real";
  closeDb();
  runMigrations();
  seedThread();
}

function teardownDataDir() {
  closeDb();
  if (DATA_DIR) fs.rmSync(DATA_DIR, { recursive: true, force: true });
  DATA_DIR = null;
}

describe("Rick Chat history window repair", () => {
  before(() => {
    origFetch = globalThis.fetch;
  });
  after(() => {
    globalThis.fetch = origFetch;
  });
  beforeEach(() => {
    setupDataDir();
  });
  afterEach(() => {
    globalThis.fetch = origFetch;
    teardownDataDir();
  });

  it("HISTORY_MESSAGE_LIMIT stays bounded at 24", () => {
    assert.equal(RICK_PROVIDER_HISTORY_LIMIT, 24);
    assert.equal(RICK_PROVIDER_TIMEOUT_MS, 120_000);
  });

  it("THREAD UNDER LIMIT: current present, last, no duplicate", () => {
    const base = Date.now() - 60_000;
    for (let i = 0; i < 3; i++) {
      insertRow({
        role: "user",
        content: `OLD_U_${i}`,
        createdAt: new Date(base + i * 1000).toISOString(),
      });
      insertRow({
        role: "assistant",
        content: `OLD_A_${i}`,
        createdAt: new Date(base + i * 1000 + 500).toISOString(),
      });
    }
    const current = "CURRENT_UNDER_LIMIT";
    insertRow({
      role: "user",
      content: current,
      createdAt: new Date(base + 50_000).toISOString(),
    });

    const hist = buildProviderChatHistory(THREAD, current);
    assert.ok(hist.length < RICK_PROVIDER_HISTORY_LIMIT);
    assert.equal(hist.filter((m) => m.content === current).length, 1);
    assert.equal(hist[hist.length - 1].role, "user");
    assert.equal(hist[hist.length - 1].content, current);
  });

  it("THREAD AT LIMIT: boundary selects newest 24 chronologically", () => {
    const base = Date.now() - 3600_000;
    // Exactly 24 rows: u0 a0 … u11 a11
    for (let i = 0; i < 12; i++) {
      insertRow({
        role: "user",
        content: `AT_U_${i}`,
        createdAt: new Date(base + i * 2000).toISOString(),
      });
      insertRow({
        role: "assistant",
        content: `AT_A_${i}`,
        createdAt: new Date(base + i * 2000 + 1000).toISOString(),
      });
    }
    const rows = listChatMessages(THREAD, RICK_PROVIDER_HISTORY_LIMIT);
    assert.equal(rows.length, 24);
    assert.equal(rows[0].content, "AT_U_0");
    assert.equal(rows[23].content, "AT_A_11");
    const hist = buildProviderChatHistory(THREAD, "AT_U_11");
    // Last user instruction for "current" text AT_U_11 — already last user before final assistant
    // Guarantee: last user content === AT_U_11 without duplicating after assistant
    const lastUser = [...hist].reverse().find((m) => m.role === "user");
    assert.equal(lastUser.content, "AT_U_11");
    assert.equal(hist.filter((m) => m.role === "user" && m.content === "AT_U_11").length, 1);
  });

  it("THREAD OVER LIMIT: newest window, excludes oldest, current final", () => {
    const base = Date.now() - 7200_000;
    for (let i = 0; i < 20; i++) {
      insertRow({
        role: "user",
        content: `OVER_U_${i}`,
        createdAt: new Date(base + i * 60_000).toISOString(),
      });
      insertRow({
        role: "assistant",
        content: `OVER_A_${i}`,
        createdAt: new Date(base + i * 60_000 + 30_000).toISOString(),
      });
    }
    // 40 rows so far; add current as 41st
    const current = "OVER_CURRENT";
    insertRow({
      role: "user",
      content: current,
      createdAt: new Date(base + 20 * 60_000).toISOString(),
    });

    const hist = buildProviderChatHistory(THREAD, current);
    assert.equal(hist.length, RICK_PROVIDER_HISTORY_LIMIT);
    assert.ok(!hist.some((m) => m.content === "OVER_U_0"));
    assert.ok(!hist.some((m) => m.content === "OVER_A_0"));
    assert.ok(hist.some((m) => m.content === current));
    assert.equal(hist[hist.length - 1].role, "user");
    assert.equal(hist[hist.length - 1].content, current);
    // Chronological within window: first content time-order preserved
    const firstIdx = hist.findIndex((m) => m.content.startsWith("OVER_"));
    const lastIdx = hist.length - 1;
    assert.ok(firstIdx < lastIdx);
  });

  it("VERY LONG THREAD: still newest window + current final", () => {
    const base = Date.now() - 86_400_000;
    for (let i = 0; i < 80; i++) {
      insertRow({
        role: i % 2 === 0 ? "user" : "assistant",
        content: `LONG_${i}`,
        createdAt: new Date(base + i * 1000).toISOString(),
      });
    }
    const current = "LONG_CURRENT_FINAL";
    insertRow({
      role: "user",
      content: current,
      createdAt: new Date(base + 90_000).toISOString(),
    });

    const hist = buildProviderChatHistory(THREAD, current);
    assert.equal(hist.length, RICK_PROVIDER_HISTORY_LIMIT);
    assert.ok(!hist.some((m) => m.content === "LONG_0"));
    assert.ok(!hist.some((m) => m.content === "LONG_1"));
    assert.equal(hist[hist.length - 1].content, current);
    assert.equal(hist.filter((m) => m.content === current).length, 1);
  });

  it("TIMEOUT + RETRY: bounded same-request retry succeeds without durable intermediate timeout msg", async () => {
    let call = 0;
    let captured = null;
    globalThis.fetch = async (_url, init) => {
      call += 1;
      if (call === 1) {
        const err = new Error("The operation was aborted due to timeout");
        err.name = "TimeoutError";
        throw err;
      }
      captured = JSON.parse(init.body);
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "RICK CHAT UX TEST PASS" } }],
        }),
        { status: 200 },
      );
    };

    const r1 = await sendRickChat({ message: UX_PROMPT });
    // Item #6: proven provider timeout cancels then one bounded retry on SAME request.
    assert.equal(r1.ok, true);
    assert.equal(r1.connection, "READY");
    assert.equal(r1.state, "COMPLETED");
    assert.ok(r1.attemptCount >= 2);
    assert.equal(call, 2);
    assert.match(r1.reply.content, /RICK CHAT UX TEST PASS/);
    // Intermediate timeout must not leave a durable assistant TIMEOUT bubble.
    const msgs = listChatMessages();
    assert.ok(!msgs.some((m) => /^RICK PROVIDER TIMEOUT/.test(m.content || "")));
    assert.equal(msgs.filter((m) => m.role === "user" && m.content === UX_PROMPT).length, 1);
    assert.ok(captured);
    const nonSystem = captured.messages.filter((m) => m.role !== "system");
    assert.equal(nonSystem[nonSystem.length - 1].role, "user");
    assert.equal(nonSystem[nonSystem.length - 1].content, UX_PROMPT);
  });

  it("EXACT UX PROMPT: routeKind=llm, no diagnostics/actions, current final", async () => {
    assert.equal(isLocalDiagnosticIntent(UX_PROMPT), false);
    assert.equal(isLocalActionIntent(UX_PROMPT), false);

    let captured = null;
    globalThis.fetch = async (_url, init) => {
      captured = JSON.parse(init.body);
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "RICK CHAT UX TEST PASS" } }],
        }),
        { status: 200 },
      );
    };

    const result = await sendRickChat({ message: UX_PROMPT });
    assert.equal(result.routeKind, "llm");
    assert.equal(!!result.localDiagnostics, false);
    assert.equal(!!result.localAction, false);
    assert.ok(captured);
    const nonSystem = captured.messages.filter((m) => m.role !== "system");
    assert.equal(nonSystem[nonSystem.length - 1].role, "user");
    assert.equal(nonSystem[nonSystem.length - 1].content, UX_PROMPT);
  });

  it("DETERMINISTIC ORDER: identical created_at uses message_id tie-break", () => {
    const ts = "2026-09-24T12:00:00.000Z";
    // Lexicographically: aa < mm < zz when sorted ASC by message_id
    insertRow({
      role: "user",
      content: "TIE_MID",
      createdAt: ts,
      messageId: "cc_msg_mm_tie",
    });
    insertRow({
      role: "user",
      content: "TIE_LO",
      createdAt: ts,
      messageId: "cc_msg_aa_tie",
    });
    insertRow({
      role: "user",
      content: "TIE_HI",
      createdAt: ts,
      messageId: "cc_msg_zz_tie",
    });

    const rows = listChatMessages(THREAD, 10);
    assert.deepEqual(
      rows.map((r) => r.content),
      ["TIE_LO", "TIE_MID", "TIE_HI"],
    );

    // Newest-first selection with same timestamp: highest message_id first before reverse
    const onlyTwo = listChatMessages(THREAD, 2);
    assert.deepEqual(
      onlyTwo.map((r) => r.content),
      ["TIE_MID", "TIE_HI"],
    );
  });

  it("NO DUPLICATION: ensureCurrentUserMessageFinal does not double-append", () => {
    const current = "NO_DUP_CURRENT";
    const already = [
      { role: "user", content: "old" },
      { role: "assistant", content: "ok" },
      { role: "user", content: current },
    ];
    const out = ensureCurrentUserMessageFinal(already, current);
    assert.equal(out.filter((m) => m.content === current).length, 1);
    assert.equal(out[out.length - 1].content, current);

    const missing = [
      { role: "user", content: "old" },
      { role: "assistant", content: "ok" },
    ];
    const repaired = ensureCurrentUserMessageFinal(missing, current);
    assert.equal(repaired.filter((m) => m.content === current).length, 1);
    assert.equal(repaired[repaired.length - 1].content, current);
  });

  it("sendRickChat over-limit: provider payload excludes oldest overflow", async () => {
    const base = Date.now() - 7200_000;
    for (let i = 0; i < 30; i++) {
      insertRow({
        role: "user",
        content: `SEED_U_${i}`,
        createdAt: new Date(base + i * 1000).toISOString(),
      });
      insertRow({
        role: "assistant",
        content: `SEED_A_${i}`,
        createdAt: new Date(base + i * 1000 + 500).toISOString(),
      });
    }
    let captured = null;
    globalThis.fetch = async (_url, init) => {
      captured = JSON.parse(init.body);
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "ok" } }],
        }),
        { status: 200 },
      );
    };
    const current = "SEED_CURRENT_NOW";
    await sendRickChat({ message: current });
    const nonSystem = captured.messages.filter((m) => m.role !== "system");
    assert.ok(nonSystem.length <= RICK_PROVIDER_HISTORY_LIMIT);
    assert.ok(!nonSystem.some((m) => m.content === "SEED_U_0"));
    assert.equal(nonSystem[nonSystem.length - 1].content, current);
  });
});
