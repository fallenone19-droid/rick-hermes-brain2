/**
 * A gate file that cannot be read is named on the Approvals page in plain words (never skipped in silence), and the audit panel
 * shows no raw file path.
 */
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { listUnreadableGateFiles } from "../lib/discord-gate-inbox.js";
import { httpRequest, login, withTestServer } from "./helpers.js";

test("an unreadable gate file is named on the Approvals page; a clean folder says nothing", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "gates-unreadable-"));
  writeFileSync(path.join(dir, "dhg_broken.json"), "{ not json");
  assert.deepEqual(listUnreadableGateFiles({ RICK_DISCORD_GATE_INBOX_DIR: dir }), ["dhg_broken.json"]);
  await withTestServer(
    async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/approvals", { headers: { cookie } });
      assert.equal(page.status, 200);
      assert.match(page.body, /data-unreadable-gates="1"/);
      assert.match(page.body, /One approval file on this PC could not be read \(dhg_broken\.json\)\. It is not shown above\./);
      assert.doesNotMatch(page.body, /rick-approval-security-audit\.jsonl/, "no raw log path on the page");
      assert.match(page.body, /The log is kept on this PC, in Rick's memory folder\./);
    },
    { serverEnv: { RICK_DISCORD_GATE_INBOX_DIR: dir } },
  );
  const clean = mkdtempSync(path.join(os.tmpdir(), "gates-clean-"));
  await withTestServer(
    async ({ base }) => {
      const { cookie } = await login(base);
      const page = await httpRequest(base, "GET", "/approvals", { headers: { cookie } });
      assert.doesNotMatch(page.body, /data-unreadable-gates/);
    },
    { serverEnv: { RICK_DISCORD_GATE_INBOX_DIR: clean } },
  );
});
