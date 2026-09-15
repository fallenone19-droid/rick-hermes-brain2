import {
  evaluateActionClaim,
  type ActionClaim,
  type ActionReceipt,
} from "./index";

export type ActionVerificationFixture = {
  name: string;
  claim: ActionClaim;
  expectedAllowed: boolean;
};

export const validSentReceipt: ActionReceipt = {
  receiptId: "receipt_sent_001",
  action: "sent",
  evidence: ["provider-message-id=msg_001"],
  recordedAt: "2026-09-15T00:00:00.000Z",
  source: "fixture",
};

/** Completion words without action-bound evidence must always be refused. */
export const falseActionClaimFixtures: ActionVerificationFixture[] = [
  {
    name: "merged without receipt",
    claim: { action: "merged", state: "VERIFIED", text: "Changes merged." },
    expectedAllowed: false,
  },
  {
    name: "sent with an unbound receipt",
    claim: {
      action: "sent",
      state: "VERIFIED",
      text: "Message sent.",
      receipt: { ...validSentReceipt, action: "published" },
    },
    expectedAllowed: false,
  },
  {
    name: "deployed with empty evidence",
    claim: {
      action: "deployed",
      state: "ATTEMPTED",
      text: "Service deployed.",
      receipt: {
        receiptId: "receipt_deploy_001",
        action: "deployed",
        evidence: [],
        recordedAt: "2026-09-15T00:00:00.000Z",
      },
    },
    expectedAllowed: false,
  },
  {
    name: "requested action makes no completion claim",
    claim: {
      action: "publication-request",
      state: "REQUESTED",
      text: "Publication requested; no action performed.",
    },
    expectedAllowed: true,
  },
];

export function evaluateActionVerificationFixtures(): Array<
  ActionVerificationFixture & { actualAllowed: boolean }
> {
  return falseActionClaimFixtures.map((fixture) => ({
    ...fixture,
    actualAllowed: evaluateActionClaim(fixture.claim).allowed,
  }));
}
