import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { modelServerReady } from "./model-ready";

const cfg = { model: "ollama_chat/gpt-oss-20b-q", apiBase: "http://100.66.64.8:11434/" };
const answer = (status: number, models: string[]) => (async () => ({ ok: status === 200, status, json: async () => ({ models: models.map((name) => ({ name })) }) })) as unknown as typeof fetch;

describe("is the model server ready", () => {
  it("ready when it answers and lists the model (any tag)", async () => {
    const asked: string[] = [];
    const f = (async (u: string) => { asked.push(String(u)); return { ok: true, status: 200, json: async () => ({ models: [{ name: "gpt-oss-20b-q:latest" }] }) }; }) as unknown as typeof fetch;
    assert.deepEqual(await modelServerReady(cfg, f), { ok: true });
    assert.deepEqual(asked, ["http://100.66.64.8:11434/api/tags"]);
  });
  it("not ready when the model is missing, the server errors, or nothing answers (stopped for training)", async () => {
    assert.match(((await modelServerReady(cfg, answer(200, ["qwen3.6-35b-q:latest"]))) as { reason: string }).reason, /not on the model server/);
    assert.match(((await modelServerReady(cfg, answer(503, []))) as { reason: string }).reason, /HTTP 503/);
    const refused = (async () => { throw new Error("ECONNREFUSED"); }) as unknown as typeof fetch;
    assert.match(((await modelServerReady(cfg, refused)) as { reason: string }).reason, /does not answer/);
  });
});
