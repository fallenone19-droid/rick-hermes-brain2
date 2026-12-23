// Smoke: the chat's tool step limit, through the real chat send route with a scripted model. Three cases: at the
// limit the run ends on the model's own closing summary, asked for with no tools; a model going in circles is
// stopped after four same steps; a model server timeout after tools ran ends on a plain stop text and the message
// is not run again. Never a bare stop line. Uses throwaway folders and no network.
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
  const { SAME_STEP_LIMIT } = await import("../control-center/lib/chat-tool-rounds.js");
  const answer = (message) => ({ ok: true, status: 200, headers: { get: () => "application/json" }, text: async () => "", json: async () => ({ choices: [{ message }] }) });
  const readFile = (id, n) => ({ content: "", tool_calls: [{ id, type: "function", function: { name: "read_file", arguments: JSON.stringify({ path: path.join(base, `f${n}.txt`) }) } }] });
  let sent = [];
  const send = (message, id) =>
    sendRickChat({ message, clientRequestId: id, expectedThreadId: resolveActiveUserThread(LEGACY_TENANT_BIND_KEY).thread_id, tenantOpts: {} });

  // 1. the limit: a model that never answers on its own ends on its own closing summary, asked for with no tools
  let step = 0;
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    sent.push(body);
    return answer(body.tools ? readFile(`c${(step += 1)}`, step) : { content: 'Finished: six files read. Not done: the rest. Say "keep going" and I will carry on.' });
  };
  let result = await send("read every file in the folder", "creq_tool_rounds_smoke_1");
  assert.equal(DEFAULT_MAX_TOOL_ROUNDS, 150);
  assert.equal(maxToolRounds({}), 150);
  assert.equal(sent.length, 7, "six tool steps, then one last turn");
  assert.equal(sent.at(-1).tools, undefined, "the last turn has no tools");
  assert.equal(sent.at(-1).messages.at(-1).content, wrapUpInstruction("limit", 6));
  assert.match(result.reply.content, /^Finished: six files read\./);
  assert.doesNotMatch(result.reply.content, /stopped after \d+ tool rounds/);

  // 2. going in circles: the same step with the same result is stopped after SAME_STEP_LIMIT steps, long before the limit
  process.env.CHAT_MAX_TOOL_ROUNDS = "150";
  sent = [];
  globalThis.fetch = async (_url, init) => {
    const body = JSON.parse(init.body);
    sent.push(body);
    return answer(body.tools ? readFile(`r${sent.length}`, 1) : { content: 'The file keeps giving the same text, so I stopped. Say "keep going" to try another way.' });
  };
  result = await send("read that one file until it changes", "creq_tool_rounds_smoke_2");
  // two real reads, then the nudge replaces the tool result; four identical nudged rounds stop the run (2026-12-22)
  assert.equal(sent.length, 2 + SAME_STEP_LIMIT + 1, "two reads, four nudged same steps, then one last turn");
  assert.equal(sent.at(-1).tools, undefined);
  assert.equal(sent.at(-1).messages.at(-1).content, wrapUpInstruction("repeat", 2 + SAME_STEP_LIMIT));
  assert.match(result.reply.content, /^The file keeps giving the same text/);

  // 3. the model server times out after three tool steps: a plain stop text, and the message is NOT run again from the start
  sent = [];
  globalThis.fetch = async (_url, init) => {
    sent.push(JSON.parse(init.body));
    if (sent.length <= 3) return answer(readFile(`e${sent.length}`, sent.length));
    throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
  };
  result = await send("read the files one by one", "creq_tool_rounds_smoke_3");
  assert.equal(sent.length, 4, "three steps and the failed call: nothing is started over");
  assert.match(result.reply.content, /^I stopped before finishing: the model server stopped answering in the middle of the work, after 3 tool steps/);
  assert.match(result.reply.content, /The last 3 steps I ran:/);
  assert.match(result.reply.content, /keep going/);

  // 4. the same, but the call starts and the reply stalls while it is being read
  sent = [];
  globalThis.fetch = async (_url, init) => {
    sent.push(JSON.parse(init.body));
    if (sent.length <= 3) return answer(readFile(`s${sent.length}`, sent.length));
    return { ...answer({ content: "" }), json: async () => { throw Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" }); } };
  };
  result = await send("read the files one by one again", "creq_tool_rounds_smoke_4");
  assert.equal(sent.length, 4, "three steps and the stalled reply: nothing is started over");
  assert.match(result.reply.content, /^I stopped before finishing: the model server stopped answering in the middle of the work, after 3 tool steps/);
  closeDb();
  console.log("CHAT_TOOL_ROUNDS_SMOKE=PASS default_limit=150 at_limit=CLOSING_SUMMARY last_turn_tools=NONE repeat=CLOSING_SUMMARY server_error=NO_RESTART stalled_reply=NO_RESTART");
  code = 0;
} finally {
  globalThis.fetch = realFetch;
  fs.rmSync(base, { recursive: true, force: true });
}
process.exit(code);
