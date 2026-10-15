import assert from "node:assert/strict";
import test from "node:test";
import { runCursorWhoami, summarizeAgent, summarizeMe } from "./cursor-whoami";

test("me: only the key name, the account email and the creation time are shown", () => {
  const line = summarizeMe(200, { apiKeyName: "rick", userEmail: "owner@example.com", createdAt: "2026-09-01T00:00:00Z", secret: "SHOULD-NOT-APPEAR", authorization: "Bearer abc" });
  assert.equal(line, "key name: rick; account email: owner@example.com; key created: 2026-09-01T00:00:00Z");
  assert.doesNotMatch(line, /SHOULD-NOT|Bearer/);
  assert.match(summarizeMe(401, {}), /refused/);
  assert.match(summarizeMe(500, {}), /HTTP 500/);
});

test("agent lookups say visible or not, with name and status only", () => {
  assert.equal(
    summarizeAgent("bc-aaaaaaaa", 200, { agent: { id: "bc-aaaaaaaa", name: "rick: income-demo", status: "FINISHED", createdAt: "2026-10-15T00:00:00Z", prompt: "LONG PRIVATE PROMPT" } }),
    "bc-aaaaaaaa: VISIBLE under this account; name: rick: income-demo; status: FINISHED; created: 2026-10-15T00:00:00Z",
  );
  assert.match(summarizeAgent("bc-aaaaaaaa", 404, {}), /NOT visible under this account/);
  assert.doesNotMatch(summarizeAgent("bc-aaaaaaaa", 200, { prompt: "LONG PRIVATE PROMPT" }), /PRIVATE/);
});

test("runCursorWhoami calls me then each agent, falls back to /v0/me, and skips bad ids", async () => {
  const calls: string[] = [];
  const transport = {
    async request({ path }: { method: string; path: string }) {
      calls.push(path);
      if (path === "/me") return { status: 404, json: {} };
      if (path === "/../v0/me") return { status: 200, json: { apiKeyName: "rick", userEmail: "owner@example.com" } };
      if (path === "/agents/bc-11111111") return { status: 200, json: { name: "rick: a", status: "RUNNING" } };
      return { status: 404, json: {} };
    },
  };
  const lines = await runCursorWhoami(transport, ["bc-11111111", "bc-22222222", "not-an-id; rm -rf"]);
  assert.deepEqual(calls, ["/me", "/../v0/me", "/agents/bc-11111111", "/agents/bc-22222222"]);
  assert.equal(lines[0], "key name: rick; account email: owner@example.com");
  assert.match(lines[1], /VISIBLE/);
  assert.match(lines[2], /NOT visible/);
  assert.match(lines[3], /not an agent id, skipped/);
});
