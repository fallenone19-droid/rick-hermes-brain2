import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  formatLiveChatFacts,
  scrubNonPendingGateCitations,
} from "../lib/chat-live-context.js";

const pending = [
  {
    id: "dhg_5dacaa178746540e",
    pr: 467,
    plainEnglish: "Waiting for your Approve.",
  },
];

describe("live chat context", () => {
  it("puts main, pending gates, lands, and current state in the turn prompt", () => {
    const text = formatLiveChatFacts({
      main: "e81051a3381602b563652e8bfba58e39ec4579b3",
      running: "e81051a3381602b563652e8bfba58e39ec4579b3",
      pending,
      lands: ["e81051a3 fix: show only pending gates (#467)"],
      currentState: "Updated: 2026-10-09",
    });
    assert.match(text, /MAIN=e81051a3381602b563652e8bfba58e39ec4579b3/);
    assert.match(text, /dhg_5dacaa178746540e/);
    assert.match(text, /#467/);
    assert.match(text, /02 Current State/);
    assert.match(text, /Updated: 2026-10-09/);
    assert.match(text, /not listed under PENDING_GATES/);
  });

  it("drops a citation of a landed gate and an approve ask for PR 458", () => {
    const raw = [
      "Hey.",
      "Approve dhg_d2599e5790b6f0ae so I can merge PR 458.",
      "Hit Approve on PR 458.",
      "PR 467 already landed.",
      "Waiting on you: dhg_5dacaa178746540e.",
    ].join("\n");
    const out = scrubNonPendingGateCitations(raw, pending);
    assert.doesNotMatch(out, /d2599e5790b6f0ae/);
    assert.doesNotMatch(out, /PR 458/);
    assert.match(out, /PR 467 already landed/);
    assert.match(out, /dhg_5dacaa178746540e/);
  });

  it("says nothing is waiting when the reply only cited finished gates", () => {
    const out = scrubNonPendingGateCitations(
      "Please approve dhg_d2599e5790b6f0ae for PR 458.",
      [],
    );
    assert.equal(out, "Nothing is waiting on your Approve.");
  });
});
