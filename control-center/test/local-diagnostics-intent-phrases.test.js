/**
 * Natural-language diagnostic-intent phrases — discoverability fix.
 *
 * Stage 1 (read-only diagnostics) already worked, but only fired on narrow
 * acceptance-test phrasing (canonical repo / origin/main / worktree / etc.).
 * Ordinary questions about Rick's own tool access ("can you see your tools",
 * "how can we give you access from this chat") never matched, so Stage 1
 * never ran and the model had to fall back to the no-tools system hint —
 * which is accurate for that turn but reads as "tools don't exist."
 *
 * Pure function tests only: isLocalDiagnosticIntent has no side effects.
 */
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  isLocalDiagnosticIntent,
  planLocalDiagnosticProbes,
  tryLocalDiagnosticChatAnswer,
} from "../lib/local-diagnostics/chat.js";

describe("isLocalDiagnosticIntent — natural self-capability phrasing", () => {
  it("catches real questions Michael asked Rick in chat", () => {
    const positive = [
      "can you see your tools from the chat now",
      "how can we give you access from this chat",
      "do you have tool access",
      "what tools do you have",
      "are you connected to rick-3090",
      "check your own status",
      "can you run a diagnostic",
      "run a diagnostic on yourself",
      "what's running right now on my pc",
      "what can you check from this chat",
      "no tools, can you see or call any tools now",
      "can you get your own tools working",
      "do you have access to your tools",
    ];
    for (const phrase of positive) {
      assert.equal(
        isLocalDiagnosticIntent(phrase),
        true,
        `expected diagnostic intent for: ${phrase}`,
      );
    }
  });

  it("stays scoped — does not fire on unrelated chat", () => {
    const negative = [
      "what needs approval",
      "what can you check",
      "what's running right now",
      "can you check my email",
      "what can you check at the store",
      "what's your favorite color",
      "how's the weather",
      "can you write me a poem",
      // Near-miss phrases the Inspector found hijacked into the git probe —
      // must stay scoped out, not just "answered differently".
      "can you use your tools to check my email",
      "give rick access to my calendar",
      "the user should have tool access in the settings page",
      "what can you see right now",
      "I don't want you to run a diagnostic",
      // Stage 1 cannot answer Ollama/internet connectivity — these must not
      // get hijacked into an unrelated canonical-repo git report either.
      "are you connected to Ollama",
      "are you connected to the internet",
      "what's running right now on the gpu",
      // "access" only counts as a capability question about Rick's own
      // tools/diagnostics/this chat — any other object is an ordinary task
      // and must reach the model, not the canned Stage 1 tool list.
      "do you have access to Gmail",
      "do you have access to the shared drive",
      "do you have access to the internet",
      "you have access to Etsy right?",
      // "your tools" followed by a task continuation is not a capability
      // question either.
      "can you use your tools to draft a listing",
    ];
    for (const phrase of negative) {
      assert.equal(
        isLocalDiagnosticIntent(phrase),
        false,
        `expected NOT diagnostic intent for: ${phrase}`,
      );
    }
  });

  it("existing acceptance-prompt patterns are unaffected", () => {
    assert.equal(isLocalDiagnosticIntent("Rick, check why canonical repo says UNKNOWN."), true);
    assert.equal(isLocalDiagnosticIntent("is my repo dirty"), true);
    assert.equal(isLocalDiagnosticIntent(""), false);
  });
});

describe("planLocalDiagnosticProbes — capability questions route away from the git dump", () => {
  it("routes self-capability questions to capabilityCheck, not the canonical-repo probe", () => {
    const capabilityPhrases = [
      "can you see your tools from the chat now",
      "do you have tool access",
      "what tools do you have",
      "are you connected to rick-3090",
      "check your own status",
    ];
    for (const phrase of capabilityPhrases) {
      const plan = planLocalDiagnosticProbes(phrase);
      assert.equal(plan.capabilityCheck, true, `expected capabilityCheck plan for: ${phrase}`);
      assert.equal(plan.genericAcceptance, false);
      assert.equal(plan.fieldReport, false);
    }
  });

  it("vague repo questions still use the generic acceptance probe, unaffected", () => {
    const plan = planLocalDiagnosticProbes("is my repo dirty");
    assert.equal(plan.genericAcceptance, true);
    assert.equal(plan.capabilityCheck, false);
  });
});

describe("tryLocalDiagnosticChatAnswer — capability-check reply is honest and on-topic", () => {
  it("lists the real Stage 1 tools and a live probe, with no no-tools disclaimer", async () => {
    const reply = await tryLocalDiagnosticChatAnswer("can you see your tools from the chat now");
    assert.ok(reply, "expected a non-null reply");
    assert.match(reply, /git\.head/);
    assert.match(reply, /Probe proof \(request id\)/);
    assert.ok(
      !/plain\s+llm\s+route/i.test(reply) && !/no\s+tools?,?\s+no\s+shell/i.test(reply),
      "reply must not carry a blanket no-tools disclaimer",
    );
    assert.ok(
      !/CANONICAL_HEAD/.test(reply),
      "capability-check reply must not be the unrelated canonical-repo git dump",
    );
  });

  it("does not fire on a negated request", async () => {
    const reply = await tryLocalDiagnosticChatAnswer("I don't want you to run a diagnostic");
    assert.equal(reply, null);
  });
});
