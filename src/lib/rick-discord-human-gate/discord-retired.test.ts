import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { BotApiDiscordTransport } from "./live-discord-adapter";
import { WebhookDiscordNotifier } from "../rick-dev-orchestrator/discord-notifier";

test("Discord is retired: nothing is sent unless RICK_DISCORD_ENABLED=1", async () => {
  const saved = process.env.RICK_DISCORD_ENABLED;
  delete process.env.RICK_DISCORD_ENABLED;
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = (async () => {
    calls += 1;
    return new Response("{}");
  }) as typeof fetch;
  try {
    const gate = await new BotApiDiscordTransport("t").postGateMessage({ channelId: "1", content: "x", components: [] });
    assert.deepEqual(gate, { ok: false, reason: "DISCORD_RETIRED" });
    const hook = await new WebhookDiscordNotifier("https://example.invalid/hook").send("hello");
    assert.equal(hook.ok, false);
    assert.equal(calls, 0, "no network call was made");
  } finally {
    globalThis.fetch = realFetch;
    if (saved === undefined) delete process.env.RICK_DISCORD_ENABLED;
    else process.env.RICK_DISCORD_ENABLED = saved;
  }
});

test("every PowerShell script that posts to Discord checks the off-switch first, in both copies", () => {
  for (const name of ["rick-discord-status-report", "rick-post-approve-auto-sync", "rick-discord-human-gate-live-dispatch", "rick-discord-human-gate-transport-proof"]) {
    for (const dir of ["scripts", "control-center/lib"]) {
      const text = readFileSync(`${dir}/${name}.ps1`, "utf8");
      const post = text.indexOf("Invoke-RestMethod -Method POST");
      assert.ok(post > 0, `${dir}/${name} still has a post`);
      const guard = text.lastIndexOf('RICK_DISCORD_ENABLED -ne "1"', post);
      assert.ok(guard > 0 && post - guard < 600, `${dir}/${name} checks RICK_DISCORD_ENABLED before its first post`);
    }
  }
});
