import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  answerLandsAndWaiting,
  formatLiveChatFacts,
  scrubNonPendingGateCitations,
} from "../lib/chat-live-context.js";
import { tryMultiAgentChatAnswer } from "../lib/multi-agent.js";
import { tryLocalReportAnswer } from "../lib/rick-chat.js";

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
    assert.match(text, /Mentioning a landed pull request is allowed/);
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
    assert.doesNotMatch(out, /approve dhg_d2599e5790b6f0ae/i);
    assert.doesNotMatch(out, /Hit Approve on PR 458/);
    assert.match(out, /PR 467 already landed/);
    assert.match(out, /dhg_5dacaa178746540e/);
    assert.match(out, /not a PENDING gate/);
  });

  it("keeps a landed pull request mention and does not replace the whole reply", () => {
    const raw = "Today's lands include PR 459 through PR 468. Please approve PR 458.";
    const out = scrubNonPendingGateCitations(raw, []);
    assert.match(out, /PR 459 through PR 468/);
    assert.match(out, /not a PENDING gate/);
    assert.doesNotMatch(out, /^Nothing is waiting/);
  });

  it("answers the landed-today question from facts and not the collaboration handler", () => {
    const q = "what landed today and is anything waiting on me?";
    assert.equal(tryMultiAgentChatAnswer(q), null);
    const answer = answerLandsAndWaiting(q, {
      landsToday: [
        "d0633f65 fix: point RickVault at the numbered folders (#459)",
        "75a8cb68 fix: reload live gates (#468)",
      ],
      pending: [],
    });
    assert.match(answer, /Today's lands/);
    assert.match(answer, /\(#459\)/);
    assert.match(answer, /\(#468\)/);
    assert.match(answer, /Nothing waiting on you/);
  });
});
