/**
 * End-to-end demo-agent smoke for Phase 0 behavior gates.
 * No API key required — uses config.mode = "demo".
 *
 * Run: npx tsx scripts/phase0-demo-chat-smoke.ts
 */
import { runAgent } from "../src/lib/agent";
import type { AgentEvent, ChatMessage, ConnectionConfig } from "../src/lib/types";

async function collect(messages: ChatMessage[]): Promise<AgentEvent[]> {
  const config: ConnectionConfig = {
    mode: "demo",
    model: "demo",
  };
  const events: AgentEvent[] = [];
  for await (const ev of runAgent({ config, messages })) {
    events.push(ev);
  }
  return events;
}

function finalText(events: AgentEvent[]): string {
  const done = [...events].reverse().find((e) => e.type === "done");
  return done && done.type === "done" ? done.message : "";
}

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(`FAIL: ${msg}`);
  console.log(`ok  ${msg}`);
}

async function main() {
  console.log("=== Phase 0 demo chat E2E smoke ===\n");

  const brainstormEvents = await collect([
    {
      role: "user",
      content:
        "I'm thinking maybe we should make a children's story about a little robot who gets lost in space, but I don't know if that's actually a good idea.",
    },
  ]);
  const brainstormText = finalText(brainstormEvents);
  assert(/brainstorm/i.test(brainstormText), "brainstorm reply names brainstorm");
  assert(
    !/starting the book factory/i.test(brainstormText),
    "brainstorm does not start book factory",
  );
  assert(
    /direction|stronger|differentiat|pressure/i.test(brainstormText),
    "brainstorm challenges / offers directions",
  );

  const strayEvents = await collect([
    {
      role: "user",
      content: "Please start the book factory and write chapter 1 now.",
    },
  ]);
  const strayText = finalText(strayEvents);
  assert(/STRAY/i.test(strayText), "factory ask returns STRAY");
  assert(
    strayEvents.some((e) => e.type === "status" && /STRAY/i.test(e.message)),
    "STRAY status event emitted",
  );

  const verifyEvents = await collect([
    { role: "user", content: "core status verify please" },
  ]);
  const verifyText = finalText(verifyEvents);
  assert(/Verify: PASS|PASS/i.test(verifyText), "demo verify path reports PASS");

  console.log("\n=== Phase 0 demo chat E2E smoke PASS ===");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
