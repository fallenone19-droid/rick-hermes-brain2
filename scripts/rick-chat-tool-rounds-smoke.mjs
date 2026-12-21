// Smoke: the chat's tool step limit. A scripted model that never answers on its own is driven through the real
// chat send route with a small limit; the run must end on the model's own closing summary, asked for with no tools,
// never on a bare stop line. Uses throwaway folders and no network.
//   node scripts/rick-chat-tool-rounds-smoke.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const base = fs.mkdtempSync(path.join(os.tmpdir(), "chat-tool-rounds-smoke-"));
Object.assign(process.env, {
  CONTROL_CENTER_DATA_DIR: path.join(base, "data"),
  OLLAMA_API_KEY: "smoke-key-not-real",
  RICK_CLARIFY_FIRST: "0",
  CHAT_MAX_TOOL_ROUNDS: "6",
  // a chat message backs the repos up first: pointed at throwaway folders so the smoke never touches the real ones
  RICK_REPO_BACKUP_DIR: path.join(base, "backups"),
  RICK_BACKUP_REPOS: path.join(base, "no-repo-here"),
});
fs.mkdirSync(process.env.CONTROL_CENTER_DATA_DIR, { recursive: true });
for (let i = 1; i <= 8; i += 1) fs.writeFileSync(path.join(base, `f${i}.txt`), `file ${i}\n`);
const realFetch = globalThis.fetch;
let code = 1;
try {
  const { closeDb, runMigrations } = await import("../control-center/lib/db.js");
  const { LEGACY_TENANT_BIND_KEY, resolveActiveUserThread } = await import("../control-center/lib/chat-threads.js");
  const { sendRickChat } = await import("../control-center/lib/rick-chat.js");
  const { DEFAULT_MAX_TOOL_ROUNDS, maxToolRounds, wrapUpInstruction } = await import("../control-center/lib/chat-tool-rounds.js");
  runMigrations();
  const sent = [];
  let step = 0;
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    sent.push(body);
    const message = body.tools
      ? { content: "", tool_calls: [{ id: `c${(step += 1)}`, type: "function", function: { name: "read_file", arguments: JSON.stringify({ path: path.join(base, `f${step}.txt`) }) } }] }
      : { content: 'Finished: six files read. Not done: the rest. Say "keep going" and I will carry on.' };
    return { ok: true, status: 200, headers: { get: () => "application/json" }, text: async () => "", json: async () => ({ choices: [{ message }] }) };
  };
  const result = await sendRickChat({
    message: "read every file in the folder",
    clientRequestId: "creq_tool_rounds_smoke",
    expectedThreadId: resolveActiveUserThread(LEGACY_TENANT_BIND_KEY).thread_id,
    tenantOpts: {},
  });
  assert.equal(DEFAULT_MAX_TOOL_ROUNDS, 150);
  assert.equal(maxToolRounds({}), 150);
  assert.equal(sent.length, 7, "six tool steps, then one last turn");
  assert.equal(sent.at(-1).tools, undefined, "the last turn has no tools");
  assert.equal(sent.at(-1).messages.at(-1).content, wrapUpInstruction("limit", 6));
  assert.match(result.reply.content, /^Finished: six files read\./);
  assert.doesNotMatch(result.reply.content, /stopped after \d+ tool rounds/);
  closeDb();
  console.log("CHAT_TOOL_ROUNDS_SMOKE=PASS default_limit=150 at_limit=CLOSING_SUMMARY last_turn_tools=NONE");
  code = 0;
} finally {
  globalThis.fetch = realFetch;
  fs.rmSync(base, { recursive: true, force: true });
}
process.exit(code);
