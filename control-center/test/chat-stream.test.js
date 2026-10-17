/**
 * Live reply streaming + reply formatting for Rick Chat.
 * Real bus, real provider-stream parser, real client parser (loaded in a vm).
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import {
  openChatStream,
  pushChatStream,
  endChatStream,
  subscribeChatStream,
  readProviderSse,
} from "../lib/chat-stream.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function sseBody(chunks) {
  const enc = new TextEncoder();
  return new ReadableStream({
    start(c) {
      for (const ch of chunks) c.enqueue(enc.encode(ch));
      c.close();
    },
  });
}

describe("chat stream bus", () => {
  it("sends typed text to its owner, a late joiner gets a snapshot, the end closes it", () => {
    openChatStream("r1", "tenantA");
    pushChatStream("r1", "Hel");
    const got = [];
    subscribeChatStream("r1", "tenantA", (e) => got.push(e));
    pushChatStream("r1", "lo");
    endChatStream("r1");
    assert.deepEqual(got.map((e) => e.type), ["snapshot", "delta", "end"]);
    assert.equal(got[0].text, "Hel");
    assert.equal(got[1].delta, "lo");
  });

  it("another tenant gets nothing, same as not found", () => {
    openChatStream("r2", "tenantA");
    pushChatStream("r2", "secret");
    const got = [];
    subscribeChatStream("r2", "tenantB", (e) => got.push(e));
    pushChatStream("r2", "more");
    assert.deepEqual(got, [{ type: "end", aborted: true }]);
    endChatStream("r2");
  });

  it("a subscriber that arrives before the reply starts is attached when it opens", () => {
    const got = [];
    subscribeChatStream("r3", "tenantA", (e) => got.push(e));
    openChatStream("r3", "tenantA");
    pushChatStream("r3", "hi");
    endChatStream("r3");
    assert.deepEqual(got.map((e) => e.type), ["delta", "end"]);
  });
});

describe("provider stream parser", () => {
  it("collects deltas even when a line is split across chunks, ignores junk and DONE", async () => {
    const seen = [];
    const full = await readProviderSse(
      sseBody([
        'data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n: keep-alive\n\ndata: {"choices":[{"del',
        'ta":{"content":"lo"}}]}\n\ndata: not json\n\ndata: [DONE]\n\n',
      ]),
      (d) => seen.push(d),
    );
    assert.equal(full, "Hello");
    assert.deepEqual(seen, ["Hel", "lo"]);
  });
});

describe("reply formatting (client)", () => {
  const ctx = { window: {}, document: undefined };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, "public/rick-chat-stream.js"), "utf8"), ctx);
  const raw = ctx.window.RickChatFormat;
  const F = {
    parseBlocks: (x) => JSON.parse(JSON.stringify(raw.parseBlocks(x))),
    parseInline: (x) => JSON.parse(JSON.stringify(raw.parseInline(x))),
  };

  it("finds code blocks, lists and headings", () => {
    const b = F.parseBlocks("Intro\n\n```bash\nls -la\n```\n- one\n- two\n1. a\n# Title");
    assert.deepEqual(b.map((x) => x.type), ["p", "code", "ul", "ol", "h"]);
    assert.equal(b[1].text, "ls -la");
    assert.equal(b[1].lang, "bash");
    assert.deepEqual(b[2].items, ["one", "two"]);
  });

  it("links only for http(s); script-ish links stay plain text", () => {
    const ok = F.parseInline("see [docs](https://example.com/a) and `x` and **y**");
    assert.deepEqual(ok.map((p) => p.t), ["text", "a", "text", "code", "text", "b"]);
    const bad = F.parseInline("[x](javascript:alert(1))");
    assert.ok(bad.every((p) => p.t === "text"));
  });

  it("never uses innerHTML", () => {
    assert.doesNotMatch(fs.readFileSync(path.join(ROOT, "public/rick-chat-stream.js"), "utf8").replace(/\/\*[\s\S]*?\*\//, ""), /innerHTML|outerHTML|insertAdjacentHTML/);
  });
});

describe("wiring", () => {
  it("the provider call streams and ends the side channel; the route and script are wired", () => {
    const chat = fs.readFileSync(path.join(ROOT, "lib/rick-chat.js"), "utf8");
    assert.match(chat, /stream: true/);
    assert.match(chat, /endChatStream\(lifecycleCtx\.clientRequestId\)/);
    assert.match(fs.readFileSync(path.join(ROOT, "server.js"), "utf8"), /\/api\/chat\/stream\//);
    assert.match(fs.readFileSync(path.join(ROOT, "lib/layout.js"), "utf8"), /rick-chat-stream\.js/);
  });
});
