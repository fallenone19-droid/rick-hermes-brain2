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
import { isLocalDiagnosticIntent } from "../lib/local-diagnostics/chat.js";

describe("isLocalDiagnosticIntent — natural self-capability phrasing", () => {
  it("catches real questions Michael asked Rick in chat", () => {
    const positive = [
      "can you see your tools from the chat now",
      "how can we give you access from this chat",
      "do you have tool access",
      "what tools do you have",
      "are you connected to rick-3090",
      "are you connected to Ollama",
      "check your own status",
      "can you run a diagnostic",
      "run a diagnostic on yourself",
      "what's running right now on my pc",
      "what can you check from this chat",
      "no tools, can you see or call any tools now",
      "can you get your own tools working",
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
